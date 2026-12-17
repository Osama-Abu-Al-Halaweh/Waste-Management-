// Task lifecycle (Shared Technical Reference §4):
// task_request -> task_ack (accepted | rejected) -> task_status (in_progress | waiting | completed | failed | cancelled)
// A message accepted by the Hub (HTTP 202) is NOT a completed task.
const config = require('./config');
const { buildEnvelope, uuid, isoNow, isoIn, checkFields } = require('./envelope');
const { CONTRACTS } = require('./contracts');
const { clock } = require('./clock');

class TaskTracker {
  constructor(ctx) {
    this.ctx = ctx;
    this.callbacks = {}; // task_type -> fn(task, env)
    this.meta = new Map(); // task_id -> local extra data (not sent)
  }

  onResult(taskType, fn) { this.callbacks[taskType] = fn; }

  row(taskId) {
    const t = this.ctx.q.get('SELECT * FROM tasks WHERE task_id = ?', taskId);
    if (!t) return null;
    return { ...t, request: JSON.parse(t.request || 'null'), result: JSON.parse(t.result || 'null') };
  }

  // ----- requester side -----
  async request({ agentId, taskType, targetModule, rid, payload, correlationId, incidentId, scenarioId, priority, meta }) {
    const taskId = uuid();
    const urgent = priority === 'P1' || priority === 'P2';
    const deadline = isoIn(urgent ? config.ACK_TIMEOUT_URGENT_MS : config.ACK_TIMEOUT_NORMAL_MS);
    const fullPayload = { task_type: taskType, ...payload };
    this.ctx.q.run(`INSERT INTO tasks (task_id, role, relationship_id, task_type, counterpart_module, status, request,
      correlation_id, incident_id, scenario_id, priority, created_at, updated_at, ack_deadline)
      VALUES (?, 'requester', ?, ?, ?, 'requested', ?, ?, ?, ?, ?, ?, ?, ?)`,
    taskId, rid, taskType, targetModule, JSON.stringify(fullPayload), correlationId || null, incidentId || null,
    scenarioId || null, priority || null, isoNow(), isoNow(), deadline);
    if (meta) this.meta.set(taskId, meta);

    const env = buildEnvelope({
      message_type: 'task_request', source_agent_id: agentId, target_module: targetModule,
      relationship_id: rid, task_id: taskId, correlation_id: correlationId, incident_id: incidentId,
      scenario_id: scenarioId, priority, payload: fullPayload,
    });
    const sent = await this.ctx.adapter.send(env);
    if (!sent.ok) {
      this.update(taskId, 'failed', sent.reason_code || 'SERVICE_UNAVAILABLE');
      this.fire(this.row(taskId), null);
    }
    return { taskId, env, sent };
  }

  update(taskId, status, reasonCode = null, result = null) {
    this.ctx.q.run('UPDATE tasks SET status = ?, reason_code = COALESCE(?, reason_code), result = COALESCE(?, result), updated_at = ? WHERE task_id = ?',
      status, reasonCode, result ? JSON.stringify(result) : null, isoNow(), taskId);
  }

  // Called by the adapter for task_ack / task_status addressed to us.
  handleResponse(env) {
    const task = this.row(env.task_id);
    if (!task || task.role !== 'requester') return { ok: false, error: 'unknown task_id for this requester' };
    if (['rejected', 'completed', 'failed', 'cancelled'].includes(task.status)) {
      return { ok: false, error: `task already ${task.status}; later messages are ignored` };
    }
    if (env.message_type === 'task_ack') {
      this.update(task.task_id, env.status, env.payload.reason_code || null);
      const fresh = this.row(task.task_id);
      if (env.status === 'rejected') this.fire(fresh, env);
      return { ok: true };
    }
    // task_status
    if (env.status === 'completed') {
      const spec = CONTRACTS[task.task_type]?.result;
      const errors = spec ? checkFields(env.payload, spec, 'result', []) : [];
      if (errors.length) {
        // Never accept a completion that lacks required result fields.
        this.update(task.task_id, 'failed', 'INVALID_INPUT', { errors });
        this.fire(this.row(task.task_id), env, errors);
        return { ok: false, error: errors.join('; ') };
      }
      this.update(task.task_id, 'completed', null, env.payload);
    } else {
      this.update(task.task_id, env.status, env.payload.reason_code || null);
    }
    this.fire(this.row(task.task_id), env);
    return { ok: true };
  }

  fire(task, env, errors) {
    const fn = this.callbacks[task.task_type];
    if (fn) {
      try { fn(task, env, this.meta.get(task.task_id) || {}, errors); } catch (err) { console.error('[task callback]', err); }
    }
  }

  // Requests with no ack by the deadline are marked as timeout (visible), never retried blindly.
  checkTimeouts() {
    const now = clock.now();
    for (const t of this.ctx.q.all("SELECT task_id, ack_deadline FROM tasks WHERE role='requester' AND status='requested'")) {
      if (t.ack_deadline && Date.parse(t.ack_deadline) < now) this.update(t.task_id, 'timeout', 'TIMEOUT');
    }
  }

  // ----- provider side -----
  recordIncoming(env) {
    this.ctx.q.run(`INSERT OR IGNORE INTO tasks (task_id, role, relationship_id, task_type, counterpart_module, status,
      request, correlation_id, incident_id, scenario_id, priority, created_at, updated_at)
      VALUES (?, 'provider', ?, ?, ?, 'received', ?, ?, ?, ?, ?, ?, ?)`,
    env.task_id, env.relationship_id, env.payload.task_type, env.source_module, JSON.stringify(env.payload),
    env.correlation_id, env.incident_id || null, env.scenario_id || null, env.priority || null, isoNow(), isoNow());
  }

  respond(reqEnv, agentId, messageType, status, payload) {
    return buildEnvelope({
      message_type: messageType, source_agent_id: agentId, target_module: reqEnv.source_module,
      relationship_id: reqEnv.relationship_id, task_id: reqEnv.task_id, correlation_id: reqEnv.correlation_id,
      incident_id: reqEnv.incident_id, scenario_id: reqEnv.scenario_id, priority: reqEnv.priority,
      status, payload: { task_type: reqEnv.payload.task_type, ...payload },
    });
  }

  async ack(reqEnv, agentId, accepted, reasonCode) {
    const env = this.respond(reqEnv, agentId, 'task_ack', accepted ? 'accepted' : 'rejected',
      accepted ? {} : { reason_code: reasonCode });
    this.update(reqEnv.task_id, accepted ? 'accepted' : 'rejected', accepted ? null : reasonCode);
    return this.ctx.adapter.send(env);
  }

  async status(reqEnv, agentId, status, payload = {}) {
    const env = this.respond(reqEnv, agentId, 'task_status', status, payload);
    this.update(reqEnv.task_id, status, payload.reason_code || null, status === 'completed' ? payload : null);
    return this.ctx.adapter.send(env);
  }
}

module.exports = { TaskTracker };
