/**
 * Bangla message templates (plan 6.3, master blueprint 10.3/10.4/14.3).
 * Deterministic text; delivery is simulated and every message is labelled.
 */
import { formatMoney, formatDate, toBnDigits } from '@/lib/bn';

const SAMPLE = '(নমুনা বার্তা)';

export const TEMPLATES = {
  RCPT_FULL: ({ name, amount }) =>
    `${name}, আজ ${formatMoney(amount)} জমা হয়েছে। কিস্তি সম্পূর্ণ পরিশোধিত। ${SAMPLE}`,
  RCPT_PARTIAL: ({ name, amount, remaining }) =>
    `${name}, আজ ${formatMoney(amount)} জমা হয়েছে। এই কিস্তির বাকি: ${formatMoney(remaining)}। ${SAMPLE}`,
  RCPT_WITH_SAVINGS: ({ name, amount, savings, remaining }) =>
    `${name}, আজ ${formatMoney(amount)} জমা ও ${formatMoney(savings)} সঞ্চয় জমা হয়েছে। এই কিস্তির বাকি: ${formatMoney(remaining)}। ${SAMPLE}`,
  RCPT_CORRECTED: ({ name, oldAmount, newAmount, remaining }) =>
    `${name}, আপনার জমার সংশোধন হয়েছে: ${formatMoney(oldAmount)} → ${formatMoney(newAmount)}। মোট বাকি ${formatMoney(remaining)}। ${SAMPLE}`,
  REMIND_DUE: ({ name, amount, date }) =>
    `${name}, আগামীকাল ${date} আপনার কিস্তি ${formatMoney(amount)}। সময়মতো জমা দিন। ${SAMPLE}`,
  DISASTER_SUPPORT: ({ name }) =>
    `${name}, বন্যার সময় আমরা আপনার পাশে আছি। প্রয়োজনে শাখায় যোগাযোগ করুন। কিস্তির চাপ নেবেন না। ${SAMPLE}`,
  DISASTER_PAUSE: ({ name, weeks, date, amount }) =>
    `${name}, বন্যার কারণে আপনার ${toBnDigits(weeks)} সপ্তাহের কিস্তি বিরতি দেওয়া হয়েছে। পরবর্তী কিস্তি ${date}, ${formatMoney(amount)}। ${SAMPLE}`,
  BALANCE_REPLY: ({ code, remaining, nextAmount, arrears, date, savings }) =>
    `${code}: মোট বাকি ${formatMoney(remaining)}। পরবর্তী কিস্তি ${formatMoney(nextAmount)} + বকেয়া ${formatMoney(arrears)} টাকা, ${date}। সঞ্চয়: ${formatMoney(savings)}। ${SAMPLE}`,
  PRIVACY_REPLY: () =>
    `এই নম্বর থেকে কোডটি মেলেনি। গোপনীয়তার জন্য নিজের নিবন্ধিত নম্বর থেকে পাঠান। ${SAMPLE}`,
  USAGE_HELP: () =>
    `ব্যালেন্স জানতে পাঠান: TK এবং ৪ সংখ্যার কোড। উদাহরণ: TK4821। ${SAMPLE}`,
  REPLAN_VOUCHER: ({ name, date, weeks, next_date, amount }) =>
    `${name}, আপনার ${date} তারিখের কিস্তি ${toBnDigits(weeks)} সপ্তাহ পিছানো হয়েছে। কোনো অতিরিক্ত চার্জ নেই। পরবর্তী কিস্তি: ${next_date}, ${formatMoney(amount)}। ${SAMPLE}`,
  REPLAN_STEPDOWN: ({ name, reduced, recovery_text }) =>
    `${name}, আগামী ৪ সপ্তাহ আপনার কিস্তি ${formatMoney(reduced)}। এরপর ${recovery_text}। মোট পরিশোধ একই থাকবে, কোনো অতিরিক্ত চার্জ নেই। ${SAMPLE}`,
};

export function renderTemplate(id, slots) {
  const fn = TEMPLATES[id];
  return fn ? fn(slots) : '';
}

export function receiptTemplateFor(event, savingsAmount) {
  if (event.type === 'savings_deposit') return 'RCPT_WITH_SAVINGS';
  if (savingsAmount > 0) return 'RCPT_WITH_SAVINGS';
  if (event.type === 'short_payment') return 'RCPT_PARTIAL';
  return 'RCPT_FULL';
}

export function reminderDateLabel(iso) {
  return formatDate(iso, 'bn', { withWeekday: false });
}
