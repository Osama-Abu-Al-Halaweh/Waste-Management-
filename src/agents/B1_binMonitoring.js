// B1 Bin Monitoring (waste.bin-monitoring)
// Ingests fill readings sent by crews during their rounds and suspected bin incidents (smoke).
// Workflow: B1 -> B3 (new readings) and B1 -> B5 (bins that need attention); B2 <-> B1 (report check).
const { Agent } = require('../activity');
const { binStatus } = require('../db');
const { isoNow, uuid } = require('../envelope');
const { haversineM } = require('../geo');
const { clock } = require('../clock');

const STALE_HOURS = 24;

class BinMonitoringAgent extends Agent {
  bins() { return this.q.all('SELECT * FROM bins ORDER BY bin_id'); }

  bin(binId) { return this.q.get('SELECT * FROM bins WHERE bin_id = ?', binId); }

  /** A crew member reports the state of one container. */
  async ingestReading({ bin_id, fill_pct, smoke = false, source = 'crew_round', correlation_id, scenario_id }) {
    const bin = this.bin(bin_id);
    if (!bin) throw Object.assign(new Error(`unknown bin ${bin_id}`), { status: 404 });
    const fill = Number(fill_pct);
    if (!Number.isFinite(fill) || fill < 0 || fill > 100) throw Object.assign(new Error('fill_pct must be 0..100'), { status: 400 });

    const now = isoNow();
    const status = binStatus(fill);
    this.q.run('INSERT INTO bin_readings (bin_id, fill_pct, smoke, observed_at, source) VALUES (?,?,?,?,?)', bin_id, fill, smoke ? 1 : 0, now, source);
    this.q.run('UPDATE bins SET fill_pct = ?, status = ?, last_checked_at = ?, updated_at = ? WHERE bin_id = ?', fill, status, now, now, bin_id);
    const extra = { correlation_id, scenario_id };
    this.emit('processing', 'ingest_reading', `${bin_id} reported ${fill}% (${status})${smoke ? ' + smoke' : ''}`, extra);

    if (smoke) return this.suspectSmoke(this.bin(bin_id), extra);

    this.handoff(this.ctx.agents.B3, `new reading for ${bin_id}: ${fill}%`, extra);
    if (status === 'full' || status === 'overflowing') {
      this.handoff(this.ctx.agents.B5, `${bin_id} is ${status}`, extra);
    }
    this.emit('idle', 'ingest_reading', `${bin_id} updated`, extra);
    return { bin_id, fill_pct: fill, status };
  }

  /**
   * Suspected smoke is NOT a confirmed fire. B1 opens one incident record, B5 holds collection,
   * and B2 refers the report to Emergency (R26) for review.
   */
  async suspectSmoke(bin, extra) {
    const correlation_id = extra.correlation_id || uuid();
    const scenario_id = extra.scenario_id || 'SCN-bin-smoke';
    let incident_id = null;
    try {
      incident_id = await this.ctx.adapter.createIncident({
        message_id: uuid(), correlation_id, scenario_id, source_agent_id: this.id,
        location: { lat: bin.lat, lon: bin.lon }, category: 'bin-smoke',
      });
    } catch (err) {
      this.emit('error', 'create_incident', `incident record failed: ${err.message}`, extra);
    }
    const ex = { ...extra, correlation_id, scenario_id, incident_id };
    this.emit('sending', 'suspected_incident', `suspected smoke at ${bin.bin_id} (${incident_id || 'no incident id'})`, ex);
    this.handoff(this.ctx.agents.B5, `hold collection at ${bin.bin_id} until reviewed`, ex);
    this.ctx.agents.B5.holdBin(bin.bin_id, 'suspected smoke - waiting for Emergency review', ex);
    this.handoff(this.ctx.agents.B2, `refer smoke at ${bin.bin_id} to Emergency`, ex);
    const report = this.ctx.agents.B2.createReport({
      source: 'crew', category: 'bin-smoke', description: `Crew reported smoke at ${bin.name}`,
      lat: bin.lat, lon: bin.lon, bin_id: bin.bin_id, reliability: 0.8, incident_id,
    }, ex);
    await this.ctx.agents.B2.referToEmergency(report, ex);
    this.emit('idle', 'suspected_incident', `smoke at ${bin.bin_id} handed over`, ex);
    return { bin_id: bin.bin_id, smoke: true, incident_id, report_id: report.report_id };
  }

  /** B2 <-> B1: compare a citizen report with the nearest container and its last crew status. */
  compare(point, extra) {
    let best = null;
    for (const b of this.bins()) {
      const d = haversineM(point, b);
      if (!best || d < best.distance_m) best = { ...b, distance_m: Math.round(d) };
    }
    if (best && best.distance_m <= 150) {
      this.emit('processing', 'compare_report', `nearest container ${best.bin_id} (${best.distance_m} m, ${best.status})`, extra);
      return best;
    }
    this.emit('processing', 'compare_report', 'no container within 150 m', extra);
    return null;
  }

  staleBins() {
    const limit = clock.now() - STALE_HOURS * 3600_000;
    return this.bins().filter((b) => !b.last_checked_at || Date.parse(b.last_checked_at) < limit);
  }

  /** B5 -> B1 completion: container emptied by the crew. */
  markEmptied(binId, extra) {
    const now = isoNow();
    this.q.run('INSERT INTO bin_readings (bin_id, fill_pct, smoke, observed_at, source) VALUES (?, 3, 0, ?, ?)', binId, now, 'emptied');
    this.q.run("UPDATE bins SET fill_pct = 3, status = 'normal', last_checked_at = ?, updated_at = ? WHERE bin_id = ?", now, now, binId);
    this.emit('completed', 'bin_emptied', `${binId} emptied`, extra);
  }
}

module.exports = { BinMonitoringAgent };
