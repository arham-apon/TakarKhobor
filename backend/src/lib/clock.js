/**
 * The one place that reads the wall clock. Tests and the demo can pin "today"
 * (DEMO_TODAY) or shift the clock, so every business rule is reproducible.
 */
import { dhakaDate, dhakaMoment } from './dates.js';

let fixedNow = null;
let pinnedToday = null;

export const clock = {
  now() {
    return fixedNow ? new Date(fixedNow.getTime()) : new Date();
  },
  /** Bangladesh business date for "today". */
  today() {
    return pinnedToday ?? dhakaDate(this.now());
  },
  /** Pin today's business date; the time of day still follows the real clock unless set. */
  pinToday(isoDate) {
    pinnedToday = isoDate || null;
  },
  /** Freeze the clock at an exact moment (tests). */
  set(moment) {
    fixedNow = moment ? new Date(moment) : null;
    if (moment) pinnedToday = null;
  },
  /** Freeze at a Bangladesh date + local time. */
  setDhaka(isoDate, hhmm = '09:00') {
    this.set(dhakaMoment(isoDate, hhmm));
  },
  reset() {
    fixedNow = null;
    pinnedToday = null;
  },
};
