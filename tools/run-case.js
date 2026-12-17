// Run a case file against the running server (same endpoint the UI uses).
// Usage: npm run case -- cases/scenario_success.json [--url http://localhost:4007]
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const urlArg = args.indexOf('--url');
const base = urlArg >= 0 ? args[urlArg + 1] : `http://localhost:${process.env.PORT || 4007}`;
if (!file) {
  console.error('usage: npm run case -- <case.json> [--url http://localhost:4007]');
  process.exit(2);
}

(async () => {
  const text = fs.readFileSync(file, 'utf8');
  const res = await fetch(`${base}/api/cases/run`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'json', file_name: path.basename(file), text }),
  });
  const r = await res.json();
  if (!res.ok) {
    console.error(`${r.error.code}: ${r.error.message}`);
    (r.error.details?.errors || []).forEach((e) => console.error(`  - ${e}`));
    process.exit(1);
  }
  const o = r.outcome;
  console.log(`${r.case_id}  (${r.simulation_time}, commit ${r.version.commit_short || 'n/a'})`);
  console.log(`decision : ${o.decision}${o.reason_code ? ` (${o.reason_code})` : ''}`);
  if (o.repeated_stop_ids.length) console.log(`repeated : ${o.repeated_stop_ids.join(', ')}`);
  console.log(`reason   : ${o.reason}`);
  console.log(`next     : ${o.next_action}`);
  console.log(`final    : ${o.final_decision}${o.final_route_id ? ` ${o.final_route_id}` : ''}`);
  console.log(`agents   : ${r.agents.map((a) => `${a.code}${a.participated ? '✔' : '-'}`).join(' ')}`);
  if (r.comparison) console.log(`expected : ${r.comparison.pass ? 'PASS' : 'FAIL'}`);
  process.exit(r.comparison && !r.comparison.pass ? 1 : 0);
})().catch((err) => {
  console.error(`cannot reach ${base}: ${err.message} (start the server with: node server.js)`);
  process.exit(1);
});
