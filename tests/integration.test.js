// End-to-end tests in mock Hub mode: all Waste scenarios (success + failure) and webhook rules.
process.env.HUB_MODE = 'mock';
process.env.POLL_INTERVAL_MS = '100';
process.env.FLEET_TICK_MS = '100';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../src/app');
const { buildEnvelope, isoNow, isoIn } = require('../src/envelope');
const { SCENARIOS } = require('../src/scenarios');

let ctx;
test.before(async () => { ctx = createApp({ dbFile: ':memory:' }); await ctx.start(); });
test.after(() => ctx.stop());

for (const s of SCENARIOS) {
  for (const variant of ['success', 'failure']) {
    test(`${s.id} (${variant})`, async () => {
      const r = await ctx.scenarios.run(s.id, variant);
      const failed = r.checks.filter((c) => !c.pass).map((c) => `${c.name}: ${JSON.stringify(c.detail)}`);
      assert.equal(r.passed, true, failed.join('\n'));
    });
  }
}

const traffic = () => {
  const env = buildEnvelope({
    message_type: 'event', event_type: 'transportation.traffic.updated', source_agent_id: 'transportation.traffic-monitoring',
    target_module: 'waste', relationship_id: 'R06',
    payload: { segment_id: 'SEG-DEMO-01', congestion_state: 'moderate', observed_at: isoNow(), valid_until: isoIn(600_000), road_state_version: 99 },
  });
  env.source_module = 'transportation';
  return env;
};

test('webhook: same message twice has one effect; changed content is a 409 conflict', async () => {
  const env = traffic();
  assert.equal((await ctx.adapter.receive(env)).code, 200);
  const again = await ctx.adapter.receive(env);
  assert.equal(again.code, 200);
  assert.equal(again.body.duplicate, true);
  const changed = { ...env, payload: { ...env.payload, congestion_state: 'low' } };
  assert.equal((await ctx.adapter.receive(changed)).code, 409);
});

test('webhook: unauthorized relationship or missing fields are rejected with 400', async () => {
  const wrongRid = { ...traffic(), relationship_id: 'R12' };
  assert.equal((await ctx.adapter.receive(wrongRid)).code, 400);
  const missing = traffic();
  delete missing.payload.valid_until;
  assert.equal((await ctx.adapter.receive(missing)).code, 400);
});

test('five agents are registered with the Hub using exact wire IDs', () => {
  const ids = [...ctx.adapter.hub.registry.keys()].sort();
  assert.deepEqual(ids, ['waste.bin-monitoring', 'waste.citizen-reports', 'waste.coordination', 'waste.prediction', 'waste.route-planning']);
});
