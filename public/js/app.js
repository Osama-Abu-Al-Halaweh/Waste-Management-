// Palestine Smart Waste - dashboard (plain JavaScript, no build step)
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timeOf = (iso) => (iso ? iso.slice(11, 19) : '');

const api = {
  get: (p) => fetch(p).then((r) => r.json()),
  post: async (p, body = {}) => {
    const r = await fetch(p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) throw new Error(data?.error?.message || `HTTP ${r.status}`);
    return data;
  },
};

const STATUS_COLOR = { normal: '#52b788', almost_full: '#f1c40f', full: '#e67e22', overflowing: '#c0392b' };
const CODE_OF = {
  'waste.bin-monitoring': 'B1', 'waste.citizen-reports': 'B2', 'waste.prediction': 'B3', 'waste.route-planning': 'B4', 'waste.coordination': 'B5',
};
let S = null; // latest /api/state
let activity = [];
let lastActivityId = 0;
let messages = [];
const hot = new Map(); // edge key -> expiry time

// ---------------- tabs ----------------
document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${b.dataset.tab}`));
  if (b.dataset.tab === 'dashboard' && map) setTimeout(() => map.invalidateSize(), 50);
  if (b.dataset.tab === 'integration') loadIntegration();
  if (b.dataset.tab === 'scenarios') loadScenarios();
}));

// ---------------- map ----------------
let map = null;
const layers = {};
function initMap() {
  if (!window.L) {
    $('#map').innerHTML = '<div class="map-fallback">Map tiles need internet (Leaflet + OpenStreetMap).<br>Everything else works offline.</div>';
    return;
  }
  map = L.map('map').setView([31.535, 35.094], 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
  for (const k of ['bins', 'trucks', 'routes', 'roads', 'facilities']) layers[k] = L.layerGroup().addTo(map);
  map.on('click', (e) => {
    const f = $('#reportForm');
    f.lat.value = e.latlng.lat.toFixed(5);
    f.lon.value = e.latlng.lng.toFixed(5);
    $('#reportResult').textContent = `Location picked: ${f.lat.value}, ${f.lon.value} (open "Residents & Crew" to send the report)`;
  });
}

function drawMap() {
  if (!map || !S) return;
  Object.values(layers).forEach((l) => l.clearLayers());
  for (const b of S.bins) {
    const color = b.collection_hold ? '#7f8c8d' : STATUS_COLOR[b.status] || '#52b788';
    L.circleMarker([b.lat, b.lon], { radius: 9 + b.fill_pct / 14, color: b.collection_hold ? '#333' : '#fff', weight: 2, dashArray: b.collection_hold ? '3 3' : null, fillColor: color, fillOpacity: 0.9 })
      .bindTooltip(`<b>${esc(b.bin_id)}</b> ${esc(b.name)}<br>${b.fill_pct}% · ${b.status}${b.collection_hold ? `<br>HOLD: ${esc(b.hold_reason)}` : ''}<br>full in ~${b.forecast?.hours_to_full ?? '?'} h`)
      .addTo(layers.bins);
  }
  for (const f of S.facilities) {
    L.marker([f.lat, f.lon], { icon: L.divIcon({ className: '', html: f.kind === 'transfer' ? '🏭' : '⚡', iconSize: [20, 20] }) })
      .bindTooltip(esc(f.name)).addTo(layers.facilities);
  }
  for (const r of S.roads) {
    if (!r.geometry) continue;
    const ll = r.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
    L.polyline(ll, { color: r.state === 'closed' ? '#c0392b' : '#95a5a6', weight: r.state === 'closed' ? 7 : 4, opacity: 0.8, dashArray: r.state === 'closed' ? null : '6 6' })
      .bindTooltip(`${esc(r.segment_id)} ${esc(r.name)}: ${r.state}${r.congestion_state && r.congestion_state !== 'unknown' ? `, traffic ${r.congestion_state}` : ''} (v${r.road_state_version})`)
      .addTo(layers.roads);
  }
  const active = S.routes.find((r) => ['assigned', 'in_progress'].includes(r.status));
  if (active) {
    L.polyline(active.geometry.coordinates.map(([lon, lat]) => [lat, lon]), { color: '#2d6a4f', weight: 4, dashArray: '8 6' })
      .bindTooltip(`${esc(active.route_id)} · ${active.ordered_stop_ids.join(' → ')}`).addTo(layers.routes);
  }
  for (const t of S.trucks) {
    L.marker([t.lat, t.lon], { icon: L.divIcon({ className: 'truck-icon', html: '🚛', iconSize: [24, 24] }) })
      .bindTooltip(`${esc(t.truck_id)} · ${t.status}<br>load ${Math.round(t.load_kg)} / ${t.capacity_kg} kg`).addTo(layers.trucks);
  }
}

// ---------------- dashboard ----------------
function renderHeader() {
  const h = S.hub;
  const pill = $('#hubPill');
  pill.className = `pill ${h.connected ? 'ok' : 'bad'}`;
  pill.textContent = `Hub: ${h.mode}${h.connected ? '' : ' (offline)'}`;
  pill.title = `${h.hub_url}${h.last_error ? `\nlast error: ${h.last_error}` : ''}`;
  $('#holidayToggle').checked = S.holiday_mode;
  $('#clock').textContent = `${S.time.replace('T', ' ').slice(0, 19)}${S.clock.simulated ? ' · simulation clock' : ''}`;
  $('#versionTag').textContent = `v${S.version.version}${S.version.commit_short ? ` @ ${S.version.commit_short}` : ''}`;
}

function renderKpis() {
  const k = S.kpi;
  const items = [
    ['Containers', k.bins_total, ''], ['Full (≥80%)', k.bins_full, k.bins_full ? 'warn' : ''],
    ['On hold', k.bins_on_hold, k.bins_on_hold ? 'alert' : ''], ['Open reports', k.open_reports, k.open_reports ? 'warn' : ''],
    ['Collected today', `${Math.round(k.collected_today_kg)} kg`, ''], ['Hub messages', `${k.messages_out}↑ ${k.messages_in}↓`, ''],
  ];
  $('#kpis').innerHTML = items.map(([l, v, c]) => `<div class="kpi ${c}"><b>${v}</b><span>${l}</span></div>`).join('');
}

function badgeFor(status) {
  const cls = { normal: '', almost_full: 'orange', full: 'orange', overflowing: 'red' }[status] ?? 'gray';
  return `<span class="badge ${cls}">${esc(String(status).replace('_', ' '))}</span>`;
}

function renderBins() {
  const rows = S.bins.map((b) => `<tr>
    <td><b>${esc(b.bin_id)}</b><br><span class="muted">${esc(b.name)}</span></td>
    <td><div class="bar"><i style="width:${b.fill_pct}%;background:${STATUS_COLOR[b.status]}"></i></div><span class="muted">${b.fill_pct}% · ${esc(b.material)}</span></td>
    <td>${b.collection_hold ? '<span class="badge gray">HOLD</span>' : badgeFor(b.status)}</td>
    <td>${b.forecast ? `${b.forecast.hours_to_full} h<br><span class="muted">${b.forecast.rate_pct_per_h}%/h</span>` : ''}</td></tr>`).join('');
  $('#binsTable').innerHTML = `<tr><th>Container</th><th>Fill</th><th>Status</th><th>Full in</th></tr>${rows}`;
  const active = S.routes.find((r) => ['assigned', 'in_progress'].includes(r.status)) || S.routes[0];
  const box = $('#routeBox');
  if (active) {
    box.classList.add('show');
    box.innerHTML = `<b>${esc(active.route_id)}</b> <span class="badge ${active.status === 'completed' ? 'gray' : ''}">${esc(active.status)}</span><br>
      ${active.ordered_stop_ids.map(esc).join(' → ')}<br><span class="muted">ETA ${Math.round(active.eta_s / 60)} min · planned load ${Math.round(active.load_plan_kg)} kg · road v${active.road_state_version} · route by Transportation T5 (R06)</span>`;
  } else box.classList.remove('show');
}

function feedItem(a) {
  const code = CODE_OF[a.agent_id] || a.agent_id;
  const arrow = a.action === 'local_receive' ? '←' : '→';
  const to = a.counterpart_agent_id ? ` ${arrow} ${CODE_OF[a.counterpart_agent_id] || a.counterpart_agent_id}` : '';
  const cls = { error: 'red', waiting: 'orange', completed: '', sending: 'blue', processing: 'blue', active: 'blue' }[a.status] ?? 'gray';
  return `<li><time>${timeOf(a.created_at)}</time><span class="who">${esc(code)}${esc(to)}</span><span><span class="badge st ${cls}">${esc(a.status)}</span>${esc(a.summary)}</span></li>`;
}

function renderFeeds() {
  $('#feedShort').innerHTML = activity.slice(0, 12).map(feedItem).join('');
  const f = $('#feedFilter').value;
  $('#feed').innerHTML = activity.filter((a) => !f || a.agent_id === f).slice(0, 120).map(feedItem).join('');
}

// ---------------- agents ----------------
function renderAgents() {
  $('#agentCards').innerHTML = S.agents.map((a) => {
    const st = a.state || {};
    const cls = st.status === 'error' ? 'error' : st.status === 'waiting' ? 'waiting' : ['active', 'processing', 'sending'].includes(st.status) ? 'busy' : '';
    return `<div class="agent ${cls}"><small>${a.code}</small><h3>${esc(a.display_name)}</h3><code>${esc(a.agent_id)}</code>
      <p>${esc(a.role)}</p><div class="now"><span class="badge ${st.status === 'error' ? 'red' : st.status === 'waiting' ? 'orange' : ''}">${esc(st.status || 'idle')}</span>
      ${st.at ? `<span class="muted"> ${timeOf(st.at)}</span>` : ''}<br>${esc(st.summary || '—')}</div></div>`;
  }).join('');
  const sel = $('#feedFilter');
  if (sel.options.length === 1) S.agents.forEach((a) => sel.add(new Option(`${a.code} ${a.display_name}`, a.agent_id)));
}

// Workflow diagram
const NODES = {
  B1: { x: 300, y: 120, t: 'B1 Bin Monitoring' }, B2: { x: 110, y: 250, t: 'B2 Citizen Reports' },
  B3: { x: 300, y: 380, t: 'B3 Prediction' }, B4: { x: 500, y: 380, t: 'B4 Route Planning' }, B5: { x: 500, y: 120, t: 'B5 Coordination' },
  ED: { x: 680, y: 40, t: 'Education ED1', ext: true }, HC: { x: 680, y: 120, t: 'Healthcare H5', ext: true },
  EN: { x: 680, y: 200, t: 'Energy E5', ext: true }, AG: { x: 680, y: 280, t: 'Agriculture A5', ext: true },
  TR: { x: 680, y: 470, t: 'Transport T1/T2/T5', ext: true }, EM: { x: 110, y: 60, t: 'Emergency C1/C3', ext: true },
  WA: { x: 110, y: 450, t: 'Water W5', ext: true },
};
const EDGES = [
  ['B1', 'B3'], ['B1', 'B5', 6], ['B5', 'B1', 6], ['B2', 'B1', 6], ['B1', 'B2', 6], ['B2', 'B5'], ['B3', 'B4'], ['B4', 'B5'], ['B5', 'B3'],
  ['B4', 'TR', 6, 'R06'], ['TR', 'B4', 6, 'R06'], ['B5', 'ED', 0, 'R24'], ['HC', 'B5', 0, 'R12'], ['B5', 'EN', 0, 'R17'], ['AG', 'B5', 0, 'R28'],
  ['B2', 'WA', 0, 'R21'], ['B2', 'EM', 0, 'R26'], ['EM', 'B5', 0, 'R26'],
];
const MOD_NODE = { transportation: 'TR', education: 'ED', healthcare: 'HC', energy: 'EN', agriculture: 'AG', emergency: 'EM', water: 'WA' };

function clipToBox(p, q, w, h) {
  const dx = q.x - p.x;
  const dy = q.y - p.y;
  const s = Math.min(Math.abs((w / 2) / (dx || 1e-6)), Math.abs((h / 2) / (dy || 1e-6)));
  return { x: p.x + dx * Math.min(s, 1), y: p.y + dy * Math.min(s, 1) };
}

function renderFlow() {
  const now = Date.now();
  let svg = '<defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#7fb69a"/></marker></defs>';
  for (const [a, b, off = 0, rid] of EDGES) {
    const A = NODES[a];
    const Bn = NODES[b];
    const len = Math.hypot(Bn.x - A.x, Bn.y - A.y);
    const nx = (-(Bn.y - A.y) / len) * off;
    const ny = ((Bn.x - A.x) / len) * off;
    const p1 = clipToBox({ x: A.x + nx, y: A.y + ny }, { x: Bn.x + nx, y: Bn.y + ny }, A.ext ? 130 : 136, 50);
    const p2 = clipToBox({ x: Bn.x + nx, y: Bn.y + ny }, { x: A.x + nx, y: A.y + ny }, Bn.ext ? 130 : 136, 50);
    const isHot = (hot.get(`${a}>${b}`) || 0) > now;
    svg += `<line class="edge ${rid ? 'ext' : ''} ${isHot ? 'hot' : ''}" x1="${p1.x}" y1="${p1.y}" x2="${p2.x}" y2="${p2.y}"/>`;
    if (rid && off >= 0) svg += `<text class="rid" x="${(p1.x + p2.x) / 2 + 4}" y="${(p1.y + p2.y) / 2 - 4}">${rid}</text>`;
  }
  for (const [k, n] of Object.entries(NODES)) {
    const w = n.ext ? 130 : 136;
    const st = !n.ext && S ? (S.agents.find((a) => a.code === k)?.state?.status || 'idle') : '';
    svg += `<g class="node ${n.ext ? 'ext' : ''}"><rect x="${n.x - w / 2}" y="${n.y - 25}" width="${w}" height="50"/>
      <text x="${n.x}" y="${n.y - (n.ext ? -4 : 2)}">${esc(n.t)}</text>${n.ext ? '' : `<text class="sub" x="${n.x}" y="${n.y + 15}">${esc(st)}</text>`}</g>`;
  }
  svg += '<text x="380" y="512" text-anchor="middle" class="rid">every step → platform (Global Agent Network) as agent_activity</text>';
  $('#flow').innerHTML = svg;
}

function markHot() {
  const now = Date.now();
  for (const a of activity.slice(0, 20)) {
    if (!a.counterpart_agent_id || a.status !== 'sending') continue;
    if (now - Date.parse(a.created_at) > 4000) continue;
    hot.set(`${CODE_OF[a.agent_id]}>${CODE_OF[a.counterpart_agent_id]}`, now + 2500);
  }
  for (const m of messages.slice(0, 15)) {
    if (!m.relationship_id || now - Date.parse(m.created_at) > 4000) continue;
    const partner = MOD_NODE[m.direction === 'out' ? m.target_module : m.source_module];
    const local = m.direction === 'out' ? CODE_OF[m.body.source_agent_id] : edgeLocalFor(partner);
    if (!partner || !local) continue;
    hot.set(m.direction === 'out' ? `${local}>${partner}` : `${partner}>${local}`, now + 2500);
  }
}
const edgeLocalFor = (partner) => ({ TR: 'B4', HC: 'B5', AG: 'B5', EM: 'B5', WA: 'B2', ED: 'B5', EN: 'B5' }[partner]);

// ---------------- residents & crew ----------------
function fillSelects() {
  const opts = S.bins.map((b) => `<option value="${esc(b.bin_id)}">${esc(b.bin_id)} · ${esc(b.name)}</option>`).join('');
  if (!$('#crewBin').options.length) {
    $('#crewBin').innerHTML = opts;
    $('#reportBin').innerHTML = `<option value="">(pick on map)</option>${opts}`;
    $('#summaryZone').innerHTML = S.zones.map((z) => `<option value="${esc(z.zone_id)}">${esc(z.zone_id)} ${esc(z.name)}</option>`).join('');
  }
}

function renderLists() {
  const st = (s) => `<span class="badge ${/reject|fail/.test(s) ? 'red' : /sched|accept|verified|resolved/.test(s) ? '' : 'gray'}">${esc(s)}</span>`;
  $('#medList').innerHTML = S.medical_pickups.map((m) => `<li>${esc(m.pickup_id)} · ${m.quantity_kg} kg · ${m.containers_count} containers ${st(m.state)} ${m.collection_ref ? esc(m.collection_ref) : ''}</li>`).join('') || '<li class="muted">none yet (run SCN-medical-waste)</li>';
  $('#orgList').innerHTML = [...S.organic_pickups.map((o) => `<li>pickup ${esc(o.pickup_id)} · ${o.weight_kg} kg ${esc(o.material)} ${st(o.state)}</li>`),
    ...S.intake_loads.map((l) => `<li>intake ${esc(l.load_id)} → ${esc(l.destination_facility_id)} · ${l.weight_kg} kg ${st(l.state)}</li>`)].join('') || '<li class="muted">none yet (run SCN-organic-intake)</li>';
  $('#sumList').innerHTML = S.summaries.map((s) => `<li>${esc(s.dataset_id)} · ${esc(s.zone_id)} · ${esc(s.material)} · <b>${s.weight_kg} kg</b> <span class="muted">${esc(s.window_start.slice(0, 16))} → ${esc(s.window_end.slice(11, 16))}</span></li>`).join('') || '<li class="muted">none yet</li>';
  $('#reportsTable').innerHTML = `<tr><th>Report</th><th>Category</th><th>Container</th><th>Reliability</th><th>State</th><th>Review</th><th>Time</th></tr>${
    S.reports.map((r) => `<tr><td><b>${esc(r.report_id)}</b><br><span class="muted">${esc(r.description)}</span></td><td>${esc(r.category)}<br><span class="muted">${esc(r.waste_type)}</span></td>
      <td>${esc(r.bin_id || '—')}</td><td>${r.reliability}</td><td>${st(r.report_state)}${r.merged_into ? `<br><span class="muted">→ ${esc(r.merged_into)}</span>` : ''}</td>
      <td>${r.review_rid ? `<span class="badge blue">${esc(r.review_rid)}</span>` : ''}</td><td>${timeOf(r.created_at)}</td></tr>`).join('')}`;
}

$('#fillRange').addEventListener('input', (e) => { $('#fillVal').textContent = e.target.value; });
$('#reportBin').addEventListener('change', (e) => {
  const b = S.bins.find((x) => x.bin_id === e.target.value);
  if (b) { $('#reportForm').lat.value = (b.lat + 0.0001).toFixed(5); $('#reportForm').lon.value = (b.lon + 0.0001).toFixed(5); }
});
$('#reportForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const out = $('#reportResult');
  try {
    const r = await api.post('/api/reports', { description: f.description.value, lat: Number(f.lat.value), lon: Number(f.lon.value), photo_name: f.photo_name.value || undefined });
    out.className = 'result';
    out.textContent = `${r.report_id}: ${r.category} (${r.waste_type})${r.bin_id ? ` at ${r.bin_id}` : ''} · ${r.report_state}${r.merged_into ? ` → merged into ${r.merged_into}` : ''}`;
    f.description.value = '';
  } catch (err) { out.className = 'result err'; out.textContent = err.message; }
});
$('#crewForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const out = $('#crewResult');
  try {
    const r = await api.post('/api/crew/readings', { bin_id: f.bin_id.value, fill_pct: Number(f.fill_pct.value), smoke: f.smoke.checked });
    out.className = 'result';
    out.textContent = r.smoke ? `Smoke at ${r.bin_id}: incident ${r.incident_id}, collection on hold, report ${r.report_id} sent to Emergency (R26)` : `${r.bin_id}: ${r.fill_pct}% (${r.status})`;
    f.smoke.checked = false;
  } catch (err) { out.className = 'result err'; out.textContent = err.message; }
});
$('#sortForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await api.get(`/api/sorting-guide?item=${encodeURIComponent(e.target.item.value)}`);
  $('#sortResult').textContent = `${r.waste_type}: ${r.advice}`;
});
$('#summaryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const out = $('#summaryResult');
  try {
    const r = await api.post('/api/summary/publish', { zone_id: f.zone_id.value, material: f.material.value });
    out.className = r.ok ? 'result' : 'result err';
    out.textContent = r.ok ? `Published ${r.payload.dataset_id}: ${r.payload.weight_kg} kg${r.comparison ? ` (change ${r.comparison.diff_kg} kg, ${r.comparison.change_pct}%)` : ''}` : `Not sent: ${r.error || r.reason_code}`;
  } catch (err) { out.className = 'result err'; out.textContent = err.message; }
});
$('#planBtn').addEventListener('click', async (e) => {
  e.target.disabled = true;
  try {
    const r = await api.post('/api/collection/plan', {});
    e.target.textContent = r.task_id ? `Route requested (${r.stops.length} stops)` : 'Nothing to collect';
  } catch (err) { e.target.textContent = err.message; }
  setTimeout(() => { e.target.disabled = false; e.target.textContent = 'Plan collection now'; }, 3000);
});
$('#holidayToggle').addEventListener('change', (e) => api.post('/api/holiday-mode', { on: e.target.checked }));
$('#resetBtn').addEventListener('click', async () => {
  if (!confirm('Reset the demo database to the starting data?')) return;
  await api.post('/api/reset');
  activity = []; lastActivityId = 0; messages = [];
  refresh();
});

// ---------------- integration ----------------
$('#hubCheckBtn').addEventListener('click', async () => {
  const box = $('#hubCheck');
  box.textContent = 'Checking…';
  const r = await api.get('/api/hub/check');
  box.innerHTML = `<b>${r.http_status === 200 ? '🟢 Hub reachable' : '🔴 Hub not reachable'}</b> · mode <code>${esc(r.mode)}</code> · ${esc(r.hub_url)} · cursor ${esc(r.cursor)}
    ${r.last_error ? `· last error: ${esc(r.last_error)}` : ''}<br>Enabled relationships: ${r.enabled_rids.map((x) => `<span class="badge">${esc(x)}</span>`).join(' ')}
    <br><span class="muted">A task or event on any other R ID is not sent; the adapter answers SERVICE_UNAVAILABLE (503) locally.</span>`;
});
$('#hubOutage').addEventListener('change', async (e) => {
  try {
    await api.post('/api/hub/outage', { on: e.target.checked });
    $('#hubCheck').textContent = e.target.checked
      ? 'Simulated Hub outage ON: sends retry with the same message_id (2 s, 10 s, 30 s), then fail visibly; failed events are resent when the Hub is back.'
      : 'Hub outage OFF. Failed events are resent with the same message_id on the next poll.';
  } catch (err) { $('#hubCheck').textContent = err.message; e.target.checked = false; }
});

async function loadIntegration() {
  const [rels, tasks] = await Promise.all([api.get('/api/relationships'), api.get('/api/tasks')]);
  $('#relTable').innerHTML = `<tr><th>R ID</th><th>Partner</th><th>Phase</th><th>Contracts (direction)</th><th>Msgs</th><th>Mock scenario</th><th>Partner test</th></tr>${
    rels.map((r) => `<tr><td><b>${r.rid}</b></td><td>${esc(r.partner)}</td><td><span class="badge ${r.phase.startsWith('PHASE 1') ? '' : 'blue'}">${esc(r.phase)}</span></td>
      <td>${r.contracts.map((c) => `<div><code>${esc(c.name)}</code> <span class="muted">${c.kind} · ${esc(c.from.split('.')[1])} → ${esc(c.to.split('.')[1])}</span></div>`).join('')}</td>
      <td>${r.messages}</td><td>${r.tests.map((t) => `<div>${esc(t.id)}: ${t.last ? `<span class="badge ${t.last.passed ? '' : 'red'}">${t.last.variant} ${t.last.passed ? 'pass' : 'fail'}</span>` : '<span class="muted">not run</span>'}</div>`).join('')}</td>
      <td><span class="badge gray">NOT TESTED</span></td></tr>`).join('')}`;
  $('#taskTable').innerHTML = `<tr><th>Time</th><th>Role</th><th>Task</th><th>R</th><th>With</th><th>Status</th></tr>${
    tasks.slice(0, 25).map((t) => `<tr><td>${timeOf(t.created_at)}</td><td>${esc(t.role)}</td><td><code>${esc(t.task_type)}</code></td><td>${esc(t.relationship_id)}</td>
      <td>${esc(t.counterpart_module)}</td><td><span class="badge ${/reject|fail|timeout|cancel/.test(t.status) ? 'red' : t.status === 'completed' ? '' : 'orange'}">${esc(t.status)}</span> ${esc(t.reason_code || '')}</td></tr>`).join('')}`;
  renderMessages();
}

function renderMessages() {
  const showFleet = $('#showFleet').checked;
  const rows = messages.map((m, i) => ({ m, i })).filter(({ m }) => showFleet || m.name !== 'waste.fleet.position').slice(0, 60).map(({ m, i }) => `<tr class="click" data-i="${i}"><td>${timeOf(m.created_at)}</td><td>${m.direction === 'out' ? '⬆ out' : '⬇ in'}</td>
    <td>${esc(m.message_type)}</td><td><code>${esc(m.name)}</code></td><td>${esc(m.relationship_id || 'platform')}</td>
    <td>${esc(m.direction === 'out' ? m.target_module : m.source_module)}</td><td>${esc(m.status || '')}</td><td class="muted">${esc(m.outcome)}</td></tr>`).join('');
  $('#msgTable').innerHTML = `<tr><th>Time</th><th>Dir</th><th>Type</th><th>Contract</th><th>R</th><th>Partner</th><th>Status</th><th>Outcome</th></tr>${rows}`;
  $('#msgTable').querySelectorAll('tr.click').forEach((tr) => tr.addEventListener('click', () => {
    $('#jsonView').textContent = JSON.stringify(messages[Number(tr.dataset.i)].body, null, 2);
  }));
}

// ---------------- scenarios ----------------
async function loadScenarios() {
  const list = await api.get('/api/scenarios');
  $('#scenarioCards').innerHTML = list.map((s) => `<div class="card scn" id="scn-${s.id}">
    <h2><span>${esc(s.title)} <span class="ar">${esc(s.title_ar)}</span></span><span class="badge blue">${esc(s.rids)}</span></h2>
    <code>${esc(s.id)}</code>
    <p><b>Flow:</b> ${esc(s.flow)}</p><p><b>Acceptance:</b> ${esc(s.accept)}</p><p><b>Failure path:</b> ${esc(s.failure)}</p>
    <div class="actions"><button class="btn" data-run="${s.id}" data-v="success">▶ Run success</button><button class="btn ghost" data-run="${s.id}" data-v="failure">▶ Run failure</button></div>
    <div class="out">${scenarioResult(s.last)}</div></div>`).join('');
  $('#scenarioCards').querySelectorAll('[data-run]').forEach((b) => b.addEventListener('click', async () => {
    const card = $(`#scn-${b.dataset.run}`);
    card.querySelectorAll('button').forEach((x) => { x.disabled = true; });
    card.querySelector('.out').innerHTML = '<p class="muted">Running… watch the AI Agents tab and the map.</p>';
    try {
      const r = await api.post(`/api/scenarios/${b.dataset.run}/run`, { variant: b.dataset.v });
      card.querySelector('.out').innerHTML = scenarioResult(r);
    } catch (err) { card.querySelector('.out').innerHTML = `<p class="result err">${esc(err.message)}</p>`; }
    card.querySelectorAll('button').forEach((x) => { x.disabled = false; });
  }));
}
function scenarioResult(r) {
  if (!r) return '<p class="muted">Not run yet.</p>';
  return `<p><span class="badge ${r.passed ? '' : 'red'}">${r.variant} · ${r.passed ? 'PASSED' : 'FAILED'}</span> <span class="muted">${timeOf(r.at)}</span></p>
    <ul>${r.checks.map((c) => `<li class="${c.pass ? 'pass' : 'fail'}">${esc(c.name)} ${c.detail ? `<span>· ${esc(typeof c.detail === 'string' ? c.detail : JSON.stringify(c.detail))}</span>` : ''}</li>`).join('')}</ul>`;
}

// ---------------- polling ----------------
async function refresh() {
  try {
    S = await api.get('/api/state');
    const newAct = await api.get(`/api/activity?since=${lastActivityId}`);
    if (newAct.length) { lastActivityId = newAct[0].id; activity = [...newAct, ...activity].slice(0, 300); }
    messages = await api.get('/api/messages?limit=80');
    renderHeader(); renderKpis(); renderBins(); fillSelects(); renderLists(); renderAgents(); renderFeeds();
    markHot(); renderFlow(); drawMap();
    if ($('#view-integration').classList.contains('active')) loadIntegration();
  } catch (err) {
    $('#hubPill').className = 'pill bad';
    $('#hubPill').textContent = 'server offline';
  }
}

initMap();
refresh();
setInterval(refresh, 1500);
document.addEventListener('change', (e) => { if (e.target.id === 'showFleet') renderMessages(); });
