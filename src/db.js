// Local SQLite database (Node's built-in node:sqlite, no install needed).
// Each team owns its own database; other sectors never read it directly (Integration Guide §3).
const fs = require('node:fs');
const path = require('node:path');

// Hide the one-line "SQLite is experimental" notice so the console stays readable.
const originalEmitWarning = process.emitWarning;
process.emitWarning = (warning, ...args) => {
  if (String(warning).includes('SQLite')) return;
  return originalEmitWarning.call(process, warning, ...args);
};
const { DatabaseSync } = require('node:sqlite');

const config = require('./config');
const { isoTime } = require('./envelope');
const { clock } = require('./clock');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS zones (zone_id TEXT PRIMARY KEY, name TEXT, lat REAL, lon REAL);
CREATE TABLE IF NOT EXISTS bins (
  bin_id TEXT PRIMARY KEY, zone_id TEXT, name TEXT, lat REAL, lon REAL, capacity_l REAL,
  material TEXT, market INTEGER, fill_pct REAL, status TEXT, last_checked_at TEXT,
  collection_hold INTEGER DEFAULT 0, hold_reason TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS bin_readings (id INTEGER PRIMARY KEY AUTOINCREMENT, bin_id TEXT, fill_pct REAL,
  smoke INTEGER DEFAULT 0, observed_at TEXT, source TEXT);
CREATE TABLE IF NOT EXISTS trucks (truck_id TEXT PRIMARY KEY, name TEXT, capacity_kg REAL, load_kg REAL,
  lat REAL, lon REAL, status TEXT, route_id TEXT, sequence INTEGER DEFAULT 0, crew_id TEXT);
CREATE TABLE IF NOT EXISTS facilities (facility_id TEXT PRIMARY KEY, name TEXT, lat REAL, lon REAL, kind TEXT);
CREATE TABLE IF NOT EXISTS road_state (segment_id TEXT PRIMARY KEY, name TEXT, geometry TEXT, state TEXT,
  road_state_version INTEGER, effective_from TEXT, effective_until TEXT, approval_ref TEXT,
  congestion_state TEXT, congestion_valid_until TEXT);
CREATE TABLE IF NOT EXISTS reports (report_id TEXT PRIMARY KEY, source TEXT, category TEXT, description TEXT,
  lat REAL, lon REAL, zone_id TEXT, bin_id TEXT, reliability REAL, report_state TEXT, waste_type TEXT,
  photo_name TEXT, merged_into TEXT, review_rid TEXT, review_result TEXT, incident_id TEXT,
  created_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS routes (route_id TEXT PRIMARY KEY, truck_id TEXT, task_id TEXT, geometry TEXT,
  ordered_stop_ids TEXT, eta_s INTEGER, road_state_version INTEGER, valid_until TEXT, status TEXT,
  load_plan_kg REAL, created_at TEXT);
CREATE TABLE IF NOT EXISTS tasks (task_id TEXT PRIMARY KEY, role TEXT, relationship_id TEXT, task_type TEXT,
  counterpart_module TEXT, status TEXT, reason_code TEXT, request TEXT, result TEXT, correlation_id TEXT,
  incident_id TEXT, scenario_id TEXT, priority TEXT, created_at TEXT, updated_at TEXT, ack_deadline TEXT);
CREATE TABLE IF NOT EXISTS messages (message_id TEXT PRIMARY KEY, direction TEXT, message_type TEXT,
  name TEXT, relationship_id TEXT, source_module TEXT, target_module TEXT, status TEXT, task_id TEXT,
  correlation_id TEXT, scenario_id TEXT, body TEXT, outcome TEXT, created_at TEXT);
CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY AUTOINCREMENT, agent_id TEXT, status TEXT,
  action TEXT, summary TEXT, counterpart_agent_id TEXT, correlation_id TEXT, task_id TEXT, scenario_id TEXT,
  created_at TEXT);
CREATE TABLE IF NOT EXISTS collection_log (id INTEGER PRIMARY KEY AUTOINCREMENT, bin_id TEXT, zone_id TEXT,
  material TEXT, weight_kg REAL, truck_id TEXT, route_id TEXT, collected_at TEXT);
CREATE TABLE IF NOT EXISTS collection_summaries (dataset_id TEXT PRIMARY KEY, zone_id TEXT, material TEXT,
  weight_kg REAL, window_start TEXT, window_end TEXT, source_ref TEXT, data_kind TEXT, published_at TEXT);
CREATE TABLE IF NOT EXISTS medical_pickups (pickup_id TEXT PRIMARY KEY, facility_id TEXT, waste_type TEXT,
  quantity_kg REAL, containers_count INTEGER, ready_at TEXT, approval_ref TEXT, source_ref TEXT,
  state TEXT, collection_ref TEXT, approved_at TEXT, updated_at TEXT);
CREATE TABLE IF NOT EXISTS organic_pickups (pickup_id TEXT PRIMARY KEY, material TEXT, weight_kg REAL,
  lat REAL, lon REAL, window_start TEXT, window_end TEXT, state TEXT, accepted_weight_kg REAL, updated_at TEXT);
CREATE TABLE IF NOT EXISTS intake_loads (load_id TEXT PRIMARY KEY, material TEXT, weight_kg REAL,
  destination_facility_id TEXT, approval_ref TEXT, task_id TEXT, state TEXT, accepted_weight_kg REAL, updated_at TEXT);
CREATE TABLE IF NOT EXISTS operator_approvals (approval_ref TEXT PRIMARY KEY, subject_id TEXT, kind TEXT,
  approved_by TEXT, approved_at TEXT);
CREATE TABLE IF NOT EXISTS case_runs (run_id TEXT PRIMARY KEY, case_id TEXT, source TEXT, file_name TEXT,
  created_at TEXT, result TEXT);
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT);
`;

function readFixture(name) {
  return JSON.parse(fs.readFileSync(path.join(config.ROOT, 'data', 'fixtures', name), 'utf8'));
}

function binStatus(fill) {
  if (fill >= 95) return 'overflowing';
  if (fill >= 80) return 'full';
  if (fill >= 50) return 'almost_full';
  return 'normal';
}

function seed(db) {
  const city = readFixture('city.json');
  const now = clock.now();
  const insZone = db.prepare('INSERT INTO zones VALUES (?,?,?,?)');
  city.zones.forEach((z) => insZone.run(z.zone_id, z.name, z.lat, z.lon));

  const insBin = db.prepare(`INSERT INTO bins (bin_id, zone_id, name, lat, lon, capacity_l, material, market,
    fill_pct, status, last_checked_at, collection_hold, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,?)`);
  const insRead = db.prepare('INSERT INTO bin_readings (bin_id, fill_pct, smoke, observed_at, source) VALUES (?,?,0,?,?)');
  for (const b of city.bins) {
    // 7 synthetic crew readings over the last 12 hours, rising toward the current fill level.
    const rate = b.market ? 4.5 : 2.0; // % per hour
    for (let i = 6; i >= 1; i -= 1) {
      const t = now - i * 2 * 3600_000;
      const fill = Math.max(0, Math.round(b.fill_pct - rate * i * 2 + (i % 2 ? 1.5 : -1)));
      insRead.run(b.bin_id, fill, isoTime(new Date(t)), 'crew_round');
    }
    insRead.run(b.bin_id, b.fill_pct, isoTime(new Date(now - 10 * 60_000)), 'crew_round');
    const checked = isoTime(new Date(now - 10 * 60_000));
    insBin.run(b.bin_id, b.zone_id, b.name, b.lat, b.lon, b.capacity_l, b.material, b.market ? 1 : 0,
      b.fill_pct, binStatus(b.fill_pct), checked, checked);
  }

  const insTruck = db.prepare('INSERT INTO trucks VALUES (?,?,?,?,?,?,?,?,?,?)');
  city.trucks.forEach((t) => insTruck.run(t.truck_id, t.name, t.capacity_kg, t.load_kg, t.lat, t.lon, 'stopped', null, 0, t.crew_id));
  const insFac = db.prepare('INSERT INTO facilities VALUES (?,?,?,?,?)');
  city.facilities.forEach((f) => insFac.run(f.facility_id, f.name, f.lat, f.lon, f.kind));
  const insSeg = db.prepare(`INSERT INTO road_state (segment_id, name, geometry, state, road_state_version,
    congestion_state) VALUES (?,?,?,?,?,?)`);
  city.segments.forEach((s) => insSeg.run(s.segment_id, s.name,
    JSON.stringify({ type: 'LineString', coordinates: [s.from, s.to] }), 'open', 1, 'unknown'));
  db.prepare("INSERT OR REPLACE INTO kv VALUES ('road_state_version', '1')").run();
  db.prepare("INSERT OR REPLACE INTO kv VALUES ('hub_cursor', '0')").run();
}

function open(file = config.DB_FILE) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  const count = db.prepare('SELECT COUNT(*) AS n FROM bins').get().n;
  if (count === 0) seed(db);
  return db;
}

function reset(db) {
  const tables = ['zones', 'bins', 'bin_readings', 'trucks', 'facilities', 'road_state', 'reports', 'routes', 'tasks',
    'messages', 'activity', 'collection_log', 'collection_summaries', 'medical_pickups', 'organic_pickups',
    'intake_loads', 'operator_approvals', 'case_runs', 'kv'];
  for (const t of tables) db.exec(`DELETE FROM ${t}`);
  seed(db);
}

// Small helpers so the rest of the code stays short.
const helpers = (db) => ({
  all: (sql, ...p) => db.prepare(sql).all(...p),
  get: (sql, ...p) => db.prepare(sql).get(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
  kvGet: (k, d = null) => db.prepare('SELECT value FROM kv WHERE key = ?').get(k)?.value ?? d,
  kvSet: (k, v) => db.prepare('INSERT OR REPLACE INTO kv VALUES (?, ?)').run(k, String(v)),
});

module.exports = { open, reset, helpers, readFixture, binStatus };
