// Produces the review evidence for the submitted revision:
//   docs/evidence/run-logs/*.json   full run logs (inputs, agents, partner messages, outcome)
//   docs/evidence/transcript.log    readable log of the whole sequence
//   docs/TEST_RESULTS.md            expected vs actual for every case + test-suite summary
// Run: npm run evidence   (mock Hub, in-memory database, does not touch data/waste.db)
process.env.HUB_MODE = 'mock';
process.env.POLL_INTERVAL_MS = '100';
process.env.FLEET_TICK_MS = '200';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { createApp } = require('../src/app');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'evidence');
const LOGS = path.join(OUT, 'run-logs');
fs.rmSync(LOGS, { recursive: true, force: true });
fs.mkdirSync(LOGS, { recursive: true });
const read = (f) => fs.readFileSync(path.join(ROOT, 'cases', f), 'utf8');
const lines = [];
const log = (s = '') => { lines.push(s); console.log(s); };
let seq = 0;

(async () => {
  const ctx = createApp({ dbFile: ':memory:' });
  await ctx.start();
  const v = ctx.version;
  log(`Palestine Smart Waste ${v.version} · commit ${v.commit || 'n/a'}`);
  log(`Node ${process.version} · ${os.type()} ${os.release()} · generated ${new Date().toISOString()}`);
  log('Hub mode: mock (simulated Transportation T2/T5 inside the local mock Hub)');
  log('');

  const rows = [];
  const save = (r, label) => {
    seq += 1;
    const file = `${String(seq).padStart(2, '0')}_${r.case_id}_${r.source}.json`;
    fs.writeFileSync(path.join(LOGS, file), `${JSON.stringify(r, null, 2)}\n`);
    return file;
  };
  const runFile = async (f, phase) => {
    const r = await ctx.cases.runText(read(f), { file_name: f });
    const file = save(r);
    const o = r.outcome;
    rows.push({ phase, input: f, source: 'json', r, file });
    log(`[${phase}] ${f} -> ${o.decision}${o.reason_code ? ` (${o.reason_code})` : ''}${o.repeated_stop_ids.length ? ` repeated=${o.repeated_stop_ids.join(',')}` : ''} final=${o.final_decision} expected=${r.comparison.pass ? 'PASS' : 'FAIL'} log=${file}`);
    return r;
  };
  const runBad = async (f, phase) => {
    const before = ctx.q.kvGet('case_last:json');
    const binsBefore = JSON.stringify(ctx.q.all('SELECT bin_id, fill_pct FROM bins ORDER BY bin_id'));
    try {
      await ctx.cases.runText(read(f), { file_name: f });
      log(`[${phase}] ${f} -> UNEXPECTEDLY ACCEPTED`);
      rows.push({ phase, input: f, bad: true, pass: false });
    } catch (e) {
      const kept = ctx.q.kvGet('case_last:json') === before && JSON.stringify(ctx.q.all('SELECT bin_id, fill_pct FROM bins ORDER BY bin_id')) === binsBefore;
      log(`[${phase}] ${f} -> HTTP ${e.status} ${e.code}: ${e.message}`);
      (e.details?.errors || []).forEach((x) => log(`          - ${x}`));
      log(`          state preserved: ${kept ? 'yes' : 'NO'}`);
      rows.push({ phase, input: f, bad: true, code: e.code, message: e.message, errors: e.details?.errors || [], pass: kept });
    }
  };

  log('== A. Reset, then success -> duplicate stop -> unavailable');
  await ctx.reset();
  for (const f of ['scenario_success.json', 'scenario_duplicate_stop.json', 'scenario_unavailable.json']) await runFile(f, 'A');
  log('');
  log('== B. Reset, then the reverse order');
  await ctx.reset();
  for (const f of ['scenario_unavailable.json', 'scenario_duplicate_stop.json', 'scenario_success.json']) await runFile(f, 'B');
  log('');
  log('== C. Recovery: malformed file, invalid fields, then a valid file');
  await runBad('invalid/scenario_malformed.json', 'C');
  await runBad('invalid/scenario_missing_fields.json', 'C');
  await runFile('scenario_duplicate_stop.json', 'C');
  log('');
  log('== D. Manual entry with the same inputs as each JSON file');
  const equiv = [];
  for (const f of ['scenario_success.json', 'scenario_duplicate_stop.json', 'scenario_unavailable.json']) {
    const c = JSON.parse(read(f));
    const j = await ctx.cases.run(c, { source: 'json', file_name: f });
    const m = await ctx.cases.run({ case_format: c.case_format, case_id: 'MANUAL-ENTRY', scenario_id: c.scenario_id, simulation_time: c.simulation_time, inputs: c.inputs }, { source: 'manual' });
    save(m);
    const same = JSON.stringify(j.signature) === JSON.stringify(m.signature);
    equiv.push({ f, json: j.outcome.decision, manual: m.outcome.decision, same_inputs: m.equivalence.same_inputs, same });
    log(`[D] ${f}: JSON=${j.outcome.decision} manual=${m.outcome.decision} same inputs=${m.equivalence.same_inputs} same decision=${same}`);
  }
  log('');

  log('== E. Scenario assignments (mock partners), success and failure paths');
  const scen = [];
  for (const s of ctx.scenarios.list()) {
    for (const variant of ['success', 'failure']) {
      const r = await ctx.scenarios.run(s.id, variant);
      scen.push({ id: s.id, rids: s.rids, variant, passed: r.passed, checks: r.checks });
      log(`[E] ${s.id} (${variant}) ${r.passed ? 'PASS' : 'FAIL'}`);
    }
  }
  ctx.stop();
  log('');

  log('== F. Automated test suite (node --test)');
  let suite = '';
  try {
    suite = execFileSync(process.execPath, ['--test'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, HUB_MODE: 'mock' } });
  } catch (e) { suite = `${e.stdout || ''}${e.stderr || ''}`; }
  const count = (k) => (new RegExp(`(?:#|ℹ) ${k} (\\d+)`).exec(suite) || [])[1];
  const totals = { tests: count('tests'), pass: count('pass'), fail: count('fail') };
  log(`tests ${totals.tests} · pass ${totals.pass} · fail ${totals.fail}`);
  fs.writeFileSync(path.join(OUT, 'transcript.log'), `${lines.join('\n')}\n`);

  // ---------- TEST_RESULTS.md ----------
  const fmt = (x) => (x === null || x === undefined ? '—' : Array.isArray(x) ? (x.length ? x.join(', ') : '[]') : String(x));
  let md = '# Test results\n\n';
  md += `Generated by \`npm run evidence\` from **commit \`${v.commit || 'n/a'}\`** (v${v.version}).  \n`;
  md += `Node ${process.version} · ${os.type()} · mock Hub with simulated Transportation (T2/T5).  \n`;
  md += 'Every run log has the inputs, the five agents and their actions, all partner messages (full envelopes), the outcome and the expected-vs-actual comparison: [`docs/evidence/run-logs/`](evidence/run-logs/). Full transcript: [`docs/evidence/transcript.log`](evidence/transcript.log).\n\n';
  md += '## 1. Case files for SCN-waste-market (R06)\n\n';
  md += 'Fixed simulation time for all cases: `2026-12-05T10:42:00+02:00` (shared test clock).\n\n';
  md += '| Phase | Case file | Expected decision | Actual decision | Repeated stop | Final | Result | Run log |\n|---|---|---|---|---|---|---|---|\n';
  for (const row of rows.filter((x) => !x.bad)) {
    const e = row.r.expected;
    const o = row.r.outcome;
    md += `| ${row.phase} | \`${row.input}\` | ${e.decision}${e.reason_code ? ` (${e.reason_code})` : ''} | ${o.decision}${o.reason_code ? ` (${o.reason_code})` : ''} | ${fmt(o.repeated_stop_ids)} | ${o.final_decision} | ${row.r.comparison.pass ? '✅ PASS' : '❌ FAIL'} | [${row.file}](evidence/run-logs/${row.file}) |\n`;
  }
  md += '\nPhase A = after reset in normal order · Phase B = after reset in reverse order · Phase C = after a malformed file.\n\n';
  md += '### Bad files (recovery)\n\n| File | Expected | Actual | State preserved |\n|---|---|---|---|\n';
  for (const row of rows.filter((x) => x.bad)) {
    md += `| \`cases/${row.input}\` | 400, clear error, nothing changes | ${row.code}: ${row.message}${row.errors.length ? `<br>${row.errors.map((x) => `• ${x}`).join('<br>')}` : ''} | ${row.pass ? '✅ yes' : '❌ no'} |\n`;
  }
  md += '\n### Manual entry vs JSON playback\n\n| Case file | JSON decision | Manual decision | Same inputs | Same decision |\n|---|---|---|---|---|\n';
  for (const e of equiv) md += `| \`${e.f}\` | ${e.json} | ${e.manual} | ${e.same_inputs ? '✅' : '❌'} | ${e.same ? '✅' : '❌'} |\n`;
  md += '\n### Details per case\n\n';
  for (const f of ['scenario_success.json', 'scenario_duplicate_stop.json', 'scenario_unavailable.json']) {
    const row = rows.find((x) => x.input === f && x.phase === 'A');
    const o = row.r.outcome;
    md += `**${f}** — ${row.r.title}\n\n`;
    md += `- Decision: **${o.decision}**${o.reason_code ? ` (\`${o.reason_code}\`)` : ''}\n- Why: ${o.reason}\n- What happens next: ${o.next_action}\n`;
    md += `- Requested stops: ${fmt(o.requested_stop_ids)} · T5 returned: ${fmt(o.ordered_stop_ids)} · load ${o.load_kg}/${o.capacity_kg} kg · avoided ${fmt(o.avoid_segment_ids)}\n`;
    md += `- Attempts: ${o.attempts.map((a) => `${a.attempt}. ${a.decision}${a.route_id ? ` ${a.route_id}` : ''}`).join(' → ')}\n`;
    md += `- Agents that took part: ${row.r.agents.filter((a) => a.participated).map((a) => `${a.code} (${a.actions.length} actions)`).join(', ')}\n`;
    md += `- Partner messages: ${row.r.partner_messages.map((m) => `${m.direction === 'out' ? '→' : '←'} ${m.name} ${m.message_type}${m.status ? `/${m.status}` : ''}`).join(' · ')}\n\n`;
  }
  md += '## 2. Scenario assignments (Shared Technical Reference §10)\n\nMock partners only. Joint tests with the real partner teams are still **NOT TESTED** until the Hub is live.\n\n';
  md += '| Scenario | R IDs | Success path | Failure path |\n|---|---|---|---|\n';
  for (const id of [...new Set(scen.map((s) => s.id))]) {
    const ok = scen.find((s) => s.id === id && s.variant === 'success');
    const bad = scen.find((s) => s.id === id && s.variant === 'failure');
    md += `| ${id} | ${ok.rids} | ${ok.passed ? '✅' : '❌'} ${ok.checks.length} checks | ${bad.passed ? '✅' : '❌'} ${bad.checks.length} checks |\n`;
  }
  md += `\n## 3. Automated tests\n\n\`node --test\` → **${totals.pass}/${totals.tests} passed**, ${totals.fail} failed.\n\n`;
  md += 'Suites: `tests/envelope.test.js` (contract), `tests/cases.test.js` (case files, reset/order, malformed JSON, manual = JSON, fixed time), `tests/integration.test.js` (7 scenarios × 2, webhook rules, agent registration), `tests/resilience.test.js` (inactive service 503, Hub outage, resend, missing fields, stale data).\n\n';
  md += '## 4. Screenshots\n\nSee [`docs/screenshots/`](screenshots/) (captured from the same commit running locally).\n';
  fs.writeFileSync(path.join(ROOT, 'docs', 'TEST_RESULTS.md'), md);
  console.log('\nwrote docs/TEST_RESULTS.md, docs/evidence/transcript.log and docs/evidence/run-logs/');
  const allOk = rows.every((x) => (x.bad ? x.pass : x.r.comparison.pass)) && equiv.every((e) => e.same) && scen.every((s) => s.passed) && totals.fail === '0';
  process.exit(allOk ? 0 : 1);
})().catch((err) => { console.error(err); process.exit(1); });
