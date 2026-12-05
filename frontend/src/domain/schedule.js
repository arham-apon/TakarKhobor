/**
 * Loan schedule maths (plan feature #19, master blueprint 4.4).
 * 46-week product, 12% service charge. Weekly instalment rounded to the nearest
 * ৳10 so collection amounts stay round; the final instalment absorbs the remainder.
 */
import { addDaysISO } from '@/lib/bn';

export const SERVICE_CHARGE_RATE = 0.12;
export const LOAN_WEEKS = 46;

export function computeSchedule(principal, firstDueDate) {
  const serviceCharge = Math.round(principal * SERVICE_CHARGE_RATE);
  const totalPayable = principal + serviceCharge;
  const weeklyInstalment = Math.round(totalPayable / LOAN_WEEKS / 10) * 10;
  const finalInstalment = totalPayable - weeklyInstalment * (LOAN_WEEKS - 1);
  return {
    principal,
    serviceCharge,
    totalPayable,
    weeklyInstalment,
    finalInstalment,
    weeks: LOAN_WEEKS,
    firstDueDate,
  };
}

export function dueForWeek(schedule, week, pausedWeeks = []) {
  if (pausedWeeks.includes(week)) return 0;
  // Re-plan amendments override individual weeks (deferred = 0, step-down = reduced).
  if (schedule.dueByWeek && Object.prototype.hasOwnProperty.call(schedule.dueByWeek, week)) {
    return schedule.dueByWeek[week];
  }
  if (week > schedule.weeks) return schedule.weeklyInstalment; // paused/re-planned dues moved to the end
  return week === schedule.weeks ? schedule.finalInstalment : schedule.weeklyInstalment;
}

export function dueDateForWeek(schedule, week) {
  return addDaysISO(schedule.firstDueDate, (week - 1) * 7);
}
