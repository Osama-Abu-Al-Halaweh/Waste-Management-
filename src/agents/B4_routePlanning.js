// B4 Route Planning (waste.route-planning)
// Owns truck load and collection stops; Transportation (T5) owns the route itself (R06).
// - Checks load feasibility before asking for a route (capacity respected).
// - Sends transportation.route.plan to T5 and validates the result (every stop once, current road version).
// - Replans when T2 publishes a higher road_state_version.
// - Publishes waste.fleet.position to the platform every 2 s while a truck moves, and
//   waste.fleet.summary to T5 (Phase 2).
const config = require('../config');
const { Agent } = require('../activity');
const { buildEnvelope, isoNow, uuid } = require('../envelope');
const { readFixture } = require('../db');
const { haversineM } = require('../geo');
const { clock } = require('../clock');

const DENSITY = readFixture('city.json').density_kg_per_l;

class RoutePlanningAgent extends Agent {
  constructor(ctx, meta) {
    super(ctx, meta);
    this.drives = new Map(); // truck_id -> timer
    this.lastPlan = null; // to replan after closures
    this.decisions = new Map(); // correlation_id -> [route decisions]
  }

  estimateKg(stop) {
    return Math.round(stop.capacity_l * (stop.fill_pct / 100) * (DENSITY[stop.material] || DENSITY.mixed));
  }

  roadVersion() { return Number(this.q.kvGet('road_state_version', '1')); }

  closedSegments() {
    const now = clock.now();
    return this.q.all("SELECT segment_id, effective_until FROM road_state WHERE state = 'closed'")
      .filter((s) => !s.effective_until || Date.parse(s.effective_until) > now)
      .map((s) => s.segment_id);
  }

  /** Route decisions per correlation_id, so the UI and the case runner can show what B4 decided. */
  decisionsFor(correlationId) { return this.decisions.get(correlationId) || []; }

  recordDecision(correlationId, d) {
    if (!correlationId) return d;
    const list = this.decisions.get(correlationId) || [];
    list.push({ attempt: list.length + 1, at: isoNow(), ...d });
    this.decisions.set(correlationId, list);
    if (this.decisions.size > 200) this.decisions.delete(this.decisions.keys().next().value);
    return d;
  }

  /** Build the stop list within truck capacity and request a route from T5. */
  async planCollection({ stops, truck_id = 'TRUCK-DEMO-01', extra = {} }) {
    const truck = this.q.get('SELECT * FROM trucks WHERE truck_id = ?', truck_id);
    if (!truck) throw Object.assign(new Error(`unknown truck ${truck_id}`), { status: 404 });
    const correlation_id = extra.correlation_id || uuid();
    const ex = { ...extra, correlation_id };
    const capacity = truck.capacity_kg - truck.load_kg;
    let room = capacity;
    const chosen = [];
    const dropped = [];
    for (const s of stops) {
      const kg = this.estimateKg(s);
      if (kg <= room) { chosen.push({ ...s, est_kg: kg }); room -= kg; } else dropped.push({ bin_id: s.bin_id, est_kg: kg });
    }
    const loadKg = capacity - room;
    this.emit('active', 'load_check', `truck ${truck_id}: ${chosen.length} stop(s), ${loadKg} / ${capacity} kg${dropped.length ? `; over capacity, left for next trip: ${dropped.map((d) => `${d.bin_id} (${d.est_kg} kg)`).join(', ')}` : ''}`, ex);
    if (!chosen.length) {
      this.emit('waiting', 'plan_collection', 'nothing to collect within capacity', ex);
      this.recordDecision(correlation_id, {
        decision: 'NO_COLLECTION_NEEDED', reason_code: null, task_id: null,
        reason: stops.length ? 'No prioritized stop fits in the truck capacity.' : 'No container is full or expected to be full within the horizon.',
        requested_stop_ids: [], dropped_stops: dropped, load_kg: 0, capacity_kg: capacity,
        next_action: 'Nothing is sent to Transportation. B1/B3 keep monitoring the containers.',
      });
      return null;
    }
    const depot = this.q.get("SELECT * FROM facilities WHERE kind = 'transfer' LIMIT 1");
    const avoid = this.closedSegments();
    const payload = {
      origin: { lat: truck.lat, lon: truck.lon },
      destination: { lat: depot.lat, lon: depot.lon },
      mode: 'collection',
      purpose: `waste collection: ${chosen.length} containers`,
      stops: chosen.map((s) => ({ stop_id: s.bin_id, lat: s.lat, lon: s.lon })),
      vehicle_capacity_kg: capacity,
    };
    if (avoid.length) payload.avoid_segment_ids = avoid;
    this.lastPlan = { stops, truck_id, extra: ex };
    this.emit('sending', 'route_request', `asking Transportation T5 for a route (${chosen.length} stops${avoid.length ? `, avoid ${avoid.join(',')}` : ''})`, ex);
    const { taskId, sent } = await this.ctx.tasks.request({
      agentId: this.id, taskType: 'transportation.route.plan', targetModule: 'transportation', rid: 'R06',
      correlationId: correlation_id, incidentId: ex.incident_id, scenarioId: ex.scenario_id || 'SCN-waste-market',
      payload,
      meta: { truck_id, stops: chosen, dropped, load_kg: loadKg, capacity_kg: capacity, avoid, extra: ex, retried: !!ex.retried },
    });
    if (sent.ok) this.emit('waiting', 'route_request', 'waiting for T5 ack and result', { ...ex, task_id: taskId });
    return taskId;
  }

  /** task_ack / task_status for transportation.route.plan (env is null when we could not send). */
  onRouteResult(task, env, meta, errors) {
    const ex = { ...(meta.extra || {}), task_id: task.task_id };
    const cid = task.correlation_id;
    const base = {
      task_id: task.task_id,
      requested_stop_ids: (meta.stops || []).map((s) => s.bin_id),
      dropped_stops: meta.dropped || [],
      load_kg: meta.load_kg,
      capacity_kg: meta.capacity_kg,
      avoid_segment_ids: meta.avoid || [],
      retry: !!meta.retried,
    };
    if (task.status === 'cancelled') return; // local demo reset; nothing to decide
    if (task.status === 'accepted' || task.status === 'in_progress' || task.status === 'waiting') {
      this.emit('waiting', 'route_ack', `T5 ${task.status} the route request`, ex);
      return;
    }
    if (task.status !== 'completed') {
      // rejected ack, failed status, local SERVICE_UNAVAILABLE, timeout or a result with missing fields
      const code = task.reason_code || 'SERVICE_UNAVAILABLE';
      const why = {
        SERVICE_UNAVAILABLE: 'The Transportation route service is unavailable, so no route can be requested right now.',
        NO_ROUTE: 'Transportation found no route that avoids the closed segments.',
        TIMEOUT: 'Transportation did not acknowledge the request before the deadline.',
        INVALID_INPUT: `The route result was incomplete${errors && errors.length ? ` (${errors.join('; ')})` : ''}.`,
      }[code] || `Transportation answered ${task.status} (${code}).`;
      this.emit('error', 'route_result', `no route: ${code} - ${why}`, ex);
      this.handoff(this.ctx.agents.B5, `no route (${code}); keep collection pending`, ex);
      const next = this.ctx.agents.B5.onRouteUnavailable(meta.stops || [], code, ex);
      this.recordDecision(cid, { ...base, decision: 'ROUTE_UNAVAILABLE', reason_code: code, reason: why, next_action: next });
      return;
    }
    const r = task.result;
    const requested = base.requested_stop_ids;
    const ids = r.ordered_stop_ids || [];
    const counts = ids.reduce((m, id) => m.set(id, (m.get(id) || 0) + 1), new Map());
    const repeated = [...counts.entries()].filter(([, n]) => n > 1).map(([id, n]) => ({ stop_id: id, times: n }));
    const missing = requested.filter((id) => !counts.has(id));
    const unexpected = [...counts.keys()].filter((id) => !requested.includes(id));
    const problems = [];
    for (const d of repeated) problems.push(`stop ${d.stop_id} appears ${d.times} times`);
    for (const id of missing) problems.push(`stop ${id} is missing`);
    for (const id of unexpected) problems.push(`stop ${id} was not requested`);
    if (r.road_state_version < this.roadVersion()) problems.push(`stale road_state_version ${r.road_state_version} < current ${this.roadVersion()}`);
    if (Date.parse(r.valid_until) <= clock.now()) problems.push('route already expired (valid_until has passed)');
    const truck = this.q.get('SELECT * FROM trucks WHERE truck_id = ?', meta.truck_id);
    if (truck && meta.load_kg > truck.capacity_kg - truck.load_kg) problems.push('planned load exceeds truck capacity');

    if (problems.length) {
      this.ctx.tasks.update(task.task_id, 'failed', 'INVALID_INPUT', { ...r, local_validation: problems });
      const reason = `Route ${r.route_id} rejected: ${problems.join('; ')}. Every requested stop must appear exactly once, on the current road version, within truck capacity (R06 acceptance), so B4 does not dispatch the truck.`;
      this.emit('error', 'validate_route', reason, ex);
      let next;
      if (!meta.retried) {
        next = 'B4 asks T5 for a new route once (same stops, new task_id). The truck stays at the depot until a valid route arrives.';
        this.emit('active', 'replan', 'asking T5 again (retry 1 of 1)', ex);
        this.planCollection({ stops: meta.stops, truck_id: meta.truck_id, extra: { ...meta.extra, retried: true } }).catch(() => {});
      } else {
        next = 'Second route is also invalid: no truck is dispatched; B5 keeps the collection pending for the operator.';
        this.handoff(this.ctx.agents.B5, 'second route also invalid; keep collection pending', ex);
        this.ctx.agents.B5.onRouteUnavailable(meta.stops || [], 'INVALID_INPUT', ex);
      }
      this.recordDecision(cid, {
        ...base, decision: 'ROUTE_REJECTED', reason_code: 'INVALID_INPUT', reason, route_id: r.route_id,
        ordered_stop_ids: ids, repeated_stops: repeated, missing_stop_ids: missing, unexpected_stop_ids: unexpected,
        problems, next_action: next,
      });
      return;
    }

    this.q.run(`INSERT OR REPLACE INTO routes (route_id, truck_id, task_id, geometry, ordered_stop_ids, eta_s,
      road_state_version, valid_until, status, load_plan_kg, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    r.route_id, meta.truck_id, task.task_id, JSON.stringify(r.geometry), JSON.stringify(ids), r.eta_s,
    r.road_state_version, r.valid_until, 'assigned', meta.load_kg, isoNow());
    this.emit('completed', 'validate_route', `route ${r.route_id} OK: ${ids.join(' -> ')} (ETA ${Math.round(r.eta_s / 60)} min, road v${r.road_state_version})`, ex);
    this.handoff(this.ctx.agents.B5, `route ${r.route_id} ready for crew`, ex);
    const crew = this.ctx.agents.B5.assignRoute(r.route_id, meta.truck_id, ex);
    this.recordDecision(cid, {
      ...base, decision: 'ROUTE_ACCEPTED', reason_code: null, route_id: r.route_id, ordered_stop_ids: ids,
      eta_s: r.eta_s, road_state_version: r.road_state_version,
      reason: `Every requested stop appears exactly once, the route uses road version ${r.road_state_version}${base.avoid_segment_ids.length ? ` and avoids ${base.avoid_segment_ids.join(', ')}` : ''}, and the planned load ${meta.load_kg} kg is within ${meta.capacity_kg} kg.`,
      next_action: `B5 assigns ${crew || 'the crew'} to ${r.route_id}; ${meta.truck_id} leaves the depot and publishes waste.fleet.position every 2 s.${base.dropped_stops.length ? ` Over capacity, left for the next trip: ${base.dropped_stops.map((d) => d.bin_id).join(', ')}.` : ''}`,
    });
    this.drive(r.route_id, meta.truck_id, ids, ex);
  }

  /** Simulated truck movement along the route geometry. */
  drive(routeId, truckId, stopIds, ex) {
    if (this.drives.has(truckId)) clearInterval(this.drives.get(truckId));
    const route = this.q.get('SELECT * FROM routes WHERE route_id = ?', routeId);
    const coords = JSON.parse(route.geometry).coordinates;
    // add intermediate points so the truck moves smoothly on the map
    const path = [];
    for (let i = 0; i < coords.length - 1; i += 1) {
      for (let k = 0; k < 3; k += 1) {
        path.push([coords[i][0] + ((coords[i + 1][0] - coords[i][0]) * k) / 3, coords[i][1] + ((coords[i + 1][1] - coords[i][1]) * k) / 3]);
      }
    }
    path.push(coords[coords.length - 1]);
    const stops = stopIds.map((id) => this.q.get('SELECT bin_id, lat, lon FROM bins WHERE bin_id = ?', id)).filter(Boolean);
    const done = new Set();
    let i = 0;
    this.q.run("UPDATE trucks SET status = 'en_route', route_id = ? WHERE truck_id = ?", routeId, truckId);
    this.q.run("UPDATE routes SET status = 'in_progress' WHERE route_id = ?", routeId);
    this.publishFleet(truckId, 'en_route', routeId, ex, true);

    const timer = setInterval(() => {
      const current = this.q.get('SELECT status FROM routes WHERE route_id = ?', routeId);
      if (!current || current.status === 'replaced') { clearInterval(timer); this.drives.delete(truckId); return; }
      const [lon, lat] = path[i];
      this.q.run('UPDATE trucks SET lat = ?, lon = ? WHERE truck_id = ?', lat, lon, truckId);
      for (const s of stops) {
        if (!done.has(s.bin_id) && haversineM({ lat, lon }, s) < 25) {
          done.add(s.bin_id);
          this.publishFleet(truckId, 'stopped', routeId, ex);
          this.ctx.agents.B5.onStopReached(s.bin_id, truckId, routeId, ex);
        }
      }
      i += 1;
      if (i >= path.length) {
        clearInterval(timer);
        this.drives.delete(truckId);
        this.q.run("UPDATE trucks SET status = 'arrived', route_id = NULL WHERE truck_id = ?", truckId);
        this.q.run("UPDATE routes SET status = 'completed' WHERE route_id = ?", routeId);
        this.publishFleet(truckId, 'arrived', routeId, ex, true);
        this.handoff(this.ctx.agents.B5, `${truckId} arrived at transfer station`, ex);
        this.ctx.agents.B5.onRouteFinished(routeId, truckId, ex);
        return;
      }
      this.publishFleet(truckId, 'en_route', routeId, ex);
    }, config.FLEET_TICK_MS);
    this.drives.set(truckId, timer);
  }

  publishFleet(truckId, status, routeId, ex, summaryToT5 = false) {
    const t = this.q.get('SELECT * FROM trucks WHERE truck_id = ?', truckId);
    const seq = (t.sequence || 0) + 1;
    this.q.run('UPDATE trucks SET sequence = ? WHERE truck_id = ?', seq, truckId);
    const payload = { object_id: truckId, sequence: seq, observed_at: isoNow(), status };
    if (routeId) payload.route_id = routeId;
    const location = { lat: t.lat, lon: t.lon };
    this.ctx.adapter.send(buildEnvelope({
      message_type: 'event', event_type: 'waste.fleet.position', source_agent_id: this.id, target_module: 'platform',
      correlation_id: ex.correlation_id, scenario_id: ex.scenario_id, location, payload,
    }), { quiet: true }).catch(() => {});
    if (summaryToT5) {
      this.ctx.adapter.send(buildEnvelope({
        message_type: 'event', event_type: 'waste.fleet.summary', source_agent_id: this.id, target_module: 'transportation',
        relationship_id: 'R06', correlation_id: ex.correlation_id, scenario_id: ex.scenario_id, location, payload,
      })).catch(() => {});
    }
  }

  // ---------- R06 events from Transportation ----------
  onRoadEvent(env) {
    const p = env.payload;
    const ex = { correlation_id: env.correlation_id, scenario_id: env.scenario_id };
    const known = this.roadVersion();
    if (p.road_state_version <= known) {
      this.emit('idle', 'road_event', `ignored ${env.event_type} v${p.road_state_version} (we already have v${known})`, ex);
      return;
    }
    const closed = env.event_type === 'transportation.road.closed';
    this.q.run(`INSERT INTO road_state (segment_id, name, state, road_state_version, effective_from, effective_until, approval_ref, congestion_state)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown')
      ON CONFLICT(segment_id) DO UPDATE SET state = excluded.state, road_state_version = excluded.road_state_version,
      effective_from = excluded.effective_from, effective_until = excluded.effective_until, approval_ref = excluded.approval_ref`,
    p.segment_id, p.segment_id, closed ? 'closed' : 'open', p.road_state_version, p.effective_from, p.effective_until || null, p.approval_ref);
    this.q.kvSet('road_state_version', p.road_state_version);
    this.emit('processing', 'road_event', `${p.segment_id} ${closed ? 'CLOSED' : 'reopened'} (road v${p.road_state_version})`, ex);

    // Consumers replan on a higher version.
    const active = this.q.get("SELECT * FROM routes WHERE status IN ('assigned','in_progress') ORDER BY created_at DESC LIMIT 1");
    if (active && this.lastPlan) {
      this.q.run("UPDATE routes SET status = 'replaced' WHERE route_id = ?", active.route_id);
      const remaining = JSON.parse(active.ordered_stop_ids)
        .map((id) => this.q.get('SELECT * FROM bins WHERE bin_id = ?', id))
        .filter((b) => b && b.fill_pct > 10);
      if (remaining.length) {
        this.emit('active', 'replan', `replanning ${active.route_id} after road change`, ex);
        const stops = remaining.map((b) => ({ ...b, priority: b.fill_pct }));
        this.planCollection({ stops, truck_id: active.truck_id, extra: { ...this.lastPlan.extra, ...ex } }).catch(() => {});
      }
    }
  }

  onTraffic(env) {
    const p = env.payload;
    const ex = { correlation_id: env.correlation_id, scenario_id: env.scenario_id };
    if (Date.parse(p.valid_until) <= clock.now()) {
      this.emit('idle', 'traffic', `ignored stale traffic for ${p.segment_id}`, ex);
      return;
    }
    this.q.run(`INSERT INTO road_state (segment_id, name, state, road_state_version, congestion_state, congestion_valid_until)
      VALUES (?, ?, 'open', ?, ?, ?) ON CONFLICT(segment_id) DO UPDATE SET congestion_state = excluded.congestion_state,
      congestion_valid_until = excluded.congestion_valid_until`, p.segment_id, p.segment_id, p.road_state_version, p.congestion_state, p.valid_until);
    this.emit('processing', 'traffic', `${p.segment_id} congestion ${p.congestion_state}`, ex);
  }
}

module.exports = { RoutePlanningAgent };
