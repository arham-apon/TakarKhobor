/**
 * The ONE definition of every money figure (blueprint 4.3). Pure functions over the append-only
 * ledger, the original schedule and the append-only schedule amendments. Used identically by
 * sync, passbook, dashboard, CSV, reminders, risk features and Kisti Sahayak.
 */
import { addDays, diffDays } from '../lib/dates.js';

export const PAYMENT_TYPES = new Set(['instalment_payment', 'short_payment']);
export const PHONE_ENTRY_TYPES = ['instalment_payment', 'short_payment', 'missed_marker', 'savings_deposit'];

export const moneyType = (e) => (e.entry_type === 'correction_offset' ? e.offset_of_type : e.entry_type);

const LOAN_CLASS_TIERS = [
  { cls: 'regular', maxDays: 0 },
  { cls: 'watchful', maxDays: 30 },
  { cls: 'substandard', maxDays: 180 },
  { cls: 'doubtful', maxDays: 365 },
  { cls: 'bad', maxDays: Infinity },
];
export const LOAN_CLASSES = LOAN_CLASS_TIERS.map((t) => t.cls);

export function loanClassFor(daysOverdue) {
  return LOAN_CLASS_TIERS.find((t) => daysOverdue <= t.maxDays).cls;
}

export function llpRateFor(cls, llpRates = [1, 5, 25, 75, 100]) {
  return llpRates[LOAN_CLASSES.indexOf(cls)] / 100;
}

/** Amendments that are in force: everything except revocations and the amendments they revoke. */
export function activeAmendments(amendments = []) {
  const revoked = new Set(amendments.filter((a) => a.type === 'revocation').map((a) => a.revokes_amendment_id));
  return amendments
    .filter((a) => a.type !== 'revocation' && !revoked.has(a.id))
    .sort((a, b) => new Date(a.approved_at) - new Date(b.approved_at) || String(a.id).localeCompare(String(b.id)));
}

/**
 * Effective schedule = original schedule with every active amendment applied in approval order.
 * Total payable never changes: deferred amounts move to new tail weeks; step-down shortfalls are
 * recovered by a 1.5× catch-up over the next weeks or by extra tail weeks.
 */
export function effectiveSchedule(schedule, amendments = [], weeklyInstalment = null) {
  const slots = [...schedule]
    .sort((a, b) => a.week_no - b.week_no)
    .map((s) => ({
      week_no: s.week_no,
      due_date: s.due_date,
      amount: s.amount_due_bdt,
      original_amount: s.amount_due_bdt,
      original_due_date: s.due_date,
      paused: false,
      pause_type: null,
      reduced: false,
      tail: false,
      amendment_id: null,
    }));
  const weekly = weeklyInstalment ?? Math.max(...slots.map((s) => s.original_amount));
  const lastSlot = () => slots.reduce((m, s) => (s.due_date > m.due_date ? s : m), slots[0]);
  const maxWeek = () => slots.reduce((m, s) => Math.max(m, s.week_no), 0);
  const appendTail = (amount, amendmentId) => {
    const last = lastSlot();
    slots.push({
      week_no: maxWeek() + 1,
      due_date: addDays(last.due_date, 7),
      amount,
      original_amount: 0,
      original_due_date: null,
      paused: false,
      pause_type: null,
      reduced: false,
      tail: true,
      amendment_id: amendmentId,
    });
  };

  for (const a of activeAmendments(amendments)) {
    const covered = slots.filter((s) => s.week_no >= a.from_week_no && s.week_no < a.from_week_no + a.weeks && !s.paused).sort((x, y) => x.week_no - y.week_no);
    if (a.type === 'deferral_voucher' || a.type === 'disaster_hold') {
      for (const s of covered) {
        const moved = s.amount;
        s.amount = 0;
        s.paused = true;
        s.pause_type = a.type;
        s.amendment_id = a.id;
        if (moved > 0) appendTail(moved, a.id);
      }
    } else if (a.type === 'step_down') {
      let shortfall = 0;
      for (const s of covered) {
        const reduced = Math.min(s.amount, a.reduced_amount_bdt);
        shortfall += s.amount - reduced;
        s.amount = reduced;
        s.reduced = true;
        s.amendment_id = a.id;
      }
      if (shortfall > 0) {
        if (a.recovery_option === 'catch_up_1_5x') {
          const lastCovered = covered.length ? covered[covered.length - 1].week_no : a.from_week_no;
          const after = slots.filter((s) => s.week_no > lastCovered && !s.paused && !s.reduced).sort((x, y) => x.week_no - y.week_no).slice(0, a.weeks);
          if (after.length === 0) appendTail(shortfall, a.id);
          else {
            const each = Math.floor(shortfall / after.length);
            after.forEach((s, i) => {
              s.amount += i === after.length - 1 ? shortfall - each * (after.length - 1) : each;
              s.amendment_id = s.amendment_id ?? a.id;
            });
          }
        } else {
          let left = shortfall;
          while (left > 0) {
            const take = Math.min(weekly, left);
            appendTail(take, a.id);
            left -= take;
          }
        }
      }
    }
  }
  return slots.sort((x, y) => (x.due_date === y.due_date ? x.week_no - y.week_no : x.due_date < y.due_date ? -1 : 1));
}

/**
 * Full loan state "as of" a Bangladesh date. Entries after the date are ignored, so the same
 * function serves today's passbook and historical ML features (no future leakage).
 */
export function computeLoanState({ loan, schedule, amendments = [], entries = [], asOf, llpRates }) {
  const slots = effectiveSchedule(schedule, amendments, loan.weekly_instalment_bdt);
  const es = entries.filter((e) => e.collection_date <= asOf);
  const reversedIds = new Set(es.filter((e) => e.entry_type === 'correction_offset').map((e) => e.parent_entry_id));

  let paid = 0;
  let savings = 0;
  let lastPaymentDate = null;
  for (const e of es) {
    const mt = moneyType(e);
    if (PAYMENT_TYPES.has(mt)) paid += e.amount_bdt;
    else if (mt === 'savings_deposit') savings += e.amount_bdt;
    if (PAYMENT_TYPES.has(e.entry_type) && !reversedIds.has(e.id) && (!lastPaymentDate || e.collection_date > lastPaymentDate)) lastPaymentDate = e.collection_date;
  }
  const missedWeeks = new Set(es.filter((e) => e.entry_type === 'missed_marker' && !reversedIds.has(e.id)).map((e) => e.week_no));

  // oldest-first allocation
  let left = paid;
  const weeks = slots.map((s) => {
    const allocated = s.amount > 0 ? Math.max(0, Math.min(s.amount, left)) : 0;
    left -= allocated;
    let status;
    if (s.paused) status = 'paused';
    else if (allocated >= s.amount) status = s.reduced ? 'reduced' : 'paid';
    else if (s.due_date > asOf) status = 'upcoming';
    else if (s.due_date === asOf) status = allocated > 0 ? 'partial' : 'pending';
    else status = allocated > 0 ? 'partial' : 'missed';
    return { ...s, allocated, status, missed_marker: missedWeeks.has(s.week_no) };
  });

  const total = loan.total_payable_bdt;
  const dueToDate = weeks.filter((w) => w.due_date <= asOf).reduce((s, w) => s + w.amount, 0);
  const overdueDue = weeks.filter((w) => w.due_date < asOf).reduce((s, w) => s + w.amount, 0);
  const arrears = Math.max(0, overdueDue - paid);
  const advance = Math.max(0, paid - dueToDate);
  const remaining = total - paid;

  const open = weeks.filter((w) => !w.paused && w.allocated < w.amount);
  const nextDueSlot = open[0] ?? null;
  const currentSlot = weeks.find((w) => !w.paused && w.due_date >= asOf) ?? null;
  const oldestOverdue = open.find((w) => w.due_date < asOf) ?? null;
  const daysOverdue = arrears > 0 && oldestOverdue ? diffDays(oldestOverdue.due_date, asOf) : 0;
  const loanClass = loanClassFor(daysOverdue);
  const provision = Math.round(Math.max(0, remaining) * llpRateFor(loanClass, llpRates));

  const active = activeAmendments(amendments);
  const vouchersUsed = active.filter((a) => a.type === 'deferral_voucher').length;
  const routine = active.filter((a) => a.type === 'deferral_voucher' || a.type === 'step_down');
  const latest = active[active.length - 1] ?? null;
  const pausedToday = weeks.find((w) => w.paused && w.original_due_date === asOf) ?? null;

  return {
    as_of: asOf,
    total_payable_bdt: total,
    paid_to_date_bdt: paid,
    due_to_date_bdt: dueToDate,
    arrears_bdt: arrears,
    advance_bdt: advance,
    remaining_bdt: remaining,
    savings_balance_bdt: savings,
    weekly_instalment_bdt: loan.weekly_instalment_bdt,
    next_due: nextDueSlot ? { week_no: nextDueSlot.week_no, due_date: nextDueSlot.due_date, amount_bdt: nextDueSlot.amount - nextDueSlot.allocated } : null,
    current_due: currentSlot
      ? { week_no: currentSlot.week_no, due_date: currentSlot.due_date, amount_bdt: currentSlot.amount, remaining_bdt: currentSlot.amount - currentSlot.allocated, reduced: currentSlot.reduced }
      : null,
    paused_today: pausedToday ? { week_no: pausedToday.week_no, pause_type: pausedToday.pause_type } : null,
    collectable_bdt: (currentSlot && currentSlot.due_date === asOf ? currentSlot.amount - currentSlot.allocated : 0) + arrears,
    last_payment_date: lastPaymentDate,
    days_overdue: daysOverdue,
    loan_class: loanClass,
    provision_bdt: provision,
    replanned: routine.length > 0,
    replan_type: latest ? latest.type : null,
    vouchers_used: vouchersUsed,
    disaster_holds: active.filter((a) => a.type === 'disaster_hold').length,
    paid_weeks: weeks.filter((w) => w.status === 'paid' || w.status === 'reduced').length,
    arrears_weeks: weeks.filter((w) => w.status === 'missed' || w.status === 'partial').filter((w) => w.due_date < asOf).length,
    weeks,
  };
}

/**
 * Amount classification for one borrower-week (blueprint 8.1 step 4, reused by voice 9.3).
 * due = what is still due for the current week; next = next week's instalment.
 */
export function classifyAmount({ amount, due, arrears, next, paused = false }) {
  if (!Number.isInteger(amount) || amount < 0) {
    return { kind: 'blocked', entry_type: null, confirm_needed: false, blocked: true, label_bn: 'অবৈধ পরিমাণ', reason_bn: 'পরিমাণ সঠিক নয়', reason_en: 'Invalid amount' };
  }
  if (amount === 0) {
    if (paused) {
      return { kind: 'blocked', entry_type: null, confirm_needed: false, blocked: true, label_bn: 'বিরতি অনুমোদিত', reason_bn: 'এই সপ্তাহে কিস্তি বিরতি চলছে — অনুপস্থিত চিহ্ন দেওয়া যাবে না', reason_en: 'This week is paused; it cannot be marked missed' };
    }
    if (due <= 0) {
      return { kind: 'blocked', entry_type: null, confirm_needed: false, blocked: true, label_bn: 'দেয় নেই', reason_bn: 'আজ এই সদস্যের কোনো কিস্তি দেয় নেই — অনুপস্থিত চিহ্ন লাগবে না', reason_en: 'Nothing is due today, so there is nothing to mark missed' };
    }
    return { kind: 'missed', entry_type: 'missed_marker', confirm_needed: true, blocked: false, label_bn: 'দেয়নি' };
  }
  const maxAllowed = due + arrears + next;
  if (amount > maxAllowed) {
    return { kind: 'blocked', entry_type: null, confirm_needed: false, blocked: true, label_bn: 'অনুমোদিত নয়', reason_bn: 'এক সপ্তাহের বেশি অগ্রিম নেওয়া যাবে না', reason_en: 'No more than one week of advance can be taken' };
  }
  if (due > 0 && amount < due) return { kind: 'short', entry_type: 'short_payment', confirm_needed: false, blocked: false, label_bn: 'আংশিক' };
  if (due > 0 && amount === due) return { kind: 'full', entry_type: 'instalment_payment', confirm_needed: false, blocked: false, label_bn: 'পূর্ণ' };
  if (amount <= due + arrears) return { kind: 'catch_up', entry_type: 'instalment_payment', confirm_needed: false, blocked: false, label_bn: 'বকেয়াসহ' };
  return { kind: 'advance', entry_type: 'instalment_payment', confirm_needed: true, blocked: false, label_bn: 'অগ্রিম' };
}

/** "এই সপ্তাহের কিস্তি / বকেয়া / পরের সপ্তাহ" inputs for classifyAmount from a loan state. */
export function classificationInputs(state) {
  const due = state.current_due && state.current_due.due_date === state.as_of ? state.current_due.remaining_bdt : 0;
  const nextSlot = state.weeks.find((w) => !w.paused && w.due_date > state.as_of && w.allocated < w.amount);
  const next = nextSlot ? nextSlot.amount - nextSlot.allocated : 0;
  return { due, arrears: state.arrears_bdt, next, paused: Boolean(state.paused_today) };
}
