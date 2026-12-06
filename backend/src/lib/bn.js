/**
 * Bangla numerals, lakh grouping, dates and the number-word lexicon (blueprint 3.2, 14.1).
 * Used by message templates, the brief verifier and the TTS script builder.
 */
import { bdWeekday } from './dates.js';

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

export function toBnDigits(value) {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

export function toAsciiDigits(value) {
  return String(value).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** Indian/Bangladeshi grouping: 112800 → "1,12,800". */
export function groupLakh(n) {
  const neg = n < 0;
  const s = String(Math.abs(Math.round(n)));
  if (s.length <= 3) return (neg ? '-' : '') + s;
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${neg ? '-' : ''}${rest},${last3}`;
}

/** "১,১২,৮০০" */
export function bnMoney(n) {
  return toBnDigits(groupLakh(n));
}

export function bnNumber(n) {
  return toBnDigits(groupLakh(n));
}

export const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
export const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Index = blueprint weekday (0 = Saturday). */
export const BN_WEEKDAYS = ['শনিবার', 'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার'];
export const EN_WEEKDAYS = ['Saturday', 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];

/** "২৩ ডিসেম্বর" */
export function bnDate(isoDate) {
  const [, m, d] = isoDate.split('-').map(Number);
  return `${toBnDigits(d)} ${BN_MONTHS[m - 1]}`;
}

export function bnWeekdayName(isoDate) {
  return BN_WEEKDAYS[bdWeekday(isoDate)];
}

/** "১৪–১৯ ডিসেম্বর" (or across months "২৮ নভেম্বর–৩ ডিসেম্বর") */
export function bnDateRange(fromIso, toIso) {
  const [, m1, d1] = fromIso.split('-').map(Number);
  const [, m2, d2] = toIso.split('-').map(Number);
  if (m1 === m2) return `${toBnDigits(d1)}–${toBnDigits(d2)} ${BN_MONTHS[m2 - 1]}`;
  return `${toBnDigits(d1)} ${BN_MONTHS[m1 - 1]}–${toBnDigits(d2)} ${BN_MONTHS[m2 - 1]}`;
}

export function bnTime(moment) {
  const d = new Date(new Date(moment).getTime() + 6 * 3600 * 1000);
  const h = d.getUTCHours();
  const m = d.getUTCMinutes();
  const period = h >= 5 && h < 12 ? 'সকাল' : h >= 12 && h < 16 ? 'দুপুর' : h >= 16 && h < 18 ? 'বিকাল' : h >= 18 && h < 19 ? 'সন্ধ্যা' : 'রাত';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${period} ${toBnDigits(h12)}:${toBnDigits(String(m).padStart(2, '0'))}`;
}

/* ---------- number words ---------- */

/** 0–99 in Bangla words (irregular, so a full table). */
export const BN_WORDS_0_99 = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'উনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'উনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'উনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'উনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'উনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'উনআশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'উননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

/** 550 → "পাঁচশো পঞ্চাশ", 1500 → "এক হাজার পাঁচশো" (used for TTS scripts). */
export function bnNumberWords(n) {
  n = Math.round(n);
  if (n === 0) return BN_WORDS_0_99[0];
  if (n < 0) return `ঋণাত্মক ${bnNumberWords(-n)}`;
  const parts = [];
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  const hundred = Math.floor(n / 100);
  const rest = n % 100;
  if (crore) parts.push(`${bnNumberWords(crore)} কোটি`);
  if (lakh) parts.push(`${BN_WORDS_0_99[lakh]} লাখ`);
  if (thousand) parts.push(`${BN_WORDS_0_99[thousand]} হাজার`);
  if (hundred) parts.push(`${hundred === 1 ? 'এক' : BN_WORDS_0_99[hundred]}শো`);
  if (rest) parts.push(BN_WORDS_0_99[rest]);
  return parts.join(' ');
}

const N = (s) => String(s).normalize('NFC');
const WORD_VALUE = new Map(BN_WORDS_0_99.map((w, i) => [N(w), i]));
// common spoken variants
for (const [w, v] of [
  ['দুই', 2], ['দু', 2], ['ছয়', 6], ['নয়', 9], ['ষোল', 16], ['এগার', 11], ['বার', 12], ['তের', 13], ['পনের', 15], ['সতের', 17], ['আঠার', 18],
]) WORD_VALUE.set(N(w), v);

const FRACTION = new Map(
  [['দেড়', 1.5], ['আড়াই', 2.5], ['সাড়ে', 0.5]].map(([w, v]) => [N(w), v]),
);

/**
 * Parse Bangla number words / digits into a number, e.g. "তিনশো" → 300, "দেড় হাজার" → 1500,
 * "আড়াইশো" → 250, "৫০০" → 500. Returns null if the text holds no number.
 */
export function parseBnNumber(text) {
  const words = toAsciiDigits(N(text)).replace(/,/g, '').split(/\s+/).filter(Boolean);
  let total = 0;
  let current = 0;
  let found = false;
  let sare = false;
  for (const raw of words) {
    const w = raw.replace(/[।.!?;:]+$/, '');
    if (/^\d+$/.test(w)) {
      current += Number(w);
      found = true;
      continue;
    }
    if (w === N('সাড়ে')) {
      sare = true;
      found = true;
      continue;
    }
    let m = /^(.*?)(শো|শ|শত)$/.exec(w);
    if (m && (m[1] === '' || WORD_VALUE.has(m[1]) || FRACTION.has(m[1]))) {
      const base = m[1] === '' ? 1 : FRACTION.has(m[1]) ? FRACTION.get(m[1]) : WORD_VALUE.get(m[1]);
      current = (current || 0) + base * 100;
      found = true;
      continue;
    }
    if (w === 'হাজার' || w === 'লাখ' || w === 'কোটি') {
      const mult = w === 'হাজার' ? 1000 : w === 'লাখ' ? 100000 : 10000000;
      let base = current || 1;
      if (sare) {
        base += 0.5;
        sare = false;
      }
      total += base * mult;
      current = 0;
      found = true;
      continue;
    }
    if (FRACTION.has(w)) {
      current += FRACTION.get(w);
      found = true;
      continue;
    }
    m = /^(.*?)(টি|টা|জন)$/.exec(w);
    const core = m ? m[1] : w;
    if (WORD_VALUE.has(core)) {
      current += WORD_VALUE.get(core);
      found = true;
    }
  }
  if (!found) return null;
  return Math.round(total + current);
}

/* ---------- lexicon for the brief verifier (14.1) ---------- */

const COUNTER_SUFFIXES = ['', 'টি', 'টা', 'জন', 'শো', 'শ', 'শত'];
const LEXICON_STEMS = new Set(
  [...BN_WORDS_0_99.slice(1).filter((w) => N(w) !== N('নয়')), 'দু', 'দেড়', 'আড়াই', 'সাড়ে', 'হাজার', 'লাখ', 'কোটি', 'শত', 'শূন্য'].map(N),
);

/** True when a single word is a Bangla number word (whole word or stem + counter). */
export function isNumberWord(word) {
  const w = N(word).replace(/[।,.!?;:()"'—–-]+/g, '');
  if (!w) return false;
  if (w === N('নয়')) return false;
  for (const suffix of COUNTER_SUFFIXES) {
    if (suffix && !w.endsWith(suffix)) continue;
    const stem = suffix ? w.slice(0, -suffix.length) : w;
    if (LEXICON_STEMS.has(stem)) return true;
  }
  return false;
}

export function findNumberWords(text) {
  return String(text).split(/\s+/).filter(isNumberWord);
}

/** Extract every number written with digits (Bangla or ASCII, separators and % allowed). */
export function extractNumbers(text) {
  const ascii = toAsciiDigits(String(text));
  const out = [];
  const re = /\d[\d,]*(?:\.\d+)?/g;
  let m;
  while ((m = re.exec(ascii))) out.push(Number(m[0].replace(/,/g, '')));
  return out;
}
