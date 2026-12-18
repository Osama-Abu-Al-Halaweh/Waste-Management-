// Task 1 review items: JSON playback, manual entry, reset/recovery, malformed files, fixed time.
process.env.HUB_MODE = 'mock';
process.env.POLL_INTERVAL_MS = '100';
process.env.FLEET_TICK_MS = '200';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../src/app');

const CASES = path.join(__dirname, '..', 'cases');
const read = (f) => fs.readFileSync(path.join(CASES, f), 'utf8');
const FILES = ['scenario_success.json', 'scenario_duplicate_stop.json', 'scenario_unavailable.json'];

let ctx;
test.before(async () => { ctx = createApp({ dbFile: ':memory:' }); await ctx.start(); });
test.after(() => ctx.stop());

async function runAll(order) {
  const out = {};
  for (const f of order) out[f] = await ctx.cases.runText(read(f), { file_name: f });
  return out;
}

test('all three case files give their expected result (after reset, normal order)', async () => {
  await ctx.reset();
  const r = await runAll(FILES);
  for (const f of FILES) assert.equal(r[f].comparison.pass, true, `${f}: ${JSON.stringify(r[f].comparison.checks.filter((c) => !c.pass))}`);
});

test('same results in reverse order after reset', async () => {
  await ctx.reset();
  const r = await runAll([...FILES].reverse());
  for (const f of FILES) assert.equal(r[f].comparison.pass, true, f);
});

test('duplicate-stop case names the repeated stop, explains why and what happens next', async () => {
  const r = await ctx.cases.runText(read('scenario_duplicate_stop.json'));
  const o = r.outcome;
  assert.equal(o.decision, 'ROUTE_REJECTED');
  assert.deepEqual(o.repeated_stop_ids, ['BIN-DEMO-03']);
  assert.match(o.reason, /BIN-DEMO-03 appears 2 times/);
  assert.match(o.next_action, /new route/);
  assert.equal(o.attempts.length, 2);
  assert.equal(o.final_decision, 'ROUTE_ACCEPTED');
  assert.ok(r.agents.every((a) => a.participated), 'all five agents take part');
});

test('malformed JSON is rejected with line/column and nothing changes; a valid file runs afterwards', async () => {
  const before = await ctx.cases.runText(read('scenario_success.json'));
  const binsBefore = JSON.stringify(ctx.q.all('SELECT bin_id, fill_pct, status FROM bins ORDER BY bin_id'));
  const runsBefore = ctx.q.get('SELECT COUNT(*) AS n FROM case_runs').n;
  await assert.rejects(ctx.cases.runText(read('invalid/scenario_malformed.json')), (e) => e.status === 400 && e.code === 'INVALID_JSON' && /line \d+, column \d+/.test(e.message));
  await assert.rejects(ctx.cases.runText(read('invalid/scenario_missing_fields.json')), (e) => e.code === 'INVALID_CASE' && e.details.errors.length === 3);
  assert.equal(JSON.stringify(ctx.q.all('SELECT bin_id, fill_pct, status FROM bins ORDER BY bin_id')), binsBefore, 'scenario state preserved');
  assert.equal(ctx.q.get('SELECT COUNT(*) AS n FROM case_runs').n, runsBefore, 'no run recorded');
  assert.equal(ctx.q.kvGet('case_last:json'), before.run_id, 'last good result kept');
  const after = await ctx.cases.runText(read('scenario_unavailable.json'));
  assert.equal(after.comparison.pass, true);
});

test('manual entry with the same inputs gives the same decision as JSON playback', async () => {
  for (const f of FILES) {
    const c = JSON.parse(read(f));
    const json = await ctx.cases.run(c, { source: 'json', file_name: f });
    const manual = await ctx.cases.run({ case_format: c.case_format, case_id: 'MANUAL-ENTRY', scenario_id: c.scenario_id, simulation_time: c.simulation_time, inputs: c.inputs }, { source: 'manual' });
    assert.deepEqual(manual.signature, json.signature, f);
    assert.equal(manual.equivalence.same_inputs, true);
    assert.equal(manual.equivalence.same_decision, true);
  }
});

test('JSON vs manual comparison only pairs runs with the same inputs', async () => {
  // inputs no other test has used, so earlier runs in this file cannot match
  const base = JSON.parse(read('scenario_success.json'));
  const success = { ...base, case_id: 'UNIQUE-SUCCESS', inputs: { ...base.inputs, horizon_h: 5 } };
  const dupBase = JSON.parse(read('scenario_duplicate_stop.json'));
  const dup = { ...dupBase, case_id: 'UNIQUE-DUP', inputs: { ...dupBase.inputs, horizon_h: 5 } };
  delete success.expected; delete dup.expected;
  const manualOf = (c) => ({ case_format: c.case_format, case_id: 'MANUAL-ENTRY', scenario_id: c.scenario_id, simulation_time: c.simulation_time, inputs: c.inputs });
  await ctx.cases.run(manualOf(dup), { source: 'manual' });
  // a different case afterwards: no manual run with these inputs, so no comparison (not a false "different")
  const j1 = await ctx.cases.run(success, { source: 'json', file_name: 'unique_success.json' });
  assert.equal(j1.equivalence, null);
  // the earlier manual run of the duplicate-stop inputs is found again when the same JSON runs
  const j2 = await ctx.cases.run(dup, { source: 'json', file_name: 'unique_dup.json' });
  assert.equal(j2.equivalence.same_inputs, true);
  assert.equal(j2.equivalence.same_decision, true);
  assert.equal(ctx.cases.lastRuns().equivalence.same_decision, true);
});

test('fixed simulation time is used for the run', async () => {
  const r = await ctx.cases.runText(read('scenario_success.json'));
  assert.equal(r.simulation_time, '2026-12-05T10:42:00+02:00');
  const req = r.partner_messages.find((m) => m.message_type === 'task_request');
  assert.ok(req.body.timestamp.startsWith('2026-12-05T10:4'), `request timestamp ${req.body.timestamp}`);
});

test('report form accepts map-picked coordinates (5 decimals)', () => {
  // A map click fills 5 decimals; a step of 0.0001 made the browser block the submit.
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  for (const name of ['lat', 'lon', 'report_lat', 'report_lon']) {
    const tag = html.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))[0];
    assert.match(tag, /step="any"/, `${name} must accept any number of decimals`);
  }
});
