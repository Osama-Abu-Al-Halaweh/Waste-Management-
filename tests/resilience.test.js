// Errors, missing data and connection problems (Task 2).
process.env.HUB_MODE = 'mock';
process.env.POLL_INTERVAL_MS = '100';
process.env.RETRY_DELAYS_MS = '50,50,50';
process.env.ENABLED_RIDS = 'R06,R12,R17,R21,R26,R28'; // R24 deliberately not enabled here
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { buildEnvelope, isoNow, isoIn } = require('../src/envelope');
const { waitFor } = require('../src/scenarios');

let ctx;
test.before(async () => { ctx = createApp({ dbFile: ':memory:' }); await ctx.start(); });
test.after(() => ctx.stop());

const summary = (id) => buildEnvelope({
  message_type: 'event', event_type: 'waste.collection.summary', source_agent_id: 'waste.coordination', target_module: 'education', relationship_id: 'R24',
  payload: { dataset_id: id, zone_id: 'ZONE-DEMO-01', material: 'organic', weight_kg: 40, window_start: '2026-12-04T09:00:00+02:00', window_end: '2026-12-04T10:00:00+02:00', source_ref: 'FIX-LEARN-01', data_kind: 'observed' },
});

test('a relationship that is not enabled is not sent: local SERVICE_UNAVAILABLE (503)', async () => {
  const r = await ctx.adapter.send(summary('WASTE-T-01'));
  assert.equal(r.ok, false);
  assert.equal(r.status, 503);
  assert.equal(r.reason_code, 'SERVICE_UNAVAILABLE');
});

test('Hub outage: route request fails visibly with SERVICE_UNAVAILABLE and B5 keeps the collection pending', async () => {
  ctx.adapter.hub.down = true;
  const correlation_id = '7f1d6a52-1111-4a2b-9c3d-000000000001';
  const stops = ctx.agents.B3.prioritize({ zone_id: 'ZONE-DEMO-01', horizon_h: 48, extra: { correlation_id } });
  assert.ok(stops.length > 0);
  await ctx.agents.B4.planCollection({ stops, extra: { correlation_id, scenario_id: 'SCN-waste-market' } });
  const d = ctx.agents.B4.decisionsFor(correlation_id);
  assert.equal(d[0].decision, 'ROUTE_UNAVAILABLE');
  assert.equal(d[0].reason_code, 'SERVICE_UNAVAILABLE');
  assert.ok(JSON.parse(ctx.q.kvGet('pending_collection')).stop_ids.length > 0);
  ctx.adapter.hub.down = false;
});

test('events that failed during an outage are resent with the same message_id when the Hub is back', async () => {
  ctx.adapter.hub.down = true;
  const env = buildEnvelope({ message_type: 'event', event_type: 'waste.fleet.summary', source_agent_id: 'waste.route-planning', target_module: 'transportation', relationship_id: 'R06', location: { lat: 31.53, lon: 35.1 }, payload: { object_id: 'TRUCK-DEMO-01', sequence: 99, observed_at: isoNow(), status: 'stopped' } });
  const r = await ctx.adapter.send(env);
  assert.equal(r.ok, false);
  assert.match(ctx.q.get('SELECT outcome FROM messages WHERE message_id = ?', env.message_id).outcome, /failed after retries/);
  ctx.adapter.hub.down = false;
  const ok = await waitFor(() => /after resend/.test(ctx.q.get('SELECT outcome FROM messages WHERE message_id = ?', env.message_id).outcome), 5000, 100);
  assert.ok(ok, 'resent after recovery');
});

test('incoming task with missing fields gets a rejected ack (INVALID_INPUT) instead of a fake result', async () => {
  const taskId = '7f1d6a52-2222-4a2b-9c3d-000000000002';
  const req = buildEnvelope({ message_type: 'task_request', source_agent_id: 'agriculture.harvest-distribution', target_module: 'waste', relationship_id: 'R28', task_id: taskId, payload: { task_type: 'waste.residue.pickup', pickup_id: 'P-1', material: 'organic' } });
  req.source_module = 'agriculture';
  const r = await ctx.adapter.receive(req);
  assert.equal(r.code, 400);
  const ack = ctx.q.get("SELECT body FROM messages WHERE direction = 'out' AND task_id = ? AND message_type = 'task_ack'", taskId);
  assert.ok(ack, 'rejected ack sent');
  assert.equal(JSON.parse(ack.body).payload.reason_code, 'INVALID_INPUT');
});

test('stale traffic (valid_until passed) is ignored', async () => {
  const env = buildEnvelope({ message_type: 'event', event_type: 'transportation.traffic.updated', source_agent_id: 'transportation.traffic-monitoring', target_module: 'waste', relationship_id: 'R06', payload: { segment_id: 'SEG-DEMO-01', congestion_state: 'high', observed_at: isoIn(-3600_000), valid_until: isoIn(-60_000), road_state_version: 1 } });
  env.source_module = 'transportation';
  assert.equal((await ctx.adapter.receive(env)).code, 200);
  assert.notEqual(ctx.q.get("SELECT congestion_state FROM road_state WHERE segment_id = 'SEG-DEMO-01'").congestion_state, 'high');
});

test('restart with an existing database: stale mock-Hub cursor and road version do not block the next run', async () => {
  const fs = require('node:fs');
  const os = require('node:os');
  const path = require('node:path');
  const file = path.join(os.tmpdir(), `waste-restart-${process.pid}.db`);
  for (const ext of ['', '-wal', '-shm']) fs.rmSync(file + ext, { force: true });
  const text = fs.readFileSync(path.join(__dirname, '..', 'cases', 'scenario_success.json'), 'utf8');
  const first = createApp({ dbFile: file });
  await first.start();
  assert.equal((await first.cases.runText(text)).comparison.pass, true); // raises road_state_version
  first.q.kvSet('hub_cursor', '57'); // as if an earlier session had read 57 messages
  first.stop();
  const second = createApp({ dbFile: file });
  await second.start();
  try {
    const r = await second.cases.runText(text);
    assert.equal(r.comparison.pass, true);
  } finally {
    second.stop();
    for (const ext of ['', '-wal', '-shm']) fs.rmSync(file + ext, { force: true });
  }
});
