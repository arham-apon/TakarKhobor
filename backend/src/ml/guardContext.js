/**
 * Build the Layer-1 rule context for one entry from the ledger as it stood just before the entry.
 * Shared by the sync service (runtime), the seed loader and the offline evaluator, so the rules
 * are judged on exactly the same facts everywhere.
 */
import { computeLoanState, effectiveSchedule, PAYMENT_TYPES } from '../domain/ledger.js';

export function buildRuleContext({ entry, loan, schedule, amendments = [], priorEntries, centre, inDisaster = false, serverNow }) {
  const state = computeLoanState({ loan, schedule, amendments, entries: priorEntries, asOf: entry.collection_date });
  const slots = effectiveSchedule(schedule, amendments, loan.weekly_instalment_bdt);
  const slot = slots.find((s) => s.week_no === entry.week_no) ?? null;
  const stateSlot = state.weeks.find((w) => w.week_no === entry.week_no) ?? null;
  const reversed = new Set(priorEntries.filter((e) => e.entry_type === 'correction_offset').map((e) => e.parent_entry_id));
  const sameWeekEntries = priorEntries.filter((e) => e.loan_id === entry.loan_id && e.week_no === entry.week_no && e.entry_type !== 'correction_offset' && !reversed.has(e.id));
  return {
    weekly: loan.weekly_instalment_bdt,
    weekDue: stateSlot ? Math.max(0, stateSlot.amount - stateSlot.allocated) : 0,
    weekDueDate: slot ? slot.due_date : null,
    arrearsBefore: state.arrears_bdt,
    weekFullyPaidBefore: Boolean(stateSlot && stateSlot.amount > 0 && stateSlot.allocated >= stateSlot.amount && sameWeekEntries.some((e) => PAYMENT_TYPES.has(e.entry_type))),
    sameWeekEntries,
    centre,
    inDisaster,
    serverNow: serverNow ?? entry.received_at_server ?? entry.recorded_at_device,
    stateBefore: state,
  };
}
