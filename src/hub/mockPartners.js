// Simulated partner agents used ONLY in HUB_MODE=mock.
// They answer with the exact v3.0 contracts so our side can be built and tested before the real
// partner teams are online. Real partner tests must still be run with the actual teams.
const { buildEnvelope, isoNow, isoIn } = require('../envelope');
const { PARTNER_AGENTS: P } = require('../contracts');
const { haversineM } = require('../geo');

const later = (ms) => new Promise((r) => setTimeout(r, ms));
const MODULE = (agentId) => agentId.split('.')[0];

class SimulatedPartners {
  constructor(hub, ctx) {
    this.hub = hub;
    this.ctx = ctx;
    // T2 owns a monotonic road_state_version. The mock continues from the last version this module
    // has seen, so a restart never produces an "older" version that B4 would correctly ignore.
    this.roadVersion = Number(ctx.q.kvGet('road_state_version', '1')) || 1;
    this.closed = new Set();
    this.energyIntakeUsedKg = 0;
    this.received = []; // what partners consumed (shown in the UI log)
    // Faults let scenarios test negative paths.
    this.faults = { waterReject: false, routeFail: false };
    // correlation_id -> { mode: 'route' | 'duplicate_stop' | 'unavailable', duplicate_stop_id }
    this.routeBehavior = new Map();
  }

  env(agentId, opts) {
    return buildEnvelope({ ...opts, source_module: MODULE(agentId), source_agent_id: agentId });
  }

  send(agentId, opts) { return this.hub.deliverFromPartner(this.env(agentId, opts)); }

  reply(req, agentId, type, status, payload) {
    return this.send(agentId, {
      message_type: type, target_module: 'waste', relationship_id: req.relationship_id, task_id: req.task_id,
      correlation_id: req.correlation_id, incident_id: req.incident_id, scenario_id: req.scenario_id,
      priority: req.priority, status, payload: { task_type: req.payload.task_type, ...payload },
    });
  }

  async handle(env) {
    this.received.push({ at: isoNow(), to: env.target_module, name: env.event_type || env.payload?.task_type, type: env.message_type, status: env.status });
    if (this.received.length > 200) this.received.shift();
    const name = env.message_type === 'event' ? env.event_type : env.payload?.task_type;
    if (env.message_type !== 'task_request') return; // events/acks are simply consumed by partners
    if (name === 'transportation.route.plan') return this.routePlan(env);
    if (name === 'emergency.report.review') return this.emergencyReview(env);
    if (name === 'water.report.review') return this.waterReview(env);
    if (name === 'energy.residue.intake') return this.energyIntake(env);
  }

  // T5: validated multi-stop route. Each requested stop once; closed segments avoided.
  async routePlan(req) {
    const p = req.payload;
    await later(300);
    const behavior = this.routeBehavior.get(req.correlation_id) || { mode: 'route' };
    if (behavior.mode === 'unavailable') {
      this.reply(req, P.T5, 'task_ack', 'rejected', { reason_code: 'SERVICE_UNAVAILABLE' });
      return;
    }
    if (this.faults.routeFail || !Array.isArray(p.stops)) {
      this.reply(req, P.T5, 'task_ack', 'rejected', { reason_code: 'NO_ROUTE' });
      return;
    }
    this.reply(req, P.T5, 'task_ack', 'accepted', {});
    await later(700);
    // nearest-neighbour order from the origin (a stand-in for OSRM + T4 validation)
    const left = [...p.stops];
    const ordered = [];
    let cur = p.origin;
    while (left.length) {
      left.sort((a, b) => haversineM(cur, a) - haversineM(cur, b));
      const nxt = left.shift();
      ordered.push(nxt);
      cur = nxt;
    }
    const pts = [p.origin, ...ordered, p.destination];
    let dist = 0;
    for (let i = 1; i < pts.length; i += 1) dist += haversineM(pts[i - 1], pts[i]);
    const ids = ordered.map((s) => s.stop_id);
    if (behavior.mode === 'duplicate_stop' && !behavior.used && ids.length) {
      // deliberately wrong answer (first attempt only) to test B4 validation
      const dup = ids.includes(behavior.duplicate_stop_id) ? behavior.duplicate_stop_id : ids[0];
      ids.push(dup);
      const i = ordered.findIndex((s) => s.stop_id === dup);
      pts.splice(pts.length - 1, 0, ordered[i]);
      behavior.used = true;
    }
    this.reply(req, P.T5, 'task_status', 'completed', {
      route_id: `ROUTE-${req.task_id.slice(0, 8).toUpperCase()}`,
      geometry: { type: 'LineString', coordinates: pts.map((s) => [s.lon, s.lat]) },
      eta_s: Math.max(60, Math.round(dist / 5)), // ~18 km/h in the old city
      road_state_version: this.roadVersion,
      valid_until: isoIn(15 * 60_000),
      ordered_stop_ids: ids,
    });
  }

  // C1 reviews a suspected smoke report; C3 then publishes the incident / collection-hold state.
  async emergencyReview(req) {
    await later(300);
    this.reply(req, P.C1, 'task_ack', 'accepted', {});
    await later(600);
    this.reply(req, P.C1, 'task_status', 'completed', {
      report_id: req.payload.report_id,
      incident_ref: req.incident_id || 'INC-PENDING',
      report_state: 'verified',
    });
    await later(500);
    this.incidentStatus(req, 'responding', true);
  }

  incidentStatus(req, state, hold) {
    return this.send(P.C3, {
      message_type: 'event', event_type: 'emergency.incident.status', target_module: 'waste', relationship_id: 'R26',
      correlation_id: req.correlation_id, incident_id: req.incident_id, scenario_id: req.scenario_id,
      payload: { report_id: req.payload.report_id, incident_state: state, collection_hold: hold, observed_at: isoNow() },
    });
  }

  // W5 verifies or rejects a drain/water report without inferring contamination.
  async waterReview(req) {
    await later(300);
    this.reply(req, P.W5, 'task_ack', 'accepted', {});
    await later(600);
    const reject = this.faults.waterReject;
    this.faults.waterReject = false;
    this.reply(req, P.W5, 'task_status', 'completed', {
      report_id: req.payload.report_id,
      report_state: reject ? 'rejected' : 'verified',
      reason_code: reject ? 'INVALID_INPUT' : 'OK',
    });
  }

  // E5 mock intake (FIX-INTAKE-01): organic only, 50 kg capacity, approval required.
  async energyIntake(req) {
    const p = req.payload;
    await later(300);
    let reason = null;
    if (p.material !== 'organic') reason = 'INVALID_INPUT';
    else if (!p.approval_ref) reason = 'APPROVAL_REQUIRED';
    else if (this.energyIntakeUsedKg + p.weight_kg > 50) reason = 'INSUFFICIENT_CAPACITY';
    if (reason) {
      this.reply(req, P.E5, 'task_ack', 'rejected', { reason_code: reason });
      return;
    }
    this.reply(req, P.E5, 'task_ack', 'accepted', {});
    await later(600);
    this.energyIntakeUsedKg += p.weight_kg;
    this.reply(req, P.E5, 'task_status', 'completed', {
      load_id: p.load_id, accepted_weight_kg: p.weight_kg, intake_state: 'simulated_accepted',
      facility_id: p.destination_facility_id, source_ref: 'FIX-INTAKE-01',
    });
  }

  // ---------- partner-initiated messages (used by scenarios and the UI) ----------
  roadClosed(segmentId, { scenario_id, correlation_id, hours = 2 } = {}) {
    this.roadVersion += 1;
    this.closed.add(segmentId);
    return this.send(P.T2, {
      message_type: 'event', event_type: 'transportation.road.closed', target_module: 'waste', relationship_id: 'R06',
      scenario_id, correlation_id,
      payload: { segment_id: segmentId, effective_from: isoNow(), road_state_version: this.roadVersion, approval_ref: `APR-T2-${this.roadVersion}`, effective_until: isoIn(hours * 3600_000) },
    });
  }

  roadReopened(segmentId, { scenario_id, correlation_id } = {}) {
    this.roadVersion += 1;
    this.closed.delete(segmentId);
    return this.send(P.T2, {
      message_type: 'event', event_type: 'transportation.road.reopened', target_module: 'waste', relationship_id: 'R06',
      scenario_id, correlation_id,
      payload: { segment_id: segmentId, effective_from: isoNow(), road_state_version: this.roadVersion, approval_ref: `APR-T2-${this.roadVersion}` },
    });
  }

  trafficUpdated(segmentId, congestion, { scenario_id, correlation_id } = {}) {
    return this.send(P.T1, {
      message_type: 'event', event_type: 'transportation.traffic.updated', target_module: 'waste', relationship_id: 'R06',
      scenario_id, correlation_id,
      payload: { segment_id: segmentId, congestion_state: congestion, observed_at: isoNow(), valid_until: isoIn(15 * 60_000), road_state_version: this.roadVersion },
    });
  }

  medicalWasteReady(fix, { scenario_id, correlation_id, quantity_kg } = {}) {
    return this.send(P.H5, {
      message_type: 'event', event_type: 'healthcare.medical_waste.ready', target_module: 'waste', relationship_id: 'R12',
      scenario_id, correlation_id,
      payload: {
        pickup_id: fix.pickup_id, facility_id: fix.facility_id, waste_type: fix.waste_type,
        quantity_kg: quantity_kg ?? fix.quantity_kg, containers_count: fix.containers_count, ready_at: isoNow(),
        approval_ref: 'APR-H5-DEMO-01', source_ref: 'FIX-MEDWASTE-01',
      },
    });
  }

  medicalWasteCollect(fix, { scenario_id, correlation_id, task_id, approval_ref = 'APR-H5-DEMO-01' }) {
    return this.send(P.H5, {
      message_type: 'task_request', target_module: 'waste', relationship_id: 'R12', task_id,
      scenario_id, correlation_id, priority: 'P2',
      payload: { task_type: 'waste.medical_waste.collect', pickup_id: fix.pickup_id, facility_id: fix.facility_id, approval_ref },
    });
  }

  residuePickup({ pickup_id, material, weight_kg, task_id, scenario_id, correlation_id }) {
    return this.send(P.A5, {
      message_type: 'task_request', target_module: 'waste', relationship_id: 'R28', task_id, scenario_id, correlation_id,
      payload: {
        task_type: 'waste.residue.pickup', pickup_id, material, weight_kg,
        pickup_point: { lat: 31.5205, lon: 35.1102 }, window_start: isoIn(60 * 60_000), window_end: isoIn(3 * 3600_000),
      },
    });
  }
}

module.exports = { SimulatedPartners };
