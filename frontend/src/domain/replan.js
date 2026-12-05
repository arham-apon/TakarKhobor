/**
 * Feature #21 — Kisti Sahayak (adaptive kisti re-plan).
 * Deterministic frontend logic: effective schedule, overdue/loan-class/provision,
 * eligibility gate, per-week cash cost, weekly ceiling, greedy selection, LLP preview.
 * The cause classifier is PRE-WRITTEN fixture data (see mock/scripts/replan-class.json);
 * nothing here is a model.
 */
import { dueForWeek, dueDateForWeek } from '@/domain/schedule';
import { diffDaysISO } from '@/lib/bn';

/** Single config constant. Provision rates: VERIFY AGAINST MRA RULES before real use. */
export const REPLAN_CONFIG = {
  ceilingPct: 10, // weekly deferred-Taka ceiling as % of expected branch collection
  minCleanWeeks: 8,
  maxVouchersPerCycle: 2,
  provisionRates: { regular: 1, watchful: 5, substandard: 25, doubtful: 75, bad: 100 }, // % — verify against MRA rules
  classOrder: ['regular', 'watchful', 'substandard', 'doubtful', 'bad'],
};

export const CLASS_LABEL_BN = {
  regular: 'নিয়মিত',
  watchful: 'সতর্ক',
  substandard: 'নিম্নমান',
  doubtful: 'সন্দেহজনক',
  bad: 'খারাপ',
};

/** Apply append-only amendments in order; a revocation cancels its target. */
export function effectiveSchedule(original, amendments = []) {
  const revoked = new Set(amendments.filter((a) => a.type === 'revocation').map((a) => a.targetId));
  const active = amendments.filter((a) => a.status === 'approved' && !revoked.has(a.id) && a.type !== 'revocation');
  const dueByWeek = {};
  let weeks = original.weeks;
  const pushTail = (due, count) => {
    for (let i = 0; i < count; i += 1) {
      weeks += 1;
      dueByWeek[weeks] = due;
    }
  };
  for (const a of active) {
    if (a.type === 'deferral_voucher') {
      for (const w of a.weeks) {
        const due = dueForWeek(original, w);
        dueByWeek[w] = 0;
        pushTail(due, 1);
      }
    } else if (a.type === 'disaster_hold') {
      // Tail weeks for disaster holds are handled by the pausedWeeks mechanism.
      for (const w of a.weeks) dueByWeek[w] = 0;
    } else if (a.type === 'step_down') {
      const gap = dueForWeek(original, a.startWeek) - a.reduced;
      for (let w = a.startWeek; w < a.startWeek + a.weeks; w += 1) dueByWeek[w] = a.reduced;
      if (a.recovery === 'spread') {
        for (let w = a.startWeek + a.weeks; w < a.startWeek + a.weeks + 4; w += 1) dueByWeek[w] = a.reduced * 1.5;
      } else {
        pushTail((gap * a.weeks) / 2, 2);
      }
    }
  }
  return { ...original, weeks, dueByWeek, replanned: active.some((a) => a.type !== 'disaster_hold') };
}

export function vouchersUsed(amendments, borrowerId) {
  const revoked = new Set(amendments.filter((a) => a.type === 'revocation').map((a) => a.targetId));
  return amendments.filter((a) => a.type === 'deferral_voucher' && a.borrowerId === borrowerId && a.status === 'approved' && !revoked.has(a.id)).length;
}

/** Days since the oldest not-fully-paid, not-deferred week's due date. */
export function daysOverdue(account, schedule, currentWeek, todayISO) {
  for (let w = 1; w <= currentWeek; w += 1) {
    const row = account.weeks[w - 1];
    if (!row || row.paused) continue;
    if (row.due > 0 && row.paid < row.due) {
      return Math.max(0, diffDaysISO(dueDateForWeek(schedule, w), todayISO));
    }
  }
  return 0;
}

export function loanClass(days) {
  if (days <= 0) return 'regular';
  if (days <= 30) return 'watchful';
  if (days <= 180) return 'substandard';
  if (days <= 365) return 'doubtful';
  return 'bad';
}

export function provisionRate(cls) {
  return REPLAN_CONFIG.provisionRates[cls] ?? 0;
}

function nextClass(cls) {
  const i = REPLAN_CONFIG.classOrder.indexOf(cls);
  return REPLAN_CONFIG.classOrder[Math.min(i + 1, REPLAN_CONFIG.classOrder.length - 1)];
}

/** Eligibility gate for a deferral voucher (deterministic). */
export function voucherEligible({ cleanStreak, vouchers, arrears, weekly, openFlag, inDisaster, slipWeeks }) {
  return cleanStreak >= REPLAN_CONFIG.minCleanWeeks
    && vouchers < REPLAN_CONFIG.maxVouchersPerCycle
    && arrears <= weekly
    && !openFlag
    && !inDisaster
    && slipWeeks >= 1 && slipWeeks <= 2;
}

/** Per-week deferred Taka cost of an option, keyed by week-offset (0..3) from today. */
export function optionCashCost(option, schedule, currentWeek) {
  const cost = {};
  const add = (w, v) => {
    const off = w - currentWeek;
    if (off >= 0 && off < 4) cost[off] = (cost[off] || 0) + v;
  };
  if (option.type === 'deferral_voucher') {
    for (const w of option.weeks) add(w, dueForWeek(schedule, w));
  } else if (option.type === 'step_down') {
    const gap = dueForWeek(schedule, option.startWeek) - option.reduced;
    for (let w = option.startWeek; w < option.startWeek + option.weeks; w += 1) add(w, gap);
  }
  return cost; // disaster_hold intentionally excluded from the routine ceiling
}

/** Expected branch collection for a week-offset (0 = current week), from existing data. */
export function expectedWeekCollection(reference, accounts, offset) {
  let sum = 0;
  for (const b of reference.borrowers) {
    const cw = reference.currentWeeks[b.id];
    const row = accounts[b.id]?.weeks[cw + offset - 1];
    if (row) sum += row.due;
  }
  return sum;
}

/** Greedy selection by priority; over-ceiling candidates become queued_over_budget. */
export function greedySelect(candidates, expectedByWeek, ceilingPct) {
  const totals = {};
  const out = [];
  const sorted = [...candidates].sort((a, b) => b.priority - a.priority);
  for (const c of sorted) {
    if (!c.option) { out.push({ ...c, status: c.blocked ? 'anomaly_review' : 'rejected' }); continue; }
    // Uncertain proposals go to field verification first; they do not consume the ceiling yet.
    if (c.class === 'uncertain') { out.push({ ...c, status: 'proposed' }); continue; }
    const cost = optionCashCost(c.option, c.schedule, c.currentWeek);
    const ok = Object.entries(cost).every(([w, v]) => ((totals[w] || 0) + v) <= (expectedByWeek[w] || 0) * ceilingPct / 100);
    if (ok) {
      for (const [w, v] of Object.entries(cost)) totals[w] = (totals[w] || 0) + v;
      out.push({ ...c, status: c.class === 'uncertain' ? 'proposed' : 'proposed' });
    } else {
      out.push({ ...c, status: 'queued_over_budget' });
    }
  }
  return { accepted: out, totals };
}

/** Priority = remaining × (next tier rate − current tier rate) × risk prob ÷ cash cost. */
export function priorityScore({ remaining, days, prob, cashCost }) {
  const cls = loanClass(days);
  const diff = (provisionRate(nextClass(cls)) - provisionRate(cls)) / 100;
  return (remaining * diff * prob) / Math.max(1, cashCost);
}

/** LLP preview: current provision vs 4-week without/with plan. Always an estimate. */
export function llpScenario(rows) {
  const prov = (r) => r.remaining * provisionRate(loanClass(r.days)) / 100;
  const current = rows.reduce((s, r) => s + prov(r), 0);
  const without = rows.reduce((s, r) => s + r.remaining * provisionRate(loanClass(r.days + 28)) / 100, 0);
  const withPlan = rows.reduce((s, r) => s + r.remaining * provisionRate(loanClass(r.replanned ? r.days : r.days + 28)) / 100, 0);
  return { current, without, withPlan };
}
