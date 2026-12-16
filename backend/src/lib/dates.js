/**
 * Business dates are Bangladesh dates (Asia/Dhaka, UTC+6, no DST). Moments are stored in UTC.
 * Weekday convention follows the blueprint: 0 = Saturday … 6 = Friday.
 */
const DHAKA_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 86400000;

export function toDate(value) {
  return value instanceof Date ? value : new Date(value);
}

/** Bangladesh calendar date (YYYY-MM-DD) of a moment. */
export function dhakaDate(moment) {
  return new Date(toDate(moment).getTime() + DHAKA_OFFSET_MS).toISOString().slice(0, 10);
}

/** Hour of day (0–23) in Bangladesh. */
export function dhakaHour(moment) {
  return new Date(toDate(moment).getTime() + DHAKA_OFFSET_MS).getUTCHours();
}

/** Minutes since local midnight in Bangladesh. */
export function dhakaMinutes(moment) {
  const d = new Date(toDate(moment).getTime() + DHAKA_OFFSET_MS);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
}

/** UTC moment for a Bangladesh date and "HH:MM" local time. */
export function dhakaMoment(isoDate, hhmm = '00:00') {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) - DHAKA_OFFSET_MS + (h * 60 + m) * 60000);
}

export function addDays(isoDate, days) {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** b − a in whole days. */
export function diffDays(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/** Blueprint weekday (0 = Saturday … 6 = Friday) of an ISO date. */
export function bdWeekday(isoDate) {
  const js = new Date(`${isoDate}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return (js + 1) % 7;
}

/** Convert a JavaScript weekday (0 = Sunday) to the blueprint convention. */
export function jsToBdWeekday(js) {
  return (js + 1) % 7;
}

/** Saturday that starts the Bangladeshi work week containing the date. */
export function weekStart(isoDate) {
  return addDays(isoDate, -bdWeekday(isoDate));
}

/** Most recent date on or before `isoDate` that falls on `weekday` (blueprint convention). */
export function onOrBefore(isoDate, weekday) {
  const back = (bdWeekday(isoDate) - weekday + 7) % 7;
  return addDays(isoDate, -back);
}

/** First date on or after `isoDate` that falls on `weekday`. */
export function onOrAfter(isoDate, weekday) {
  const fwd = (weekday - bdWeekday(isoDate) + 7) % 7;
  return addDays(isoDate, fwd);
}

export function minDate(a, b) {
  return a < b ? a : b;
}
export function maxDate(a, b) {
  return a > b ? a : b;
}

export function isISODate(s) {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

/** Months between two ISO dates (fractional, 30.4375-day months). */
export function monthsBetween(a, b) {
  return diffDays(a, b) / 30.4375;
}

export function lastDayOfMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
