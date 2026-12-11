// Creates the five Waste agents and wires the internal workflow + incoming message routing.
// Internal workflow (07_Waste.pdf §2): B1 -> B3/B5; B2 <-> B1; B2 -> B5; B3 -> B4; B4 -> B5;
// B5 returns completion to B1/B3.
const { WASTE_AGENTS } = require('../contracts');
const { BinMonitoringAgent } = require('./B1_binMonitoring');
const { CitizenReportsAgent } = require('./B2_citizenReports');
const { PredictionAgent } = require('./B3_prediction');
const { RoutePlanningAgent } = require('./B4_routePlanning');
const { CoordinationAgent } = require('./B5_coordination');

const CLASSES = { B1: BinMonitoringAgent, B2: CitizenReportsAgent, B3: PredictionAgent, B4: RoutePlanningAgent, B5: CoordinationAgent };

function createAgents(ctx) {
  const agents = {};
  for (const meta of WASTE_AGENTS) agents[meta.code] = new CLASSES[meta.code](ctx, meta);
  ctx.agents = agents;

  // Results of tasks we requested.
  ctx.tasks.onResult('transportation.route.plan', (t, e, m, err) => agents.B4.onRouteResult(t, e, m, err));
  ctx.tasks.onResult('emergency.report.review', (t, e, m) => agents.B2.onReviewResult(t, e, m));
  ctx.tasks.onResult('water.report.review', (t, e, m) => agents.B2.onReviewResult(t, e, m));
  ctx.tasks.onResult('energy.residue.intake', (t, e, m) => agents.B5.onIntakeResult(t, e, m));

  // Everything that arrives from the Hub (already validated by the adapter).
  ctx.adapter.setRouter(async (env, match) => {
    if (env.message_type === 'task_ack' || env.message_type === 'task_status') {
      const r = ctx.tasks.handleResponse(env);
      return r.ok ? 'processed' : `ignored: ${r.error}`;
    }
    switch (match.name) {
      case 'transportation.road.closed':
      case 'transportation.road.reopened':
        return agents.B4.onRoadEvent(env);
      case 'transportation.traffic.updated':
        return agents.B4.onTraffic(env);
      case 'healthcare.medical_waste.ready':
        return agents.B5.onMedicalWasteReady(env);
      case 'waste.medical_waste.collect':
        return agents.B5.onMedicalWasteCollect(env);
      case 'waste.residue.pickup':
        return agents.B5.onResiduePickup(env);
      case 'emergency.incident.status':
        return agents.B5.onIncidentStatus(env);
      default:
        throw new Error(`no handler for ${match.name}`);
    }
  });
  return agents;
}

module.exports = { createAgents };
