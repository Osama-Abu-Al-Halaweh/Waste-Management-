// Version shown in the UI, /api/version and every case run log, so evidence points to an exact revision.
const fs = require('node:fs');
const path = require('node:path');
const config = require('./config');

function gitCommit() {
  if (process.env.APP_COMMIT) return process.env.APP_COMMIT;
  try {
    const gitDir = path.join(config.ROOT, '.git');
    const head = fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return head;
    const ref = head.slice(5).trim();
    const refFile = path.join(gitDir, ref);
    if (fs.existsSync(refFile)) return fs.readFileSync(refFile, 'utf8').trim();
    const packed = fs.readFileSync(path.join(gitDir, 'packed-refs'), 'utf8');
    const line = packed.split('\n').find((l) => l.endsWith(` ${ref}`));
    return line ? line.split(' ')[0] : null;
  } catch {
    return null;
  }
}

function version() {
  const pkg = JSON.parse(fs.readFileSync(path.join(config.ROOT, 'package.json'), 'utf8'));
  const commit = gitCommit();
  return { app: pkg.name, version: pkg.version, commit, commit_short: commit ? commit.slice(0, 7) : null };
}

module.exports = { version };
