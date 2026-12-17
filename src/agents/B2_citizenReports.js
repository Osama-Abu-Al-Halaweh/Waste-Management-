// B2 Citizen Reports (waste.citizen-reports)
// Checks synthetic resident/crew reports, links them to a container (B2 <-> B1), merges duplicates
// and refers relevant issues: drain/water -> Water W5 (R21), suspected smoke -> Emergency C1 (R26),
// everything else -> B5 (local).
const { Agent } = require('../activity');
const { isoNow, isoTime, uuid } = require('../envelope');
const { clock } = require('../clock');

// Simple keyword classifier (Arabic + English). Placeholder for an image/text model later.
const CATEGORY_RULES = [
  { category: 'bin-smoke', words: ['smoke', 'fire', 'burn', 'دخان', 'حريق', 'نار', 'تحترق', 'حرق'] },
  { category: 'drain-blocked', words: ['drain', 'channel', 'sewer', 'water', 'flood', 'مجرى', 'مجاري', 'قناة', 'تصريف', 'مياه', 'سيل', 'عبارة'] },
  { category: 'illegal-dumping', words: ['dump', 'thrown', 'land', 'street', 'رمي', 'مرمي', 'ارض', 'أرض', 'الشارع', 'عشوائي'] },
  { category: 'overflowing', words: ['full', 'overflow', 'pile', 'ممتلئ', 'مليان', 'فايض', 'فائض', 'طافح', 'متراكم', 'كومة'] },
];
const WASTE_TYPES = [
  { type: 'plastic', words: ['plastic', 'bottle', 'بلاستيك', 'قناني', 'علب'] },
  { type: 'cardboard', words: ['cardboard', 'carton', 'box', 'paper', 'كرتون', 'كراتين', 'ورق'] },
  { type: 'organic', words: ['food', 'vegetable', 'fruit', 'organic', 'خضار', 'فواكه', 'اكل', 'أكل', 'عضوي', 'بقايا'] },
  { type: 'glass', words: ['glass', 'زجاج'] },
  { type: 'construction', words: ['rubble', 'construction', 'stones', 'ردم', 'حجارة', 'بناء'] },
];
const SORTING_GUIDE = {
  plastic: 'Rinse and put it in the plastic recycling point (yellow).',
  cardboard: 'Flatten it and leave it at the cardboard point, keep it dry.',
  organic: 'Food and market leftovers go in the organic container.',
  glass: 'Glass goes to the glass point. Never in the general container.',
  construction: 'Construction waste is not collected from street containers; ask the municipality for a pickup.',
  mixed: 'General household waste goes in the normal container, in a closed bag.',
};

const matchWords = (text, rules, key) => {
  const t = (text || '').toLowerCase();
  for (const r of rules) if (r.words.some((w) => t.includes(w))) return r[key];
  return null;
};

class CitizenReportsAgent extends Agent {
  classify(description) {
    return {
      category: matchWords(description, CATEGORY_RULES, 'category') || 'other',
      waste_type: matchWords(description, WASTE_TYPES, 'type') || 'mixed',
    };
  }

  sortingGuide(item) {
    const type = matchWords(item, WASTE_TYPES, 'type') || 'mixed';
    return { item, waste_type: type, advice: SORTING_GUIDE[type] };
  }

  createReport(r, extra = {}) {
    const now = isoNow();
    const report_id = r.report_id || `RPT-${uuid().slice(0, 8).toUpperCase()}`;
    const zone = r.bin_id ? this.q.get('SELECT zone_id FROM bins WHERE bin_id = ?', r.bin_id)?.zone_id : null;
    this.q.run(`INSERT INTO reports (report_id, source, category, description, lat, lon, zone_id, bin_id, reliability,
      report_state, waste_type, photo_name, incident_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    report_id, r.source || 'resident', r.category, r.description || '', r.lat, r.lon, zone || r.zone_id || null,
    r.bin_id || null, r.reliability ?? 0.5, 'received', r.waste_type || 'mixed', r.photo_name || null,
    r.incident_id || extra.incident_id || null, now, now);
    this.emit('processing', 'report_received', `${report_id}: ${r.category}${r.bin_id ? ` at ${r.bin_id}` : ''}`, extra);
    return this.q.get('SELECT * FROM reports WHERE report_id = ?', report_id);
  }

  /** Resident report from the app. */
  async submitReport({ description, lat, lon, category, photo_name, source = 'resident' }, extra = {}) {
    const la = Number(lat);
    const lo = Number(lon);
    if (!Number.isFinite(la) || !Number.isFinite(lo)) throw Object.assign(new Error('lat and lon are required'), { status: 400 });
    const correlation_id = extra.correlation_id || uuid();
    const ex = { ...extra, correlation_id };
    const cls = this.classify(description);
    const cat = category || cls.category;
    this.emit('active', 'classify_report', `classified as ${cat} / ${cls.waste_type}`, ex);

    // B2 <-> B1: which container is this about, and does the crew status agree?
    this.handoff(this.ctx.agents.B1, 'check report against nearest container', ex);
    const bin = this.ctx.agents.B1.compare({ lat: la, lon: lo }, ex);
    this.ctx.activity.handoff(this.ctx.agents.B1.id, this.id, bin ? `nearest ${bin.bin_id} is ${bin.status}` : 'no container nearby', ex);

    // Merge duplicates: same container + same category still open in the last 2 hours.
    if (bin) {
      const dup = this.q.get(`SELECT report_id FROM reports WHERE bin_id = ? AND category = ? AND merged_into IS NULL
        AND report_state IN ('received','verified') AND created_at >= ? ORDER BY created_at LIMIT 1`,
      bin.bin_id, cat, isoTime(new Date(clock.now() - 2 * 3600_000)));
      if (dup) {
        const merged = this.createReport({ description, lat: la, lon: lo, category: cat, waste_type: cls.waste_type, photo_name, source, bin_id: bin.bin_id, reliability: 0.5 }, ex);
        this.q.run("UPDATE reports SET merged_into = ?, report_state = 'merged' WHERE report_id = ?", dup.report_id, merged.report_id);
        this.emit('completed', 'merge_report', `${merged.report_id} merged into ${dup.report_id} (same place)`, ex);
        return { ...merged, merged_into: dup.report_id, report_state: 'merged' };
      }
    }

    let reliability = 0.4 + (photo_name ? 0.2 : 0) + (cat !== 'other' ? 0.1 : 0);
    const agrees = bin && ((cat === 'overflowing' && ['full', 'overflowing', 'almost_full'].includes(bin.status)) || cat !== 'overflowing');
    if (agrees) reliability += 0.2;
    const report = this.createReport({
      description, lat: la, lon: lo, category: cat, waste_type: cls.waste_type, photo_name, source,
      bin_id: bin?.bin_id, reliability: Math.min(1, Math.round(reliability * 100) / 100),
    }, ex);

    if (cat === 'drain-blocked') {
      await this.referToWater(report, ex);
    } else if (cat === 'bin-smoke') {
      if (bin) this.ctx.agents.B5.holdBin(bin.bin_id, 'resident reported smoke - waiting for Emergency review', ex);
      await this.referToEmergency(report, ex);
    } else {
      this.handoff(this.ctx.agents.B5, `${report.report_id} (${cat}) needs follow-up`, ex);
      this.ctx.agents.B5.onReport(report, ex);
    }
    this.emit('idle', 'report_done', `${report.report_id} handled`, ex);
    return this.q.get('SELECT * FROM reports WHERE report_id = ?', report.report_id);
  }

  /** R26: B2 -> C1 emergency.report.review (suspected smoke is not a confirmed fire). */
  async referToEmergency(report, extra = {}) {
    this.emit('sending', 'refer_emergency', `${report.report_id} -> Emergency C1 for review (R26)`, extra);
    const { taskId } = await this.ctx.tasks.request({
      agentId: this.id, taskType: 'emergency.report.review', targetModule: 'emergency', rid: 'R26',
      correlationId: extra.correlation_id, incidentId: report.incident_id || extra.incident_id,
      scenarioId: extra.scenario_id || 'SCN-bin-smoke', priority: 'P2',
      payload: {
        report_id: report.report_id, source_ref: `WASTE-REPORT-${report.report_id}`, category: report.category,
        observed_at: report.created_at, reliability: report.reliability,
      },
      meta: { report_id: report.report_id },
    });
    this.q.run("UPDATE reports SET review_rid = 'R26', updated_at = ? WHERE report_id = ?", isoNow(), report.report_id);
    this.emit('waiting', 'refer_emergency', `waiting for C1 review of ${report.report_id}`, { ...extra, task_id: taskId });
    return taskId;
  }

  /** R21: B2 -> W5 water.report.review (blocked drain / waste near water). */
  async referToWater(report, extra = {}) {
    if (!report.zone_id) {
      this.emit('error', 'refer_water', `${report.report_id} has no zone_id; cannot refer to Water`, extra);
      return null;
    }
    this.emit('sending', 'refer_water', `${report.report_id} -> Water W5 for review (R21)`, extra);
    const { taskId } = await this.ctx.tasks.request({
      agentId: this.id, taskType: 'water.report.review', targetModule: 'water', rid: 'R21',
      correlationId: extra.correlation_id, scenarioId: extra.scenario_id || 'SCN-drain-report',
      payload: {
        report_id: report.report_id, source_ref: `WASTE-REPORT-${report.report_id}`, category: 'drain-blocked',
        observed_at: report.created_at, zone_id: report.zone_id,
      },
      meta: { report_id: report.report_id },
    });
    this.q.run("UPDATE reports SET review_rid = 'R21', updated_at = ? WHERE report_id = ?", isoNow(), report.report_id);
    this.emit('waiting', 'refer_water', `waiting for W5 review of ${report.report_id}`, { ...extra, task_id: taskId });
    return taskId;
  }

  /** Result of an R21/R26 review task. */
  onReviewResult(task, env, meta) {
    const extra = { correlation_id: task.correlation_id, scenario_id: task.scenario_id, task_id: task.task_id };
    const reportId = meta.report_id || task.request?.report_id;
    if (task.status === 'completed') {
      const r = task.result;
      this.q.run('UPDATE reports SET report_state = ?, review_result = ?, updated_at = ? WHERE report_id = ?',
        r.report_state, JSON.stringify(r), isoNow(), reportId);
      this.emit('completed', 'review_result', `${reportId} reviewed by ${task.counterpart_module}: ${r.report_state}`, extra);
    } else if (['rejected', 'failed', 'timeout'].includes(task.status)) {
      this.emit('error', 'review_result', `${reportId} review ${task.status} (${task.reason_code || 'no reason'})`, extra);
    } else {
      this.emit('waiting', 'review_status', `${reportId} review ${task.status}`, extra);
    }
  }
}

module.exports = { CitizenReportsAgent };
