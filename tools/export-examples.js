// Runs every Waste scenario in mock mode and saves one real envelope per contract and message type
// to docs/api-examples/ and docs/API_EXAMPLES.md. Run: npm run examples
process.env.HUB_MODE = 'mock';
process.env.POLL_INTERVAL_MS = '100';
process.env.FLEET_TICK_MS = '100';
const fs = require('node:fs');
const path = require('node:path');
const { createApp } = require('../src/app');
const { SCENARIOS } = require('../src/scenarios');

(async () => {
  const ctx = createApp({ dbFile: ':memory:' });
  await ctx.start();
  for (const s of SCENARIOS) for (const v of ['success', 'failure']) await ctx.scenarios.run(s.id, v);
  const rows = ctx.q.all("SELECT * FROM messages WHERE outcome NOT LIKE 'invalid%' AND outcome NOT LIKE 'rejected%' ORDER BY created_at");
  const picked = new Map();
  for (const m of rows) {
    const key = `${m.name}.${m.message_type}${m.status ? `.${m.status}` : ''}`;
    if (!picked.has(key)) picked.set(key, { ...m, body: JSON.parse(m.body) });
  }
  const dir = path.join(__dirname, '..', 'docs', 'api-examples');
  fs.mkdirSync(dir, { recursive: true });
  let md = '# API examples (captured from the running module)\n\n';
  md += 'Every example below is a real envelope produced or accepted by this module in `HUB_MODE=mock`\n';
  md += '(`npm run examples`). Partner messages come from the simulated partners; field names follow\n';
  md += 'Shared Technical Reference v3.0 §6 exactly. All data is synthetic (`"simulated": true`).\n\n';
  md += '## Local endpoints\n\n| Method | Path | Purpose |\n|---|---|---|\n';
  md += '| GET | `/health` | `{"status":"ok","version":"3.0","time":...}` |\n';
  md += '| POST | `/v1/webhook` | Hub push delivery (optional; polling is the baseline). 200 received, 400 invalid, 409 conflicting message_id |\n';
  md += '| GET | `/api/state` | everything the dashboard shows |\n| GET | `/api/activity?since=ID` | agent activity log |\n';
  md += '| GET | `/api/messages?limit=N` | envelopes sent/received through the Hub |\n| GET | `/api/tasks` | task lifecycle (requester and provider) |\n';
  md += '| GET | `/api/relationships` | R-IDs, contracts, test status |\n| POST | `/api/crew/readings` | `{bin_id, fill_pct, smoke}` (B1) |\n';
  md += '| POST | `/api/reports` | `{description, lat, lon, photo_name?}` (B2) |\n| POST | `/api/collection/plan` | B3 prioritize + B4 route request |\n';
  md += '| POST | `/api/summary/publish` | `{zone_id, material}` R24 summary (B5) |\n| POST | `/api/approvals` | `{kind, subject_id}` simulated Waste operator approval |\n';
  md += '| GET | `/api/scenarios` / POST `/api/scenarios/{id}/run` | `{variant: "success"|"failure"}` |\n\n';
  md += '## Hub messages\n\n';
  for (const [key, m] of [...picked.entries()].sort()) {
    const file = `${key}.json`.replace(/[^a-zA-Z0-9._-]/g, '_');
    fs.writeFileSync(path.join(dir, file), `${JSON.stringify(m.body, null, 2)}\n`);
    md += `### ${m.direction === 'out' ? 'OUT' : 'IN'} · ${m.name} · ${m.message_type}${m.status ? ` (${m.status})` : ''}${m.relationship_id ? ` · ${m.relationship_id}` : ''}\n\n`;
    md += `\`\`\`json\n${JSON.stringify(m.body, null, 2)}\n\`\`\`\n\n`;
  }
  const act = ctx.agents.B3.emit('active', 'forecast', 'forecasting fill for all containers (horizon 4 h)', { scenario_id: 'SCN-waste-market' });
  fs.writeFileSync(path.join(dir, 'agent_activity.json'), `${JSON.stringify(act, null, 2)}\n`);
  md += `### OUT · agent_activity (to platform)\n\n\`\`\`json\n${JSON.stringify(act, null, 2)}\n\`\`\`\n\n`;
  fs.writeFileSync(path.join(__dirname, '..', 'docs', 'API_EXAMPLES.md'), md);
  console.log(`saved ${picked.size} examples to docs/api-examples/ and docs/API_EXAMPLES.md`);
  ctx.stop();
  process.exit(0);
})();
