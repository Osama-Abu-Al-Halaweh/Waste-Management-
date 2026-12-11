// Agent activity: every meaningful step is stored locally and sent to the platform as
// message_type=agent_activity (Shared Technical Reference §4), so the Global Agent Network
// and our own UI can show what each agent is doing.
const { buildEnvelope, isoNow } = require('./envelope');

class Activity {
  constructor(ctx) {
    this.ctx = ctx;
    this.state = {}; // agent_id -> { status, action, summary, at }
  }

  emit(agentId, status, action, summary, extra = {}) {
    const at = isoNow();
    this.ctx.q.run(`INSERT INTO activity (agent_id, status, action, summary, counterpart_agent_id, correlation_id,
      task_id, scenario_id, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    agentId, status, action, summary, extra.counterpart_agent_id || null, extra.correlation_id || null,
    extra.task_id || null, extra.scenario_id || null, at);
    this.state[agentId] = { status, action, summary, at };

    const payload = { action, summary };
    if (extra.counterpart_agent_id) payload.counterpart_agent_id = extra.counterpart_agent_id;
    if (extra.related_message_id) payload.related_message_id = extra.related_message_id;
    if (extra.task_id) payload.task_id = extra.task_id;
    const env = buildEnvelope({
      message_type: 'agent_activity',
      source_agent_id: agentId,
      target_module: 'platform',
      correlation_id: extra.correlation_id,
      scenario_id: extra.scenario_id,
      incident_id: extra.incident_id,
      status,
      payload,
    });
    // Fire and forget: a platform outage must not stop local work.
    if (this.ctx.adapter) this.ctx.adapter.send(env, { quiet: true }).catch(() => {});
    return env;
  }

  // Internal handoff: sender emits "sending" with the counterpart, receiver emits "processing".
  handoff(fromId, toId, summary, extra = {}) {
    this.emit(fromId, 'sending', 'local_handoff', summary, { ...extra, counterpart_agent_id: toId });
    this.emit(toId, 'processing', 'local_receive', summary, { ...extra, counterpart_agent_id: fromId });
  }
}

class Agent {
  constructor(ctx, meta) {
    this.ctx = ctx;
    Object.assign(this, meta); // code, agent_id, display_name, role
    this.id = meta.agent_id;
  }

  get q() { return this.ctx.q; }

  emit(status, action, summary, extra) { return this.ctx.activity.emit(this.id, status, action, summary, extra); }

  handoff(to, summary, extra) {
    const toId = typeof to === 'string' ? to : to.id;
    this.ctx.activity.handoff(this.id, toId, summary, extra);
  }
}

module.exports = { Activity, Agent };
