/**
 * Balance derivation with oldest-first allocation (master blueprint 4.3).
 * The ledger is append-only: corrections arrive as negative `correction_offset`
 * events that undo their parent's allocation; nothing is ever edited or deleted.
 */
import { dueForWeek, dueDateForWeek } from '@/domain/schedule';

export const LOAN_TYPES = ['instalment_payment', 'short_payment', 'missed_marker', 'correction_offset', 'advance_payment'];

export function isLoanEvent(e) {
  return LOAN_TYPES.includes(e.type);
}

export function sortEvents(events) {
  return [...events].sort((a, b) => (a.recordedAt === b.recordedAt ? a.id.localeCompare(b.id) : a.recordedAt < b.recordedAt ? -1 : 1));
}

/**
 * @param {Array} events ledger events for ONE borrower (any view)
 * @param {Object} schedule computed schedule
 * @param {number} currentWeek the borrower's current collection week
 * @param {{pausedWeeks?: number[]}} opts
 */
export function deriveAccount(events, schedule, currentWeek, opts = {}) {
  const pausedWeeks = opts.pausedWeeks || [];
  const horizon = schedule.weeks + pausedWeeks.length;
  const due = {};
  const paid = {};
  const missed = {};
  for (let w = 1; w <= horizon; w += 1) {
    due[w] = dueForWeek(schedule, w, pausedWeeks);
    paid[w] = 0;
  }
  const allocation = {}; // eventId -> [{week, take}]
  const loanEvents = sortEvents(events.filter(isLoanEvent));

  for (const e of loanEvents) {
    if (e.type === 'missed_marker') {
      missed[e.week] = true;
      continue;
    }
    if (e.amount < 0) {
      // reversal: undo the parent event's allocation, newest slot first
      const parentSlots = allocation[e.parentId] || [];
      const undo = [];
      let left = -e.amount;
      for (let i = parentSlots.length - 1; i >= 0 && left > 0; i -= 1) {
        const slot = parentSlots[i];
        const take = Math.min(slot.take, left);
        slot.take -= take;
        paid[slot.week] -= take;
        left -= take;
        undo.push({ week: slot.week, take });
      }
      allocation[e.id] = undo;
      continue;
    }
    let left = e.amount;
    const slots = [];
    const takeFrom = (w) => {
      const room = due[w] - paid[w];
      if (room <= 0 || left <= 0) return;
      const take = Math.min(room, left);
      paid[w] += take;
      left -= take;
      slots.push({ week: w, take });
    };
    // A payment settles its own tagged week first; any excess spills oldest-first
    // over remaining unpaid weeks (catch-up / advance), per blueprint 4.3.
    takeFrom(e.week);
    for (let w = 1; w <= horizon && left > 0; w += 1) takeFrom(w);
    allocation[e.id] = slots;
  }

  const weeks = [];
  let arrears = 0;
  const arrearsWeeks = [];
  let totalDueToDate = 0;
  for (let w = 1; w <= horizon; w += 1) {
    const isPaused = pausedWeeks.includes(w);
    let status;
    if (isPaused) status = 'paused';
    else if (due[w] > 0 && paid[w] >= due[w]) status = 'paid';
    else if (paid[w] > 0) status = 'partial';
    else if (missed[w] || w < currentWeek) status = 'missed';
    else if (w === currentWeek) status = 'pending';
    else status = 'upcoming';
    weeks.push({ week: w, due: due[w], paid: paid[w], status, paused: isPaused, date: dueDateForWeek(schedule, w) });
    if (w <= currentWeek) totalDueToDate += due[w];
    if (w < currentWeek && !isPaused) {
      const gap = due[w] - paid[w];
      if (gap > 0) {
        arrears += gap;
        arrearsWeeks.push(w);
      }
    }
  }

  const totalPaid = loanEvents.reduce((s, e) => s + (e.type === 'missed_marker' ? 0 : e.amount), 0);
  const savings = events.filter((e) => e.type === 'savings_deposit').reduce((s, e) => s + e.amount, 0);
  const currentWeekRow = weeks[currentWeek - 1];
  const weekRemaining = currentWeekRow ? Math.max(0, currentWeekRow.due - currentWeekRow.paid) : 0;

  let nextDue = null;
  for (let w = currentWeek; w <= horizon; w += 1) {
    const row = weeks[w - 1];
    if (!row.paused && row.due > row.paid) {
      nextDue = { week: w, date: row.date, amount: row.due - row.paid };
      break;
    }
  }

  return {
    weeks,
    arrears,
    arrearsWeeks,
    totalPaid,
    totalDueToDate,
    remaining: Math.max(0, schedule.totalPayable - totalPaid),
    savings,
    weekRemaining,
    nextDue,
    paidWeeks: weeks.filter((w) => w.status === 'paid').length,
  };
}

/** Entry classification & blocking rules (master blueprint 8.1, plan 5.1 step 5). */
export function classifyAmount(amount, due, arrears, weekly) {
  if (amount === 0) return { kind: 'missed', type: 'missed_marker', confirmNeeded: true, blocked: false, labelBn: 'দেয়নি' };
  if (amount < due) return { kind: 'short', type: 'short_payment', confirmNeeded: false, blocked: false, labelBn: 'আংশিক' };
  if (amount === due) return { kind: 'full', type: 'instalment_payment', confirmNeeded: false, blocked: false, labelBn: 'সম্পূর্ণ' };
  if (amount <= due + arrears) return { kind: 'catchup', type: 'instalment_payment', confirmNeeded: false, blocked: false, labelBn: 'বকেয়াসহ' };
  if (amount <= due + arrears + weekly) return { kind: 'advance', type: 'advance_payment', confirmNeeded: true, blocked: false, labelBn: 'অগ্রিম' };
  return { kind: 'blocked', type: null, confirmNeeded: false, blocked: true, labelBn: 'সীমার বাইরে', blockReasonBn: 'এক সপ্তাহের বেশি অগ্রিম নেওয়া যায় না' };
}

export function weekStatusLabel(status, lang = 'bn') {
  const bn = { paid: 'পরিশোধিত', partial: 'আংশিক', missed: 'বকেয়া', pending: 'বাকি', paused: 'বিরতি', upcoming: 'আসন্ন' };
  const en = { paid: 'Paid', partial: 'Partial', missed: 'Missed', pending: 'Due', paused: 'Paused', upcoming: 'Upcoming' };
  return (lang === 'bn' ? bn : en)[status] || status;
}

export function weekStatusLabelBn(status) {
  return weekStatusLabel(status, 'bn');
}
