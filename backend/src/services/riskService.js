/**
 * Runtime Risk Radar (blueprint 11.4 step 5, 14.3): features F1–F7 as of today with Disaster Mode
 * adjustments, scored by the exported model, cached in risk_scores.
 */
import { buildTimeline, centreContext, riskFeatures, baselineFlag } from '../ml/features.js';
import { scoreRisk, DISASTER_NOTE, BAND_LABELS } from '../ml/risk.js';
import { upsertRiskScore } from '../repos/ops.js';
import { loadBranchPortfolio } from './portfolio.js';

/** Score every active loan of a branch. Returns { available, rows, model }. */
export async function computeRisk(q, app, branchId, asOf, { store = true, portfolio = null } = {}) {
  const pf = portfolio ?? (await loadBranchPortfolio(q, app.cfg, branchId, asOf));
  const model = app.models?.risk;
  const byCentre = new Map();
  for (const b of pf.bundles) {
    b.timeline = buildTimeline({ loan: b.loan, schedule: b.schedule, amendments: b.amendments, entries: b.entries });
    if (!byCentre.has(b.centre.id)) byCentre.set(b.centre.id, []);
    byCentre.get(b.centre.id).push(b);
  }
  const rows = [];
  for (const [centreId, group] of byCentre) {
    const event = pf.disasters.eventFor(centreId);
    const ctxs = centreContext(group.map((g) => g.timeline), asOf, event ? event.starts_on : null);
    group.forEach((b, i) => {
      const periods = pf.disasters.periodsFor(centreId);
      const features = riskFeatures(b.timeline, asOf, { ...ctxs[i], memberSince: b.borrower.member_since, disasterPeriods: periods });
      const base = { bundle: b, features, baseline_flag: baselineFlag(b.timeline, asOf), disaster_adjusted: periods.length > 0, disaster_event: event };
      if (!model) {
        rows.push({ ...base, probability: null, band: base.baseline_flag ? 'watch' : 'regular', reasons_bn: [], reasons_en: [], contributions: {} });
        return;
      }
      const s = scoreRisk(model, features);
      const reasons_bn = [...s.reasons_bn];
      const reasons_en = [...s.reasons_en];
      if (periods.length) {
        reasons_bn.push(DISASTER_NOTE.bn);
        reasons_en.push(DISASTER_NOTE.en);
      }
      rows.push({ ...base, probability: s.probability, band: s.band, reasons_bn, reasons_en, contributions: s.contributions });
    });
  }
  if (store && model) {
    for (const r of rows) {
      const { _behaviour, ...f } = r.features;
      await upsertRiskScore(q, {
        loan_id: r.bundle.loan.id,
        borrower_id: r.bundle.borrower.id,
        as_of_date: asOf,
        probability: r.probability,
        band: r.band,
        features: f,
        contributions: r.contributions,
        reasons_bn: r.reasons_bn,
        reasons_en: r.reasons_en,
        disaster_adjusted: r.disaster_adjusted,
        model_version: model.version,
      });
    }
  }
  rows.sort((a, b) => (b.probability ?? b.baseline_flag) - (a.probability ?? a.baseline_flag));
  return { available: Boolean(model), rows, model, portfolio: pf };
}

export function radarRow(r, openProposals = new Map()) {
  const b = r.bundle;
  const { _behaviour, ...features } = r.features;
  return {
    loan_id: b.loan.id,
    borrower_id: b.borrower.id,
    borrower_ref: b.borrower.ref,
    name_bn: b.borrower.full_name_bn,
    name_en: b.borrower.full_name_en,
    member_no: b.borrower.member_no,
    centre: { id: b.centre.id, code: b.centre.code, name_bn: b.centre.name_bn, name_en: b.centre.name_en },
    probability: r.probability,
    score_0_100: r.probability === null ? null : Math.round(r.probability * 100),
    band: r.band,
    band_label: BAND_LABELS[r.band],
    reasons_bn: r.reasons_bn,
    reasons_en: r.reasons_en,
    disaster_adjusted: r.disaster_adjusted,
    disaster_note: r.disaster_adjusted ? DISASTER_NOTE : null,
    arrears_bdt: b.state.arrears_bdt,
    days_overdue: b.state.days_overdue,
    last_payment_date: b.state.last_payment_date,
    baseline_flag: Boolean(r.baseline_flag),
    features,
    contributions: r.contributions ?? {},
    open_proposal: openProposals.get(b.loan.id) ?? null,
  };
}
