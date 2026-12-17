// Scenario runner for the Waste scenario assignments (Shared Technical Reference §10, 07_Waste.pdf §5).
// In HUB_MODE=mock the partner side is simulated; each run records pass/fail checks, so the team
// can show success AND negative paths. Joint tests with the real partner teams are still required.
const { uuid, isoNow } = require('./envelope');
const { FIX } = require('./agents/B5_coordination');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, timeoutMs = 12000, every = 200) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const v = fn();
    if (v) return v;
    await sleep(every);
  }
  return null;
}

const SCENARIOS = [
  { id: 'SCN-waste-market', rids: 'R06', title: 'Market waste collection', title_ar: 'جمع نفايات السوق', flow: 'B1/B2/B3 prioritize bins -> B4 requests multi-stop route; T1/T2 send traffic/closures; T5 result -> B4; B4 checks load, B5 coordinates simulated crew.', accept: 'Every stop once; no closed segment; capacity respected.', failure: 'T5 returns a duplicate stop -> B4 rejects the result and asks again.' },
  { id: 'SCN-water-road-01', rids: 'R06', title: 'Road closure during collection', title_ar: 'إغلاق طريق أثناء الجمع', flow: 'T2 publishes road.closed (higher version) -> B4 replans the active route -> T2 road.reopened.', accept: 'Road version increases; valid alternative; old route replaced.', failure: 'An old (lower) road version is ignored.' },
  { id: 'SCN-waste-learning', rids: 'R24', title: 'Waste learning lab', title_ar: 'وزن النفايات والتعليم', flow: 'B5 publishes two comparable material weights to ED1.', accept: '55-40=15 kg; 37.5%; reject mismatched material/unit.', failure: 'A plastic snapshot is not comparable with organic -> not sent.' },
  { id: 'SCN-bin-smoke', rids: 'R26', title: 'Bin smoke report', title_ar: 'اشتباه دخان حاوية', flow: 'B1 incident -> B2 review task -> C1; C3 collection_hold -> B5; release only after confirmed safe state.', accept: 'Suspected smoke is not confirmed fire; collection stays held until reviewed.', failure: 'Hold lifted while incident still responding -> bin stays held.' },
  { id: 'SCN-drain-report', rids: 'R21', title: 'Blocked drain report', title_ar: 'بلاغ تصريف مغلق', flow: 'B2 sends report review task to W5; W5 returns classification and reason.', accept: 'Verified/rejected based on evidence; no contamination inferred.', failure: 'W5 rejects the report -> report_state rejected.' },
  { id: 'SCN-medical-waste', rids: 'R12', title: 'Medical waste pickup', title_ar: 'نفايات طبية', flow: 'H5 sends ready event and collection task; B5 validates approval, dedicated capacity and fixture; returns synthetic scheduled result.', accept: 'No ordinary truck; missing approval/dedicated capacity rejected.', failure: 'No Waste operator approval -> rejected APPROVAL_REQUIRED; 25 kg -> INSUFFICIENT_CAPACITY.' },
  { id: 'SCN-organic-intake', rids: 'R28 R17', title: 'Organic residue intake', title_ar: 'استلام بقايا عضوية', flow: 'A5 requests sorted organic pickup from B5; B5 accepts within capacity; B5 requests E5 mock facility intake; E5 returns accepted weight.', accept: '30 kg accepted within 50 kg; mixed/medical rejected; no energy production.', failure: 'Mixed material pickup rejected; medical load rejected by E5.' },
];

class ScenarioRunner {
  constructor(ctx) { this.ctx = ctx; this.running = new Set(); }

  list() {
    return SCENARIOS.map((s) => ({ ...s, last: JSON.parse(this.ctx.q.kvGet(`scenario:${s.id}`, 'null')) }));
  }

  async run(id, variant = 'success') {
    const def = SCENARIOS.find((s) => s.id === id);
    if (!def) throw Object.assign(new Error(`unknown scenario ${id}`), { status: 404 });
    if (this.ctx.adapter.mode !== 'mock') {
      throw Object.assign(new Error('Scenario automation needs HUB_MODE=mock. In live mode run it together with the partner team.'), { status: 409 });
    }
    if (this.running.has(id)) throw Object.assign(new Error(`${id} is already running`), { status: 409 });
    this.running.add(id);
    const checks = [];
    const check = (name, pass, detail = '') => checks.push({ name, pass: !!pass, detail });
    const ex = { correlation_id: uuid(), scenario_id: id };
    try {
      await this[id.replace(/-/g, '_')](variant, ex, check);
    } catch (err) {
      check('scenario ran without errors', false, err.message);
    } finally {
      this.running.delete(id);
    }
    const result = { id, variant, passed: checks.every((c) => c.pass), checks, correlation_id: ex.correlation_id, at: isoNow() };
    this.ctx.q.kvSet(`scenario:${id}`, JSON.stringify(result));
    return result;
  }

  get partners() { return this.ctx.adapter.hub.partners; }

  get A() { return this.ctx.agents; }

  // Start route scenarios from a clean fleet: no truck driving, no route request still in flight.
  resetFleet() {
    const { ctx } = this;
    for (const t of ctx.agents.B4.drives.values()) clearInterval(t);
    ctx.agents.B4.drives.clear();
    ctx.agents.B4.lastPlan = null;
    ctx.q.run("UPDATE tasks SET status = 'cancelled', reason_code = 'CONFLICT' WHERE task_type = 'transportation.route.plan' AND role = 'requester' AND status IN ('requested','accepted','in_progress','waiting')");
    ctx.q.run("UPDATE routes SET status = 'completed' WHERE status IN ('assigned','in_progress')");
    const depot = ctx.q.get("SELECT * FROM facilities WHERE kind = 'transfer' LIMIT 1");
    ctx.q.run("UPDATE trucks SET status = 'stopped', route_id = NULL, load_kg = 0, lat = ?, lon = ?", depot.lat, depot.lon);
  }

  task(taskId) { return this.ctx.tasks.row(taskId); }

  // ---------------- R06 ----------------
  async SCN_waste_market(variant, ex, check) {
    const { A, partners, ctx } = this;
    this.resetFleet();
    // crew round near the market before Eid
    for (const [bin, fill] of [['BIN-DEMO-01', 96], ['BIN-DEMO-03', 88], ['BIN-DEMO-04', 83], ['BIN-DEMO-05', 72]]) {
      await A.B1.ingestReading({ bin_id: bin, fill_pct: fill, ...ex });
    }
    await A.B2.submitReport({ description: 'Garbage piled next to the container, lots of cardboard boxes', lat: 31.5301, lon: 35.1001, photo_name: 'market.jpg' }, ex);
    const before = A.B4.roadVersion();
    partners.trafficUpdated('SEG-DEMO-01', 'high', ex);
    partners.roadClosed('SEG-DEMO-01', ex);
    const closed = await waitFor(() => A.B4.roadVersion() > before && A.B4.closedSegments().includes('SEG-DEMO-01'));
    check('T2 road.closed received and road version increased', closed, `v${before} -> v${A.B4.roadVersion()}`);

    const startedAt = isoNow();
    const stops = A.B3.prioritize({ zone_id: 'ZONE-DEMO-01', extra: ex });
    check('B3 prioritized market containers', stops.length >= 3, stops.map((s) => `${s.bin_id}:${s.priority}`).join(', '));
    if (variant === 'failure') partners.routeBehavior.set(ex.correlation_id, { mode: 'duplicate_stop' });
    const firstTask = await A.B4.planCollection({ stops, extra: ex });
    check('B4 sent transportation.route.plan to T5', !!firstTask);
    const req = this.task(firstTask)?.request;
    check('closed segment sent in avoid_segment_ids', req?.avoid_segment_ids?.includes('SEG-DEMO-01'), JSON.stringify(req?.avoid_segment_ids || []));

    if (variant === 'failure') {
      const failed = await waitFor(() => { const t = this.task(firstTask); return t && t.status === 'failed' ? t : null; });
      check('B4 rejected a route with a duplicate stop', failed, failed ? JSON.stringify(failed.result?.local_validation) : 'not rejected');
    }
    const route = await waitFor(() => ctx.q.get("SELECT * FROM routes WHERE status IN ('assigned','in_progress','completed') AND created_at >= ? ORDER BY created_at DESC LIMIT 1", startedAt));
    check('valid route assigned to the crew', route, route ? `${route.route_id}: ${route.ordered_stop_ids}` : 'no route');
    if (route) {
      const ids = JSON.parse(route.ordered_stop_ids);
      check('every stop appears exactly once', new Set(ids).size === ids.length);
      const truck = ctx.q.get('SELECT capacity_kg FROM trucks WHERE truck_id = ?', route.truck_id);
      check('truck capacity respected', route.load_plan_kg <= truck.capacity_kg, `${route.load_plan_kg} / ${truck.capacity_kg} kg`);
    }
  }

  async SCN_water_road_01(variant, ex, check) {
    const { A, partners, ctx } = this;
    this.resetFleet();
    for (const [bin, fill] of [['BIN-DEMO-02', 86], ['BIN-DEMO-06', 82]]) await A.B1.ingestReading({ bin_id: bin, fill_pct: fill, ...ex });
    const stops = A.B3.prioritize({ zone_id: 'ZONE-DEMO-02', extra: ex });
    const startedAt = isoNow();
    await A.B4.planCollection({ stops, extra: ex });
    const first = await waitFor(() => ctx.q.get("SELECT * FROM routes WHERE status IN ('assigned','in_progress') AND created_at >= ? ORDER BY created_at DESC LIMIT 1", startedAt));
    check('collection route active before the closure', first, first?.route_id);
    const v0 = A.B4.roadVersion();
    if (variant === 'failure') {
      // an out-of-date event (lower version) must be ignored
      partners.send('transportation.road-status', {
        message_type: 'event', event_type: 'transportation.road.closed', target_module: 'waste', relationship_id: 'R06', ...ex,
        payload: { segment_id: 'SEG-DEMO-01', effective_from: isoNow(), road_state_version: 1, approval_ref: 'APR-T2-OLD', effective_until: isoNow() },
      });
      const ignored = await waitFor(() => ctx.q.get("SELECT 1 AS ok FROM activity WHERE action = 'road_event' AND summary LIKE 'ignored%' AND correlation_id = ?", ex.correlation_id));
      check('old road version ignored', ignored && A.B4.roadVersion() === v0, `still v${v0}`);
    }
    const closeAt = isoNow();
    partners.roadClosed('SEG-DEMO-01', ex);
    const v1 = await waitFor(() => (A.B4.roadVersion() > v0 ? A.B4.roadVersion() : null));
    check('road.closed applied with higher version', v1, `v${v0} -> v${v1}`);
    const replaced = first && await waitFor(() => ctx.q.get("SELECT status FROM routes WHERE route_id = ? AND status = 'replaced'", first.route_id));
    check('old route replaced', replaced);
    const second = await waitFor(() => ctx.q.get("SELECT * FROM routes WHERE status IN ('assigned','in_progress') AND route_id != ? AND created_at >= ? ORDER BY created_at DESC LIMIT 1", first?.route_id || '', closeAt));
    check('new route uses the current road version', second && second.road_state_version >= v1, second ? `${second.route_id} v${second.road_state_version}` : 'none');
    partners.roadReopened('SEG-DEMO-01', ex);
    const v2 = await waitFor(() => (A.B4.roadVersion() > (v1 || v0) ? A.B4.roadVersion() : null));
    check('road.reopened applied (version increased again)', v2, `v${v2}`);
  }

  // ---------------- R24 ----------------
  async SCN_waste_learning(variant, ex, check) {
    const { A, ctx } = this;
    const f = FIX['FIX-LEARN-01'];
    ctx.q.run("DELETE FROM collection_summaries WHERE dataset_id IN ('WASTE-DEMO-01','WASTE-DEMO-02','WASTE-DEMO-03')");
    const s1 = await A.B5.publishCollectionSummary({ ...f.snapshots[0], zone_id: f.zone_id, material: f.material, source_ref: 'FIX-LEARN-01', data_kind: 'observed' }, ex);
    check('snapshot 1 (40 kg) published to ED1', s1.ok);
    const s2 = await A.B5.publishCollectionSummary({ ...f.snapshots[1], zone_id: f.zone_id, material: f.material, source_ref: 'FIX-LEARN-01', data_kind: 'observed' }, ex);
    check('snapshot 2 (55 kg) published to ED1', s2.ok);
    check('comparison = 15 kg and 37.5%', s2.comparison && s2.comparison.diff_kg === 15 && s2.comparison.change_pct === 37.5, JSON.stringify(s2.comparison));
    if (variant === 'failure') {
      const bad = await A.B5.publishCollectionSummary({ dataset_id: 'WASTE-DEMO-03', zone_id: f.zone_id, material: 'plastic', weight_kg: 12, window_start: '2026-12-06T09:00:00+02:00', window_end: '2026-12-06T10:00:00+02:00', source_ref: 'FIX-LEARN-01', data_kind: 'observed' }, ex);
      check('mismatched material rejected before sending', !bad.ok && bad.reason_code === 'INVALID_INPUT', bad.error);
    }
  }

  // ---------------- R26 ----------------
  async SCN_bin_smoke(variant, ex, check) {
    const { A, partners, ctx } = this;
    ctx.q.run("UPDATE bins SET collection_hold = 0, hold_reason = NULL WHERE bin_id = 'BIN-DEMO-04'");
    const r = await A.B1.ingestReading({ bin_id: 'BIN-DEMO-04', fill_pct: 60, smoke: true, ...ex });
    check('incident record created via /v1/incidents', !!r.incident_id, r.incident_id);
    check('collection held immediately', ctx.q.get("SELECT collection_hold FROM bins WHERE bin_id = 'BIN-DEMO-04'").collection_hold === 1);
    const task = await waitFor(() => ctx.q.get("SELECT * FROM tasks WHERE task_type = 'emergency.report.review' AND correlation_id = ? AND status = 'completed'", ex.correlation_id));
    check('C1 reviewed the report (task completed)', task, task ? task.result : 'no result');
    const held = await waitFor(() => ctx.q.get("SELECT * FROM messages WHERE name = 'emergency.incident.status' AND correlation_id = ? AND direction = 'in'", ex.correlation_id));
    check('C3 incident.status with collection_hold received', held);
    const req = { relationship_id: 'R26', correlation_id: ex.correlation_id, incident_id: r.incident_id, scenario_id: ex.scenario_id, payload: { report_id: r.report_id } };
    if (variant === 'failure') {
      partners.incidentStatus(req, 'responding', false);
      await sleep(2500);
      check('hold lifted while still responding -> bin stays held', ctx.q.get("SELECT collection_hold FROM bins WHERE bin_id = 'BIN-DEMO-04'").collection_hold === 1);
    }
    const stops = A.B3.prioritize({ zone_id: 'ZONE-DEMO-01', extra: ex });
    check('held bin excluded from collection planning', !stops.some((s) => s.bin_id === 'BIN-DEMO-04'));
    partners.incidentStatus(req, 'closed', false);
    const released = await waitFor(() => ctx.q.get("SELECT 1 AS ok FROM bins WHERE bin_id = 'BIN-DEMO-04' AND collection_hold = 0"));
    check('released only after C3 confirmed safe (closed)', released);
  }

  // ---------------- R21 ----------------
  async SCN_drain_report(variant, ex, check) {
    const { A, partners, ctx } = this;
    ctx.q.run("UPDATE reports SET report_state = 'resolved' WHERE category = 'drain-blocked'");
    if (variant === 'failure') partners.faults.waterReject = true;
    const rep = await A.B2.submitReport({ description: 'Bags of waste are blocking the drain channel near Ein Sarah', lat: 31.5386, lon: 35.0881 }, ex);
    check('B2 classified the report as drain-blocked', rep.category === 'drain-blocked', rep.category);
    const t = await waitFor(() => ctx.q.get("SELECT * FROM tasks WHERE task_type = 'water.report.review' AND correlation_id = ? AND status = 'completed'", ex.correlation_id));
    check('W5 returned a review result', t, t?.result);
    const final = ctx.q.get('SELECT report_state FROM reports WHERE report_id = ?', rep.report_id);
    const expected = variant === 'failure' ? 'rejected' : 'verified';
    check(`report_state = ${expected}`, final?.report_state === expected, final?.report_state);
  }

  // ---------------- R12 ----------------
  async SCN_medical_waste(variant, ex, check) {
    const { A, partners, ctx } = this;
    const fix = FIX['FIX-MEDWASTE-01'];
    ctx.q.run('DELETE FROM medical_pickups WHERE pickup_id = ?', fix.pickup_id);
    ctx.q.run("DELETE FROM operator_approvals WHERE subject_id = ? AND kind = 'medical_waste'", fix.pickup_id);
    const trucksBefore = JSON.stringify(ctx.q.all('SELECT truck_id, route_id FROM trucks'));

    const runOnce = async (label, { approve, qty }) => {
      ctx.q.run('DELETE FROM medical_pickups WHERE pickup_id = ?', fix.pickup_id);
      if (approve) A.B5.approve('medical_waste', fix.pickup_id);
      else ctx.q.run("DELETE FROM operator_approvals WHERE subject_id = ? AND kind = 'medical_waste'", fix.pickup_id);
      partners.medicalWasteReady(fix, { ...ex, quantity_kg: qty });
      await waitFor(() => ctx.q.get('SELECT 1 FROM medical_pickups WHERE pickup_id = ?', fix.pickup_id));
      const taskId = uuid();
      partners.medicalWasteCollect(fix, { ...ex, task_id: taskId });
      return waitFor(() => { const t = this.task(taskId); return t && ['completed', 'rejected', 'failed'].includes(t.status) ? t : null; });
    };

    if (variant === 'failure') {
      const t1 = await runOnce('no approval', { approve: false });
      check('missing Waste operator approval -> rejected APPROVAL_REQUIRED', t1?.status === 'rejected' && t1.reason_code === 'APPROVAL_REQUIRED', t1 && `${t1.status} ${t1.reason_code}`);
      const t2 = await runOnce('over capacity', { approve: true, qty: 25 });
      check('25 kg over dedicated 20 kg -> rejected INSUFFICIENT_CAPACITY', t2?.status === 'rejected' && t2.reason_code === 'INSUFFICIENT_CAPACITY', t2 && `${t2.status} ${t2.reason_code}`);
    } else {
      const t = await runOnce('success', { approve: true });
      check('collect task completed', t?.status === 'completed', t && `${t.status} ${t.reason_code || ''}`);
      check('collection_state = simulated_scheduled', t?.result?.collection_state === 'simulated_scheduled', JSON.stringify(t?.result || {}));
    }
    check('no ordinary waste truck assigned', JSON.stringify(ctx.q.all('SELECT truck_id, route_id FROM trucks')) === trucksBefore);
  }

  // ---------------- R28 + R17 ----------------
  async SCN_organic_intake(variant, ex, check) {
    const { A, partners, ctx } = this;
    ctx.q.run("DELETE FROM organic_pickups WHERE pickup_id LIKE 'PICKUP-ORG-%'");
    ctx.q.run("DELETE FROM intake_loads WHERE load_id LIKE 'LOAD-DEMO-%'");
    partners.energyIntakeUsedKg = 0;
    const pickup = async (pickup_id, material, weight_kg) => {
      const taskId = uuid();
      partners.residuePickup({ pickup_id, material, weight_kg, task_id: taskId, ...ex });
      return waitFor(() => { const t = this.task(taskId); return t && ['completed', 'rejected'].includes(t.status) ? t : null; });
    };
    const intake = async (load_id, material, weight_kg) => {
      const taskId = await A.B5.requestEnergyIntake({ load_id, material, weight_kg }, ex);
      return waitFor(() => { const t = this.task(taskId); return t && ['completed', 'rejected', 'failed'].includes(t.status) ? t : null; });
    };
    if (variant === 'failure') {
      const p = await pickup('PICKUP-ORG-02', 'mixed', 20);
      check('mixed material pickup rejected', p?.status === 'rejected' && p.reason_code === 'INVALID_INPUT', p && `${p.status} ${p.reason_code}`);
      const e = await intake('LOAD-DEMO-02', 'medical', 10);
      check('medical load rejected by Energy E5', e?.status === 'rejected', e && `${e.status} ${e.reason_code}`);
    } else {
      const p = await pickup('PICKUP-ORG-01', 'organic', 30);
      check('A5 organic pickup accepted (30 kg)', p?.status === 'completed' && p.result.accepted_weight_kg === 30, p && JSON.stringify(p.result));
      const e = await intake('LOAD-DEMO-01', 'organic', 30);
      check('E5 accepted 30 kg within 50 kg', e?.status === 'completed' && e.result.accepted_weight_kg === 30, e && JSON.stringify(e.result));
      check('intake_state = simulated_accepted (no energy production)', e?.result?.intake_state === 'simulated_accepted');
    }
  }
}

module.exports = { ScenarioRunner, SCENARIOS, waitFor };
