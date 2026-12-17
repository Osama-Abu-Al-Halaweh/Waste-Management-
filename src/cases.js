// Case runner: replays one SCN-waste-market case from a JSON file OR from the manual form.
// Both sources go through runCase() below, so equivalent inputs run the same workflow
// (B1 -> B2 -> B3 -> B4 -> T5 -> B4 -> B5) and produce the same decision.
//
// Rules from the Task 1 review:
// - fixed simulation time (simulation_time, shared test clock) so timing never changes the outcome
// - every run starts from the same clean state, so cases can run in any order after a reset
// - a malformed or invalid file is rejected BEFORE anything changes, with a clear error
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const config = require('./config');
const { clock } = require('./clock');
const { uuid, isoNow, isoTime, isTime } = require('./envelope');
const { readFixture, binStatus } = require('./db');
const { waitFor } = require('./scenarios');

const CASE_FORMAT = 'waste.case.v1';
const SUPPORTED_SCENARIOS = ['SCN-waste-market'];
const T5_MODES = ['route', 'duplicate_stop', 'unavailable'];
const CASES_DIR = path.join(config.ROOT, 'cases');
const CITY = readFixture('city.json');

class CaseError extends Error {
  constructor(status, code, message, details = {}) {
    super(message);
    Object.assign(this, { status, code, details });
  }
}

/** Parse the text of a case file. Malformed JSON -> 400 INVALID_JSON with line and column. */
function parseCaseText(text) {
  if (typeof text !== 'string' || !text.trim()) throw new CaseError(400, 'INVALID_JSON', 'The file is empty.');
  try {
    return JSON.parse(text);
  } catch (err) {
    const m = /position (\d+)/.exec(err.message);
    let where = '';
    if (m) {
      const pos = Number(m[1]);
      const before = text.slice(0, pos).split('\n');
      where = ` at line ${before.length}, column ${before[before.length - 1].length + 1}`;
    }
    const clean = err.message.replace(/\s*\(line \d+ column \d+\)/, '').replace(/ in JSON at position \d+/, '');
    throw new CaseError(400, 'INVALID_JSON', `The file is not valid JSON${where}: ${clean}. Nothing was changed; the previous result is kept.`);
  }
}

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Check the case structure. Returns a list of readable errors (empty = valid). */
function validateCase(c, q) {
  const e = [];
  if (!c || typeof c !== 'object' || Array.isArray(c)) return ['The case must be a JSON object.'];
  if (c.case_format !== CASE_FORMAT) e.push(`case_format must be "${CASE_FORMAT}".`);
  if (typeof c.case_id !== 'string' || !c.case_id) e.push('case_id is required.');
  if (!SUPPORTED_SCENARIOS.includes(c.scenario_id)) e.push(`scenario_id must be one of: ${SUPPORTED_SCENARIOS.join(', ')}.`);
  if (!isTime(c.simulation_time)) e.push('simulation_time must be ISO 8601 with an offset, e.g. 2026-12-05T10:42:00+02:00.');
  const i = c.inputs;
  if (!i || typeof i !== 'object') { e.push('inputs is required.'); return e; }

  const t = i.truck;
  if (!t || typeof t !== 'object') e.push('inputs.truck is required.');
  else {
    if (!q.get('SELECT 1 FROM trucks WHERE truck_id = ?', t.truck_id || '')) e.push(`inputs.truck.truck_id "${t.truck_id}" is not a known truck.`);
    if (!isNum(t.capacity_kg) || t.capacity_kg <= 0) e.push('inputs.truck.capacity_kg must be a number > 0.');
    if (t.load_kg !== undefined && (!isNum(t.load_kg) || t.load_kg < 0)) e.push('inputs.truck.load_kg must be a number >= 0.');
    if (isNum(t.capacity_kg) && isNum(t.load_kg) && t.load_kg > t.capacity_kg) e.push('inputs.truck.load_kg cannot be more than capacity_kg.');
  }

  if (!Array.isArray(i.bin_readings) || !i.bin_readings.length) e.push('inputs.bin_readings must be a non-empty list.');
  else {
    const seen = new Set();
    i.bin_readings.forEach((r, k) => {
      const where = `inputs.bin_readings[${k}]`;
      if (!r || typeof r !== 'object') { e.push(`${where} must be an object.`); return; }
      if (!q.get('SELECT 1 FROM bins WHERE bin_id = ?', r.bin_id || '')) e.push(`${where}.bin_id "${r.bin_id}" is not a known container.`);
      if (seen.has(r.bin_id)) e.push(`${where}.bin_id "${r.bin_id}" appears twice.`);
      seen.add(r.bin_id);
      if (!isNum(r.fill_pct) || r.fill_pct < 0 || r.fill_pct > 100) e.push(`${where}.fill_pct must be a number from 0 to 100.`);
      if (r.rate_pct_per_h !== undefined && (!isNum(r.rate_pct_per_h) || r.rate_pct_per_h < 0)) e.push(`${where}.rate_pct_per_h must be a number >= 0.`);
    });
  }

  if (i.road_closures !== undefined) {
    if (!Array.isArray(i.road_closures)) e.push('inputs.road_closures must be a list of segment IDs.');
    else for (const s of i.road_closures) if (!q.get('SELECT 1 FROM road_state WHERE segment_id = ?', String(s))) e.push(`inputs.road_closures: unknown segment "${s}".`);
  }

  if (i.resident_report !== undefined && i.resident_report !== null) {
    const r = i.resident_report;
    if (typeof r.description !== 'string' || !r.description.trim()) e.push('inputs.resident_report.description is required when a report is given.');
    if (!isNum(r.lat) || !isNum(r.lon)) e.push('inputs.resident_report.lat and lon must be numbers.');
  }

  if (i.horizon_h !== undefined && (!isNum(i.horizon_h) || i.horizon_h <= 0)) e.push('inputs.horizon_h must be a number > 0.');
  if (i.holiday_mode !== undefined && typeof i.holiday_mode !== 'boolean') e.push('inputs.holiday_mode must be true or false.');

  const tr = i.transportation_response;
  if (tr !== undefined) {
    if (!tr || !T5_MODES.includes(tr.mode)) e.push(`inputs.transportation_response.mode must be one of: ${T5_MODES.join(', ')}.`);
    if (tr && tr.mode === 'duplicate_stop' && tr.duplicate_stop_id !== undefined
      && !(i.bin_readings || []).some((r) => r && r.bin_id === tr.duplicate_stop_id)) {
      e.push('inputs.transportation_response.duplicate_stop_id must be one of the containers in bin_readings.');
    }
  }
  return e;
}

/** Canonical form of the inputs (defaults filled in, sorted) - used to compare JSON and manual runs. */
function normalizeInputs(i) {
  return {
    truck: { truck_id: i.truck.truck_id, capacity_kg: i.truck.capacity_kg, load_kg: i.truck.load_kg || 0 },
    bin_readings: [...i.bin_readings]
      .map((r) => ({ bin_id: r.bin_id, fill_pct: r.fill_pct, rate_pct_per_h: r.rate_pct_per_h ?? 2 }))
      .sort((a, b) => a.bin_id.localeCompare(b.bin_id)),
    road_closures: [...(i.road_closures || [])].map(String).sort(),
    resident_report: i.resident_report
      ? { description: i.resident_report.description.trim(), lat: i.resident_report.lat, lon: i.resident_report.lon }
      : null,
    horizon_h: i.horizon_h ?? 4,
    holiday_mode: !!i.holiday_mode,
    transportation_response: {
      mode: i.transportation_response?.mode || 'route',
      ...(i.transportation_response?.mode === 'duplicate_stop' && i.transportation_response.duplicate_stop_id
        ? { duplicate_stop_id: i.transportation_response.duplicate_stop_id } : {}),
    },
  };
}

const sorted = (a) => [...(a || [])].sort();

/** What must be identical for "the same decision". */
function decisionSignature(o) {
  return {
    decision: o.decision,
    reason_code: o.reason_code || null,
    repeated_stop_ids: sorted(o.repeated_stop_ids),
    requested_stop_ids: sorted(o.requested_stop_ids),
    dropped_stop_ids: sorted((o.dropped_stops || []).map((d) => d.bin_id)),
    final_decision: o.final_decision,
  };
}

function compareExpected(expected, outcome) {
  if (!expected) return null;
  const checks = [];
  const add = (field, exp, act) => {
    const same = JSON.stringify(Array.isArray(exp) ? sorted(exp) : exp) === JSON.stringify(Array.isArray(act) ? sorted(act) : act);
    checks.push({ field, expected: exp, actual: act, pass: same });
  };
  for (const f of ['decision', 'reason_code', 'final_decision']) if (f in expected) add(f, expected[f], outcome[f] ?? null);
  for (const f of ['repeated_stop_ids', 'requested_stop_ids']) if (f in expected) add(f, expected[f], outcome[f] || []);
  if ('dropped_stop_ids' in expected) add('dropped_stop_ids', expected.dropped_stop_ids, (outcome.dropped_stops || []).map((d) => d.bin_id));
  if ('avoid_segment_ids' in expected) add('avoid_segment_ids', expected.avoid_segment_ids, outcome.avoid_segment_ids || []);
  return { pass: checks.every((c) => c.pass), checks };
}

class CaseRunner {
  constructor(ctx) {
    this.ctx = ctx;
    this.running = false;
  }

  /** Case files shipped in /cases */
  list() {
    if (!fs.existsSync(CASES_DIR)) return [];
    const order = ['scenario_success.json', 'scenario_duplicate_stop.json', 'scenario_unavailable.json'];
    const rank = (f) => (order.includes(f) ? order.indexOf(f) : 99);
    return fs.readdirSync(CASES_DIR).filter((f) => f.endsWith('.json')).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((file) => {
      try {
        const c = JSON.parse(fs.readFileSync(path.join(CASES_DIR, file), 'utf8'));
        return { file, case_id: c.case_id, title: c.title, scenario_id: c.scenario_id, expected: c.expected || null };
      } catch { return { file, error: 'not valid JSON' }; }
    });
  }

  readBundled(file) {
    if (!/^[\w.-]+\.json$/.test(file)) throw new CaseError(400, 'INVALID_INPUT', 'bad file name');
    const p = path.join(CASES_DIR, file);
    if (!fs.existsSync(p)) throw new CaseError(404, 'NOT_FOUND', `no case file ${file}`);
    return fs.readFileSync(p, 'utf8');
  }

  /** Run from the text of a JSON file (upload, bundled file or CLI). */
  async runText(text, { file_name } = {}) {
    const c = parseCaseText(text);
    return this.run(c, { source: 'json', file_name });
  }

  /** Same function for JSON playback and manual entry. */
  async run(c, { source = 'json', file_name = null } = {}) {
    const errors = validateCase(c, this.ctx.q);
    if (errors.length) throw new CaseError(400, 'INVALID_CASE', `The case has ${errors.length} problem(s). Nothing was changed; the previous result is kept.`, { errors });
    if (this.running) throw new CaseError(409, 'CONFLICT', 'Another case is running. Wait for it to finish.');
    this.running = true;
    const { ctx } = this;
    const A = ctx.agents;
    const mock = ctx.adapter.mode === 'mock';
    const inputs = normalizeInputs(c.inputs);
    const run_id = uuid();
    const correlation_id = uuid();
    const ex = { correlation_id, scenario_id: c.scenario_id };
    const notes = [];
    const started_real = new Date().toISOString();
    try {
      // 1) fixed simulation time + the same clean starting state for every run
      clock.set(c.simulation_time);
      this.prepareState(inputs);
      const firstActivity = ctx.q.get('SELECT COALESCE(MAX(id),0) AS id FROM activity').id;

      // 2) road state comes from Transportation T2 (simulated in mock mode)
      if (mock) await this.syncRoads(inputs.road_closures, ex);
      else notes.push('Live Hub: road closures come from the real Transportation T2; inputs.road_closures is not injected.');

      // 3) B1: crew round readings
      for (const r of inputs.bin_readings) await A.B1.ingestReading({ bin_id: r.bin_id, fill_pct: r.fill_pct, source: 'case', ...ex });
      // 4) B2: resident report (optional)
      let report = null;
      if (inputs.resident_report) report = await A.B2.submitReport({ ...inputs.resident_report, source: 'resident' }, ex);
      // 5) B3: forecast and prioritize the zones of the given containers
      A.B3.holidayMode = inputs.holiday_mode;
      const zones = [...new Set(inputs.bin_readings.map((r) => ctx.q.get('SELECT zone_id FROM bins WHERE bin_id = ?', r.bin_id).zone_id))];
      const stops = A.B3.prioritize({ zone_id: zones.length === 1 ? zones[0] : undefined, horizon_h: inputs.horizon_h, extra: ex });
      // 6) how the simulated T5 answers (mock only)
      if (mock) ctx.adapter.hub.partners.routeBehavior.set(correlation_id, { ...inputs.transportation_response });
      else if (inputs.transportation_response.mode !== 'route') notes.push('Live Hub: transportation_response is ignored; the real T5 answers.');
      // 7) B4: load check + route request to T5; 8) wait for B4's decision (and the retry, if any)
      await A.B4.planCollection({ stops, truck_id: inputs.truck.truck_id, extra: ex });
      const decisions = await waitFor(() => {
        const d = A.B4.decisionsFor(correlation_id);
        if (!d.length) return null;
        const last = d[d.length - 1];
        return last.decision === 'ROUTE_REJECTED' && !last.retry ? null : d;
      }, mock ? 20000 : 60000) || A.B4.decisionsFor(correlation_id);

      const outcome = this.buildOutcome(decisions, stops);
      const agents = this.agentTrace(firstActivity, correlation_id);
      const messages = ctx.q.all(`SELECT * FROM messages WHERE correlation_id = ? AND (name IS NULL OR name != 'waste.fleet.position') ORDER BY rowid`, correlation_id)
        .map((m) => ({ direction: m.direction, message_type: m.message_type, name: m.name, relationship_id: m.relationship_id, partner: m.direction === 'out' ? m.target_module : m.source_module, status: m.status, outcome: m.outcome, at: m.created_at, body: JSON.parse(m.body) }));
      const result = {
        run_id,
        source,
        file_name,
        case_id: c.case_id,
        title: c.title || null,
        scenario_id: c.scenario_id,
        relationship_id: 'R06',
        hub_mode: ctx.adapter.mode,
        version: ctx.version,
        simulation_time: c.simulation_time,
        started_at: started_real,
        finished_at: new Date().toISOString(),
        correlation_id,
        inputs,
        prioritized_stops: stops.map((s) => ({ bin_id: s.bin_id, fill_pct: s.fill_pct, hours_to_full: s.hours_to_full, priority: s.priority })),
        resident_report: report ? { report_id: report.report_id, category: report.category, bin_id: report.bin_id, report_state: report.report_state, merged_into: report.merged_into || null } : null,
        agents,
        partner_messages: messages,
        outcome,
        signature: decisionSignature(outcome),
        expected: c.expected || null,
        comparison: compareExpected(c.expected, outcome),
        notes,
      };
      ctx.q.run('INSERT INTO case_runs (run_id, case_id, source, file_name, created_at, result) VALUES (?,?,?,?,?,?)',
        run_id, c.case_id, source, file_name, isoNow(), JSON.stringify(result));
      ctx.q.kvSet(`case_last:${source}`, run_id);
      ctx.q.kvSet('case_last:any', run_id);
      ctx.q.kvSet(`case_same_inputs:${source}:${inputsKey(result)}`, run_id);
      result.equivalence = this.equivalence(result);
      return result;
    } finally {
      this.running = false;
    }
  }

  /** Same starting state for every case: depot, baseline containers, history at a fixed rate, no holds. */
  prepareState(inputs) {
    const { ctx } = this;
    ctx.scenarios.resetFleet();
    ctx.q.run('UPDATE trucks SET capacity_kg = ?, load_kg = ?, sequence = 0 WHERE truck_id = ?',
      inputs.truck.capacity_kg, inputs.truck.load_kg, inputs.truck.truck_id);
    const now = clock.now();
    const given = new Map(inputs.bin_readings.map((r) => [r.bin_id, r]));
    ctx.q.run('DELETE FROM bin_readings');
    for (const b of CITY.bins) {
      const g = given.get(b.bin_id);
      const fill = g ? g.fill_pct : b.fill_pct; // containers not in the case keep their fixture level
      const rate = g ? g.rate_pct_per_h : 2;
      // history before the case reading: 6 crew readings, 2 h apart, at the given rate
      for (let k = 6; k >= 1; k -= 1) {
        const f = Math.max(0, Math.min(100, Math.round((fill - rate * (k * 2 + 0.25)) * 10) / 10));
        ctx.q.run('INSERT INTO bin_readings (bin_id, fill_pct, smoke, observed_at, source) VALUES (?,?,0,?,?)',
          b.bin_id, f, isoTime(new Date(now - (k * 2 + 0.25) * 3600_000)), 'case_history');
      }
      const base = g ? Math.max(0, Math.min(100, Math.round((fill - rate * 0.25) * 10) / 10)) : fill;
      ctx.q.run('INSERT INTO bin_readings (bin_id, fill_pct, smoke, observed_at, source) VALUES (?,?,0,?,?)',
        b.bin_id, base, isoTime(new Date(now - 0.25 * 3600_000)), 'case_history');
      ctx.q.run('UPDATE bins SET fill_pct = ?, status = ?, collection_hold = 0, hold_reason = NULL, last_checked_at = ?, updated_at = ? WHERE bin_id = ?',
        base, binStatus(base), isoTime(new Date(now - 0.25 * 3600_000)), isoNow(), b.bin_id);
    }
    ctx.q.run("UPDATE reports SET report_state = 'resolved' WHERE report_state IN ('received','verified')");
    ctx.q.run("DELETE FROM kv WHERE key = 'pending_collection'");
  }

  /** Make the road state match the case through T2 events (each one raises road_state_version). */
  async syncRoads(closures, ex) {
    const { ctx } = this;
    const partners = ctx.adapter.hub.partners;
    for (const s of ctx.q.all('SELECT segment_id, state FROM road_state ORDER BY segment_id')) {
      const want = closures.includes(s.segment_id) ? 'closed' : 'open';
      if (want === 'open' && s.state === 'open') continue;
      const before = ctx.agents.B4.roadVersion();
      if (want === 'closed') partners.roadClosed(s.segment_id, ex);
      else partners.roadReopened(s.segment_id, ex);
      const ok = await waitFor(() => ctx.agents.B4.roadVersion() > before
        && ctx.q.get('SELECT state FROM road_state WHERE segment_id = ?', s.segment_id).state === want, 8000, 100);
      if (!ok) throw new CaseError(503, 'SERVICE_UNAVAILABLE', `road state for ${s.segment_id} was not received from T2`);
    }
  }

  buildOutcome(decisions, stops) {
    if (!decisions.length) {
      return {
        decision: 'WAITING', reason_code: 'TIMEOUT', final_decision: 'WAITING',
        reason: 'No answer from Transportation yet. The task stays open; B4 does not dispatch without a valid route.',
        requested_stop_ids: stops.map((s) => s.bin_id), repeated_stop_ids: [], dropped_stops: [], attempts: [],
        next_action: 'Wait for T5 or check the Hub connection (Integration tab).',
      };
    }
    const first = decisions[0];
    const last = decisions[decisions.length - 1];
    return {
      decision: first.decision,
      reason_code: first.reason_code,
      reason: first.reason,
      route_id: first.route_id || null,
      requested_stop_ids: first.requested_stop_ids,
      ordered_stop_ids: first.ordered_stop_ids || [],
      repeated_stop_ids: (first.repeated_stops || []).map((d) => d.stop_id),
      repeated_stops: first.repeated_stops || [],
      dropped_stops: first.dropped_stops || [],
      load_kg: first.load_kg,
      capacity_kg: first.capacity_kg,
      avoid_segment_ids: first.avoid_segment_ids || [],
      next_action: first.next_action,
      final_decision: last.decision,
      final_route_id: last.route_id || null,
      final_ordered_stop_ids: last.ordered_stop_ids || [],
      attempts: decisions,
    };
  }

  /** Which of the five agents took part, and what each one did, in order. */
  agentTrace(afterId, correlationId) {
    const rows = this.ctx.q.all('SELECT * FROM activity WHERE id > ? AND correlation_id = ? ORDER BY id', afterId, correlationId);
    return this.ctx.agents && Object.values(this.ctx.agents).map((a) => {
      const acts = rows.filter((r) => r.agent_id === a.id);
      return {
        code: a.code, agent_id: a.id, display_name: a.display_name, participated: acts.length > 0,
        actions: acts.map((r) => ({ at: r.created_at, status: r.status, action: r.action, summary: r.summary, counterpart_agent_id: r.counterpart_agent_id })),
      };
    });
  }

  getRun(runId) {
    const row = this.ctx.q.get('SELECT result FROM case_runs WHERE run_id = ?', runId);
    if (!row) throw new CaseError(404, 'NOT_FOUND', `no run ${runId}`);
    return JSON.parse(row.result);
  }

  lastRuns() {
    const out = {};
    for (const s of ['json', 'manual']) {
      const id = this.ctx.q.kvGet(`case_last:${s}`);
      if (id) { try { out[s] = this.getRun(id); } catch { /* reset */ } }
    }
    const lastId = this.ctx.q.kvGet('case_last:any');
    let last = null;
    if (lastId) { try { last = this.getRun(lastId); } catch { /* reset */ } }
    out.equivalence = last ? this.equivalence(last) : null;
    return out;
  }

  /**
   * Compare a run with the latest run of the other method (JSON or manual) that used the same inputs and
   * simulation time. Returns null when the other method has not run these inputs yet, so runs of different
   * cases are never reported as "different".
   */
  equivalence(run) {
    if (!run) return null;
    const other = run.source === 'manual' ? 'json' : 'manual';
    const otherId = this.ctx.q.kvGet(`case_same_inputs:${other}:${inputsKey(run)}`);
    if (!otherId) return null;
    let o;
    try { o = this.getRun(otherId); } catch { return null; }
    const [j, m] = run.source === 'manual' ? [o, run] : [run, o];
    const sameInputs = inputsKey(j) === inputsKey(m);
    const sameDecision = JSON.stringify(j.signature) === JSON.stringify(m.signature);
    return { json_run_id: j.run_id, manual_run_id: m.run_id, json_case_id: j.case_id, same_inputs: sameInputs, same_decision: sameDecision };
  }
}

/** Key of the inputs a run used (inputs + simulation time), to find the same inputs run by the other method. */
function inputsKey(run) {
  return crypto.createHash('sha256').update(JSON.stringify({ ...run.inputs, sim: run.simulation_time })).digest('hex').slice(0, 24);
}

module.exports = { CaseRunner, CaseError, parseCaseText, validateCase, normalizeInputs, decisionSignature, CASE_FORMAT };
