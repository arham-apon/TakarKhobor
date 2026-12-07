/**
 * Single loan product & automatic weekly schedule (blueprint 4.4).
 * Total = principal × (1 + flat rate); weekly = ceil(total / weeks); final absorbs the remainder,
 * so the schedule adds up exactly and the borrower is never overcharged by rounding.
 */
import { addDays, diffDays } from '../lib/dates.js';

export const PRODUCT = Object.freeze({
  code: 'flat_weekly_v1',
  nameBn: 'সাপ্তাহিক ঋণ (ফ্ল্যাট সার্ভিস চার্জ)',
  defaultRate: 0.11,
  durations: [46],
  minGraceDays: 15,
  minPrincipal: 5000,
  maxPrincipal: 100000,
  principalStep: 500,
});

export function computeLoanTerms(principal, rate, weeks) {
  const total = Math.round(principal * (1 + rate));
  const weekly = Math.ceil(total / weeks);
  const final = total - weekly * (weeks - 1);
  return { principal, rate, weeks, total, weekly, final };
}

/**
 * Equivalent annual declining-balance rate of an exact schedule: the weekly IRR (found by bisection)
 * × 52. Cash flows: −principal at disbursement, each instalment on its due date.
 */
export function decliningBalanceAnnualRate({ principal, weekly, final, weeks, graceDays }) {
  const flows = [];
  for (let k = 0; k < weeks; k += 1) flows.push({ t: (graceDays + 7 * k) / 7, amount: k === weeks - 1 ? final : weekly });
  const npv = (r) => flows.reduce((s, f) => s + f.amount / (1 + r) ** f.t, 0) - principal;
  let lo = 0;
  let hi = 0.05;
  if (npv(lo) < 0) return 0;
  for (let i = 0; i < 200; i += 1) {
    const mid = (lo + hi) / 2;
    if (npv(mid) > 0) lo = mid;
    else hi = mid;
  }
  return ((lo + hi) / 2) * 52;
}

/** Validate inputs and build the full loan + schedule (pure; the service saves it in one transaction). */
export function buildLoan({ principal, rate = PRODUCT.defaultRate, weeks = 46, disbursedOn, firstDueDate, capPct = 24, minGraceDays = PRODUCT.minGraceDays }) {
  const problems = [];
  if (!Number.isInteger(principal) || principal < PRODUCT.minPrincipal || principal > PRODUCT.maxPrincipal || principal % PRODUCT.principalStep !== 0) {
    problems.push({ field: 'principal_bdt', message_en: `Principal must be ${PRODUCT.minPrincipal}–${PRODUCT.maxPrincipal} in steps of ${PRODUCT.principalStep}.`, message_bn: 'ঋণের পরিমাণ ৫,০০০–১,০০,০০০ টাকার মধ্যে এবং ৫০০-এর গুণিতক হতে হবে।' });
  }
  if (!PRODUCT.durations.includes(weeks)) {
    problems.push({ field: 'duration_weeks', message_en: 'Only 46-week loans are offered.', message_bn: 'শুধু ৪৬ সপ্তাহের ঋণ দেওয়া হয়।' });
  }
  if (!(rate > 0 && rate < 1)) problems.push({ field: 'service_charge_rate', message_en: 'Service charge rate must be between 0 and 1.', message_bn: 'সার্ভিস চার্জের হার সঠিক নয়।' });
  const graceDays = diffDays(disbursedOn, firstDueDate);
  if (graceDays < minGraceDays) {
    problems.push({ field: 'first_due_date', message_en: `First instalment must be at least ${minGraceDays} days after disbursement (MRA grace period).`, message_bn: `প্রথম কিস্তি বিতরণের অন্তত ${minGraceDays} দিন পরে হতে হবে।` });
  }
  if (problems.length) return { ok: false, problems };

  const terms = computeLoanTerms(principal, rate, weeks);
  if (terms.final <= 0) {
    return { ok: false, problems: [{ field: 'principal_bdt', message_en: 'These terms produce a non-positive final instalment.', message_bn: 'শেষ কিস্তি শূন্য বা ঋণাত্মক হচ্ছে।' }] };
  }
  const annualRate = decliningBalanceAnnualRate({ ...terms, graceDays });
  if (annualRate * 100 > capPct) {
    return {
      ok: false,
      annualRatePct: annualRate * 100,
      problems: [
        {
          field: 'service_charge_rate',
          message_en: `Equivalent declining-balance rate ${(annualRate * 100).toFixed(1)}% exceeds the MRA cap of ${capPct}%.`,
          message_bn: `সমতুল্য ক্রমহ্রাসমান হার ${(annualRate * 100).toFixed(1)}%, যা MRA-র ${capPct}% সীমা ছাড়িয়ে যায়।`,
        },
      ],
    };
  }
  const schedule = [];
  for (let w = 1; w <= weeks; w += 1) {
    schedule.push({ week_no: w, due_date: addDays(firstDueDate, (w - 1) * 7), amount_due_bdt: w === weeks ? terms.final : terms.weekly });
  }
  return { ok: true, terms, annualRatePct: annualRate * 100, graceDays, schedule };
}
