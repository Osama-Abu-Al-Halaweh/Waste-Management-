// Case Runner page: JSON playback and manual entry share POST /api/cases/run and the same workflow.
// Uses $, esc, api, timeOf and S from app.js.
const CASE_STATE = { last: null, manualBins: [] };
const DECISION_STYLE = { ROUTE_ACCEPTED: 'ok', ROUTE_REJECTED: 'bad', ROUTE_UNAVAILABLE: 'warn', NO_COLLECTION_NEEDED: 'ok', WAITING: 'warn' };
const decisionText = (d) => (I18N.en[`o.${d}`] ? t(`o.${d}`) : d);

// ---------- sub tabs ----------
document.querySelectorAll('.subtab').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.subtab').forEach((x) => x.classList.toggle('active', x === b));
  document.querySelectorAll('.sub').forEach((s) => s.classList.toggle('active', s.id === `sub-${b.dataset.sub}`));
}));

function errorMessage(err) {
  if (err.code === 'INVALID_JSON') {
    const m = /line (\d+), column (\d+)/.exec(err.message || '');
    const detail = /:\s*(.+?)\.\s*Nothing was changed/.exec(err.message || '');
    return `${t('err.json', { where: m ? t('err.where', { l: m[1], c: m[2] }) : '' })}${detail ? ` (${detail[1]})` : ''}`;
  }
  if (err.code === 'INVALID_CASE') return t('err.case', { n: err.details?.errors?.length || '?' });
  return err.message;
}
function showError(err) {
  CASE_STATE.error = err;
  const box = $('#caseError');
  const list = err.details?.errors?.length ? `<ul dir="ltr">${err.details.errors.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  box.innerHTML = `<b>${esc(err.code || 'ERROR')}</b> · ${esc(errorMessage(err))}${list}`;
  box.hidden = false;
}
function clearError() { $('#caseError').hidden = true; CASE_STATE.error = null; }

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
  button.textContent = t('case.running');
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
  $('#manualBins').innerHTML = `<tr><th>${t('m.use')}</th><th>${t('th.container')}</th><th>${t('m.fill')}</th><th>${t('m.rate')}</th></tr>${bins.map((b) => {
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
  sel.innerHTML = `<option value="">${t('m.first_stop')}</option>${ids.map((id) => `<option ${id === keep ? 'selected' : ''}>${esc(id)}</option>`).join('')}`;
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
    showError({ code: 'COPY', message: t('case.cannot_copy', { err: err.message }) });
  }
});

// ---------- result ----------
const chips = (ids, repeated = []) => `<div class="chips" dir="ltr">${(ids || []).map((id, k) => `${k ? '<span class="chip arrow">→</span>' : ''}<span class="chip ${repeated.includes(id) ? 'rep' : ''}">${esc(id)}</span>`).join('') || `<span class="muted">${t('o.none')}</span>`}</div>`;

function renderCase(r) {
  const o = r.outcome;
  const rep = o.repeated_stop_ids || [];
  $('#caseMeta').textContent = `${r.source === 'manual' ? t('o.manual') : `JSON: ${r.file_name || ''}`} · ${r.case_id} · run ${r.run_id.slice(0, 8)}`;
  const reason = isAr() ? outcomeTextAr(o, 'reason') : o.reason;
  const next = isAr() ? outcomeTextAr(o, 'next') : o.next_action;
  const attempts = (o.attempts || []).map((a) => `<li class="${a.decision}"><b>${t('o.attempt', { n: a.attempt })}${a.retry ? ` ${t('o.retry')}` : ''}: ${esc(decisionText(a.decision))}</b>
      ${a.route_id ? `· ${esc(a.route_id)}` : ''} ${a.reason_code ? `· <code>${esc(a.reason_code)}</code>` : ''}<br>${a.ordered_stop_ids ? chips(a.ordered_stop_ids, (a.repeated_stops || []).map((d) => d.stop_id)) : ''}</li>`).join('');
  $('#caseOutcome').innerHTML = `
    <div class="decision ${DECISION_STYLE[o.decision] || 'warn'}"><span>${esc(decisionText(o.decision))}</span>
      <small dir="ltr">${o.reason_code ? esc(o.reason_code) : t('o.no_code')}</small></div>
    ${rep.length ? `<p><b>${t('o.repeated')}</b> ${o.repeated_stops.map((d) => `<span class="chip rep" dir="ltr">${esc(d.stop_id)} × ${d.times}</span>`).join(' ')}</p>` : ''}
    <dl class="kv">
      <dt>${t('o.why')}</dt><dd>${esc(reason)}</dd>
      <dt>${t('o.next')}</dt><dd>${esc(next)}</dd>
      <dt>${t('o.requested')}</dt><dd>${chips(o.requested_stop_ids)}</dd>
      <dt>${t('o.returned')}</dt><dd>${o.ordered_stop_ids?.length ? chips(o.ordered_stop_ids, rep) : `<span class="muted">${t('o.no_route')}</span>`}</dd>
      <dt>${t('o.load')}</dt><dd>${o.load_kg ?? '—'} / ${o.capacity_kg ?? '—'} ${t('unit.kg')}${o.dropped_stops?.length ? ` · ${t('o.left')}: ${o.dropped_stops.map((d) => esc(d.bin_id)).join(', ')}` : ''}</dd>
      <dt>${t('o.avoided')}</dt><dd>${(o.avoid_segment_ids || []).map(esc).join(', ') || t('o.none')}</dd>
      <dt>${t('o.final')}</dt><dd><b>${esc(decisionText(o.final_decision))}</b>${o.final_route_id ? ` · ${esc(o.final_route_id)}` : ''}</dd>
    </dl>
    <h3>${t('o.attempts')}</h3><ul class="attempts">${attempts || `<li>${t('o.none')}</li>`}</ul>
    <p class="muted">${t('o.sim')} <span dir="ltr">${esc(r.simulation_time)}</span> · Hub ${esc(r.hub_mode)} · <span dir="ltr">${esc(r.version?.version || '')}${r.version?.commit_short ? ` @ ${esc(r.version.commit_short)}` : ''}</span>
      · <a href="/api/cases/runs/${r.run_id}" download="run_${r.case_id}_${r.run_id.slice(0, 8)}.json">${t('o.download')}</a></p>
    ${(r.notes || []).map((n) => `<p class="muted">ℹ ${esc(n)}</p>`).join('')}`;

  const i = r.inputs;
  const kg = t('unit.kg');
  $('#caseInputs').innerHTML = `<dl class="kv">
      <dt>${t('in.sim')}</dt><dd dir="ltr">${esc(r.simulation_time)}</dd>
      <dt>${t('in.truck')}</dt><dd>${esc(i.truck.truck_id)} · ${t('in.capacity')} ${i.truck.capacity_kg} ${kg} · ${t('in.load')} ${i.truck.load_kg} ${kg}</dd>
      <dt>${t('in.closures')}</dt><dd>${i.road_closures.map(esc).join(', ') || t('o.none')}</dd>
      <dt>${t('in.report')}</dt><dd>${i.resident_report ? `<bdi>${esc(i.resident_report.description)}</bdi> <span class="muted">(${i.resident_report.lat}, ${i.resident_report.lon})</span>${r.resident_report ? `<br><span class="muted" dir="ltr">→ ${esc(r.resident_report.report_id)} · ${esc(r.resident_report.category)} @ ${esc(r.resident_report.bin_id || '—')}</span>` : ''}` : t('o.none')}</dd>
      <dt>${t('in.horizon')}</dt><dd>${i.horizon_h} ${t('unit.h')} / ${i.holiday_mode ? t('in.on') : t('in.off')}</dd>
      <dt>${t('in.t5')}</dt><dd dir="ltr">${esc(i.transportation_response.mode)}${i.transportation_response.duplicate_stop_id ? ` · ${esc(i.transportation_response.duplicate_stop_id)}` : ''}</dd>
    </dl>
    <table class="table small"><tr><th>${t('th.container')}</th><th>${t('m.fill')}</th><th>${t('m.rate')}</th><th>${t('in.priority')}</th></tr>
      ${i.bin_readings.map((b) => { const p = r.prioritized_stops.find((s) => s.bin_id === b.bin_id); return `<tr><td>${esc(b.bin_id)}</td><td>${b.fill_pct}</td><td>${b.rate_pct_per_h}</td><td>${p ? `${p.priority} (${t('in.full_in', { h: p.hours_to_full })})` : `<span class="muted">${t('in.not_selected')}</span>`}</td></tr>`; }).join('')}</table>`;

  const cmp = r.comparison;
  $('#caseCompare').innerHTML = cmp ? `<p class="${cmp.pass ? 'pass' : 'fail'}">${cmp.pass ? t('cmp.match') : t('cmp.differ')}</p>
    <table class="table small"><tr><th>${t('cmp.field')}</th><th>${t('cmp.expected')}</th><th>${t('cmp.actual')}</th><th></th></tr>
    ${cmp.checks.map((c) => `<tr><td>${esc(c.field)}</td><td dir="ltr"><code>${esc(JSON.stringify(c.expected))}</code></td><td dir="ltr"><code>${esc(JSON.stringify(c.actual))}</code></td><td class="${c.pass ? 'pass' : 'fail'}">${c.pass ? '✔' : '✘'}</td></tr>`).join('')}</table>`
    : `<p class="muted">${t('cmp.manual')}</p>`;
  renderEquivalence(r.equivalence);

  $('#caseAgents').innerHTML = r.agents.map((a) => `<div class="col ${a.participated ? '' : 'off'}"><h3>${a.participated ? '✔' : '—'} ${esc(a.code)} ${esc(agentName(a.code, a.display_name))}</h3>
    <ol>${a.actions.map((x) => `<li><span class="badge ${x.status === 'error' ? 'red' : x.status === 'waiting' ? 'orange' : ''}">${esc(stLabel(x.status))}</span> <bdi>${esc(x.summary)}</bdi></li>`).join('') || `<li class="muted">${t('ag.none')}</li>`}</ol></div>`).join('');

  $('#caseMsgs').innerHTML = `<tr><th>${t('msg.dir')}</th><th>${t('msg.contract')}</th><th>${t('msg.type')}</th><th>R</th><th>${t('msg.partner')}</th><th>${t('msg.status')}</th><th>${t('msg.outcome')}</th></tr>${r.partner_messages.map((m, k) => `<tr class="click" data-k="${k}">
    <td>${m.direction === 'out' ? t('msg.out') : t('msg.in')}</td><td><code>${esc(m.name)}</code></td><td>${esc(m.message_type)}</td><td>${esc(m.relationship_id || '')}</td>
    <td>${esc(m.partner)}</td><td>${esc(m.status || '')}</td><td class="muted">${esc(m.outcome)}</td></tr>`).join('')}`;
  $('#caseMsgs').querySelectorAll('tr.click').forEach((tr) => tr.addEventListener('click', () => {
    const pre = $('#caseJson');
    pre.hidden = false;
    pre.textContent = JSON.stringify(r.partner_messages[Number(tr.dataset.k)].body, null, 2);
  }));
}

function renderEquivalence(eq) {
  $('#caseEquiv').innerHTML = eq
    ? `<span class="badge ${eq.same_decision ? '' : 'red'}">${t('eq.badge', { id: esc(eq.json_case_id), inputs: eq.same_inputs ? t('eq.same_f') : t('eq.different_f'), decision: eq.same_decision ? `${t('eq.same')} ✔` : `${t('eq.different')} ✘` })}</span>`
    : `<span class="muted">${t('eq.none')}</span>`;
}

// ---------- language switch ----------
document.addEventListener('langchange', () => {
  if (S) {
    const c = manualCase();
    fillManual(c);
  }
  if (CASE_STATE.last) renderCase(CASE_STATE.last);
  else $('#caseOutcome').innerHTML = `<p class="muted">${t('case.no_run')}</p>`;
  if (CASE_STATE.error) showError(CASE_STATE.error);
});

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
