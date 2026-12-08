/**
 * Deterministic Bangla message templates (blueprint 10.3, 10.4, 10.5, 14.3, 14.6). No AI writes these words;
 * TTS only voices them. Every simulated message ends with "(নমুনা বার্তা)".
 */
import { bnMoney, bnDate, bnWeekdayName, toBnDigits, bnNumberWords } from '../lib/bn.js';

export const SAMPLE_SUFFIX = ' (নমুনা বার্তা)';
export const SIM_LABEL = 'সিমুলেটেড — আসল SMS পাঠানো হয়নি';
export const AI_VOICE_LABEL = 'AI voice — demo';

const firstName = (name) => String(name).trim().split(/\s+/)[0];

const T = {
  RCPT_FULL: (p) => `${firstName(p.name)}, আজ ${bnMoney(p.amount)} টাকা জমা হয়েছে। এই সপ্তাহের কিস্তি পরিশোধিত। মোট বাকি: ${bnMoney(p.remaining)} টাকা।`,
  RCPT_PARTIAL: (p) => `${firstName(p.name)}, আজ ${bnMoney(p.amount)} টাকা জমা হয়েছে। এই কিস্তির বাকি: ${bnMoney(p.weekRemaining)} টাকা।`,
  RCPT_WITH_SAVINGS: (p) => `${firstName(p.name)}, আজ ${bnMoney(p.amount)} টাকা কিস্তি ও ${bnMoney(p.savings)} টাকা সঞ্চয় জমা হয়েছে। মোট বাকি: ${bnMoney(p.remaining)} টাকা। মোট সঞ্চয়: ${bnMoney(p.savingsTotal)} টাকা।`,
  RCPT_SAVINGS: (p) => `${firstName(p.name)}, আজ ${bnMoney(p.savings)} টাকা সঞ্চয় জমা হয়েছে। মোট সঞ্চয়: ${bnMoney(p.savingsTotal)} টাকা।`,
  RCPT_CORRECTED: (p) => `সংশোধিত রসিদ: ${firstName(p.name)}, ${bnDate(p.date)} তারিখের জমা ${bnMoney(p.newAmount)} টাকা হিসেবে ঠিক করা হয়েছে। মোট বাকি: ${bnMoney(p.remaining)} টাকা।`,
  REMIND_DUE: (p) =>
    `${firstName(p.name)}, আগামীকাল (${bnWeekdayName(p.dueDate)}) আপনার কিস্তি ${bnMoney(p.amount)} টাকা।${p.arrears > 0 ? ` বকেয়া: ${bnMoney(p.arrears)} টাকা।` : ''}`,
  DISASTER_SUPPORT: (p) => `${firstName(p.name)}, আপনার এলাকায় ${p.kind === 'cyclone' ? 'ঘূর্ণিঝড়' : 'বন্যা'} চলছে। কিস্তি নিয়ে চিন্তা করবেন না, আপনার মাঠকর্মী যোগাযোগ করবেন।`,
  DISASTER_PAUSE: (p) => `${firstName(p.name)}, ${p.kind === 'cyclone' ? 'ঘূর্ণিঝড়ের' : 'বন্যার'} কারণে আপনার কিস্তি ${toBnDigits(p.weeks)} সপ্তাহ পিছানো হয়েছে। পরবর্তী কিস্তি: ${bnDate(p.nextDate)}।`,
  BALANCE_REPLY: (p) =>
    `${p.code}: মোট বাকি ${bnMoney(p.remaining)} টাকা।${p.nextAmount != null ? ` পরবর্তী কিস্তি ${bnMoney(p.nextAmount)} টাকা, ${bnDate(p.nextDate)}।` : ''} সঞ্চয়: ${bnMoney(p.savings)} টাকা।`,
  BALANCE_WRONG_NUMBER: () => 'এই নম্বরটি এই পাসবইয়ের সাথে যুক্ত নয়। শাখায় যোগাযোগ করুন।',
  BALANCE_HELP: (p) => `ব্যালেন্স জানতে লিখুন: ${p.prefix} <৪ অঙ্কের কোড>`,
  REPLAN_VOUCHER: (p) =>
    `${firstName(p.name)}, আপনার ${bnDate(p.date)} তারিখের কিস্তি ${toBnDigits(p.weeks)} সপ্তাহ পিছানো হয়েছে। কোনো অতিরিক্ত চার্জ নেই। পরবর্তী কিস্তি: ${bnDate(p.nextDate)}, ${bnMoney(p.amount)} টাকা।`,
  REPLAN_STEPDOWN: (p) =>
    `${firstName(p.name)}, আগামী ${toBnDigits(p.weeks)} সপ্তাহ আপনার কিস্তি ${bnMoney(p.reduced)} টাকা। এরপর ${p.recoveryText}। মোট পরিশোধ একই থাকবে, কোনো অতিরিক্ত চার্জ নেই।`,
};

export const TEMPLATE_CODES = Object.keys(T);

/** Build a message body; balance-check replies are not marked as SMS receipts but still sample. */
export function renderMessage(code, params) {
  const fn = T[code];
  if (!fn) throw new Error(`Unknown template ${code}`);
  return fn(params) + SAMPLE_SUFFIX;
}

/** Spoken version for voice messages: amounts in Bangla words where clearer (blueprint 10.4). */
export function spokenScript(body) {
  return body
    .replace(SAMPLE_SUFFIX, '')
    .replace(/([০-৯][০-৯,]*)\s*টাকা/g, (_, n) => `${bnNumberWords(Number(n.replace(/,/g, '').replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d))))} টাকা`);
}

export function stepDownRecoveryText(option, { catchUpAmount, tailWeeks, weekly }) {
  if (option === 'catch_up_1_5x') return `পরের ${toBnDigits(4)} সপ্তাহ ${bnMoney(catchUpAmount)} টাকা করে`;
  return `ঋণের শেষে ${toBnDigits(tailWeeks)} সপ্তাহ বাড়তি ${bnMoney(weekly)} টাকা করে`;
}
