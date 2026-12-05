/**
 * Name matching for voice/text entry (plan 5.2 step 6) and SMS balance-check
 * parsing (plan 6.3 step 6). Real frontend logic, no AI.
 */
import { toAsciiDigits } from '@/lib/bn';

const VARIANT_MAP = {
  রহীমা: 'রহিমা',
  করীমা: 'করিমা',
  ছালমা: 'সালমা',
  জহুরা: 'জোহরা',
  নাসরীন: 'নাসরিন',
  আমেনা: 'আমেনা',
  ফাতেমা: 'ফাতেমা',
};

const BANGLISH_MAP = {
  rahima: 'রহিমা',
  korima: 'করিমা',
  karima: 'করিমা',
  amena: 'আমেনা',
  salma: 'সালমা',
  fatema: 'ফাতেমা',
  johora: 'জোহরা',
  zohora: 'জোহরা',
  nasrin: 'নাসরিন',
};

export function normalizeName(name) {
  let s = String(name || '').trim().replace(/\s+/g, ' ');
  const lower = s.toLowerCase();
  if (BANGLISH_MAP[lower]) return BANGLISH_MAP[lower];
  s = s.replace(/(খাতুন|বেগম|আক্তার|বানু)$/g, '').trim();
  return VARIANT_MAP[s] || s;
}

export function firstName(name) {
  return normalizeName(name).split(' ')[0];
}

/** Candidates inside the current centre only, by normalised first name. */
export function matchCandidates(query, borrowers) {
  const q = firstName(query);
  if (!q) return [];
  return borrowers.filter((b) => firstName(b.nameBn) === q || firstName(b.nameEn) === q || normalizeName(b.nameBn) === normalizeName(query));
}

export function normalizeSms(text) {
  return toAsciiDigits(String(text || '')).toUpperCase().replace(/\s+/g, ' ').trim();
}

/** "optional TK prefix, then 4 digits" → code or null. */
export function parseBalanceCode(text) {
  const m = /^(?:TK ?)?(\d{4})$/.exec(normalizeSms(text));
  return m ? m[1] : null;
}
