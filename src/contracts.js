// Waste Management slice of the v3.0 contract catalog (Shared Technical Reference §6, §7)
// and the Waste sector guide (07_Waste.pdf). Field names and types are copied exactly.

const WASTE_AGENTS = [
  { code: 'B1', agent_id: 'waste.bin-monitoring', display_name: 'Bin Monitoring', role: 'Ingest fill readings and suspected bin incidents.' },
  { code: 'B2', agent_id: 'waste.citizen-reports', display_name: 'Citizen Reports', role: 'Check synthetic reports and refer relevant issues.' },
  { code: 'B3', agent_id: 'waste.prediction', display_name: 'Prediction', role: 'Forecast fill and prioritize collection stops.' },
  { code: 'B4', agent_id: 'waste.route-planning', display_name: 'Route Planning', role: 'Request routes, preserve vehicle constraints, publish truck position.' },
  { code: 'B5', agent_id: 'waste.coordination', display_name: 'Coordination', role: 'Coordinate collection; send aggregate weights; own separate synthetic medical-waste and organic pickup service; request Energy mock intake.' },
];

// Partner agents we exchange messages with (exact wire IDs from the V8 reference).
const PARTNER_AGENTS = {
  T1: 'transportation.traffic-monitoring',
  T2: 'transportation.road-status',
  T5: 'transportation.transportation-coordination',
  C1: 'emergency.intake-assessment',
  C3: 'emergency.crisis-coordination',
  W5: 'water.citizen-support',
  E5: 'energy.energy-optimization',
  H5: 'healthcare.preparation-handover',
  ED1: 'education.city-data',
  A5: 'agriculture.harvest-distribution',
};

const B = Object.fromEntries(WASTE_AGENTS.map((a) => [a.code, a.agent_id]));

// Relationship register entries that involve Waste.
const RELATIONSHIPS = {
  R06: { partner: 'transportation', phase: 'PHASE 1', note: 'Route and traffic first; fleet summary in Phase 2.' },
  R12: { partner: 'healthcare', phase: 'PHASE 2 / NEW', note: 'Healthcare creates synthetic hospital-operations adapter; Waste owns dedicated mock service. No real waste handling.' },
  R17: { partner: 'energy', phase: 'PHASE 2 / NEW', note: 'Synthetic intake service only; real waste-to-energy plant not assumed.' },
  R21: { partner: 'water', phase: 'PHASE 2', note: 'Shared zone IDs and synthetic report.' },
  R24: { partner: 'education', phase: 'PHASE 1', note: 'Both partners implement and test before Phase 2.' },
  R26: { partner: 'emergency', phase: 'PHASE 2', note: 'Synthetic worker report, not automatic fire confirmation.' },
  R28: { partner: 'agriculture', phase: 'PHASE 2', note: 'Synthetic organic-only pickup, no processing claim.' },
};

/**
 * Contract catalog. `from`/`to` are agent wire IDs; for tasks, `from` is the requester.
 * request = event payload or task request fields; result = completed task_status fields.
 */
const CONTRACTS = {
  'transportation.route.plan': {
    kind: 'task', rid: 'R06', phase: 1, from: B.B4, to: PARTNER_AGENTS.T5,
    request: {
      required: { origin: 'Point', destination: 'Point', mode: 'str', purpose: 'str' },
      optional: { stops: 'Stop[]', avoid_segment_ids: 'str[]', vehicle_capacity_kg: 'num' },
    },
    result: {
      required: { route_id: 'str', geometry: 'LineString', eta_s: 'int', road_state_version: 'int', valid_until: 'time' },
      optional: { ordered_stop_ids: 'str[]' },
    },
  },
  'transportation.road.closed': {
    kind: 'event', rid: 'R06', phase: 1, from: PARTNER_AGENTS.T2, to: B.B4,
    request: {
      required: { segment_id: 'str', effective_from: 'time', road_state_version: 'int', approval_ref: 'str', effective_until: 'time' },
      optional: { geometry: 'LineString', evidence_ref: 'str' },
    },
  },
  'transportation.road.reopened': {
    kind: 'event', rid: 'R06', phase: 1, from: PARTNER_AGENTS.T2, to: B.B4,
    request: {
      required: { segment_id: 'str', effective_from: 'time', road_state_version: 'int', approval_ref: 'str' },
      optional: { geometry: 'LineString', evidence_ref: 'str' },
    },
  },
  'transportation.traffic.updated': {
    kind: 'event', rid: 'R06', phase: 1, from: PARTNER_AGENTS.T1, to: B.B4,
    request: {
      required: { segment_id: 'str', congestion_state: 'str', observed_at: 'time', valid_until: 'time', road_state_version: 'int' },
    },
  },
  'waste.fleet.summary': {
    kind: 'event', rid: 'R06', phase: 2, from: B.B4, to: PARTNER_AGENTS.T5,
    request: { required: { object_id: 'str', sequence: 'int', observed_at: 'time', status: 'str' }, optional: { route_id: 'str' } },
  },
  'waste.fleet.position': {
    kind: 'event', rid: null, phase: 1, from: B.B4, to: 'platform',
    request: { required: { object_id: 'str', sequence: 'int', observed_at: 'time', status: 'str' }, optional: { route_id: 'str' } },
  },
  'healthcare.medical_waste.ready': {
    kind: 'event', rid: 'R12', phase: 2, from: PARTNER_AGENTS.H5, to: B.B5,
    request: {
      required: { pickup_id: 'str', facility_id: 'str', waste_type: 'str', quantity_kg: 'num', containers_count: 'int', ready_at: 'time', approval_ref: 'str', source_ref: 'str' },
    },
  },
  'waste.medical_waste.collect': {
    kind: 'task', rid: 'R12', phase: 2, from: PARTNER_AGENTS.H5, to: B.B5,
    request: { required: { pickup_id: 'str', facility_id: 'str', approval_ref: 'str' } },
    result: { required: { pickup_id: 'str', collection_ref: 'str', collection_state: 'str', approved_at: 'time', source_ref: 'str' } },
  },
  'energy.residue.intake': {
    kind: 'task', rid: 'R17', phase: 2, from: B.B5, to: PARTNER_AGENTS.E5,
    request: { required: { load_id: 'str', material: 'str', weight_kg: 'num', destination_facility_id: 'str', approval_ref: 'str' } },
    result: { required: { load_id: 'str', accepted_weight_kg: 'num', intake_state: 'str', facility_id: 'str', source_ref: 'str' } },
  },
  'water.report.review': {
    kind: 'task', rid: 'R21', phase: 2, from: B.B2, to: PARTNER_AGENTS.W5,
    request: { required: { report_id: 'str', source_ref: 'str', category: 'str', observed_at: 'time', zone_id: 'str' } },
    result: { required: { report_id: 'str', report_state: 'str', reason_code: 'str' } },
  },
  'waste.collection.summary': {
    kind: 'event', rid: 'R24', phase: 1, from: B.B5, to: PARTNER_AGENTS.ED1,
    request: {
      required: { dataset_id: 'str', zone_id: 'str', material: 'str', weight_kg: 'num', window_start: 'time', window_end: 'time', source_ref: 'str', data_kind: 'str' },
    },
  },
  'emergency.report.review': {
    kind: 'task', rid: 'R26', phase: 2, from: B.B2, to: PARTNER_AGENTS.C1,
    request: { required: { report_id: 'str', source_ref: 'str', category: 'str', observed_at: 'time', reliability: 'num' } },
    result: { required: { report_id: 'str', incident_ref: 'str', report_state: 'str' } },
  },
  'emergency.incident.status': {
    kind: 'event', rid: 'R26', phase: 2, from: PARTNER_AGENTS.C3, to: B.B5,
    request: { required: { report_id: 'str', incident_state: 'str', collection_hold: 'bool', observed_at: 'time' } },
  },
  'waste.residue.pickup': {
    kind: 'task', rid: 'R28', phase: 2, from: PARTNER_AGENTS.A5, to: B.B5,
    request: { required: { pickup_id: 'str', material: 'str', weight_kg: 'num', pickup_point: 'Point', window_start: 'time', window_end: 'time' } },
    result: { required: { pickup_id: 'str', accepted_weight_kg: 'num', pickup_window_start: 'time', pickup_window_end: 'time' } },
  },
};

const moduleOf = (agentId) => (agentId === 'platform' ? 'platform' : String(agentId).split('.')[0]);

/**
 * Check that an incoming/outgoing envelope matches an enabled contract, R ID and direction.
 * Returns { ok, contract, error }.
 */
function matchContract(env) {
  const name = env.message_type === 'event' ? env.event_type : env.payload?.task_type;
  const c = CONTRACTS[name];
  if (!c) return { ok: false, error: `unknown contract ${name}` };
  if ((c.rid || undefined) !== (env.relationship_id || undefined)) return { ok: false, error: `${name} must use ${c.rid || 'no relationship_id'}` };
  const isEvent = env.message_type === 'event';
  if (isEvent !== (c.kind === 'event')) return { ok: false, error: `${name} is a ${c.kind}` };
  // requester -> provider for task_request and events; provider -> requester for ack/status
  const forward = env.message_type === 'event' || env.message_type === 'task_request';
  const [src, dst] = forward ? [c.from, c.to] : [c.to, c.from];
  if (env.source_module !== moduleOf(src) || env.target_module !== moduleOf(dst)) {
    return { ok: false, error: `${name} direction must be ${moduleOf(src)} -> ${moduleOf(dst)}` };
  }
  if (forward && env.source_agent_id !== src) return { ok: false, error: `${name} must come from ${src}` };
  return { ok: true, contract: c, name };
}

module.exports = { WASTE_AGENTS, PARTNER_AGENTS, B, RELATIONSHIPS, CONTRACTS, matchContract, moduleOf };
