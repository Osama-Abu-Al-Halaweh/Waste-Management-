// In-process stand-in for the Management Integration Hub (HUB_MODE=mock).
// It implements the same endpoints as the real Hub (Shared Technical Reference §3) so our adapter
// code path is identical in mock and live mode. Replace with HUB_MODE=live once Management
// publishes HUB_URL, keys and fixture IDs. Nothing here claims that a partner link has passed.
const { validateEnvelope, isoNow } = require('../envelope');
const { matchContract } = require('../contracts');
const { SimulatedPartners } = require('./mockPartners');

class MockHub {
  constructor(ctx) {
    this.ctx = ctx;
    this.registry = new Map();
    this.incidents = new Map(); // message_id -> record
    this.incidentSeq = 0;
    this.seen = new Map(); // message_id -> JSON
    this.inbox = []; // envelopes for waste, polled with a cursor
    this.platformLog = []; // activity + fleet position for the platform
    this.partners = new SimulatedPartners(this, ctx);
    this.down = false; // simulated Hub outage (Integration tab)
  }

  err(status, code, message, messageId) {
    const error = { code, message, details: {} };
    if (messageId) error.message_id = messageId;
    return { status, body: { error } };
  }

  handle(method, rawPath, body, moduleKey) {
    if (this.down) throw new Error('connect ECONNREFUSED (simulated Hub outage)');
    const [path, query = ''] = rawPath.split('?');
    if (method === 'GET' && path === '/health') return { status: 200, body: { status: 'ok', version: '3.0', time: isoNow() } };
    if (method === 'POST' && path === '/v1/agents') {
      if (!body?.agent_id || body.module_id !== moduleKey) return this.err(403, 'FORBIDDEN', 'agent must belong to the calling module');
      this.registry.set(body.agent_id, body);
      return { status: 200, body: { agent_id: body.agent_id, registered: true } };
    }
    if (method === 'POST' && path === '/v1/incidents') return this.createIncident(body);
    if (method === 'POST' && path === '/v1/events') return this.accept(body, moduleKey);
    if (method === 'GET' && path === '/v1/events') {
      const since = Number(new URLSearchParams(query).get('since') || 0);
      const items = this.inbox.slice(since);
      return { status: 200, body: { items, next_cursor: String(this.inbox.length) } };
    }
    return this.err(404, 'NOT_FOUND', `no route ${method} ${path}`);
  }

  createIncident(body) {
    const required = ['message_id', 'correlation_id', 'source_module', 'source_agent_id', 'scenario_id', 'timestamp', 'location', 'category', 'simulated'];
    const missing = required.filter((k) => body?.[k] === undefined);
    if (missing.length) return this.err(400, 'INVALID_MESSAGE', `missing ${missing.join(', ')}`);
    if (this.incidents.has(body.message_id)) return { status: 200, body: { incident_id: this.incidents.get(body.message_id).incident_id } };
    this.incidentSeq += 1;
    const d = isoNow().slice(0, 10).replace(/-/g, '');
    const incidentId = `INC-${d}-${String(this.incidentSeq).padStart(4, '0')}`;
    this.incidents.set(body.message_id, { ...body, incident_id: incidentId });
    return { status: 201, body: { incident_id: incidentId } };
  }

  accept(env, moduleKey) {
    const errors = validateEnvelope(env);
    if (errors.length) return this.err(400, 'INVALID_MESSAGE', errors.join('; '), env?.message_id);
    if (env.source_module !== moduleKey) return this.err(403, 'FORBIDDEN', 'source_module does not match API key', env.message_id);
    const json = JSON.stringify(env);
    if (this.seen.has(env.message_id)) {
      if (this.seen.get(env.message_id) === json) return { status: 202, body: { message_id: env.message_id, accepted: true } };
      return this.err(409, 'CONFLICT', 'message_id reused with different content', env.message_id);
    }
    if (env.message_type !== 'agent_activity') {
      const m = matchContract(env);
      if (!m.ok) return this.err(403, 'UNAUTHORIZED_PAIR', m.error, env.message_id);
    }
    this.seen.set(env.message_id, json);

    if (env.target_module === 'platform') {
      this.platformLog.push(env);
      if (this.platformLog.length > 500) this.platformLog.shift();
    } else if (env.target_module === moduleKey) {
      this.inbox.push(env);
    } else {
      // Deliver to the simulated partner after the HTTP call returns (202 = stored only).
      setTimeout(() => this.partners.handle(env), 250);
    }
    return { status: 202, body: { message_id: env.message_id, accepted: true } };
  }

  // Used by simulated partners to send something to Waste.
  deliverFromPartner(env) {
    const errors = validateEnvelope(env);
    if (errors.length) {
      console.warn('[mock hub] partner message invalid:', errors);
      return false;
    }
    this.seen.set(env.message_id, JSON.stringify(env));
    this.inbox.push(env);
    return true;
  }
}

module.exports = { MockHub };
