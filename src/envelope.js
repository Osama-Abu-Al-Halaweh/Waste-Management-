// Common message contract v3.0 (Shared Technical Reference §2, §4, §5).
// Builds outgoing envelopes and validates incoming ones.
const crypto = require('node:crypto');
const config = require('./config');
const { clock } = require('./clock');

const MODULE_IDS = ['transportation', 'emergency', 'healthcare', 'water', 'energy', 'waste', 'agriculture', 'education', 'platform'];
const MESSAGE_TYPES = ['event', 'task_request', 'task_ack', 'task_status', 'agent_activity'];
const ACK_STATUS = ['accepted', 'rejected'];
const TASK_STATUS = ['in_progress', 'waiting', 'completed', 'failed', 'cancelled'];
const ACTIVITY_STATUS = ['idle', 'active', 'processing', 'waiting', 'sending', 'completed', 'error', 'offline'];
const PRIORITIES = ['P1', 'P2', 'P3', 'P4'];
const REASON_CODES = ['INVALID_INPUT', 'NO_ROUTE', 'STALE_DATA', 'SERVICE_UNAVAILABLE', 'CONFLICT',
  'APPROVAL_REQUIRED', 'REJECTED', 'TIMEOUT', 'INSUFFICIENT_CAPACITY'];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISO_OFFSET_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

const uuid = () => crypto.randomUUID();

// ISO 8601 with an explicit offset, e.g. 2026-12-11T20:15:00+02:00
function isoTime(date = clock.date(), offsetMin = config.TZ_OFFSET_MIN) {
  const local = new Date(date.getTime() + offsetMin * 60_000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const off = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  return local.toISOString().replace(/\.\d{3}Z$/, off);
}
const isoNow = () => isoTime(clock.date());
const isoIn = (ms) => isoTime(new Date(clock.now() + ms));

function isTime(v) {
  return typeof v === 'string' && ISO_OFFSET_RE.test(v) && !Number.isNaN(Date.parse(v));
}

// ---- type checks used by the payload catalog (§5) ----
const isPoint = (v) => v && typeof v === 'object' && typeof v.lat === 'number' && typeof v.lon === 'number'
  && Number.isFinite(v.lat) && Number.isFinite(v.lon) && v.lat >= -90 && v.lat <= 90 && v.lon >= -180 && v.lon <= 180;
const TYPE_CHECKS = {
  str: (v) => typeof v === 'string' && v.length > 0,
  int: (v) => Number.isInteger(v),
  num: (v) => typeof v === 'number' && Number.isFinite(v),
  bool: (v) => typeof v === 'boolean',
  time: isTime,
  Point: isPoint,
  'str[]': (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.length > 0),
  num_or_null: (v) => v === null || (typeof v === 'number' && Number.isFinite(v)),
  'Stop[]': (v) => Array.isArray(v) && v.every((s) => s && typeof s.stop_id === 'string' && s.stop_id
    && isPoint({ lat: s.lat, lon: s.lon })),
  LineString: (v) => v && v.type === 'LineString' && Array.isArray(v.coordinates) && v.coordinates.length >= 2
    && v.coordinates.every((c) => Array.isArray(c) && c.length >= 2 && isPoint({ lon: c[0], lat: c[1] })),
};

// Numeric measurements are nonnegative unless a contract says otherwise (§2).
function checkFields(obj, spec, where, errors) {
  for (const [field, type] of Object.entries(spec.required || {})) {
    if (!(field in obj)) { errors.push(`${where}.${field} is required`); continue; }
    if (!TYPE_CHECKS[type](obj[field])) errors.push(`${where}.${field} must be ${type}`);
    else if ((type === 'num' || type === 'int') && obj[field] < 0) errors.push(`${where}.${field} must be >= 0`);
  }
  for (const [field, type] of Object.entries(spec.optional || {})) {
    if (field in obj && obj[field] !== undefined && !TYPE_CHECKS[type](obj[field])) {
      errors.push(`${where}.${field} must be ${type}`);
    }
  }
  return errors;
}

/**
 * Build a complete v3.0 envelope. Fields that do not apply are omitted (not null).
 */
function buildEnvelope(opts) {
  const env = {
    schema_version: config.SCHEMA_VERSION,
    message_id: opts.message_id || uuid(),
    message_type: opts.message_type,
    source_module: config.MODULE_ID,
    source_agent_id: opts.source_agent_id,
    target_module: opts.target_module,
    correlation_id: opts.correlation_id || uuid(),
    timestamp: opts.timestamp || isoNow(),
    simulated: true,
    payload: opts.payload || {},
  };
  const optional = ['relationship_id', 'event_type', 'task_id', 'incident_id', 'status', 'priority', 'scenario_id', 'location'];
  for (const k of optional) if (opts[k] !== undefined && opts[k] !== null) env[k] = opts[k];
  if (opts.source_module) env.source_module = opts.source_module; // used only by the mock partners
  return env;
}

/**
 * Validate the common envelope fields. Payload rules are checked by contracts.js.
 * Returns an array of error strings (empty = valid).
 */
function validateEnvelope(env, { now = clock.now() } = {}) {
  const e = [];
  if (!env || typeof env !== 'object') return ['envelope must be a JSON object'];
  if (env.schema_version !== '3.0') e.push('schema_version must be "3.0"');
  if (!UUID_RE.test(env.message_id || '')) e.push('message_id must be UUID v4');
  if (!UUID_RE.test(env.correlation_id || '')) e.push('correlation_id must be UUID v4');
  if (!MESSAGE_TYPES.includes(env.message_type)) e.push('message_type is not valid');
  if (!MODULE_IDS.includes(env.source_module) || env.source_module === 'platform') e.push('source_module is not valid');
  if (!MODULE_IDS.includes(env.target_module)) e.push('target_module is required and must be a module ID or platform');
  if (typeof env.source_agent_id !== 'string' || !env.source_agent_id.startsWith(`${env.source_module}.`)) {
    e.push('source_agent_id must belong to source_module');
  }
  if (!isTime(env.timestamp)) e.push('timestamp must be ISO 8601 with offset');
  else if (Date.parse(env.timestamp) > now + 5 * 60_000) e.push('timestamp is more than 5 min ahead');
  if (env.simulated !== true) e.push('simulated must be true in the demo');
  if (!env.payload || typeof env.payload !== 'object' || Array.isArray(env.payload)) e.push('payload must be an object');

  const pairwise = env.target_module !== 'platform';
  if (pairwise && !/^R(0[1-9]|1\d|2[0-8])$/.test(env.relationship_id || '')) e.push('relationship_id R01-R28 is required');
  if (!pairwise && env.relationship_id) e.push('relationship_id must be omitted for platform-only messages');

  if (env.message_type === 'event') {
    if (typeof env.event_type !== 'string' || !env.event_type) e.push('event_type is required for events');
  } else if (env.event_type !== undefined) e.push('event_type must be omitted unless message_type=event');

  if (env.message_type && env.message_type.startsWith('task_')) {
    if (!UUID_RE.test(env.task_id || '')) e.push('task_id (UUID v4) is required for task_* messages');
    if (!env.payload || typeof env.payload.task_type !== 'string') e.push('payload.task_type is required for task_* messages');
  } else if (env.task_id !== undefined) e.push('task_id must be omitted unless task_*');

  if (env.message_type === 'task_ack') {
    if (!ACK_STATUS.includes(env.status)) e.push('task_ack status must be accepted or rejected');
    if (env.status === 'rejected' && !REASON_CODES.includes(env.payload?.reason_code)) e.push('rejected ack requires reason_code');
  } else if (env.message_type === 'task_status') {
    if (!TASK_STATUS.includes(env.status)) e.push('task_status status is not valid');
    if (['failed', 'cancelled'].includes(env.status) && !REASON_CODES.includes(env.payload?.reason_code)) {
      e.push('failed/cancelled status requires reason_code');
    }
  } else if (env.message_type === 'agent_activity') {
    if (!ACTIVITY_STATUS.includes(env.status)) e.push('agent_activity status is not valid');
    if (env.target_module !== 'platform') e.push('agent_activity target_module must be platform');
    checkFields(env.payload || {}, { required: { action: 'str', summary: 'str' } }, 'payload', e);
  } else if (env.status !== undefined) e.push('status must be omitted for requests and events');

  if (env.priority !== undefined && !PRIORITIES.includes(env.priority)) e.push('priority must be P1-P4');
  if (env.incident_id !== undefined && !/^INC-\d{8}-\d{4}$/.test(env.incident_id)) e.push('incident_id format is INC-YYYYMMDD-NNNN');
  if (env.scenario_id !== undefined && !/^SCN-/.test(env.scenario_id)) e.push('scenario_id must start with SCN-');
  if (env.location !== undefined && !isPoint(env.location)) e.push('location must be a Point {lat,lon}');
  return e;
}

module.exports = {
  MODULE_IDS, MESSAGE_TYPES, REASON_CODES, ACTIVITY_STATUS, TASK_STATUS,
  uuid, isoTime, isoNow, isoIn, isTime, isPoint, TYPE_CHECKS, checkFields,
  buildEnvelope, validateEnvelope,
};
