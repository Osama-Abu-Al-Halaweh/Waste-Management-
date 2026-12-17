// HTTP layer (node:http, no framework).
// - GET  /health          module health (Shared Technical Reference §3)
// - POST /v1/webhook      optional Hub push delivery
// - /api/*                local API used by our own frontend
// - everything else       static files from /public
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const { isoNow } = require('../envelope');
const { clock } = require('../clock');
const { WASTE_AGENTS, RELATIONSHIPS, CONTRACTS } = require('../contracts');

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function send(res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}
const error = (res, code, codeName, message, details = {}) => send(res, code, { error: { code: codeName, message, details } });

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 1_000_000) { reject(Object.assign(new Error('body too large'), { status: 413 })); req.destroy(); }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(Object.assign(new Error('invalid JSON'), { status: 400 })); }
    });
    req.on('error', reject);
  });
}

function serveStatic(req, res, urlPath) {
  const root = path.join(config.ROOT, 'public');
  const file = path.normalize(path.join(root, urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath)));
  if (!file.startsWith(root)) return error(res, 403, 'FORBIDDEN', 'bad path');
  fs.readFile(file, (err, data) => {
    if (err) return error(res, 404, 'NOT_FOUND', 'not found');
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}

function relationshipStatus(ctx) {
  const scen = ctx.scenarios.list();
  return Object.entries(RELATIONSHIPS).map(([rid, r]) => {
    const contracts = Object.entries(CONTRACTS).filter(([, c]) => c.rid === rid)
      .map(([name, c]) => ({ name, kind: c.kind, from: c.from, to: c.to, phase: c.phase }));
    const msgs = ctx.q.get('SELECT COUNT(*) AS n, MAX(created_at) AS last FROM messages WHERE relationship_id = ?', rid);
    const tests = scen.filter((s) => s.rids.split(' ').includes(rid)).map((s) => ({ id: s.id, last: s.last }));
    return { rid, ...r, contracts, messages: msgs.n, last_message_at: msgs.last, tests, partner_test: 'NOT TESTED with partner team yet' };
  });
}

function state(ctx) {
  const { q, agents } = ctx;
  const forecasts = Object.fromEntries(agents.B3.forecastAll().map((f) => [f.bin_id, f]));
  const bins = q.all('SELECT * FROM bins ORDER BY bin_id').map((b) => ({ ...b, forecast: forecasts[b.bin_id] }));
  const kpi = {
    bins_total: bins.length,
    bins_full: bins.filter((b) => b.fill_pct >= 80).length,
    bins_on_hold: bins.filter((b) => b.collection_hold).length,
    open_reports: q.get("SELECT COUNT(*) AS n FROM reports WHERE report_state IN ('received','verified') AND merged_into IS NULL").n,
    collected_today_kg: q.get('SELECT COALESCE(SUM(weight_kg),0) AS kg FROM collection_log WHERE collected_at >= ?', isoNow().slice(0, 10)).kg,
    messages_in: q.get("SELECT COUNT(*) AS n FROM messages WHERE direction='in'").n,
    messages_out: q.get("SELECT COUNT(*) AS n FROM messages WHERE direction='out'").n,
  };
  return {
    module: 'waste',
    time: isoNow(),
    clock: clock.info(),
    version: ctx.version,
    pending_collection: JSON.parse(q.kvGet('pending_collection', 'null')),
    enabled_rids: config.ENABLED_RIDS,
    hub: ctx.adapter.info(),
    holiday_mode: agents.B3.holidayMode,
    kpi,
    agents: WASTE_AGENTS.map((a) => ({ ...a, state: ctx.activity.state[a.agent_id] || { status: 'idle' } })),
    bins,
    trucks: q.all('SELECT * FROM trucks'),
    facilities: q.all('SELECT * FROM facilities'),
    zones: q.all('SELECT * FROM zones'),
    roads: q.all('SELECT * FROM road_state').map((r) => ({ ...r, geometry: r.geometry ? JSON.parse(r.geometry) : null })),
    routes: q.all("SELECT * FROM routes ORDER BY rowid DESC LIMIT 5").map((r) => ({ ...r, geometry: JSON.parse(r.geometry), ordered_stop_ids: JSON.parse(r.ordered_stop_ids) })),
    reports: q.all('SELECT * FROM reports ORDER BY rowid DESC LIMIT 30'),
    medical_pickups: q.all('SELECT * FROM medical_pickups ORDER BY updated_at DESC'),
    organic_pickups: q.all('SELECT * FROM organic_pickups ORDER BY updated_at DESC'),
    intake_loads: q.all('SELECT * FROM intake_loads ORDER BY updated_at DESC'),
    summaries: q.all('SELECT * FROM collection_summaries ORDER BY window_end DESC'),
  };
}

function createServer(ctx) {
  const routes = {
    'GET /health': async () => [200, { status: 'ok', version: '3.0', time: isoNow() }],

    'POST /v1/webhook': async (req, body) => {
      if (config.WEBHOOK_KEY && req.headers['x-api-key'] !== config.WEBHOOK_KEY) {
        return [401, { error: { code: 'UNAUTHORIZED', message: 'missing or invalid key', details: {} } }];
      }
      const r = await ctx.adapter.receive(body);
      return [r.code, r.body];
    },

    'GET /api/state': async () => [200, state(ctx)],
    'GET /api/activity': async (req, body, url) => {
      const since = Number(url.searchParams.get('since') || 0);
      return [200, ctx.q.all('SELECT * FROM activity WHERE id > ? ORDER BY id DESC LIMIT 150', since)];
    },
    'GET /api/messages': async (req, body, url) => {
      const limit = Math.min(300, Number(url.searchParams.get('limit') || 80));
      return [200, ctx.q.all('SELECT * FROM messages ORDER BY rowid DESC LIMIT ?', limit).map((m) => ({ ...m, body: JSON.parse(m.body) }))];
    },
    'GET /api/tasks': async () => [200, ctx.q.all('SELECT * FROM tasks ORDER BY rowid DESC LIMIT 60').map((t) => ({ ...t, request: JSON.parse(t.request || 'null'), result: JSON.parse(t.result || 'null') }))],
    'GET /api/relationships': async () => [200, relationshipStatus(ctx)],
    'GET /api/predictions': async () => [200, ctx.agents.B3.forecastAll()],
    'GET /api/sorting-guide': async (req, body, url) => [200, ctx.agents.B2.sortingGuide(url.searchParams.get('item') || '')],
    'GET /api/scenarios': async () => [200, ctx.scenarios.list()],
    'GET /api/hub/partners-log': async () => [200, ctx.adapter.hub ? ctx.adapter.hub.partners.received.slice().reverse() : []],

    'POST /api/crew/readings': async (req, body) => [200, await ctx.agents.B1.ingestReading({ bin_id: body.bin_id, fill_pct: body.fill_pct, smoke: !!body.smoke, source: 'crew_round' })],
    'POST /api/reports': async (req, body) => [201, await ctx.agents.B2.submitReport(body)],
    'POST /api/collection/plan': async (req, body) => {
      const stops = ctx.agents.B3.prioritize({ zone_id: body.zone_id || undefined, horizon_h: Number(body.horizon_h || 4) });
      const taskId = await ctx.agents.B4.planCollection({ stops, truck_id: body.truck_id || 'TRUCK-DEMO-01' });
      return [202, { stops: stops.map((s) => s.bin_id), task_id: taskId }];
    },
    'POST /api/holiday-mode': async (req, body) => { ctx.agents.B3.holidayMode = !!body.on; return [200, { holiday_mode: ctx.agents.B3.holidayMode }]; },
    'POST /api/summary/publish': async (req, body) => {
      const s = ctx.agents.B5.summaryFromLog({ zone_id: body.zone_id || 'ZONE-DEMO-01', material: body.material || 'mixed', hours: Number(body.hours || 24) });
      return [200, await ctx.agents.B5.publishCollectionSummary(s)];
    },
    'POST /api/approvals': async (req, body) => [200, ctx.agents.B5.approve(body.kind, body.subject_id)],
    'POST /api/reset': async () => { await ctx.reset(); return [200, { reset: true }]; },

    // ----- case playback (JSON file or manual entry, same workflow) -----
    'GET /api/version': async () => [200, ctx.version],
    'GET /api/cases': async () => [200, ctx.cases.list()],
    'GET /api/cases/last': async () => [200, ctx.cases.lastRuns()],
    'POST /api/cases/run': async (req, body) => {
      if (body.source === 'manual') return [200, await ctx.cases.run(body.case, { source: 'manual' })];
      return [200, await ctx.cases.runText(body.text, { file_name: body.file_name || null })];
    },

    // ----- Hub connection -----
    'GET /api/hub/check': async () => {
      const health = await ctx.adapter.health();
      if (health.status === 200) await ctx.adapter.registerAgents();
      return [200, { ...ctx.adapter.info(), health: health.body, http_status: health.status, enabled_rids: config.ENABLED_RIDS }];
    },
    'POST /api/hub/outage': async (req, body) => {
      if (!ctx.adapter.hub) return [409, { error: { code: 'CONFLICT', message: 'Hub outage simulation is only available in mock mode', details: {} } }];
      ctx.adapter.hub.down = !!body.on;
      return [200, { hub_down: ctx.adapter.hub.down }];
    },
  };

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    try {
      const key = `${req.method} ${url.pathname}`;
      let handler = routes[key];
      let params = null;
      const runMatch = url.pathname.match(/^\/api\/cases\/runs\/([0-9a-f-]{36})$/);
      if (!handler && req.method === 'GET' && runMatch) handler = async () => [200, ctx.cases.getRun(runMatch[1])];
      const fileMatch = url.pathname.match(/^\/cases\/([\w.-]+\.json)$/);
      if (!handler && req.method === 'GET' && fileMatch) {
        const text = ctx.cases.readBundled(fileMatch[1]);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(text);
      }
      const m = url.pathname.match(/^\/api\/scenarios\/([A-Za-z0-9-]+)\/run$/);
      if (!handler && req.method === 'POST' && m) {
        params = m[1];
        handler = async (rq, body) => [200, await ctx.scenarios.run(params, body.variant || 'success')];
      }
      if (handler) {
        const body = ['POST', 'PUT'].includes(req.method) ? await readBody(req) : {};
        const [code, out] = await handler(req, body, url);
        return send(res, code, out);
      }
      if (req.method === 'GET' && !url.pathname.startsWith('/api') && !url.pathname.startsWith('/v1')) return serveStatic(req, res, url.pathname);
      return error(res, 404, 'NOT_FOUND', `no route ${req.method} ${url.pathname}`);
    } catch (err) {
      const code = err.status || 500;
      if (code === 500) console.error(err);
      return error(res, code, err.code && typeof err.code === 'string' && !err.code.startsWith('ERR_') ? err.code : (code === 500 ? 'INTERNAL_ERROR' : 'INVALID_INPUT'), err.message, err.details || {});
    }
  });
}

module.exports = { createServer, state };
