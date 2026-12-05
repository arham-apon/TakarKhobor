/**
 * Bangla digits, lakh-grouped money, Dhaka-zone dates and times (plan 3.4).
 * Pure helpers: every input is an explicit value, never the device clock.
 */
const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export const BN_MONTHS = ['জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন', 'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'];
export const BN_DAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
export const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const EN_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function toBnDigits(value) {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)]);
}

export function toAsciiDigits(value) {
  return String(value).replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** Indian lakh grouping: 1,25,000 / 12,34,567 (last 3 digits, then pairs). */
export function groupLakh(value) {
  const n = Math.round(Number(value) || 0);
  const neg = n < 0;
  const s = String(Math.abs(n));
  let out;
  if (s.length <= 3) out = s;
  else {
    const last3 = s.slice(-3);
    let rest = s.slice(0, -3);
    const parts = [];
    while (rest.length > 2) {
      parts.unshift(rest.slice(-2));
      rest = rest.slice(0, -2);
    }
    if (rest) parts.unshift(rest);
    out = parts.join(',') + ',' + last3;
  }
  return (neg ? '-' : '') + out;
}

export function formatNumber(value, lang = 'bn') {
  const grouped = groupLakh(value);
  return lang === 'bn' ? toBnDigits(grouped) : grouped;
}

export function formatMoney(value, lang = 'bn', withUnit = true) {
  const num = formatNumber(value, lang);
  if (!withUnit) return num;
  return lang === 'bn' ? `${num} টাকা` : `৳${num}`;
}

export function formatPercent(value, lang = 'bn') {
  const n = Math.round(Number(value) || 0);
  return lang === 'bn' ? `${toBnDigits(n)}%` : `${n}%`;
}

const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

/** Calendar parts of an instant, always in Asia/Dhaka (plan 3.4 step 4). */
export function dhakaParts(iso) {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false, weekday: 'short',
  }).formatToParts(d);
  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = Number(get('hour')) % 24;
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour,
    minute: Number(get('minute')),
    second: Number(get('second')),
    weekday: WEEKDAY_INDEX[get('weekday')] ?? 0,
  };
}

export function dateISO(iso) {
  const p = dhakaParts(iso);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function addDaysISO(isoDate, days) {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function diffDaysISO(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
}

export function weekdayOfISO(isoDate) {
  return new Date(`${isoDate}T00:00:00Z`).getUTCDay();
}

/** সময়ের ভাগ: সকাল / দুপুর / বিকাল / সন্ধ্যা / রাত */
export function dayPeriodBn(hour) {
  if (hour >= 5 && hour < 12) return 'সকাল';
  if (hour >= 12 && hour < 16) return 'দুপুর';
  if (hour >= 16 && hour < 18) return 'বিকাল';
  if (hour >= 18 && hour < 19) return 'সন্ধ্যা';
  return 'রাত';
}

function hour12(hour) {
  const h = hour % 12;
  return h === 0 ? 12 : h;
}

export function formatDate(iso, lang = 'bn', opts = {}) {
  const { withWeekday = true, withYear = false } = opts;
  const p = dhakaParts(iso);
  if (lang === 'bn') {
    let s = `${toBnDigits(p.day)} ${BN_MONTHS[p.month - 1]}`;
    if (withYear) s += ` ${toBnDigits(p.year)}`;
    if (withWeekday) s += `, ${BN_DAYS[p.weekday]}`;
    return s;
  }
  let s = `${p.day} ${EN_MONTHS[p.month - 1]}`;
  if (withYear) s += ` ${p.year}`;
  if (withWeekday) s += `, ${EN_DAYS[p.weekday]}`;
  return s;
}

export function formatTime(iso, lang = 'bn') {
  const p = dhakaParts(iso);
  const mm = String(p.minute).padStart(2, '0');
  if (lang === 'bn') return `${dayPeriodBn(p.hour)} ${toBnDigits(hour12(p.hour))}:${toBnDigits(mm)}`;
  const ampm = p.hour < 12 ? 'AM' : 'PM';
  return `${hour12(p.hour)}:${mm} ${ampm}`;
}

export function formatDateTime(iso, lang = 'bn') {
  return `${formatDate(iso, lang, { withWeekday: false })}, ${formatTime(iso, lang)}`;
}

export function formatShortDate(iso, lang = 'bn') {
  const p = dhakaParts(iso);
  return lang === 'bn' ? `${toBnDigits(p.day)} ${BN_MONTHS[p.month - 1]}` : `${p.day} ${EN_MONTHS[p.month - 1].slice(0, 3)}`;
}
