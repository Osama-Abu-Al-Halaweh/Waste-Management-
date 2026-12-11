// Generates JSON Schema files (draft 2020-12) from src/contracts.js so the schemas never drift
// from the code. Run: npm run schemas
const fs = require('node:fs');
const path = require('node:path');
const { CONTRACTS } = require('../src/contracts');

const OUT = path.join(__dirname, '..', 'schemas');
fs.mkdirSync(OUT, { recursive: true });

const defs = {
  str: { type: 'string', minLength: 1 },
  int: { type: 'integer', minimum: 0 },
  num: { type: 'number', minimum: 0 },
  bool: { type: 'boolean' },
  time: { type: 'string', format: 'date-time', pattern: '(Z|[+-]\\d{2}:\\d{2})$' },
  num_or_null: { type: ['number', 'null'], minimum: 0 },
  'str[]': { type: 'array', items: { type: 'string', minLength: 1 } },
  Point: { $ref: '#/$defs/Point' },
  'Stop[]': { type: 'array', items: { $ref: '#/$defs/Stop' } },
  LineString: { $ref: '#/$defs/LineString' },
};
const shared = {
  Point: { type: 'object', required: ['lat', 'lon'], properties: { lat: { type: 'number', minimum: -90, maximum: 90 }, lon: { type: 'number', minimum: -180, maximum: 180 } } },
  Stop: { type: 'object', required: ['stop_id', 'lat', 'lon'], properties: { stop_id: { type: 'string', minLength: 1 }, lat: { type: 'number' }, lon: { type: 'number' } } },
  LineString: { type: 'object', required: ['type', 'coordinates'], properties: { type: { const: 'LineString' }, coordinates: { type: 'array', minItems: 2, items: { type: 'array', minItems: 2, items: { type: 'number' } } } } },
};

function objectSchema(spec, extraRequired = {}) {
  const properties = { ...extraRequired };
  const required = Object.keys(extraRequired);
  for (const [k, t] of Object.entries(spec.required || {})) { properties[k] = defs[t]; required.push(k); }
  for (const [k, t] of Object.entries(spec.optional || {})) properties[k] = defs[t];
  return { type: 'object', required, properties };
}

const payloads = {};
for (const [name, c] of Object.entries(CONTRACTS)) {
  const extra = c.kind === 'task' ? { task_type: { const: name } } : {};
  payloads[`${name}.request`] = objectSchema(c.request, extra);
  if (c.result) payloads[`${name}.result`] = objectSchema(c.result, { task_type: { const: name } });
}

const payloadSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'waste.payloads.v3.0.json',
  title: 'Waste Management payloads (Integration Pack v3.0)',
  description: 'Generated from src/contracts.js. "request" = event payload or task_request payload; "result" = completed task_status payload.',
  $defs: { ...shared, ...payloads },
};

const envelopeSchema = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  $id: 'envelope.v3.0.json',
  title: 'Common message envelope v3.0 (Shared Technical Reference §2)',
  type: 'object',
  required: ['schema_version', 'message_id', 'message_type', 'source_module', 'source_agent_id', 'target_module', 'correlation_id', 'timestamp', 'simulated', 'payload'],
  properties: {
    schema_version: { const: '3.0' },
    message_id: { type: 'string', format: 'uuid' },
    correlation_id: { type: 'string', format: 'uuid' },
    message_type: { enum: ['event', 'task_request', 'task_ack', 'task_status', 'agent_activity'] },
    source_module: { enum: ['transportation', 'emergency', 'healthcare', 'water', 'energy', 'waste', 'agriculture', 'education'] },
    source_agent_id: { type: 'string', pattern: '^[a-z]+\\.[a-z0-9-]+$' },
    target_module: { enum: ['transportation', 'emergency', 'healthcare', 'water', 'energy', 'waste', 'agriculture', 'education', 'platform'] },
    relationship_id: { type: 'string', pattern: '^R(0[1-9]|1\\d|2[0-8])$' },
    event_type: { type: 'string', minLength: 1 },
    task_id: { type: 'string', format: 'uuid' },
    incident_id: { type: 'string', pattern: '^INC-\\d{8}-\\d{4}$' },
    timestamp: defs.time,
    simulated: { const: true },
    payload: { type: 'object' },
    status: { enum: ['accepted', 'rejected', 'in_progress', 'waiting', 'completed', 'failed', 'cancelled', 'idle', 'active', 'processing', 'sending', 'error', 'offline'] },
    priority: { enum: ['P1', 'P2', 'P3', 'P4'] },
    scenario_id: { type: 'string', pattern: '^SCN-' },
    location: shared.Point,
  },
  allOf: [
    { if: { properties: { message_type: { const: 'event' } } }, then: { required: ['event_type'] } },
    { if: { properties: { message_type: { enum: ['task_request', 'task_ack', 'task_status'] } } }, then: { required: ['task_id'], properties: { payload: { required: ['task_type'] } } } },
    { if: { properties: { message_type: { enum: ['task_ack', 'task_status', 'agent_activity'] } } }, then: { required: ['status'] } },
    { if: { properties: { target_module: { not: { const: 'platform' } } } }, then: { required: ['relationship_id'] } },
  ],
};

fs.writeFileSync(path.join(OUT, 'envelope.v3.0.json'), `${JSON.stringify(envelopeSchema, null, 2)}\n`);
fs.writeFileSync(path.join(OUT, 'waste.payloads.v3.0.json'), `${JSON.stringify(payloadSchema, null, 2)}\n`);
console.log(`wrote schemas/envelope.v3.0.json and schemas/waste.payloads.v3.0.json (${Object.keys(payloads).length} payload definitions)`);
