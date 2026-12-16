/**
 * Entry Guard (blueprint 11.3). Layer 1: deterministic rules on every new entry.
 * Layer 2: a per-officer z-score drift detector with learned thresholds (honestly: not a deep model).
 * Flags never block an insert.
 */
import { bdWeekday, diffDays, dhakaHour } from '../lib/dates.js';

export const RULE_REASONS = {
  R1_DUPLICATE_SAME_OFFICER: { bn: 'একই সপ্তাহে একই পরিমাণ দুবার জমা', en: 'Same amount recorded twice for the same week' },
  R2_AMOUNT_OUT_OF_BOUNDS: { bn: 'পরিমাণ কিস্তির সাথে মিলছে না (সম্ভাব্য টাইপো)', en: 'Amount does not fit the instalment (possible typo)' },
  R3_OFF_DAY: { bn: 'কেন্দ্রের সংগ্রহের দিন নয়', en: 'Not the centre’s collection day' },
  R4_UNASSIGNED_OFFICER: { bn: 'কেন্দ্রের দায়িত্বপ্রাপ্ত কর্মী নন', en: 'Officer is not assigned to this centre' },
  R5_CLOCK_SKEW: { bn: 'ফোনের সময় সঠিক নয়', en: 'Phone clock looks wrong' },
  M1_BURST: { bn: 'অল্প সময়ে অস্বাভাবিক বেশি এন্ট্রি', en: 'Unusually many entries in a short time' },
  M2_ODD_HOURS: { bn: 'অস্বাভাবিক সময়ে এন্ট্রি (রাত)', en: 'Entries at unusual hours (night)' },
  M3_AMOUNT_DRIFT: { bn: 'এই কর্মীর জমার পরিমাণ ধীরে ধীরে কমছে', en: 'This officer’s recorded amounts are slowly drifting down' },
};

const PAYMENT = new Set(['instalment_payment', 'short_payment']);

/** Signal windows shared by training and serving (exported into entry_guard_v1.json). */
export const SIGNAL_SPEC = Object.freeze({
  M1_BURST: { window_min: 1 }, // distinct borrowers recorded within one minute (a meeting is ~1–4, a back-fill ~10+)
  M2_ODD_HOURS: { window: 30, start_hour: 22, end_hour: 5 },
  M3_AMOUNT_DRIFT: { window: 40 },
});

/**
 * Layer 1. `ctx`: { weekly, weekDue, arrearsBefore, weekFullyPaidBefore, sameWeekEntries, centre, weekDueDate, inDisaster, serverNow }
 */
export function evaluateRules(entry, ctx) {
  const flags = [];
  const isPayment = PAYMENT.has(entry.entry_type);
  if (isPayment) {
    const dup = ctx.sameWeekEntries.some(
      (e) => e.officer_id === entry.officer_id && PAYMENT.has(e.entry_type) && e.collection_date === entry.collection_date && e.amount_bdt === entry.amount_bdt,
    );
    if (dup || (ctx.weekFullyPaidBefore && ctx.arrearsBefore === 0 && ctx.weekDueDate >= entry.collection_date)) flags.push('R1_DUPLICATE_SAME_OFFICER');
    const w = ctx.weekly;
    const a = entry.amount_bdt;
    const typo = a === w * 10 || a * 10 === w || a === Math.round(w / 10) || (ctx.weekDue > 0 && (a === ctx.weekDue * 10 || a * 10 === ctx.weekDue));
    if (typo || a > ctx.weekDue + ctx.arrearsBefore + w) flags.push('R2_AMOUNT_OUT_OF_BOUNDS');
  }
  if (!ctx.inDisaster && entry.entry_type !== 'savings_deposit') {
    const offDay = bdWeekday(entry.collection_date) !== ctx.centre.collection_weekday;
    // a late payment recorded at the office 1–6 days after the due date is normal, not an off-day entry
    const lateDays = ctx.weekDueDate ? diffDays(ctx.weekDueDate, entry.collection_date) : 0;
    const recognisedLate = lateDays >= 1 && lateDays <= 6;
    if (offDay && !recognisedLate) flags.push('R3_OFF_DAY');
  }
  if (entry.officer_id !== ctx.centre.assigned_officer_id) flags.push('R4_UNASSIGNED_OFFICER');
  const skewMs = new Date(entry.recorded_at_device).getTime() - new Date(ctx.serverNow).getTime();
  if (skewMs > 10 * 60 * 1000 || skewMs < -7 * 86400 * 1000) flags.push('R5_CLOCK_SKEW');
  return flags.map((code) => ({ layer: 'rules', rule_code: code, score: null, reason_bn: RULE_REASONS[code].bn, reason_en: RULE_REASONS[code].en }));
}

const isOdd = (moment, s = 22, e = 5) => {
  const h = dhakaHour(moment);
  return h >= s || h < e;
};

/** Compute raw drift signals for `entry` given the officer's earlier history (oldest → newest). */
export function computeSignals(history, entry, spec = SIGNAL_SPEC) {
  spec = spec ?? SIGNAL_SPEC;
  const t = new Date(entry.recorded_at_device).getTime();
  const windowMs = spec.M1_BURST.window_min * 60000;
  // distinct borrowers in the window: a payment + savings pair for one borrower is one visit, not a burst
  const seen = new Set([entry.borrower_id]);
  for (let i = history.length - 1; i >= 0 && t - history[i].t <= windowMs; i -= 1) if (history[i].t <= t) seen.add(history[i].b);
  const m1 = seen.size / (windowMs / 60000);
  const last = history.slice(-((spec?.M2_ODD_HOURS?.window ?? 30) - 1));
  const odd = isOdd(entry.recorded_at_device);
  const m2 = (last.filter((h) => h.odd).length + (odd ? 1 : 0)) / (last.length + 1);
  const ratios = history.filter((h) => h.ratio !== null && !h.disaster).map((h) => h.ratio);
  const ratio = PAYMENT.has(entry.entry_type) && entry.weekly ? Math.min(1.5, entry.amount_bdt / entry.weekly) : null;
  if (ratio !== null && !entry.inDisaster) ratios.push(ratio);
  const win = ratios.slice(-(spec?.M3_AMOUNT_DRIFT?.window ?? 40));
  const m3 = win.length >= 10 ? win.reduce((a, b) => a + b, 0) / win.length : null;
  return { m1, m2, m3, odd, ratio, t };
}

export function historyItem(sig, entry) {
  return { t: sig.t, odd: sig.odd, ratio: sig.ratio, disaster: Boolean(entry.inDisaster), b: entry.borrower_id };
}

function meanStd(xs) {
  if (!xs.length) return { mean: 0, std: 0, n: 0 };
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const std = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
  return { mean, std, n: xs.length };
}

/** Per-officer baseline from a list of signal rows, shrunk toward the global prior by entry count. */
export function baselineFromSignals(rows, prior, k = 60) {
  const out = {};
  for (const key of ['m1', 'm2', 'm3']) {
    const vals = rows.map((r) => r[key]).filter((v) => v !== null && v !== undefined);
    const s = meanStd(vals);
    const p = prior[key];
    const w = s.n / (s.n + k);
    out[key] = { mean: w * s.mean + (1 - w) * p.mean, std: Math.max(p.minStd ?? 1e-3, w * s.std + (1 - w) * p.std), n: s.n };
  }
  return out;
}

export function zScores(sig, base) {
  const z1 = (sig.m1 - base.m1.mean) / base.m1.std;
  const z2 = (sig.m2 - base.m2.mean) / base.m2.std;
  const z3 = sig.m3 === null ? 0 : (base.m3.mean - sig.m3) / base.m3.std;
  const combined = Math.sqrt([z1, z2, z3].filter((z) => z > 0).reduce((a, z) => a + z * z, 0));
  return { z1, z2, z3, combined };
}

/**
 * Decide model flags for one entry. M2 only flags entries that are themselves at night;
 * M3 flags the crossing entry then cools down for `cooldown` entries (grouped per officer on screen).
 */
export function modelDecision(z, sig, thresholds, state = {}) {
  const candidates = [];
  if (z.z1 >= thresholds.M1_BURST) candidates.push(['M1_BURST', z.z1]);
  if (z.z2 >= thresholds.M2_ODD_HOURS && sig.odd) candidates.push(['M2_ODD_HOURS', z.z2]);
  const m3Over = z.z3 >= thresholds.M3_AMOUNT_DRIFT;
  if (m3Over && !(state.m3Cooldown > 0)) candidates.push(['M3_AMOUNT_DRIFT', z.z3]);
  if (!candidates.length && z.combined >= thresholds.combined && (sig.odd || z.z1 > 1)) {
    candidates.push([z.z1 >= z.z2 ? 'M1_BURST' : 'M2_ODD_HOURS', z.combined]);
  }
  const next = { m3Cooldown: Math.max(0, (state.m3Cooldown ?? 0) - 1) };
  if (candidates.some(([c]) => c === 'M3_AMOUNT_DRIFT')) next.m3Cooldown = thresholds.m3_cooldown ?? 40;
  if (!candidates.length) return { flag: null, state: next };
  candidates.sort((a, b) => b[1] - a[1]);
  const [code, score] = candidates[0];
  return {
    flag: { layer: 'model', rule_code: code, score: Math.round(score * 100) / 100, reason_bn: RULE_REASONS[code].bn, reason_en: RULE_REASONS[code].en },
    state: next,
  };
}

/** In-memory per-officer rolling state, so the sync-time check costs microseconds (11.4 step 7). */
export class GuardRuntime {
  constructor(model) {
    this.model = model;
    this.history = new Map();
    this.baselines = new Map();
    this.state = new Map();
  }
  setBaseline(officerId, base) {
    this.baselines.set(officerId, base);
  }
  baselineFor(officerId) {
    return this.baselines.get(officerId) ?? this.model.global_prior_baseline;
  }
  /** Feed one entry (already inserted); returns a model flag or null. */
  observe(entry) {
    const hist = this.history.get(entry.officer_id) ?? [];
    const sig = computeSignals(hist, entry, this.model.signals);
    const z = zScores(sig, this.baselineFor(entry.officer_id));
    const { flag, state } = modelDecision(z, sig, this.model.thresholds, this.state.get(entry.officer_id));
    this.state.set(entry.officer_id, state);
    hist.push(historyItem(sig, entry));
    if (hist.length > 80) hist.splice(0, hist.length - 80);
    this.history.set(entry.officer_id, hist);
    return { flag, z, sig };
  }
}
