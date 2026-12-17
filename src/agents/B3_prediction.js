// B3 Prediction (waste.prediction)
// Forecasts when each container will be full and prioritizes collection stops. Workflow: B3 -> B4.
// Model: least-squares fill rate (%/hour) from recent crew readings, adjusted for busy days
// (Friday, market containers, holiday mode). Simple and explainable; can be swapped for ML later.
const { Agent } = require('../activity');
const { isoTime } = require('../envelope');
const { clock } = require('../clock');

class PredictionAgent extends Agent {
  constructor(ctx, meta) {
    super(ctx, meta);
    this.holidayMode = false; // "Eid mode" toggle in the UI
  }

  fillRate(binId) {
    const rows = this.q.all(`SELECT fill_pct, observed_at FROM bin_readings WHERE bin_id = ? AND source != 'emptied'
      ORDER BY id DESC LIMIT 8`, binId).reverse();
    // only use the readings after the last time the bin was emptied
    const lastEmpty = this.q.get("SELECT observed_at FROM bin_readings WHERE bin_id = ? AND source = 'emptied' ORDER BY id DESC LIMIT 1", binId);
    const pts = rows
      .filter((r) => !lastEmpty || Date.parse(r.observed_at) > Date.parse(lastEmpty.observed_at))
      .map((r) => ({ x: Date.parse(r.observed_at) / 3600_000, y: r.fill_pct }));
    if (pts.length < 2) return 2.0; // default %/h when there is not enough history
    const n = pts.length;
    const mx = pts.reduce((s, p) => s + p.x, 0) / n;
    const my = pts.reduce((s, p) => s + p.y, 0) / n;
    let num = 0;
    let den = 0;
    for (const p of pts) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
    const slope = den ? num / den : 2.0;
    return Math.max(0.5, Math.min(25, slope));
  }

  dayFactor(bin) {
    let f = 1;
    const day = new Date(clock.now() + 2 * 3600_000).getUTCDay(); // Hebron local day
    if (day === 5) f *= 1.3; // Friday
    if (bin.market) f *= 1.2;
    if (this.holidayMode) f *= 1.6; // Ramadan / Eid
    return f;
  }

  forecast(bin) {
    const rate = Math.round(this.fillRate(bin.bin_id) * this.dayFactor(bin) * 10) / 10;
    const hours = bin.fill_pct >= 100 ? 0 : (100 - bin.fill_pct) / rate;
    return {
      bin_id: bin.bin_id,
      fill_pct: bin.fill_pct,
      rate_pct_per_h: rate,
      hours_to_full: Math.round(hours * 10) / 10,
      predicted_full_at: isoTime(new Date(clock.now() + hours * 3600_000)),
    };
  }

  forecastAll() {
    return this.q.all('SELECT * FROM bins ORDER BY bin_id').map((b) => this.forecast(b));
  }

  /**
   * Choose the containers that should be collected now: full ones, and ones expected to be full
   * within the horizon. Containers on collection hold (e.g. smoke under review) are skipped.
   */
  prioritize({ horizon_h = 4, zone_id, extra = {} } = {}) {
    this.emit('active', 'forecast', `forecasting fill for all containers (horizon ${horizon_h} h)`, extra);
    const bins = this.q.all('SELECT * FROM bins' + (zone_id ? ' WHERE zone_id = ?' : ''), ...(zone_id ? [zone_id] : []));
    const out = [];
    const skipped = [];
    for (const b of bins) {
      const f = this.forecast(b);
      if (b.collection_hold) { skipped.push(`${b.bin_id} (hold)`); continue; }
      if (b.fill_pct >= 80 || f.hours_to_full <= horizon_h) {
        const score = Math.round(b.fill_pct + Math.max(0, horizon_h - f.hours_to_full) * 10);
        out.push({ ...f, bin_id: b.bin_id, lat: b.lat, lon: b.lon, zone_id: b.zone_id, material: b.material, capacity_l: b.capacity_l, priority: score });
      }
    }
    out.sort((a, b) => b.priority - a.priority);
    const msg = `${out.length} stop(s) to collect${skipped.length ? `; skipped ${skipped.join(', ')}` : ''}`;
    this.emit('completed', 'prioritize', msg, extra);
    if (out.length) this.handoff(this.ctx.agents.B4, `prioritized stops: ${out.map((s) => s.bin_id).join(', ')}`, extra);
    return out;
  }

  /** B5 -> B3 completion: a collection happened, so the history restarts for that bin. */
  onCollected(binId, extra) {
    this.emit('idle', 'collection_feedback', `${binId} emptied; forecast restarts`, extra);
  }
}

module.exports = { PredictionAgent };
