/**
 * Feature engineering for the Risk Radar (blueprint 11.1) and Kisti Sahayak (14.4).
 * The SAME code is used by the offline trainer (scripts/train.js) and at runtime, so there is
 * no training–serving skew; golden cases (models/golden_cases.json) guard against regressions.
 * Every feature uses only data recorded on or before the observation date (no leakage).
 */
import { effectiveSchedule, moneyType, PAYMENT_TYPES } from '../domain/ledger.js';
import { addDays, diffDays, monthsBetween } from '../lib/dates.js';

export const RISK_FEATURES = ['missed_last4', 'avg_days_late_last4', 'short_ratio_last8', 'pay_slope_last4', 'tenure_months', 'loan_size_rel', 'centre_arrears_rate'];
export const REPLAN_FEATURES = [
  'missed_last4',
  'avg_days_late_last4',
  'short_ratio_last8',
  'pay_slope_last4',
  'clean_streak_before_slip',
  'weeks_since_slip_start',
  'peer_relative_shortfall',
  'recurring_shortfall_rhythm',
  'prior_relief_used',
];

const GRACE_DAYS = 3;

/** Precompute everything needed to answer "as of date d" questions quickly for one loan. */
export function buildTimeline({ loan, schedule, amendments = [], entries = [] }) {
  const slots = effectiveSchedule(schedule, amendments, loan.weekly_instalment_bdt).filter((s) => !s.paused && s.amount > 0);
  const payments = entries
    .filter((e) => PAYMENT_TYPES.has(moneyType(e)))
    .map((e) => ({ date: e.collection_date, amount: e.amount_bdt }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const cumDates = [];
  const cumPaid = [];
  let run = 0;
  for (const p of payments) {
    run += p.amount;
    if (cumDates.length && cumDates[cumDates.length - 1] === p.date) cumPaid[cumPaid.length - 1] = run;
    else {
      cumDates.push(p.date);
      cumPaid.push(run);
    }
  }
  const cumDueBefore = [];
  let due = 0;
  for (const s of slots) {
    cumDueBefore.push(due);
    due += s.amount;
  }
  const reversed = new Set(entries.filter((e) => e.entry_type === 'correction_offset').map((e) => e.parent_entry_id));
  const missedMarkers = entries.filter((e) => e.entry_type === 'missed_marker' && !reversed.has(e.id)).map((e) => ({ week: e.week_no, date: e.collection_date }));
  const vouchers = amendments.filter((a) => a.type === 'deferral_voucher');
  const revoked = new Set(amendments.filter((a) => a.type === 'revocation').map((a) => a.revokes_amendment_id));
  return { loan, slots, payments, cumDates, cumPaid, cumDueBefore, missedMarkers, vouchers: vouchers.filter((v) => !revoked.has(v.id)) };
}

/** Cumulative Taka paid on or before date d (binary search over the prefix sums). */
export function paidAsOf(tl, d) {
  let lo = 0;
  let hi = tl.cumDates.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (tl.cumDates[mid] <= d) {
      ans = tl.cumPaid[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}

/** Overdue arrears on date d (dues strictly before d minus paid). */
export function arrearsAsOf(tl, d) {
  let overdue = 0;
  for (const s of tl.slots) if (s.due_date < d) overdue += s.amount;
  return Math.max(0, overdue - paidAsOf(tl, d));
}

/**
 * Behavioural status of due week i judged at date d: the cash the borrower paid for that meeting
 * (after the previous due date, up to due date + 3 days). Nothing paid = missed, less than due = partial.
 * This reads "nothing paid by the due date + 3 days" literally, so old arrears do not make every
 * later on-time week look missed (the passbook keeps oldest-first allocation, src/domain/ledger.js).
 */
function weekStatusAt(tl, i, d) {
  const s = tl.slots[i];
  const judge = addDays(s.due_date, GRACE_DAYS) < d ? addDays(s.due_date, GRACE_DAYS) : d;
  const from = i > 0 ? tl.slots[i - 1].due_date : addDays(s.due_date, -7);
  let cash = 0;
  for (const p of tl.payments) if (p.date > from && p.date <= judge) cash += p.amount;
  if (cash >= s.amount) return 'paid';
  if (cash > 0) return 'partial';
  return 'missed';
}

/** Days late for week i (first date its allocation became positive − due date), capped at 14; null if unpaid by d. */
function daysLate(tl, i, d) {
  const need = tl.cumDueBefore[i];
  for (let k = 0; k < tl.cumDates.length; k += 1) {
    if (tl.cumDates[k] > d) break;
    if (tl.cumPaid[k] > need) return Math.min(14, Math.max(0, diffDays(tl.slots[i].due_date, tl.cumDates[k])));
  }
  return null;
}

/** Cash paid during week i's collection window ÷ amount due, capped at 1.5. */
function paidFraction(tl, i, d) {
  const s = tl.slots[i];
  const end = i + 1 < tl.slots.length ? tl.slots[i + 1].due_date : addDays(s.due_date, 7);
  let sum = 0;
  for (const p of tl.payments) if (p.date >= s.due_date && p.date < end && p.date <= d) sum += p.amount;
  return Math.min(1.5, sum / s.amount);
}

function slope(ys) {
  const n = ys.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  ys.forEach((y, x) => {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  });
  return den ? num / den : 0;
}

function inPeriods(date, periods) {
  return periods.some((p) => date >= p.starts_on && (!p.ends_on || date <= p.ends_on));
}

/** Indices of due weeks (due date ≤ d), optionally skipping weeks inside disaster periods. */
function dueIndices(tl, d, skipPeriods = []) {
  const out = [];
  tl.slots.forEach((s, i) => {
    if (s.due_date <= d && !inPeriods(s.due_date, skipPeriods)) out.push(i);
  });
  return out;
}

const round6 = (x) => Math.round(x * 1e6) / 1e6;

/**
 * Behavioural features F1–F4 + Kisti Sahayak episode features at date d.
 * `ctx.disasterPeriods` (runtime Disaster Mode, 14.3): weeks inside them are ignored.
 */
export function behaviourFeatures(tl, d, ctx = {}) {
  const skip = ctx.disasterPeriods ?? [];
  const idx = dueIndices(tl, d, skip);
  const last4 = idx.slice(-4);
  const last8 = idx.slice(-8);
  const statuses = new Map(idx.map((i) => [i, weekStatusAt(tl, i, d)]));
  const missed_last4 = last4.filter((i) => statuses.get(i) === 'missed').length;
  const lates = last4.map((i) => daysLate(tl, i, d)).filter((x) => x !== null);
  const avg_days_late_last4 = lates.length ? lates.reduce((a, b) => a + b, 0) / lates.length : 0;
  const short_ratio_last8 = last8.length ? last8.filter((i) => statuses.get(i) === 'partial').length / last8.length : 0;
  const pay_slope_last4 = slope(last4.map((i) => paidFraction(tl, i, d)));

  // slip episode (Kisti Sahayak 14.4)
  const seq = idx.map((i) => statuses.get(i) !== 'paid');
  let episodeStart = -1;
  let k = seq.length - 1;
  let cleanRun = 0;
  for (; k >= 0; k -= 1) {
    if (seq[k]) {
      episodeStart = k;
      cleanRun = 0;
    } else {
      cleanRun += 1;
      if (episodeStart !== -1 && cleanRun >= 3) break;
      if (episodeStart === -1 && cleanRun >= 4) break;
    }
  }
  let clean_streak_before_slip = 0;
  let weeks_since_slip_start = 0;
  if (episodeStart !== -1) {
    for (let j = episodeStart - 1; j >= 0 && !seq[j]; j -= 1) clean_streak_before_slip += 1;
    weeks_since_slip_start = seq.length - episodeStart;
  }
  clean_streak_before_slip = Math.min(26, clean_streak_before_slip);
  const last12 = seq.slice(-12);
  const shortfalls = last12.map((x, j) => (x ? j : -1)).filter((j) => j >= 0);
  let recurring_shortfall_rhythm = 0;
  if (shortfalls.length >= 3) {
    for (const p of [2, 4]) {
      const counts = new Array(p).fill(0);
      for (const j of shortfalls) counts[(last12.length - 1 - j) % p] += 1;
      const share = Math.max(...counts) / shortfalls.length;
      recurring_shortfall_rhythm = Math.max(recurring_shortfall_rhythm, (share - 1 / p) / (1 - 1 / p));
    }
  }
  const shortfall_rate_last4 = last4.length ? last4.filter((i) => statuses.get(i) !== 'paid').length / last4.length : 0;

  return {
    missed_last4,
    avg_days_late_last4: round6(avg_days_late_last4),
    short_ratio_last8: round6(short_ratio_last8),
    pay_slope_last4: round6(pay_slope_last4),
    clean_streak_before_slip,
    weeks_since_slip_start,
    recurring_shortfall_rhythm: round6(recurring_shortfall_rhythm),
    shortfall_rate_last4: round6(shortfall_rate_last4),
    prior_relief_used: tl.vouchers.filter((v) => new Date(v.approved_at).toISOString().slice(0, 10) <= d).length,
    due_weeks: idx.length,
    partial_last8: last8.filter((i) => statuses.get(i) === 'partial').length,
  };
}

/** Full risk feature vector F1–F7 for one loan at date d. */
export function riskFeatures(tl, d, ctx) {
  const b = behaviourFeatures(tl, d, ctx);
  return {
    missed_last4: b.missed_last4,
    avg_days_late_last4: b.avg_days_late_last4,
    short_ratio_last8: b.short_ratio_last8,
    pay_slope_last4: b.pay_slope_last4,
    tenure_months: round6(Math.max(0, monthsBetween(ctx.memberSince, d))),
    loan_size_rel: round6(tl.loan.principal_bdt / (ctx.centreMedianPrincipal || tl.loan.principal_bdt)),
    centre_arrears_rate: round6(ctx.centreArrearsRate ?? 0),
    _behaviour: b,
  };
}

export function replanFeatures(tl, d, ctx) {
  const b = behaviourFeatures(tl, d, ctx);
  return {
    missed_last4: b.missed_last4,
    avg_days_late_last4: b.avg_days_late_last4,
    short_ratio_last8: b.short_ratio_last8,
    pay_slope_last4: b.pay_slope_last4,
    clean_streak_before_slip: b.clean_streak_before_slip,
    weeks_since_slip_start: b.weeks_since_slip_start,
    peer_relative_shortfall: round6(b.shortfall_rate_last4 - (ctx.centreShortfallRate ?? 0)),
    recurring_shortfall_rhythm: b.recurring_shortfall_rhythm,
    prior_relief_used: b.prior_relief_used,
    _behaviour: b,
  };
}

export function median(xs) {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Centre-level context at date d for every loan of a centre: median principal, the share of OTHER
 * borrowers with arrears (F7) and their average shortfall rate (peer feature for 14.4).
 */
export function centreContext(timelines, d, disasterStartsOn = null) {
  const at = disasterStartsOn ? addDays(disasterStartsOn, -1) : d;
  const med = median(timelines.map((t) => t.loan.principal_bdt));
  const arrearsFlags = timelines.map((t) => (arrearsAsOf(t, at) > 0 ? 1 : 0));
  const shortfall = timelines.map((t) => behaviourFeatures(t, d).shortfall_rate_last4);
  const totalA = arrearsFlags.reduce((a, b) => a + b, 0);
  const totalS = shortfall.reduce((a, b) => a + b, 0);
  const n = timelines.length;
  return timelines.map((t, i) => ({
    centreMedianPrincipal: med,
    centreArrearsRate: n > 1 ? (totalA - arrearsFlags[i]) / (n - 1) : 0,
    centreShortfallRate: n > 1 ? (totalS - shortfall[i]) / (n - 1) : 0,
  }));
}

/**
 * Risk label (training only): "falls behind in the next 4 weeks" (blueprint 11.1 step 4).
 * A future week counts as short/missed when the cash paid in its own collection window is below
 * its due amount (so a borrower who keeps paying on time despite old arrears is not a positive),
 * or arrears grow by more than one instalment over the horizon.
 */
export function riskLabel(tl, d) {
  const future = tl.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.due_date > d).slice(0, 4);
  if (future.length < 4) return null;
  const horizon = future[3].s.due_date;
  const end = addDays(horizon, GRACE_DAYS + 1);
  const bad = future.filter(({ i }) => paidFraction(tl, i, end) < 0.999).length;
  const growth = arrearsAsOf(tl, addDays(horizon, 1)) - arrearsAsOf(tl, addDays(d, 1));
  return bad >= 2 || growth > tl.loan.weekly_instalment_bdt ? 1 : 0;
}

/** Baseline rule: missed at least 1 of the last 2 instalments. */
export function baselineFlag(tl, d) {
  const idx = dueIndices(tl, d).slice(-2);
  return idx.some((i) => weekStatusAt(tl, i, d) === 'missed') ? 1 : 0;
}

export function vectorize(features, names) {
  return names.map((n) => features[n]);
}
