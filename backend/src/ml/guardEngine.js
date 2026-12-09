/**
 * Entry Guard engine shared by the seed loader, server startup and live sync (blueprint 11.3, 11.4 step 7).
 *
 * Baseline rule (identical in training and serving): an officer's baseline comes from their first
 * `baseline_weeks` weeks of entries, excluding entries that already carry a rule flag, shrunk toward
 * the global prior. History is then replayed in recorded order, so the in-memory rolling state at
 * startup is exactly what it was when the entries were synced.
 */
import { addDays } from '../lib/dates.js';
import { computeSignals, historyItem, baselineFromSignals, zScores, modelDecision, GuardRuntime } from './guard.js';

export function priorFromModel(model) {
  const p = model.global_prior_baseline;
  const min = model.prior_min_std ?? {};
  return {
    m1: { ...p.m1, minStd: min.m1 ?? 0.5 },
    m2: { ...p.m2, minStd: min.m2 ?? 0.02 },
    m3: { ...p.m3, minStd: min.m3 ?? 0.01 },
  };
}

/** Per-officer baseline rows: first `weeks` weeks after the officer's first entry, minus excluded entries. */
export function baselineRows(rowsOfOfficer, weeks, exclude = new Set()) {
  if (!rowsOfOfficer.length) return [];
  const first = rowsOfOfficer.reduce((m, r) => (r.entry.collection_date < m ? r.entry.collection_date : m), rowsOfOfficer[0].entry.collection_date);
  const cutoff = addDays(first, weeks * 7);
  return rowsOfOfficer.filter((r) => r.entry.collection_date < cutoff && !exclude.has(r.entry.id)).map((r) => r.sig);
}

/**
 * Replay entries (any order; sorted here by device time) through the drift detector.
 * `enrich(entry)` must return { weekly, inDisaster }.
 * Returns { runtime, flags: Map(entryId → model flag), signals: [{entry, sig, z}] }.
 */
export function replayGuard({ model, entries, enrich, exclude = new Set() }) {
  const sorted = entries
    .filter((e) => e.entry_type !== 'correction_offset')
    .map((e) => ({ ...e, ...enrich(e) }))
    .sort((a, b) => (a.recorded_at_device < b.recorded_at_device ? -1 : a.recorded_at_device > b.recorded_at_device ? 1 : String(a.id).localeCompare(String(b.id))));
  const toIso = (v) => (v instanceof Date ? v.toISOString() : v);
  for (const e of sorted) e.recorded_at_device = toIso(e.recorded_at_device);

  // pass 1: signals per officer
  const hist = new Map();
  const rows = [];
  for (const e of sorted) {
    const h = hist.get(e.officer_id) ?? [];
    const sig = computeSignals(h, e, model.signals);
    h.push(historyItem(sig, e));
    hist.set(e.officer_id, h);
    rows.push({ entry: e, sig });
  }
  // baselines
  const prior = priorFromModel(model);
  const runtime = new GuardRuntime(model);
  const byOfficer = new Map();
  for (const r of rows) {
    if (!byOfficer.has(r.entry.officer_id)) byOfficer.set(r.entry.officer_id, []);
    byOfficer.get(r.entry.officer_id).push(r);
  }
  for (const [officer, rs] of byOfficer) runtime.setBaseline(officer, baselineFromSignals(baselineRows(rs, model.baseline_weeks, exclude), prior, model.shrinkage_k));

  // pass 2: decisions in order, building the runtime's rolling state
  const flags = new Map();
  const signals = [];
  for (const r of rows) {
    const { flag, z } = runtime.observe(r.entry);
    if (flag) flags.set(r.entry.id, flag);
    signals.push({ entry: r.entry, sig: r.sig, z });
  }
  return { runtime, flags, signals };
}

export { zScores, modelDecision };
