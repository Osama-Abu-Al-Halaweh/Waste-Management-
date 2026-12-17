// B5 Coordination (waste.coordination)
// Coordinates collection and crews, holds/releases containers, publishes aggregate weights (R24),
// owns the separate synthetic medical-waste service (R12) and organic pickup service (R28), and
// requests Energy mock intake (R17). Completion goes back to B1/B3.
// All approvals and actions are SIMULATED. No real waste handling (Integration Guide §3).
const { Agent } = require('../activity');
const { buildEnvelope, isoNow, isoTime, uuid } = require('../envelope');
const { readFixture } = require('../db');
const { clock } = require('../clock');

const FIX = readFixture('shared_fixtures.json');
const DENSITY = readFixture('city.json').density_kg_per_l;

class CoordinationAgent extends Agent {
  // ---------- collection ----------
  onReport(report, extra) {
    if (report.bin_id && ['overflowing', 'illegal-dumping'].includes(report.category)) {
      this.emit('processing', 'report_followup', `${report.report_id}: ${report.bin_id} added to next collection`, extra);
    } else {
      this.emit('processing', 'report_followup', `${report.report_id} logged for municipality review`, extra);
    }
  }

  holdBin(binId, reason, extra) {
    this.q.run('UPDATE bins SET collection_hold = 1, hold_reason = ?, updated_at = ? WHERE bin_id = ?', reason, isoNow(), binId);
    this.emit('waiting', 'collection_hold', `HOLD ${binId}: ${reason}`, extra);
  }

  releaseBin(binId, reason, extra) {
    this.q.run('UPDATE bins SET collection_hold = 0, hold_reason = NULL, updated_at = ? WHERE bin_id = ?', isoNow(), binId);
    this.emit('completed', 'collection_release', `RELEASE ${binId}: ${reason}`, extra);
  }

  assignRoute(routeId, truckId, extra) {
    const truck = this.q.get('SELECT * FROM trucks WHERE truck_id = ?', truckId);
    this.emit('active', 'assign_crew', `${truck.crew_id} assigned to ${routeId} on ${truckId} (simulated crew task)`, extra);
    return truck.crew_id;
  }

  /** No usable route: keep the prioritized stops pending, never dispatch without a valid route. */
  onRouteUnavailable(stops, reasonCode, extra) {
    const ids = stops.map((s) => s.bin_id);
    const next = `No truck is dispatched. ${ids.length ? `${ids.join(', ')} stay prioritized as a pending collection` : 'The collection stays pending'}; B4 asks Transportation again when the service is back (or the operator presses "Plan collection now").`;
    this.q.kvSet('pending_collection', JSON.stringify({ stop_ids: ids, reason_code: reasonCode, since: isoNow() }));
    this.emit('waiting', 'collection_pending', `collection pending (${reasonCode}): ${ids.join(', ') || 'no stops'}`, extra);
    return next;
  }

  onStopReached(binId, truckId, routeId, extra) {
    const bin = this.q.get('SELECT * FROM bins WHERE bin_id = ?', binId);
    if (!bin) return;
    if (bin.collection_hold) {
      this.emit('waiting', 'skip_held_bin', `${binId} skipped: collection on hold (${bin.hold_reason})`, extra);
      return;
    }
    const kg = Math.round(bin.capacity_l * (bin.fill_pct / 100) * (DENSITY[bin.material] || DENSITY.mixed));
    this.q.run('UPDATE trucks SET load_kg = load_kg + ? WHERE truck_id = ?', kg, truckId);
    this.q.run('INSERT INTO collection_log (bin_id, zone_id, material, weight_kg, truck_id, route_id, collected_at) VALUES (?,?,?,?,?,?,?)',
      binId, bin.zone_id, bin.material, kg, truckId, routeId, isoNow());
    this.emit('processing', 'collect_bin', `crew emptied ${binId} (~${kg} kg ${bin.material})`, extra);
    // Completion goes back to B1 and B3.
    this.handoff(this.ctx.agents.B1, `${binId} emptied`, extra);
    this.ctx.agents.B1.markEmptied(binId, extra);
    this.handoff(this.ctx.agents.B3, `${binId} collected`, extra);
    this.ctx.agents.B3.onCollected(binId, extra);
    // Close open overflow reports for this bin.
    this.q.run(`UPDATE reports SET report_state = 'resolved', updated_at = ? WHERE bin_id = ? AND category IN ('overflowing','illegal-dumping')
      AND report_state IN ('received','verified')`, isoNow(), binId);
  }

  onRouteFinished(routeId, truckId, extra) {
    const t = this.q.get('SELECT * FROM trucks WHERE truck_id = ?', truckId);
    this.emit('completed', 'route_finished', `${routeId} finished; ${truckId} unloaded ${t.load_kg} kg at transfer station`, extra);
    this.q.run("UPDATE trucks SET load_kg = 0, status = 'stopped' WHERE truck_id = ?", truckId);
  }

  // ---------- R24: aggregate weights to Education ----------
  /**
   * Publish one aggregate snapshot. Before sending, check that it can be compared with the
   * previous snapshot for the same zone (same material and unit, separate time windows).
   */
  async publishCollectionSummary(s, extra = {}) {
    const prev = this.q.get('SELECT * FROM collection_summaries WHERE zone_id = ? ORDER BY window_end DESC LIMIT 1', s.zone_id);
    if (prev && prev.dataset_id !== s.dataset_id) {
      if (prev.material !== s.material) {
        this.emit('error', 'summary_check', `${s.dataset_id} not comparable with ${prev.dataset_id}: material ${s.material} vs ${prev.material}`, extra);
        return { ok: false, reason_code: 'INVALID_INPUT', error: 'mismatched material' };
      }
      if (!(Date.parse(s.window_start) >= Date.parse(prev.window_end) || Date.parse(s.window_end) <= Date.parse(prev.window_start))) {
        this.emit('error', 'summary_check', `${s.dataset_id} window overlaps ${prev.dataset_id}`, extra);
        return { ok: false, reason_code: 'INVALID_INPUT', error: 'overlapping windows' };
      }
    }
    const payload = {
      dataset_id: s.dataset_id, zone_id: s.zone_id, material: s.material, weight_kg: s.weight_kg,
      window_start: s.window_start, window_end: s.window_end, source_ref: s.source_ref, data_kind: s.data_kind || 'observed',
    };
    this.emit('sending', 'publish_summary', `${s.dataset_id}: ${s.weight_kg} kg ${s.material} in ${s.zone_id} -> Education ED1 (R24)`, extra);
    const r = await this.ctx.adapter.send(buildEnvelope({
      message_type: 'event', event_type: 'waste.collection.summary', source_agent_id: this.id, target_module: 'education',
      relationship_id: 'R24', correlation_id: extra.correlation_id, scenario_id: extra.scenario_id || 'SCN-waste-learning', payload,
    }));
    if (r.ok) {
      this.q.run('INSERT OR REPLACE INTO collection_summaries VALUES (?,?,?,?,?,?,?,?,?)', payload.dataset_id, payload.zone_id,
        payload.material, payload.weight_kg, payload.window_start, payload.window_end, payload.source_ref, payload.data_kind, isoNow());
    }
    let comparison = null;
    if (prev && prev.dataset_id !== s.dataset_id && r.ok) {
      const diff = s.weight_kg - prev.weight_kg;
      comparison = { from: prev.dataset_id, to: s.dataset_id, diff_kg: diff, change_pct: Math.round((diff / prev.weight_kg) * 1000) / 10 };
      this.emit('completed', 'publish_summary', `comparison ready for ED1: ${prev.weight_kg} -> ${s.weight_kg} kg = ${diff >= 0 ? '+' : ''}${diff} kg (${comparison.change_pct}%)`, extra);
    } else {
      this.emit(r.ok ? 'completed' : 'error', 'publish_summary', r.ok ? `${s.dataset_id} published` : `publish failed (${r.reason_code})`, extra);
    }
    return { ok: r.ok, payload, comparison };
  }

  /** Build a snapshot from our own collection log (real local data, aggregate only). */
  summaryFromLog({ zone_id, material, hours = 24 }) {
    const end = clock.date();
    const start = new Date(end.getTime() - hours * 3600_000);
    const row = this.q.get('SELECT COALESCE(SUM(weight_kg),0) AS kg FROM collection_log WHERE zone_id = ? AND material = ? AND collected_at >= ?',
      zone_id, material, isoTime(start));
    return {
      dataset_id: `WASTE-${zone_id}-${material}-${isoTime(end).slice(0, 16).replace(/[-:T]/g, '')}`.toUpperCase(),
      zone_id, material, weight_kg: row.kg, window_start: isoTime(start), window_end: isoTime(end),
      source_ref: 'WASTE-COLLECTION-LOG', data_kind: 'observed',
    };
  }

  // ---------- operator approvals (simulated) ----------
  approve(kind, subjectId, by = 'waste-operator (simulated)') {
    const ref = `APR-B5-${kind.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6)}-${subjectId}`;
    this.q.run('INSERT OR REPLACE INTO operator_approvals VALUES (?,?,?,?,?)', ref, subjectId, kind, by, isoNow());
    this.emit('completed', 'operator_approval', `simulated Waste operator approval ${ref} for ${subjectId}`, {});
    return this.q.get('SELECT * FROM operator_approvals WHERE approval_ref = ?', ref);
  }

  approvalFor(kind, subjectId) {
    return this.q.get('SELECT * FROM operator_approvals WHERE kind = ? AND subject_id = ? ORDER BY approved_at DESC LIMIT 1', kind, subjectId);
  }

  // ---------- R12: medical waste (dedicated mock service, never an ordinary truck) ----------
  onMedicalWasteReady(env) {
    const p = env.payload;
    const ex = { correlation_id: env.correlation_id, scenario_id: env.scenario_id };
    this.q.run(`INSERT INTO medical_pickups (pickup_id, facility_id, waste_type, quantity_kg, containers_count, ready_at,
      approval_ref, source_ref, state, updated_at) VALUES (?,?,?,?,?,?,?,?, 'notified', ?)
      ON CONFLICT(pickup_id) DO UPDATE SET quantity_kg = excluded.quantity_kg, containers_count = excluded.containers_count,
      ready_at = excluded.ready_at, approval_ref = excluded.approval_ref, state = 'notified', updated_at = excluded.updated_at`,
    p.pickup_id, p.facility_id, p.waste_type, p.quantity_kg, p.containers_count, p.ready_at, p.approval_ref, p.source_ref, isoNow());
    this.emit('processing', 'medical_waste_ready', `H5 notice ${p.pickup_id}: ${p.containers_count} sealed containers, ${p.quantity_kg} kg (dedicated service only)`, ex);
  }

  async onMedicalWasteCollect(env) {
    const p = env.payload;
    const ex = { correlation_id: env.correlation_id, scenario_id: env.scenario_id, task_id: env.task_id, incident_id: env.incident_id };
    this.ctx.tasks.recordIncoming(env);
    this.emit('active', 'medical_waste_collect', `H5 asks for pickup ${p.pickup_id}`, ex);
    const notice = this.q.get('SELECT * FROM medical_pickups WHERE pickup_id = ?', p.pickup_id);
    const fix = FIX['FIX-MEDWASTE-01'];
    const scheduledKg = this.q.get("SELECT COALESCE(SUM(quantity_kg),0) AS kg FROM medical_pickups WHERE state = 'simulated_scheduled'").kg;
    const opApproval = this.approvalFor('medical_waste', p.pickup_id);
    let reason = null;
    let why = '';
    if (!notice || notice.facility_id !== p.facility_id) { reason = 'INVALID_INPUT'; why = 'no matching medical_waste.ready notice'; }
    else if (!p.approval_ref || p.approval_ref !== notice.approval_ref) { reason = 'APPROVAL_REQUIRED'; why = 'hospital-operations approval missing or different'; }
    else if (!opApproval) { reason = 'APPROVAL_REQUIRED'; why = 'Waste operator approval missing'; }
    else if (scheduledKg + notice.quantity_kg > fix.dedicated_capacity_kg) { reason = 'INSUFFICIENT_CAPACITY'; why = `dedicated capacity ${fix.dedicated_capacity_kg} kg`; }

    if (reason) {
      await this.ctx.tasks.ack(env, this.id, false, reason);
      this.q.run("UPDATE medical_pickups SET state = 'rejected', updated_at = ? WHERE pickup_id = ?", isoNow(), p.pickup_id);
      this.emit('error', 'medical_waste_collect', `rejected ${p.pickup_id}: ${reason} (${why})`, ex);
      return;
    }
    await this.ctx.tasks.ack(env, this.id, true);
    const collection_ref = `MWC-${p.pickup_id}`;
    this.q.run("UPDATE medical_pickups SET state = 'simulated_scheduled', collection_ref = ?, approved_at = ?, updated_at = ? WHERE pickup_id = ?",
      collection_ref, opApproval.approved_at, isoNow(), p.pickup_id);
    await this.ctx.tasks.status(env, this.id, 'completed', {
      pickup_id: p.pickup_id, collection_ref, collection_state: 'simulated_scheduled',
      approved_at: opApproval.approved_at, source_ref: 'FIX-MEDWASTE-01',
    });
    this.emit('completed', 'medical_waste_collect', `${p.pickup_id} simulated_scheduled on the dedicated service (no ordinary truck)`, ex);
  }

  // ---------- R28: organic residue pickup from Agriculture ----------
  async onResiduePickup(env) {
    const p = env.payload;
    const ex = { correlation_id: env.correlation_id, scenario_id: env.scenario_id, task_id: env.task_id };
    this.ctx.tasks.recordIncoming(env);
    this.emit('active', 'residue_pickup', `A5 asks for ${p.weight_kg} kg ${p.material} pickup ${p.pickup_id}`, ex);
    const cap = FIX['ORGANIC-PICKUP-01'].capacity_kg;
    const used = this.q.get("SELECT COALESCE(SUM(accepted_weight_kg),0) AS kg FROM organic_pickups WHERE state = 'accepted'").kg;
    let reason = null;
    if (p.material !== 'organic') reason = 'INVALID_INPUT';
    else if (Date.parse(p.window_start) >= Date.parse(p.window_end)) reason = 'INVALID_INPUT';
    else if (used + p.weight_kg > cap) reason = 'INSUFFICIENT_CAPACITY';
    if (reason) {
      await this.ctx.tasks.ack(env, this.id, false, reason);
      this.q.run(`INSERT OR REPLACE INTO organic_pickups (pickup_id, material, weight_kg, lat, lon, window_start, window_end, state, accepted_weight_kg, updated_at)
        VALUES (?,?,?,?,?,?,?, 'rejected', 0, ?)`, p.pickup_id, p.material, p.weight_kg, p.pickup_point.lat, p.pickup_point.lon, p.window_start, p.window_end, isoNow());
      this.emit('error', 'residue_pickup', `rejected ${p.pickup_id}: ${reason}${p.material !== 'organic' ? ` (${p.material} is not accepted)` : ''}`, ex);
      return;
    }
    await this.ctx.tasks.ack(env, this.id, true);
    this.q.run(`INSERT OR REPLACE INTO organic_pickups (pickup_id, material, weight_kg, lat, lon, window_start, window_end, state, accepted_weight_kg, updated_at)
      VALUES (?,?,?,?,?,?,?, 'accepted', ?, ?)`, p.pickup_id, p.material, p.weight_kg, p.pickup_point.lat, p.pickup_point.lon,
    p.window_start, p.window_end, p.weight_kg, isoNow());
    await this.ctx.tasks.status(env, this.id, 'completed', {
      pickup_id: p.pickup_id, accepted_weight_kg: p.weight_kg, pickup_window_start: p.window_start, pickup_window_end: p.window_end,
    });
    this.emit('completed', 'residue_pickup', `${p.pickup_id}: ${p.weight_kg} kg organic accepted (${used + p.weight_kg}/${cap} kg)`, ex);
  }

  // ---------- R17: ask Energy E5 to accept a segregated organic load ----------
  async requestEnergyIntake({ load_id, material = 'organic', weight_kg, destination_facility_id = 'INTAKE-DEMO-01' }, extra = {}) {
    const approval = this.approvalFor('organic_intake', load_id) || this.approve('organic_intake', load_id);
    this.q.run(`INSERT OR REPLACE INTO intake_loads (load_id, material, weight_kg, destination_facility_id, approval_ref, state, updated_at)
      VALUES (?,?,?,?,?, 'requested', ?)`, load_id, material, weight_kg, destination_facility_id, approval.approval_ref, isoNow());
    this.emit('sending', 'energy_intake', `${load_id}: ${weight_kg} kg ${material} -> Energy E5 mock intake (R17)`, extra);
    const { taskId } = await this.ctx.tasks.request({
      agentId: this.id, taskType: 'energy.residue.intake', targetModule: 'energy', rid: 'R17',
      correlationId: extra.correlation_id, scenarioId: extra.scenario_id || 'SCN-organic-intake',
      payload: { load_id, material, weight_kg, destination_facility_id, approval_ref: approval.approval_ref },
      meta: { load_id },
    });
    this.q.run('UPDATE intake_loads SET task_id = ? WHERE load_id = ?', taskId, load_id);
    return taskId;
  }

  onIntakeResult(task, env, meta) {
    const ex = { correlation_id: task.correlation_id, scenario_id: task.scenario_id, task_id: task.task_id };
    if (task.status === 'completed') {
      this.q.run("UPDATE intake_loads SET state = ?, accepted_weight_kg = ?, updated_at = ? WHERE load_id = ?",
        task.result.intake_state, task.result.accepted_weight_kg, isoNow(), meta.load_id);
      this.emit('completed', 'energy_intake', `E5 ${task.result.intake_state}: ${task.result.accepted_weight_kg} kg (no energy production claimed)`, ex);
    } else if (['rejected', 'failed', 'timeout'].includes(task.status)) {
      this.q.run('UPDATE intake_loads SET state = ?, updated_at = ? WHERE load_id = ?', task.status, isoNow(), meta.load_id);
      this.emit('error', 'energy_intake', `E5 ${task.status} ${meta.load_id}: ${task.reason_code || ''}`, ex);
    } else {
      this.emit('waiting', 'energy_intake', `E5 ${task.status}`, ex);
    }
  }

  // ---------- R26: incident / collection hold from Emergency C3 ----------
  onIncidentStatus(env) {
    const p = env.payload;
    const ex = { correlation_id: env.correlation_id, scenario_id: env.scenario_id, incident_id: env.incident_id };
    const report = this.q.get('SELECT * FROM reports WHERE report_id = ?', p.report_id);
    if (!report?.bin_id) {
      this.emit('idle', 'incident_status', `C3 status for unknown report ${p.report_id}`, ex);
      return;
    }
    // Ignore an older status that arrives after a newer one (stale data).
    const lastKey = `incident_status_at:${p.report_id}`;
    const last = this.q.kvGet(lastKey);
    if (last && Date.parse(p.observed_at) < Date.parse(last)) {
      this.emit('idle', 'incident_status', `ignored stale C3 status for ${p.report_id} (observed ${p.observed_at} < ${last})`, ex);
      return;
    }
    this.q.kvSet(lastKey, p.observed_at);
    if (p.collection_hold) {
      this.holdBin(report.bin_id, `Emergency: incident ${p.incident_state}`, ex);
    } else if (p.incident_state === 'closed') {
      // Release only after operator-confirmed safe status.
      this.releaseBin(report.bin_id, 'Emergency confirmed safe (incident closed)', ex);
      this.q.run("UPDATE reports SET report_state = 'resolved', updated_at = ? WHERE report_id = ?", isoNow(), p.report_id);
    } else {
      this.emit('waiting', 'incident_status', `${report.bin_id} stays on hold: hold lifted but incident is ${p.incident_state}`, ex);
    }
  }
}

module.exports = { CoordinationAgent, FIX };
