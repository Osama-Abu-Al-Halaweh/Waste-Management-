const test = require('node:test');
const assert = require('node:assert/strict');
const { buildEnvelope, validateEnvelope, uuid, isoNow, isoIn } = require('../src/envelope');
const { matchContract } = require('../src/contracts');

const summary = () => buildEnvelope({
  message_type: 'event', event_type: 'waste.collection.summary', source_agent_id: 'waste.coordination',
  target_module: 'education', relationship_id: 'R24',
  payload: { dataset_id: 'WASTE-DEMO-01', zone_id: 'ZONE-DEMO-01', material: 'organic', weight_kg: 40, window_start: '2026-12-04T09:00:00+02:00', window_end: '2026-12-04T10:00:00+02:00', source_ref: 'FIX-LEARN-01', data_kind: 'observed' },
});

test('built envelope is valid v3.0 and matches R24 contract', () => {
  const env = summary();
  assert.deepEqual(validateEnvelope(env), []);
  assert.equal(env.schema_version, '3.0');
  assert.equal(env.simulated, true);
  assert.match(env.timestamp, /[+-]\d{2}:\d{2}$/);
  assert.ok(matchContract(env).ok);
});

test('missing relationship_id on a pairwise message is invalid', () => {
  const env = summary();
  delete env.relationship_id;
  assert.ok(validateEnvelope(env).some((e) => e.includes('relationship_id')));
});

test('timestamp more than 5 minutes ahead is rejected', () => {
  const env = { ...summary(), timestamp: isoIn(10 * 60_000) };
  assert.ok(validateEnvelope(env).some((e) => e.includes('ahead')));
});

test('rejected ack needs a reason_code', () => {
  const env = buildEnvelope({ message_type: 'task_ack', source_agent_id: 'waste.coordination', target_module: 'healthcare', relationship_id: 'R12', task_id: uuid(), status: 'rejected', payload: { task_type: 'waste.medical_waste.collect' } });
  assert.ok(validateEnvelope(env).some((e) => e.includes('reason_code')));
  env.payload.reason_code = 'APPROVAL_REQUIRED';
  assert.deepEqual(validateEnvelope(env), []);
});

test('wrong R ID or direction is refused by the contract check', () => {
  const env = { ...summary(), relationship_id: 'R06' };
  assert.equal(matchContract(env).ok, false);
  const reverse = buildEnvelope({ message_type: 'event', event_type: 'waste.collection.summary', source_agent_id: 'waste.coordination', target_module: 'water', relationship_id: 'R24', payload: summary().payload });
  assert.equal(matchContract(reverse).ok, false);
});

test('agent_activity goes to platform without relationship_id', () => {
  const env = buildEnvelope({ message_type: 'agent_activity', source_agent_id: 'waste.prediction', target_module: 'platform', status: 'active', payload: { action: 'forecast', summary: 'test' } });
  assert.deepEqual(validateEnvelope(env), []);
  assert.ok(isoNow());
});
