// Case Runner page: JSON playback and manual entry share POST /api/cases/run and the same workflow.
// Uses $, esc, api, timeOf and S from app.js.
const CASE_STATE = { last: null, manualBins: [] };
const DECISION_STYLE = { ROUTE_ACCEPTED: 'ok', ROUTE_REJECTED: 'bad', ROUTE_UNAVAILABLE: 'warn', NO_COLLECTION_NEEDED: 'ok', WAITING: 'warn' };
const DECISION_TEXT = {
  ROUTE_ACCEPTED: 'Route accepted',
  ROUTE_REJECTED: 'Route rejected',
  ROUTE_UNAVAILABLE: 'No route: service unavailable',
  NO_COLLECTION_NEEDED: 'No collection needed',
  WAITING: 'Waiting for Transportation',
};

// ---------- sub tabs ----------
document.querySelectorAll('.subtab').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.subtab').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.sub').forEach((s) => s.classList.toggle('active', s.id === `sub-${b.dataset.sub}`));
}));

function showError(err) {
  const box = $('#caseError');
  const list = err.details?.errors?.length ? `<ul>${err.details.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  box.innerHTML = `<b>${esc(err.code || 'ERROR')}</b> · ${esc(err.message)}${list}`;
  box.hidden = false;
}
function clearError() { $('#caseError').hidden = true; }

async function postCase(body) {
  const r = await fetch('/api/cases/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw { code: data.error?.code, message: data.error?.message || `HTTP ${r.status}`, details: data.error?.details };
  return data;
}

async function runAndShow(body, button) {
  clearError();
  const old = button.textContent;
  button.disabled = true;
  button.textContent = 'Running… (agents are working)';
  try {
    const result = await postCase(body);
    CASE_STATE.last = result;
    renderCase(result);
  } catch (err) {
    // The previous result stays on screen: the server changed nothing.
    showError(err);
  } finally {
    button.disabled = false;
    button.textContent = old;
  }
}

// ---------- JSON playback ----------
async function loadCaseList() {
  const list = await api.get('/api/cases');
  $('#caseSelect').innerHTML = list.map((c) => `<option value="${esc(c.file)}">${esc(c.file)} · ${esc(c.title || c.case_id || '')}</option>`).join('');
}
$('#caseLoadBtn').addEventListener('click', async () => {
  clearError();
  const file = $('#caseSelect').value;
  $('#caseText').value = await fetch(`/cases/${encodeURIComponent(file)}`).then((r) => r.text());
  $('#caseText').dataset.file = file;
});
$('#caseFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  if (!f) return;
  clearError();
  $('#caseText').value = await f.text();
  $('#caseText').dataset.file = f.name;
  e.target.value = '';
});
$('#caseRunJson').addEventListener('click', (e) => runAndShow({ source: 'json', file_name: $('#caseText').dataset.file || 'pasted.json', text: $('#caseText').value }, e.target));

// ---------- manual entry ----------
function manualBinsTable(values) {
  const bins = S ? S.bins : [];
  const map = new Map((values || []).map((r) => [r.bin_id, r]));
  $('#manualBins').innerHTML = `<tr><th>Use</th><th>Container</th><th>Fill %</th><th>Rate %/h</th></tr>${bins.map((b) => {
    const v = map.get(b.bin_id);
    return `<tr><td><input type="checkbox" data-bin="${esc(b.bin_id)}" ${v ? 'checked' : ''}></td><td>${esc(b.bin_id)}<br><span class="muted">${esc(b.name)}</span></td>
      <td><input type="number" min="0" max="100" step="1" data-fill="${esc(b.bin_id)}" value="${v ? v.fill_pct : b.fill_pct}"></td>
      <td><input type="number" min="0" step="0.5" data-rate="${esc(b.bin_id)}" value="${v ? (v.rate_pct_per_h ?? 2) : 2}"></td></tr>`;
  }).join('')}`;
  $('#manualBins').querySelectorAll('input[type=checkbox]').forEach((c) => c.addEventListener('change', fillDupSelect));
  fillDupSelect();
}
function fillDupSelect(selected) {
  const ids = [...$('#manualBins').querySelectorAll('input[type=checkbox]:checked')].map((c) => c.dataset.bin);
  const sel = $('#manualForm').dup_stop;
  const keep = typeof selected === 'string' ? selected : sel.value;
  sel.innerHTML = `<option value="">(first stop)</option>${ids.map((id) => `<option ${id === keep ? 'selected' : ''}>${esc(id)}</option>`).join('')}`;
}

function manualCase() {
  const f = $('#manualForm');
  const num = (v) => (v === '' ? NaN : Number(v));
  const readings = [...$('#manualBins').querySelectorAll('input[type=checkbox]:checked')].map((c) => ({
    bin_id: c.dataset.bin,
    fill_pct: num($(`#manualBins [data-fill="${c.dataset.bin}"]`).value),
    rate_pct_per_h: num($(`#manualBins [data-rate="${c.dataset.bin}"]`).value),
  }));
  const t5 = { mode: f.t5_mode.value };
  if (t5.mode === 'duplicate_stop' && f.dup_stop.value) t5.duplicate_stop_id = f.dup_stop.value;
  return {
    case_format: 'waste.case.v1',
    case_id: 'MANUAL-ENTRY',
    title: 'Manual entry',
    scenario_id: 'SCN-waste-market',
    relationship_id: 'R06',
    simulation_time: f.simulation_time.value.trim(),
    inputs: {
      truck: { truck_id: 'TRUCK-DEMO-01', capacity_kg: num(f.capacity_kg.value), load_kg: num(f.load_kg.value) },
      bin_readings: readings,
      road_closures: f.closed.checked ? ['SEG-DEMO-01'] : [],
      resident_report: f.has_report.checked ? { description: f.report_description.value, lat: num(f.report_lat.value), lon: num(f.report_lon.value) } : null,
      horizon_h: num(f.horizon_h.value),
      holiday_mode: f.holiday_mode.checked,
      transportation_response: t5,
    },
  };
}

function fillManual(c) {
  const f = $('#manualForm');
  const i = c.inputs || {};
  f.simulation_time.value = c.simulation_time || '';
  f.horizon_h.value = i.horizon_h ?? 4;
  f.capacity_kg.value = i.truck?.capacity_kg ?? '';
  f.load_kg.value = i.truck?.load_kg ?? 0;
  f.closed.checked = (i.road_closures || []).includes('SEG-DEMO-01');
  f.holiday_mode.checked = !!i.holiday_mode;
  f.has_report.checked = !!i.resident_report;
  if (i.resident_report) {
    f.report_description.value = i.resident_report.description;
    f.report_lat.value = i.resident_report.lat;
    f.report_lon.value = i.resident_report.lon;
  }
  f.t5_mode.value = i.transportation_response?.mode || 'route';
  manualBinsTable(i.bin_readings || []);
  fillDupSelect(i.transportation_response?.duplicate_stop_id || '');
}

$('#manualForm').addEventListener('submit', (e) => {
  e.preventDefault();
  runAndShow({ source: 'manual', case: manualCase() }, e.target.querySelector('button[type=submit]'));
});
$('#manualDownload').addEventListener('click', () => {
  const blob = new Blob([`${JSON.stringify(manualCase(), null, 2)}\n`], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'manual_case.json';
  a.click();
});
$('#caseToManual').addEventListener('click', () => {
  clearError();
  try {
    fillManual(JSON.parse($('#caseText').value));
    document.querySelector('.subtab[data-sub=manual]').click();
  } catch (err) {
    showError({ code: 'INVALID_JSON', message: `Cannot copy: the text is not valid JSON (${err.message}).` });
  }
});

// ---------- result ----------
const chips = (ids, repeated = []) => `<div class="chips">${(ids || []).map((id, k) => `${k ? '<span class="chip arrow">→</span>' : ''}<span class="chip ${repeated.includes(id) ? 'rep' : ''}">${esc(id)}</span>`).join('') || '<span class="muted">none</span>'}</div>`;

function renderCase(r) {
  const o = r.outcome;
  const rep = o.repeated_stop_ids || [];
  $('#caseMeta').textContent = `${r.source === 'manual' ? 'Manual entry' : `JSON: ${r.file_name || ''}`} · ${r.case_id} · run ${r.run_id.slice(0, 8)}`;
  const attempts = (o.attempts || []).map((a) => `<li class="${a.decision}"><b>Attempt ${a.attempt}${a.retry ? ' (retry)' : ''}: ${esc(DECISION_TEXT[a.decision] || a.decision)}</b>
      ${a.route_id ? `· ${esc(a.route_id)}` : ''} ${a.reason_code ? `· <code>${esc(a.reason_code)}</code>` : ''}<br>${a.ordered_stop_ids ? chips(a.ordered_stop_ids, (a.repeated_stops || []).map((d) => d.stop_id)) : ''}</li>`).join('');
  $('#caseOutcome').innerHTML = `
    <div class="decision ${DECISION_STYLE[o.decision] || 'warn'}"><span>${esc(DECISION_TEXT[o.decision] || o.decision)}</span>
      <small>${o.reason_code ? esc(o.reason_code) : 'no failure code'}</small></div>
    ${rep.length ? `<p><b>Repeated stop:</b> ${o.repeated_stops.map((d) => `<span class="chip rep">${esc(d.stop_id)} × ${d.times}</span>`).join(' ')}</p>` : ''}
    <dl class="kv">
      <dt>Why</dt><dd>${esc(o.reason)}</dd>
      <dt>What happens next</dt><dd>${esc(o.next_action)}</dd>
      <dt>Requested stops (B4)</dt><dd>${chips(o.requested_stop_ids)}</dd>
      <dt>T5 returned</dt><dd>${o.ordered_stop_ids?.length ? chips(o.ordered_stop_ids, rep) : '<span class="muted">no route</span>'}</dd>
      <dt>Truck load</dt><dd>${o.load_kg ?? '—'} / ${o.capacity_kg ?? '—'} kg${o.dropped_stops?.length ? ` · left for next trip: ${o.dropped_stops.map((d) => esc(d.bin_id)).join(', ')}` : ''}</dd>
      <dt>Avoided segments</dt><dd>${(o.avoid_segment_ids || []).map(esc).join(', ') || 'none'}</dd>
      <dt>Final result</dt><dd><b>${esc(DECISION_TEXT[o.final_decision] || o.final_decision)}</b>${o.final_route_id ? ` · ${esc(o.final_route_id)}` : ''}</dd>
    </dl>
    <h3>Attempts</h3><ul class="attempts">${attempts || '<li>none</li>'}</ul>
    <p class="muted">Simulation time ${esc(r.simulation_time)} · Hub ${esc(r.hub_mode)} · ${esc(r.version?.version || '')}${r.version?.commit_short ? ` @ ${esc(r.version.commit_short)}` : ''}
      · <a href="/api/cases/runs/${r.run_id}" download="run_${r.case_id}_${r.run_id.slice(0, 8)}.json">Download run log</a></p>
    ${(r.notes || []).map((n) => `<p class="muted">ℹ ${esc(n)}</p>`).join('')}`;

  const i = r.inputs;
  $('#caseInputs').innerHTML = `<dl class="kv">
      <dt>Simulation time</dt><dd>${esc(r.simulation_time)}</dd>
      <dt>Truck</dt><dd>${esc(i.truck.truck_id)} · capacity ${i.truck.capacity_kg} kg · load ${i.truck.load_kg} kg</dd>
      <dt>Road closures (T2)</dt><dd>${i.road_closures.map(esc).join(', ') || 'none'}</dd>
      <dt>Resident report (B2)</dt><dd>${i.resident_report ? `${esc(i.resident_report.description)} <span class="muted">(${i.resident_report.lat}, ${i.resident_report.lon})</span>${r.resident_report ? `<br><span class="muted">→ ${esc(r.resident_report.report_id)} · ${esc(r.resident_report.category)} at ${esc(r.resident_report.bin_id || '—')}</span>` : ''}` : 'none'}</dd>
      <dt>Horizon / Eid mode</dt><dd>${i.horizon_h} h / ${i.holiday_mode ? 'on' : 'off'}</dd>
      <dt>T5 answer (mock)</dt><dd>${esc(i.transportation_response.mode)}${i.transportation_response.duplicate_stop_id ? ` · ${esc(i.transportation_response.duplicate_stop_id)}` : ''}</dd>
    </dl>
    <table class="table small"><tr><th>Container</th><th>Fill %</th><th>Rate %/h</th><th>B3 priority</th></tr>
      ${i.bin_readings.map((b) => { const p = r.prioritized_stops.find((s) => s.bin_id === b.bin_id); return `<tr><td>${esc(b.bin_id)}</td><td>${b.fill_pct}</td><td>${b.rate_pct_per_h}</td><td>${p ? `${p.priority} (full in ${p.hours_to_full} h)` : '<span class="muted">not selected</span>'}</td></tr>`; }).join('')}</table>`;

  const cmp = r.comparison;
  $('#caseCompare').innerHTML = cmp ? `<p class="${cmp.pass ? 'pass' : 'fail'}">${cmp.pass ? '✔ Actual result matches the expected result' : '✘ Actual result differs from the expected result'}</p>
    <table class="table small"><tr><th>Field</th><th>Expected</th><th>Actual</th><th></th></tr>
    ${cmp.checks.map((c) => `<tr><td>${esc(c.field)}</td><td><code>${esc(JSON.stringify(c.expected))}</code></td><td><code>${esc(JSON.stringify(c.actual))}</code></td><td class="${c.pass ? 'pass' : 'fail'}">${c.pass ? '✔' : '✘'}</td></tr>`).join('')}</table>`
    : '<p class="muted">This input has no "expected" block (manual entry). The badge above compares it with the last JSON run.</p>';
  renderEquivalence(r.equivalence);

  $('#caseAgents').innerHTML = r.agents.map((a) => `<div class="col ${a.participated ? '' : 'off'}"><h3>${a.participated ? '✔' : '—'} ${esc(a.code)} ${esc(a.display_name)}</h3>
    <ol>${a.actions.map((x) => `<li><span class="badge ${x.status === 'error' ? 'red' : x.status === 'waiting' ? 'orange' : ''}">${esc(x.status)}</span> ${esc(x.summary)}</li>`).join('') || '<li class="muted">did not take part</li>'}</ol></div>`).join('');

  $('#caseMsgs').innerHTML = `<tr><th>Dir</th><th>Contract</th><th>Type</th><th>R</th><th>Partner</th><th>Status</th><th>Outcome</th></tr>${r.partner_messages.map((m, k) => `<tr class="click" data-k="${k}">
    <td>${m.direction === 'out' ? '⬆ out' : '⬇ in'}</td><td><code>${esc(m.name)}</code></td><td>${esc(m.message_type)}</td><td>${esc(m.relationship_id || '')}</td>
    <td>${esc(m.partner)}</td><td>${esc(m.status || '')}</td><td class="muted">${esc(m.outcome)}</td></tr>`).join('')}`;
  $('#caseMsgs').querySelectorAll('tr.click').forEach((tr) => tr.addEventListener('click', () => {
    const pre = $('#caseJson');
    pre.hidden = false;
    pre.textContent = JSON.stringify(r.partner_messages[Number(tr.dataset.k)].body, null, 2);
  }));
}

function renderEquivalence(eq) {
  $('#caseEquiv').innerHTML = eq
    ? `<span class="badge ${eq.same_decision ? '' : 'red'}">JSON (${esc(eq.json_case_id)}) vs manual: inputs ${eq.same_inputs ? 'same' : 'different'} · decision ${eq.same_decision ? 'same ✔' : 'different ✘'}</span>`
    : '<span class="muted">Run the same inputs as JSON and manually to compare.</span>';
}

// ---------- start ----------
(async () => {
  await loadCaseList();
  const wait = setInterval(async () => {
    if (!S) return;
    clearInterval(wait);
    const first = $('#caseSelect').value;
    if (first) {
      const text = await fetch(`/cases/${encodeURIComponent(first)}`).then((r) => r.text());
      $('#caseText').value = text;
      $('#caseText').dataset.file = first;
      fillManual(JSON.parse(text));
    } else manualBinsTable([]);
    const last = await api.get('/api/cases/last');
    const show = last.json || last.manual;
    if (show) { CASE_STATE.last = show; renderCase(show); }
  }, 200);
})();
