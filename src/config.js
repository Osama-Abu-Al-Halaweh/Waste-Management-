// Loads settings from .env (if present) and the environment.
// No external packages: a tiny .env parser is enough here.
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');

function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = val;
  }
}

loadDotEnv(path.join(ROOT, '.env'));

const env = process.env;

const config = {
  ROOT,
  PORT: Number(env.PORT || 4007),
  MODULE_ID: 'waste',
  SCHEMA_VERSION: '3.0',
  // mock = in-process Hub + simulated partners (works today, no keys needed)
  // live = Management Integration Hub (needs HUB_URL + HUB_API_KEY)
  HUB_MODE: (env.HUB_MODE || 'mock').toLowerCase(),
  HUB_URL: (env.HUB_URL || '').replace(/\/+$/, ''),
  HUB_API_KEY: env.HUB_API_KEY || '',
  WEBHOOK_KEY: env.WEBHOOK_KEY || '',
  POLL_INTERVAL_MS: Number(env.POLL_INTERVAL_MS || 1500),
  DB_FILE: env.DB_FILE || path.join(ROOT, 'data', 'waste.db'),
  // Hebron winter time. All timestamps carry an explicit offset as the contract requires.
  TZ_OFFSET_MIN: Number(env.TZ_OFFSET_MIN || 120),
  // Fleet position is published every 2 s while a truck moves (Shared Reference §5).
  FLEET_TICK_MS: Number(env.FLEET_TICK_MS || 2000),
  // Ack deadlines (Shared Reference §4, proposed): 30 s for P1/P2, 120 s otherwise.
  ACK_TIMEOUT_URGENT_MS: 30_000,
  ACK_TIMEOUT_NORMAL_MS: 120_000,
};

module.exports = config;
