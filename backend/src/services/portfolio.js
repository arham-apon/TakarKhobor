/**
 * Portfolio helpers: one place that turns loan bundles into state, and the single
 * `isInDisaster(centre, date)` definition used by every module (blueprint 14.3).
 */
import { computeLoanState } from '../domain/ledger.js';
import { loadLoanBundles } from '../repos/loans.js';
import { disastersOfBranch } from '../repos/ops.js';

export function stateOf(bundle, asOf, cfg) {
  return computeLoanState({ loan: bundle.loan, schedule: bundle.schedule, amendments: bundle.amendments, entries: bundle.entries, asOf, llpRates: cfg.LLP_RATES });
}

/** Active disaster events (by centre) on a date. */
export function disasterIndex(events, date) {
  const byCentre = new Map();
  for (const e of events) {
    if (!e.active) continue;
    if (date && (date < e.starts_on || (e.ends_on && date > e.ends_on))) continue;
    byCentre.set(e.centre_id, e);
  }
  return {
    events: byCentre,
    isInDisaster: (centreId) => byCentre.has(centreId),
    eventFor: (centreId) => byCentre.get(centreId) ?? null,
    /** Periods for disaster-aware features: active events only (ending an event stops overrides). */
    periodsFor: (centreId) => (byCentre.has(centreId) ? [{ starts_on: byCentre.get(centreId).starts_on, ends_on: null }] : []),
  };
}

/** Whole active portfolio of a branch with state as of `asOf`. */
export async function loadBranchPortfolio(q, cfg, branchId, asOf) {
  const [bundles, events] = await Promise.all([loadLoanBundles(q, { branchId }), disastersOfBranch(q, branchId)]);
  const dz = disasterIndex(events, asOf);
  for (const b of bundles) b.state = stateOf(b, asOf, cfg);
  return { bundles, disasters: dz, events };
}
