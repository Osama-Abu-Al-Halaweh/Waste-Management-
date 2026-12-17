// Hub adapter: the only path between Waste and other sectors.
// Message path: Waste agent -> this adapter -> Integration Hub -> partner adapter -> partner agent.
// mode=mock: in-process Hub with simulated partners (for development and demos before Management
//            publishes HUB_URL and keys).
// mode=live: real Integration Hub over REST/JSON with X-API-Key (Shared Technical Reference §3).
const config = require('../config');
const { validateEnvelope, isoNow } = require('../envelope');
const { matchContract, WASTE_AGENTS, CONTRACTS } = require('../contracts');
const { checkFields } = require('../envelope');
const { MockHub } = require('./mockHub');

const RETRY_DELAYS_MS = config.RETRY_DELAYS_MS;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class HubAdapter {
  constructor(ctx) {
    this.ctx = ctx;
    this.mode = config.HUB_MODE === 'live' ? 'live' : 'mock';
    this.hub = this.mode === 'mock' ? new MockHub(ctx) : null;
    this.router = null; // set by agents/index.js
    this.connected = false;
    this.lastError = null;
    this.pollTimer = null;
    this.polling = false;
  }

  setRouter(fn) { this.router = fn; }

  // ---------- transport ----------
  async call(method, path, body) {
    if (this.mode === 'mock') return this.hub.handle(method, path, body, 'waste');
    const res = await fetch(`${config.HUB_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', 'X-API-Key': config.HUB_API_KEY },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(10_000),
    });
    let data = null;
    try { data = await res.json(); } catch { /* empty body */ }
    return { status: res.status, body: data };
  }

  async health() {
    try {
      const r = await this.call('GET', '/health');
      this.connected = r.status === 200;
      return r;
    } catch (err) {
      this.connected = false;
      this.lastError = err.message;
      return { status: 503, body: { error: { code: 'SERVICE_UNAVAILABLE', message: err.message } } };
    }
  }

  async registerAgents() {
    for (const a of WASTE_AGENTS) {
      try {
        await this.call('POST', '/v1/agents', { agent_id: a.agent_id, module_id: 'waste', display_name: a.display_name, role: a.role });
      } catch (err) {
        this.lastError = `agent registration failed: ${err.message}`;
      }
    }
  }

  async start() {
    // The mock Hub lives in memory and starts empty on every launch, so a cursor saved by an
    // earlier run would skip new messages. A real Hub keeps its log, so its cursor is kept.
    if (this.mode === 'mock') this.ctx.q.kvSet('hub_cursor', '0');
    await this.health();
    await this.registerAgents();
    for (const a of WASTE_AGENTS) this.ctx.activity.emit(a.agent_id, 'idle', 'startup', `${a.display_name} agent started`);
    this.pollTimer = setInterval(() => this.poll().catch(() => {}), config.POLL_INTERVAL_MS);
  }

  stop() { if (this.pollTimer) clearInterval(this.pollTimer); }

  // ---------- outgoing ----------
  /**
   * Validate and send one envelope. Returns { ok, status, reason_code?, errors? }.
   * Transient errors are retried with the SAME message_id (2 s, 10 s, 30 s).
   */
  async send(env, { quiet = false } = {}) {
    const errors = validateEnvelope(env);
    if (env.message_type !== 'agent_activity') {
      const m = matchContract(env);
      if (!m.ok) errors.push(m.error);
      else if (env.message_type === 'event' || env.message_type === 'task_request') {
        checkFields(env.payload, m.contract.request, 'payload', errors);
      }
      if (env.message_type === 'event' && ['waste.fleet.position', 'waste.fleet.summary'].includes(env.event_type) && !env.location) {
        errors.push('location is required for fleet events');
      }
    }
    if (!errors.length && env.relationship_id && !config.ENABLED_RIDS.includes(env.relationship_id)) {
      // Inactive service: never sent as an enabled Hub task (Shared Technical Reference §4).
      this.store(env, 'out', `not sent: SERVICE_UNAVAILABLE (${env.relationship_id} is not enabled for this module)`);
      return { ok: false, status: 503, reason_code: 'SERVICE_UNAVAILABLE' };
    }
    if (errors.length) {
      this.store(env, 'out', `invalid: ${errors.join('; ')}`);
      if (!quiet) console.warn('[adapter] refused to send invalid message:', errors);
      return { ok: false, reason_code: 'INVALID_INPUT', errors };
    }
    if (!quiet || env.message_type !== 'agent_activity') this.store(env, 'out', 'sending');

    for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt += 1) {
      try {
        const r = await this.call('POST', '/v1/events', env);
        if (r.status === 202 || r.status === 200) {
          this.connected = true;
          this.setOutcome(env, 'stored by Hub (202)');
          return { ok: true, status: r.status };
        }
        if ([400, 401, 403, 404, 409].includes(r.status)) {
          const msg = r.body?.error?.code || `HTTP ${r.status}`;
          this.setOutcome(env, `refused by Hub: ${msg}`);
          return { ok: false, status: r.status, reason_code: r.status === 403 ? 'REJECTED' : 'INVALID_INPUT' };
        }
        throw new Error(`HTTP ${r.status}`);
      } catch (err) {
        this.connected = false;
        this.lastError = err.message;
        if (attempt === RETRY_DELAYS_MS.length || env.message_type === 'agent_activity') {
          this.setOutcome(env, `failed after retries: ${err.message}`);
          return { ok: false, reason_code: 'SERVICE_UNAVAILABLE' };
        }
        this.setOutcome(env, `retrying (${attempt + 1}) after ${err.message}`);
        await sleep(RETRY_DELAYS_MS[attempt]);
      }
    }
    return { ok: false, reason_code: 'SERVICE_UNAVAILABLE' };
  }

  async createIncident({ source_agent_id, correlation_id, scenario_id, location, category, message_id }) {
    const body = {
      message_id, correlation_id, source_module: 'waste', source_agent_id, scenario_id,
      timestamp: isoNow(), location, category, simulated: true,
    };
    const r = await this.call('POST', '/v1/incidents', body);
    if (r.status === 201 || r.status === 200) return r.body.incident_id;
    throw new Error(`incident creation failed: HTTP ${r.status}`);
  }

  /**
   * Events that could not be delivered while the Hub was down are sent again with the SAME
   * message_id once the Hub answers (the Hub deduplicates exact replays). Task requests are not
   * resent: their task was already marked SERVICE_UNAVAILABLE and a new business action needs a new task_id.
   */
  async resendFailed() {
    const rows = this.ctx.q.all(`SELECT message_id, body FROM messages WHERE direction = 'out' AND message_type = 'event'
      AND outcome LIKE 'failed after retries%' ORDER BY rowid LIMIT 20`);
    for (const row of rows) {
      const env = JSON.parse(row.body);
      try {
        const r = await this.call('POST', '/v1/events', env);
        if (r.status === 202 || r.status === 200) this.setOutcome(env, 'stored by Hub (202) after resend');
      } catch { return; }
    }
  }

  // ---------- incoming ----------
  async poll() {
    if (this.polling) return;
    this.polling = true;
    try {
      const cursor = this.ctx.q.kvGet('hub_cursor', '0');
      const r = await this.call('GET', `/v1/events?since=${encodeURIComponent(cursor)}`);
      if (r.status !== 200) throw new Error(`poll HTTP ${r.status}`);
      this.connected = true;
      for (const env of r.body.items || []) await this.receive(env);
      // Save the cursor only after the whole batch was processed.
      if (r.body.next_cursor !== undefined) this.ctx.q.kvSet('hub_cursor', r.body.next_cursor);
      await this.resendFailed();
    } catch (err) {
      this.connected = false;
      this.lastError = err.message;
    } finally {
      this.polling = false;
    }
  }

  /**
   * Handle one envelope from the Hub (poll or webhook).
   * Returns { code, body } so the webhook can answer with the right HTTP status.
   */
  async receive(env) {
    const errors = validateEnvelope(env);
    if (!errors.length && env.target_module !== 'waste') errors.push('target_module is not waste');
    let match = null;
    if (!errors.length) {
      match = matchContract(env);
      if (!match.ok) errors.push(match.error);
      else if (env.message_type === 'event' || env.message_type === 'task_request') {
        checkFields(env.payload, CONTRACTS[match.name].request, 'payload', errors);
      }
    }
    // Idempotency: one effect per message_id; same ID with different content = conflict.
    const seen = env?.message_id ? this.ctx.q.get('SELECT body, direction FROM messages WHERE message_id = ?', env.message_id) : null;
    if (seen) {
      if (seen.body === JSON.stringify(env)) return { code: 200, body: { message_id: env.message_id, received: true, duplicate: true } };
      return { code: 409, body: { error: { code: 'CONFLICT', message: 'message_id reused with different content', details: {}, message_id: env.message_id } } };
    }
    if (errors.length) {
      this.store(env, 'in', `rejected: ${errors.join('; ')}`);
      // An invalid task request still gets a rejected ack when we can address it.
      if (env?.message_type === 'task_request' && env.task_id && env.source_module && env.payload?.task_type && match?.ok) {
        const t = match.contract;
        await this.ctx.tasks.ack(env, t.to, false, 'INVALID_INPUT').catch(() => {});
      }
      const error = { code: 'INVALID_MESSAGE', message: errors.join('; '), details: { errors } };
      if (env?.message_id) error.message_id = env.message_id;
      return { code: 400, body: { error } };
    }
    this.store(env, 'in', 'received');
    try {
      const outcome = this.router ? await this.router(env, match) : null;
      this.setOutcome(env, typeof outcome === 'string' ? outcome : 'processed');
    } catch (err) {
      console.error('[adapter] handler error', err);
      this.setOutcome(env, `handler error: ${err.message}`);
    }
    return { code: 200, body: { message_id: env.message_id, received: true } };
  }

  // ---------- log ----------
  store(env, direction, outcome) {
    if (!env || !env.message_id) return;
    const name = env.message_type === 'event' ? env.event_type
      : env.message_type === 'agent_activity' ? 'agent_activity' : env.payload?.task_type;
    this.ctx.q.run(`INSERT OR IGNORE INTO messages (message_id, direction, message_type, name, relationship_id,
      source_module, target_module, status, task_id, correlation_id, scenario_id, body, outcome, created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    env.message_id, direction, env.message_type || null, name || null, env.relationship_id || null,
    env.source_module || null, env.target_module || null, env.status || null, env.task_id || null,
    env.correlation_id || null, env.scenario_id || null, JSON.stringify(env), outcome, isoNow());
  }

  setOutcome(env, outcome) {
    this.ctx.q.run('UPDATE messages SET outcome = ? WHERE message_id = ?', outcome, env.message_id);
  }

  info() {
    return {
      mode: this.mode,
      hub_url: this.mode === 'live' ? config.HUB_URL : 'in-process mock Hub',
      connected: this.connected,
      last_error: this.lastError,
      cursor: this.ctx.q.kvGet('hub_cursor', '0'),
    };
  }
}

module.exports = { HubAdapter };
