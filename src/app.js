// Builds the module: database, activity log, Hub adapter, task tracker, five agents, scenarios.
const config = require('./config');
const db = require('./db');
const { Activity } = require('./activity');
const { HubAdapter } = require('./hub/adapter');
const { TaskTracker } = require('./tasks');
const { createAgents } = require('./agents');
const { ScenarioRunner } = require('./scenarios');

function createApp({ dbFile = config.DB_FILE } = {}) {
  const ctx = {};
  ctx.db = db.open(dbFile);
  ctx.q = db.helpers(ctx.db);
  ctx.activity = new Activity(ctx);
  ctx.adapter = new HubAdapter(ctx);
  ctx.tasks = new TaskTracker(ctx);
  createAgents(ctx);
  ctx.scenarios = new ScenarioRunner(ctx);
  ctx.timers = [];

  ctx.start = async () => {
    await ctx.adapter.start();
    ctx.timers.push(setInterval(() => ctx.tasks.checkTimeouts(), 5000));
  };
  ctx.stop = () => {
    ctx.adapter.stop();
    ctx.timers.forEach(clearInterval);
    for (const t of ctx.agents.B4.drives.values()) clearInterval(t);
    ctx.db.close();
  };
  ctx.reset = () => {
    for (const t of ctx.agents.B4.drives.values()) clearInterval(t);
    ctx.agents.B4.drives.clear();
    db.reset(ctx.db);
    if (ctx.adapter.hub) {
      const { MockHub } = require('./hub/mockHub');
      ctx.adapter.hub = new MockHub(ctx);
    }
    ctx.agents.B3.holidayMode = false;
    ctx.activity.state = {};
    return ctx.adapter.registerAgents();
  };
  return ctx;
}

module.exports = { createApp };
