/**
 * Pattern-string history expander (plan 3.2). Hand-authored fixtures become a
 * full deterministic ledger at startup: same fixtures → same ids, amounts, times.
 * Letters: P paid · L late · S short · M missed · C catch-up · T typo.
 */
import branch from '@/mock/fixtures/branch.json';
import users from '@/mock/fixtures/users.json';
import centres from '@/mock/fixtures/centres.json';
import borrowers from '@/mock/fixtures/borrowers.json';
import loans from '@/mock/fixtures/loans.json';
import riskScores from '@/mock/scripts/risk-scores.json';
import riskDisaster from '@/mock/scripts/risk-scores-disaster.json';
import { computeSchedule, dueForWeek, dueDateForWeek } from '@/domain/schedule';
import { addDaysISO, weekdayOfISO, toBnDigits } from '@/lib/bn';

export const RINA_SNAPSHOT_AT = '2026-12-21T07:00:00+06:00';
export const SHAPLA_SNAPSHOT_AT = '2026-12-21T07:20:00+06:00';
export const PREPLANTED_AT = '2026-12-21T07:15:00+06:00';

/** The centre's current collection cycle: today's meeting, or the most recent past one. */
export function currentMeetingDate(centre, todayISO) {
  const delta = (weekdayOfISO(todayISO) - centre.weekday + 7) % 7;
  return addDaysISO(todayISO, -delta);
}

function atTime(dateISOStr, hhmm, plusSeconds = 0) {
  const base = Date.parse(`${dateISOStr}T${hhmm}:00+06:00`);
  return new Date(base + plusSeconds * 1000).toISOString();
}

/** Fixed 16-character passbook token derived from the readable id (no randomness). */
export function tokenFor(borrowerId) {
  const digits = borrowerId.replace(/\D/g, '');
  return `T${digits}K7Q2M9X4T1${digits}D`.slice(0, 16).padEnd(16, 'K');
}

export function buildReference(todayISO) {
  const centreById = Object.fromEntries(centres.map((c) => [c.id, c]));
  const loanByBorrower = Object.fromEntries(loans.map((l) => [l.borrowerId, l]));
  const schedules = {};
  const currentWeeks = {};
  const meetings = {};
  const enrichedBorrowers = borrowers.map((b) => {
    const centre = centreById[b.centreId];
    const meeting = currentMeetingDate(centre, todayISO);
    const currentWeek = b.startWeeksAgo + 1;
    const firstDueDate = addDaysISO(meeting, -b.startWeeksAgo * 7);
    const loan = { ...loanByBorrower[b.id], firstDueDate };
    schedules[b.id] = computeSchedule(loan.principal, firstDueDate);
    currentWeeks[b.id] = currentWeek;
    meetings[b.id] = meeting;
    return { ...b, phoneMasked: `017****${b.phoneLast4}`, passbookToken: tokenFor(b.id) };
  });
  return {
    branch,
    users,
    centres,
    borrowers: enrichedBorrowers,
    loans: enrichedBorrowers.map((b) => ({ ...loanByBorrower[b.id], firstDueDate: schedules[b.id].firstDueDate })),
    schedules,
    currentWeeks,
    meetings,
    borrowerById: Object.fromEntries(enrichedBorrowers.map((b) => [b.id, b])),
    centreById,
    userById: Object.fromEntries(users.map((u) => [u.id, u])),
    risk: Object.fromEntries(riskScores.map((r) => [r.borrowerId, r])),
    disasterRisk: Object.fromEntries(riskDisaster.map((r) => [r.borrowerId, r])),
  };
}

/** Expand one borrower's 12 history weeks (+ current week for centres 03/04). */
export function expandBorrower(ref, borrower, idGen) {
  const schedule = ref.schedules[borrower.id];
  const centre = ref.centreById[borrower.centreId];
  const officer = ref.userById[centre.officerId];
  const currentWeek = ref.currentWeeks[borrower.id];
  const loanId = `l-${borrower.id}`;
  const events = [];
  let arrears = 0;

  const push = (week, type, amount, recordedAt, extra = {}) => {
    events.push({
      id: idGen(),
      clientTxId: `fx-${borrower.id}-${week}-${type}`,
      type,
      borrowerId: borrower.id,
      loanId,
      centreId: centre.id,
      officerId: officer.id,
      week,
      amount,
      recordedAt,
      receivedAt: recordedAt,
      source: 'fixture',
      note: '',
      parentId: null,
      reversed: false,
      ...extra,
    });
  };

  const weeksToExpand = [];
  // Weeks before the 12-week pattern window were paid in full (pre-history), so
  // arrears derive only from the pattern weeks, matching the hand calculations.
  for (let w = 1; w < currentWeek - 12; w += 1) weeksToExpand.push({ week: w, letter: 'P' });
  for (let i = 0; i < 12; i += 1) weeksToExpand.push({ week: currentWeek - 12 + i, letter: borrower.historyPattern[i] });
  // Centres 03 & 04 already met this cycle (yesterday / last Tuesday): current week recorded.
  if (centre.id === 'c-03' || centre.id === 'c-04') weeksToExpand.push({ week: currentWeek, letter: 'P' });

  for (const { week, letter } of weeksToExpand) {
    const due = dueForWeek(schedule, week);
    const meetingDate = dueDateForWeek(schedule, week);
    const gap = borrower.memberNo * 40;
    const meetingAt = atTime(meetingDate, centre.meetingTime, gap);
    const shortAmount = borrower.shortAmount ?? Math.round((due * 0.6) / 10) * 10;
    if (letter === 'P') {
      push(week, 'instalment_payment', due, meetingAt);
      arrears = 0;
    } else if (letter === 'L') {
      push(week, 'instalment_payment', due, atTime(addDaysISO(meetingDate, 3), '15:00', gap));
      arrears = 0;
    } else if (letter === 'S') {
      push(week, 'short_payment', shortAmount, meetingAt);
      arrears += due - shortAmount;
    } else if (letter === 'M') {
      push(week, 'missed_marker', 0, meetingAt);
      arrears += due;
    } else if (letter === 'C') {
      push(week, 'instalment_payment', due + arrears, meetingAt, { note: 'বকেয়াসহ জমা' });
      arrears = 0;
    } else if (letter === 'T') {
      push(week, 'short_payment', Math.round(due / 10), meetingAt, { note: 'সম্ভাব্য টাইপো' });
      arrears += due - Math.round(due / 10);
    }
    if (['P', 'L', 'C'].includes(letter) && borrower.savingsWeekly > 0) {
      push(week, 'savings_deposit', borrower.savingsWeekly, atTime(meetingDate, centre.meetingTime, gap + 5));
    }
  }
  return events;
}

export function expandAll(ref, _todayISO) {
  let n = 0;
  const idGen = () => {
    n += 1;
    return `e-${String(n).padStart(4, '0')}`;
  };
  const events = [];
  for (const centre of ref.centres) {
    for (const b of ref.borrowers.filter((x) => x.centreId === centre.id)) {
      events.push(...expandBorrower(ref, b, idGen));
    }
  }
  // The single hand-authored ledger event: শাপলা's pre-planted সালমা payment (plan 3.2 step 6).
  const salma = ref.borrowerById['b-01-05'];
  events.push({
    id: idGen(),
    clientTxId: 'fx-preplanted-salma',
    type: 'instalment_payment',
    borrowerId: salma.id,
    loanId: `l-${salma.id}`,
    centreId: 'c-01',
    officerId: 'u-shapla',
    week: ref.currentWeeks[salma.id],
    amount: 500,
    recordedAt: PREPLANTED_AT,
    receivedAt: PREPLANTED_AT,
    source: 'fixture',
    note: 'শাপলার সকালের ভিজিট — রিনার ফোন ডাউনলোডের আগে সিঙ্ক হয়েছে',
    parentId: null,
    reversed: false,
  });
  events.sort((a, b) => (a.recordedAt === b.recordedAt ? a.id.localeCompare(b.id) : a.recordedAt < b.recordedAt ? -1 : 1));
  return { events, nextId: n };
}

export function snapshotFor(ref, events, officerId, asOfISO) {
  const centreIds = ref.userById[officerId].centreIds;
  return events.filter((e) => centreIds.includes(e.centreId) && e.recordedAt <= asOfISO);
}

export const bn = toBnDigits;
