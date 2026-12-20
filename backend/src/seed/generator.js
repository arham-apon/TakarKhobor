/**
 * Deterministic synthetic dataset (blueprint Phase 5). Same seed + same anchor date → identical output.
 *
 * Branch 1 (Sirajganj) is built from the frontend demo fixtures (same people, same story);
 * the last 12 meetings follow each borrower's scripted `historyPattern`.
 * Branch 2 (Sunamganj, haor area) is fully generated with the blueprint's Markov chain:
 * seasonal stress, a flood shock, deterioration curves, labelled slip episodes and planted errors.
 *
 * Hidden latent states are returned separately and are NEVER loaded into the database.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_ROOT } from '../config/env.js';
import { createRng } from '../lib/prng.js';
import { uuidv5, randomToken } from '../lib/ids.js';
import { addDays, weekStart, dhakaMoment, jsToBdWeekday, diffDays } from '../lib/dates.js';
import { computeLoanTerms } from '../domain/schedule.js';
import { nameSearchKeys } from '../domain/names.js';

/** The showcase member's public passbook link stays stable (the frontend's sample-passbook link uses it). */
const SHOWCASE_TOKENS = { 'b-01-03': 'T0103K7Q2M9X4T10' };
const showcaseToken = (ref, fallback) => SHOWCASE_TOKENS[ref] ?? fallback;

export const RANDOM_SEED = 2026;
export const WINDOW_WEEKS = 26;
const RATE = 0.11;
const WEEKS = 46;

const STATES = ['on_time', 'occasionally_late', 'chronic', 'default'];
const BASE_T = [
  [93, 6, 1, 0],
  [20, 68, 11, 1],
  [4, 16, 72, 8],
  [0, 2, 8, 90],
];
const PAY = {
  on_time: { full: 96, partial: 3, miss: 1, late: [0, 0] },
  occasionally_late: { full: 70, partial: 20, miss: 10, late: [0, 3] },
  chronic: { full: 35, partial: 35, miss: 30, late: [2, 7] },
  default: { full: 5, partial: 15, miss: 80, late: [5, 14] },
};

const round10 = (x) => Math.max(10, Math.round(x / 10) * 10);
const readFixture = (name) => JSON.parse(fs.readFileSync(path.join(BACKEND_ROOT, 'data', 'fixtures', name), 'utf8'));

function seasonalMultiplier(windowWeek, branchRef, centreFlooded) {
  let m = 1;
  if (windowWeek >= 1 && windowWeek <= 3) m *= 1.3; // after Eid al-Adha spending
  if (windowWeek >= 4 && windowWeek <= 13) m *= 1.15; // monsoon
  if (centreFlooded && windowWeek >= 8 && windowWeek <= 11) m *= 3.0; // flood shock
  if (branchRef === 'br-sirajganj' && windowWeek >= 15 && windowWeek <= 19) m *= 1.4; // lean season
  if (windowWeek >= 21) m *= 0.7; // Aman harvest income
  return m;
}

function transition(rng, state, mult) {
  const i = STATES.indexOf(state);
  const row = BASE_T[i].map((p, j) => (j > i ? p * mult : p));
  return STATES[rng.weighted(row)];
}

/**
 * @param {{ anchor: string, seed?: number }} opts anchor = the Bangladesh date treated as "today" (week 26).
 */
export function generateDataset({ anchor, seed = RANDOM_SEED }) {
  const rng = createRng(seed);
  const w26 = weekStart(anchor);
  const windowWeekStart = (k) => addDays(w26, -(WINDOW_WEEKS - k) * 7);
  const windowWeekOf = (date) => Math.floor(diffDays(windowWeekStart(1), date) / 7) + 1;
  const id = (kind, key) => uuidv5(`${kind}:${key}`);

  const out = {
    meta: { seed, anchor, window_week1_start: windowWeekStart(1), window_week26_start: w26, generated_with: 'src/seed/generator.js' },
    branches: [],
    users: [],
    centres: [],
    borrowers: [],
    loans: [],
    schedules: [],
    entries: [],
    planted_errors: [],
    collisions: [],
    slip_labels: [],
    disaster_events: [],
    latent_states: [],
  };

  /* ---------------- topology ---------------- */
  const fxBranch = readFixture('branch.json');
  const fxCentres = readFixture('centres.json');
  const fxBorrowers = readFixture('borrowers.json');
  const fxLoans = readFixture('loans.json');
  const fxUsers = readFixture('users.json');

  const branches = [
    { ref: 'br-sirajganj', name_bn: fxBranch.nameBn, name_en: fxBranch.nameEn, district: 'Sirajganj' },
    { ref: 'br-sunamganj', name_bn: 'সুনামগঞ্জ সদর শাখা', name_en: 'Sunamganj Sadar Branch', district: 'Sunamganj' },
  ];
  for (const b of branches) out.branches.push({ id: id('branch', b.ref), ...b });
  const branchId = (ref) => id('branch', ref);

  const loginFor = { 'u-rina': 'fo-sirajganj-1', 'u-shapla': 'fo-sirajganj-2', 'u-manager': 'bm-sirajganj' };
  for (const u of fxUsers) {
    out.users.push({ id: id('user', u.id), ref: u.id, branch_id: branchId('br-sirajganj'), role: u.role, login_id: loginFor[u.id], full_name_bn: u.nameBn, full_name_en: u.nameEn, device_id: u.deviceId });
  }
  const sunUsers = [
    { ref: 'u-mahmuda', role: 'officer', login_id: 'fo-sunamganj-1', bn: 'মাহমুদা আক্তার', en: 'Mahmuda Akter' },
    { ref: 'u-sabina', role: 'officer', login_id: 'fo-sunamganj-2', bn: 'সাবিনা ইয়াসমিন', en: 'Sabina Yasmin' },
    { ref: 'u-kamrul', role: 'officer', login_id: 'fo-sunamganj-3', bn: 'কামরুল হাসান', en: 'Kamrul Hasan' },
    { ref: 'u-nurul', role: 'manager', login_id: 'bm-sunamganj', bn: 'নুরুল ইসলাম', en: 'Nurul Islam' },
  ];
  for (const u of sunUsers) {
    out.users.push({ id: id('user', u.ref), ref: u.ref, branch_id: branchId('br-sunamganj'), role: u.role, login_id: u.login_id, full_name_bn: u.bn, full_name_en: u.en, device_id: `phone-${u.ref.slice(2)}-01` });
  }
  const userId = (ref) => id('user', ref);

  for (const c of fxCentres) {
    out.centres.push({
      id: id('centre', c.id),
      ref: c.id,
      branch_id: branchId('br-sirajganj'),
      code: c.numberBn.replace(/[০-৯]/g, (d) => '০১২৩৪৫৬৭৮৯'.indexOf(d)),
      name_bn: c.nameBn,
      name_en: c.nameEn,
      village_bn: c.nameBn.replace(/ কেন্দ্র.*$/, ''),
      collection_weekday: jsToBdWeekday(c.weekday),
      meeting_time: c.meetingTime,
      assigned_officer_id: userId(c.officerId),
      flood_prone: c.floodProne,
      gauge_station: c.floodProne ? 'যমুনা — সিরাজগঞ্জ' : null,
      flooded_in_window: false,
    });
  }
  const sunCentres = [
    { ref: 'c-sun-01', bn: 'দিরাই', en: 'Derai', wd: 0, time: '08:30', officer: 'u-mahmuda', flood: false },
    { ref: 'c-sun-02', bn: 'জামালগঞ্জ', en: 'Jamalganj', wd: 2, time: '09:00', officer: 'u-mahmuda', flood: true },
    { ref: 'c-sun-03', bn: 'তাহিরপুর', en: 'Tahirpur', wd: 1, time: '08:00', officer: 'u-sabina', flood: true },
    { ref: 'c-sun-04', bn: 'ধর্মপাশা', en: 'Dharmapasha', wd: 4, time: '09:30', officer: 'u-sabina', flood: false },
    { ref: 'c-sun-05', bn: 'শাল্লা', en: 'Shalla', wd: 3, time: '08:30', officer: 'u-kamrul', flood: false },
    { ref: 'c-sun-06', bn: 'বিশ্বম্ভরপুর', en: 'Bishwambharpur', wd: 5, time: '10:00', officer: 'u-kamrul', flood: true },
  ];
  sunCentres.forEach((c, i) => {
    out.centres.push({
      id: id('centre', c.ref),
      ref: c.ref,
      branch_id: branchId('br-sunamganj'),
      code: String(i + 1).padStart(2, '0'),
      name_bn: `${c.bn} কেন্দ্র ${String(i + 1).padStart(2, '0').replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d])}`,
      name_en: `${c.en} Centre ${String(i + 1).padStart(2, '0')}`,
      village_bn: c.bn,
      collection_weekday: c.wd,
      meeting_time: c.time,
      assigned_officer_id: userId(c.officer),
      flood_prone: c.flood,
      gauge_station: c.flood ? 'সুরমা — সুনামগঞ্জ' : null,
      flooded_in_window: c.ref === 'c-sun-03',
    });
  });
  const centreByRef = new Map(out.centres.map((c) => [c.ref, c]));

  // Historical flood (window weeks 8–11) in Tahirpur, already ended.
  const flooded = centreByRef.get('c-sun-03');
  out.disaster_events.push({
    id: id('disaster', 'c-sun-03:flood:w8'),
    centre_id: flooded.id,
    kind: 'flood',
    source: 'manual',
    starts_on: windowWeekStart(8),
    ends_on: addDays(windowWeekStart(11), 6),
    active: false,
    note_bn: 'হাওরে আকস্মিক বন্যা (নমুনা ইতিহাস)',
    created_by: userId('u-nurul'),
  });

  const meetingDate = (centre, k) => addDays(windowWeekStart(k), centre.collection_weekday);

  /* ---------------- name pools for the generated branch ---------------- */
  const firstPool = [];
  const seen = new Set();
  for (const b of fxBorrowers) {
    const bn = b.nameBn.split(' ')[0];
    if (!seen.has(bn)) {
      seen.add(bn);
      firstPool.push({ bn, en: b.nameEn.split(' ')[0] });
    }
  }
  const surnamePool = [
    { bn: 'খাতুন', en: 'Khatun' },
    { bn: 'বেগম', en: 'Begum' },
    { bn: 'আক্তার', en: 'Akter' },
  ];
  const guardianPool = [...new Map(fxBorrowers.map((b) => [b.guardianBn, { bn: b.guardianBn, en: b.guardianEn }])).values()];
  const malePool = [
    { bn: 'আব্দুল করিম', en: 'Abdul Karim' },
    { bn: 'মো. রফিক', en: 'Md Rafiq' },
    { bn: 'জসিম উদ্দিন', en: 'Jasim Uddin' },
    { bn: 'নুর আলম', en: 'Nur Alam' },
  ];

  /* ---------------- borrowers + loans ---------------- */
  const usedCodes = new Set(fxBorrowers.map((b) => b.passbookCode));
  const tokenRng = rng.fork(11);

  const addBorrower = (b) => {
    out.borrowers.push({ ...b, name_search_keys: nameSearchKeys(b) });
    return b;
  };
  const addLoan = (borrower, principal, firstDue) => {
    const terms = computeLoanTerms(principal, RATE, WEEKS);
    const loan = {
      id: id('loan', borrower.ref),
      borrower_id: borrower.id,
      product_code: 'flat_weekly_v1',
      principal_bdt: principal,
      service_charge_rate: RATE,
      total_payable_bdt: terms.total,
      weekly_instalment_bdt: terms.weekly,
      final_instalment_bdt: terms.final,
      duration_weeks: WEEKS,
      disbursed_on: addDays(firstDue, -rng.int(15, 21)),
      first_due_date: firstDue,
      status: 'active',
    };
    out.loans.push(loan);
    for (let w = 1; w <= WEEKS; w += 1) {
      out.schedules.push({ id: id('sched', `${borrower.ref}:${w}`), loan_id: loan.id, week_no: w, due_date: addDays(firstDue, (w - 1) * 7), amount_due_bdt: w === WEEKS ? terms.final : terms.weekly });
    }
    return loan;
  };

  const msisdn = (last4) => `+8801${rng.int(3, 9)}${String(rng.int(0, 9999)).padStart(4, '0')}${last4}`;
  const phoneTypeMap = { feature: 'feature_phone', smart: 'smartphone', none: 'none' };

  // Sirajganj: fixture people
  const fxLoanByBorrower = new Map(fxLoans.map((l) => [l.borrowerId, l]));
  const sirajPeople = [];
  // The frontend fixtures reuse a few passbook codes (TK + phone last 4); the DB requires unique codes,
  // so the first holder keeps the code and later holders get the next free TK49xx code.
  const fixtureCodesTaken = new Set();
  let spareCode = 4950;
  const uniqueCode = (code) => {
    if (!fixtureCodesTaken.has(code)) {
      fixtureCodesTaken.add(code);
      return code;
    }
    while (usedCodes.has(`TK${spareCode}`)) spareCode += 1;
    const next = `TK${spareCode}`;
    usedCodes.add(next);
    fixtureCodesTaken.add(next);
    return next;
  };

  for (const fb of fxBorrowers) {
    const centre = centreByRef.get(fb.centreId);
    const phoneType = phoneTypeMap[fb.phoneType];
    const b = addBorrower({
      id: id('borrower', fb.id),
      ref: fb.id,
      centre_id: centre.id,
      member_no: String(fb.memberNo).padStart(2, '0'),
      full_name_bn: fb.nameBn,
      full_name_en: fb.nameEn,
      guardian_name_bn: fb.guardianBn,
      guardian_name_en: fb.guardianEn,
      phone_msisdn: phoneType === 'none' ? null : msisdn(fb.phoneLast4),
      phone_type: phoneType,
      message_pref: fb.messagePref,
      passbook_code: uniqueCode(fb.passbookCode),
      passbook_token: showcaseToken(fb.id, randomToken(16, tokenRng.next)),
      member_since: fb.memberSince,
    });
    // last meeting strictly before the anchor is pattern position 12
    let lastMeeting = meetingDate(centre, WINDOW_WEEKS);
    if (lastMeeting >= anchor) lastMeeting = addDays(lastMeeting, -7);
    const firstDue = addDays(lastMeeting, -(fb.startWeeksAgo - 1) * 7);
    const loan = addLoan(b, fxLoanByBorrower.get(fb.id).principal, firstDue);
    sirajPeople.push({ b, centre, loan, fixture: fb, lastMeeting });
  }

  // Sunamganj: generated people (25 per centre)
  const sunPeople = [];
  let codeCounter = 5100;
  for (const cdef of sunCentres) {
    const centre = centreByRef.get(cdef.ref);
    const crng = rng.fork(100 + sunCentres.indexOf(cdef));
    const firstNames = [];
    for (let m = 1; m <= 25; m += 1) {
      const male = crng.chance(0.08);
      let first = male ? crng.pick(malePool) : crng.pick(firstPool);
      // guarantee at least one duplicate first name per centre (disambiguation demo, 5.1 step 5)
      if (m === 12 && !male) first = firstNames.find((f) => !f.male)?.name ?? first;
      firstNames.push({ male, name: first });
      const surname = male ? null : crng.pick(surnamePool);
      const guardian = crng.pick(guardianPool);
      while (usedCodes.has(`TK${codeCounter}`)) codeCounter += 1;
      const code = `TK${codeCounter}`;
      usedCodes.add(code);
      codeCounter += crng.int(1, 7);
      const ptypeRoll = crng.next();
      const phoneType = ptypeRoll < 0.45 ? 'feature_phone' : ptypeRoll < 0.85 ? 'smartphone' : 'none';
      const pref = phoneType === 'smartphone' ? (crng.chance(0.7) ? 'sms' : 'both') : crng.chance(0.6) ? 'voice' : 'both';
      const ref = `${cdef.ref.replace('c-', 'b-')}-${String(m).padStart(2, '0')}`;
      const b = addBorrower({
        id: id('borrower', ref),
        ref,
        centre_id: centre.id,
        member_no: String(m).padStart(2, '0'),
        full_name_bn: male ? first.bn : `${first.bn} ${surname.bn}`,
        full_name_en: male ? first.en : `${first.en} ${surname.en}`,
        guardian_name_bn: guardian.bn,
        guardian_name_en: guardian.en,
        phone_msisdn: phoneType === 'none' ? null : msisdn(String(crng.int(1000, 9999))),
        phone_type: phoneType,
        message_pref: pref,
        passbook_code: code,
        passbook_token: randomToken(16, tokenRng.next),
        member_since: addDays(windowWeekStart(1), -crng.int(180, 2900)),
      });
      const raw = crng.chance(0.7) ? crng.float(15000, 25000) : crng.float(10000, 50000);
      const principalStepped = Math.min(50000, Math.max(10000, Math.round(raw / 500) * 500));
      const startWeek = crng.int(-10, 2); // first due relative to window week 1
      const firstDue = addDays(meetingDate(centre, 1), startWeek * 7);
      const loan = addLoan(b, principalStepped, firstDue);
      sunPeople.push({ b, centre, loan, rng: crng.fork(m), tenureYears: diffDays(b.member_since, windowWeekStart(1)) / 365 });
    }
  }

  /* ---------------- ledger generation ---------------- */
  const entryKey = new Map();
  let seqCounter = 0;
  const emit = (person, e) => {
    const key = `${person.b.ref}:${e.week_no}:${e.kind}:${e.tag ?? ''}`;
    const n = (entryKey.get(key) ?? 0) + 1;
    entryKey.set(key, n);
    const natural = `${key}:${n}`;
    const recorded = e.recorded_at instanceof Date ? e.recorded_at : dhakaMoment(e.date, e.time);
    const row = {
      id: id('entry', natural),
      client_tx_id: id('ctx', natural),
      loan_id: person.loan.id,
      borrower_id: person.b.id,
      centre_id: person.centre.id,
      officer_id: e.officer_id ?? person.centre.assigned_officer_id,
      week_no: e.week_no,
      entry_type: e.entry_type,
      amount_bdt: e.amount,
      offset_of_type: null,
      parent_entry_id: null,
      stated_remaining_bdt: null,
      source: e.source ?? 'seed',
      recorded_at_device: recorded.toISOString(),
      received_at_server: new Date(recorded.getTime() + (e.syncDelayMs ?? 45 * 60 * 1000)).toISOString(),
      collection_date: e.date,
      device_id: e.device_id ?? 'seed',
      note: e.note ?? null,
      seq: (seqCounter += 1),
    };
    out.entries.push(row);
    return row;
  };
  const meetingTime = (centre, memberNo, prng, minutesShift = 0) => {
    const [h, m] = centre.meeting_time.split(':').map(Number);
    const sec = (h * 60 + m + minutesShift) * 60 + (Number(memberNo) - 1) * prng.int(25, 55) + prng.int(0, 20);
    const hh = Math.floor(sec / 3600) % 24;
    const mm = Math.floor((sec % 3600) / 60);
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  };

  /** Shared money bookkeeping per loan while generating. */
  const ledgerState = new Map();
  const st = (person) => {
    if (!ledgerState.has(person.loan.id)) ledgerState.set(person.loan.id, { due: 0, paid: 0 });
    return ledgerState.get(person.loan.id);
  };
  const dueOf = (person, w) => (w === WEEKS ? person.loan.final_instalment_bdt : person.loan.weekly_instalment_bdt);

  /* ----- Sirajganj: scripted patterns ----- */
  for (const p of sirajPeople) {
    const prng = rng.fork(5000 + out.borrowers.indexOf(p.b));
    const fb = p.fixture;
    const weeksPast = fb.startWeeksAgo; // loan weeks 1..weeksPast are already past meetings
    const pattern = fb.historyPattern;
    const weekly = p.loan.weekly_instalment_bdt;
    const shortAmt = fb.shortAmount ?? round10(weekly * 0.6);
    for (let w = 1; w <= weeksPast; w += 1) {
      const pos = 12 - (weeksPast - w); // 1..12 = pattern index
      const code = pos >= 1 ? pattern[pos - 1] : 'P';
      const date = addDays(p.loan.first_due_date, (w - 1) * 7);
      const s = st(p);
      s.due += dueOf(p, w);
      const arrearsBefore = Math.max(0, s.due - dueOf(p, w) - s.paid);
      const t = meetingTime(p.centre, p.b.member_no, prng);
      const pay = (amount, opts = {}) => {
        s.paid += amount;
        return emit(p, { week_no: w, kind: 'pay', entry_type: amount >= dueOf(p, w) + Math.min(arrearsBefore, 0) && amount >= dueOf(p, w) ? 'instalment_payment' : 'short_payment', amount, date, time: t, ...opts });
      };
      if (code === 'P') pay(dueOf(p, w));
      else if (code === 'S') pay(Math.min(shortAmt, dueOf(p, w) - 10));
      else if (code === 'M') emit(p, { week_no: w, kind: 'missed', entry_type: 'missed_marker', amount: 0, date, time: t });
      else if (code === 'L') {
        const lateDate = addDays(date, prng.int(2, 3));
        s.paid += dueOf(p, w);
        emit(p, { week_no: w, kind: 'pay', entry_type: 'instalment_payment', amount: dueOf(p, w), date: lateDate, time: `${prng.int(14, 16)}:${String(prng.int(0, 59)).padStart(2, '0')}`, tag: 'late' });
      } else if (code === 'C') pay(dueOf(p, w) + arrearsBefore);
      else if (code === 'T') {
        // planted typo: borrower paid the full instalment, officer keyed one tenth of it (R2)
        const row = emit(p, { week_no: w, kind: 'pay', entry_type: 'short_payment', amount: Math.round(dueOf(p, w) / 10), date, time: t });
        s.paid += row.amount_bdt;
        out.planted_errors.push({ entry_id: row.id, error_type: 'amount_typo_div10', officer_id: row.officer_id, window_week: windowWeekOf(date) });
      }
      // savings with paid weeks
      if ((code === 'P' || code === 'C' || code === 'L') && fb.savingsWeekly) {
        const sd = code === 'L' ? addDays(date, 2) : date;
        emit(p, { week_no: w, kind: 'sav', entry_type: 'savings_deposit', amount: fb.savingsWeekly, date: sd, time: t });
      }
    }
    // labels for the story borrowers (14.4)
    if (/^P{11}S$/.test(pattern)) out.slip_labels.push({ borrower_id: p.b.id, loan_id: p.loan.id, slip_start_date: p.lastMeeting, true_class: 'temporary_shock', window_week: windowWeekOf(p.lastMeeting) });
    if (fb.id === 'b-01-04') out.slip_labels.push({ borrower_id: p.b.id, loan_id: p.loan.id, slip_start_date: addDays(p.lastMeeting, -6 * 7), true_class: 'chronic_overload', window_week: windowWeekOf(addDays(p.lastMeeting, -6 * 7)) });
  }

  /* ----- Sunamganj: Markov chain + episodes ----- */
  const forced = new Map(); // borrower ref → plan
  const pickers = rng.fork(777);
  const shuffled = pickers.shuffle(sunPeople);
  shuffled.slice(0, 12).forEach((p, i) => forced.set(p.b.ref, { kind: 'deterioration', onset: pickers.int(10, 15), rhythm: i % 2 === 0 ? (i % 4 === 0 ? 4 : 2) : 0 }));
  shuffled.slice(12, 36).forEach((p) => forced.set(p.b.ref, { kind: 'shock', slip: pickers.int(10, 23), length: pickers.int(1, 2), relief: false }));

  for (const p of sunPeople) {
    const prng = p.rng;
    const plan = forced.get(p.b.ref);
    const startMix = p.tenureYears > 3 ? [84, 11, 4, 1] : [74, 16, 8, 2];
    let state = plan ? 'on_time' : STATES[prng.weighted(startMix)];
    let prevMissed = false;
    for (let w = 1; w <= WEEKS; w += 1) {
      const date = addDays(p.loan.first_due_date, (w - 1) * 7);
      if (date >= anchor) break;
      const k = windowWeekOf(date);
      const s = st(p);
      const due = dueOf(p, w);
      s.due += due;
      const arrearsBefore = Math.max(0, s.due - due - s.paid);
      const remaining = p.loan.total_payable_bdt - s.paid;
      const centreFlooded = p.centre.flooded_in_window && k >= 8 && k <= 11;

      // state update
      if (!plan) {
        state = transition(prng, state, k >= 1 ? seasonalMultiplier(k, 'br-sunamganj', p.centre.flooded_in_window) : 1);
      } else if (plan.kind === 'deterioration') {
        state = k < plan.onset ? 'on_time' : k < plan.onset + 6 ? 'occasionally_late' : 'chronic';
      } else {
        state = 'on_time';
      }
      out.latent_states.push({ borrower_ref: p.b.ref, loan_week: w, window_week: k, state });

      let outcome;
      let amount = 0;
      let lateDays = 0;
      const probs = { ...PAY[state] };
      if (centreFlooded) {
        const cut = probs.full * 0.5;
        probs.full -= cut;
        probs.miss += cut;
      }
      if (plan?.kind === 'shock' && k >= plan.slip && k < plan.slip + plan.length) {
        outcome = prng.chance(0.55) ? 'partial' : 'miss';
      } else if (plan?.kind === 'deterioration' && k >= plan.onset) {
        const decay = Math.min(0.5, (k - plan.onset) * 0.06);
        const rhythmHit = plan.rhythm && (k - plan.onset) % plan.rhythm === 0;
        outcome = rhythmHit ? 'partial' : prng.chance(0.15 + decay) ? (prng.chance(0.4) ? 'miss' : 'partial') : 'full';
        if (outcome === 'partial') amount = round10(due * Math.max(0.4, 0.9 - decay));
      } else {
        outcome = ['full', 'partial', 'miss'][prng.weighted([probs.full, probs.partial, probs.miss])];
      }
      if (outcome === 'full') {
        amount = due;
        // catch-up after a miss when back on track (blueprint 5.2 step 6)
        const catchUpP = { on_time: 0.9, occasionally_late: 0.55, chronic: 0.25, default: 0.05 }[state];
        if (arrearsBefore > 0 && prng.chance(catchUpP)) amount += round10(arrearsBefore * prng.float(0.5, 1.0));
        if (plan?.kind === 'shock' && arrearsBefore > 0) amount = due + arrearsBefore;
      } else if (outcome === 'partial' && !amount) amount = round10(due * prng.float(0.4, 0.8));
      amount = Math.min(amount, remaining);
      if (outcome !== 'miss' && amount > 0) {
        const [lo, hi] = PAY[state].late;
        lateDays = plan?.kind === 'shock' ? 0 : prng.int(lo, hi);
        if (lateDays > 0 && prng.chance(0.5)) lateDays = 0;
      }

      const t = meetingTime(p.centre, p.b.member_no, prng);
      if (outcome === 'miss' || amount <= 0) {
        emit(p, { week_no: w, kind: 'missed', entry_type: 'missed_marker', amount: 0, date, time: t });
        prevMissed = true;
      } else {
        const payDate = lateDays ? addDays(date, Math.min(6, lateDays)) : date;
        const payTime = lateDays ? `${prng.int(13, 16)}:${String(prng.int(0, 59)).padStart(2, '0')}` : t;
        s.paid += amount;
        emit(p, { week_no: w, kind: 'pay', entry_type: amount >= due ? 'instalment_payment' : 'short_payment', amount, date: payDate, time: payTime, tag: lateDays ? 'late' : undefined });
        prevMissed = false;
        const saveP = state === 'on_time' ? 0.6 : state === 'occasionally_late' ? 0.4 : 0.15;
        if (prng.chance(saveP)) emit(p, { week_no: w, kind: 'sav', entry_type: 'savings_deposit', amount: prng.int(2, 10) * 10, date: payDate, time: payTime });
      }
    }
    if (plan?.kind === 'shock') out.slip_labels.push({ borrower_id: p.b.id, loan_id: p.loan.id, slip_start_date: meetingDate(p.centre, plan.slip), true_class: 'temporary_shock', window_week: plan.slip });
    if (plan?.kind === 'deterioration') out.slip_labels.push({ borrower_id: p.b.id, loan_id: p.loan.id, slip_start_date: meetingDate(p.centre, plan.onset), true_class: 'chronic_overload', window_week: plan.onset, rhythm: plan.rhythm });
  }

  /* ---------------- planted entry errors (5.3) ---------------- */
  const erng = rng.fork(9090);
  const byBorrower = new Map(out.borrowers.map((b) => [b.id, b]));
  const people = new Map([...sirajPeople, ...sunPeople].map((p) => [p.b.id, p]));
  const paymentRows = () => out.entries.filter((e) => (e.entry_type === 'instalment_payment' || e.entry_type === 'short_payment') && windowWeekOf(e.collection_date) >= 4);
  const plantedIds = new Set(out.planted_errors.map((pe) => pe.entry_id));
  const plant = (row, type) => plantedIds.add(row.id) && out.planted_errors.push({ entry_id: row.id, error_type: type, officer_id: row.officer_id, window_week: windowWeekOf(row.collection_date) });
  const officersOfBranch = (branchRef) => out.users.filter((u) => u.role === 'officer' && u.branch_id === branchId(branchRef));

  const candidates = erng.shuffle(paymentRows().filter((e) => !e.note));
  let ci = 0;
  const nextCandidate = (pred = () => true) => {
    while (ci < candidates.length) {
      const c = candidates[ci++];
      if (!c._used && pred(c)) {
        c._used = true;
        return c;
      }
    }
    return null;
  };
  const sunOnly = (e) => people.get(e.borrower_id).centre.branch_id === branchId('br-sunamganj');
  const notFlood = (e) => !people.get(e.borrower_id).centre.flooded_in_window;

  for (let i = 0; i < 12; i += 1) {
    const base = nextCandidate((e) => e.entry_type === 'instalment_payment');
    if (!base) break;
    const p = people.get(base.borrower_id);
    const dup = emit(p, { week_no: base.week_no, kind: 'pay', tag: 'dup', entry_type: base.entry_type, amount: base.amount_bdt, date: base.collection_date, recorded_at: new Date(new Date(base.recorded_at_device).getTime() + erng.int(60, 300) * 1000), officer_id: base.officer_id });
    plant(dup, 'duplicate_same_officer');
  }
  for (let i = 0; i < 9; i += 1) {
    const row = nextCandidate((e) => e.entry_type === 'instalment_payment' && e.amount_bdt === people.get(e.borrower_id).loan.weekly_instalment_bdt);
    if (!row) break;
    const p = people.get(row.borrower_id);
    const remainingRoom = p.loan.total_payable_bdt - out.entries.filter((e) => e.loan_id === row.loan_id && (e.entry_type === 'instalment_payment' || e.entry_type === 'short_payment')).reduce((s, e) => s + e.amount_bdt, 0);
    if (i % 2 === 0 && remainingRoom > row.amount_bdt * 9) {
      row.amount_bdt *= 10;
      plant(row, 'amount_typo_x10');
    } else {
      row.amount_bdt = Math.round(row.amount_bdt / 10);
      row.entry_type = 'short_payment';
      plant(row, 'amount_typo_div10');
    }
  }
  for (let i = 0; i < 9; i += 1) {
    const row = nextCandidate();
    if (!row) break;
    const back = erng.int(1, 3);
    row.collection_date = addDays(row.collection_date, -back);
    row.recorded_at_device = new Date(new Date(row.recorded_at_device).getTime() - back * 86400000).toISOString();
    row.received_at_server = new Date(new Date(row.recorded_at_device).getTime() + 40 * 60000).toISOString();
    plant(row, 'off_day_entry');
  }
  for (let i = 0; i < 9; i += 1) {
    const row = nextCandidate();
    if (!row) break;
    const p = people.get(row.borrower_id);
    const branchRef = out.branches.find((b) => b.id === p.centre.branch_id).ref;
    const others = officersOfBranch(branchRef).filter((u) => u.id !== p.centre.assigned_officer_id);
    row.officer_id = erng.pick(others).id;
    plant(row, 'wrong_officer');
  }

  // burst back-fill: one Sunamganj officer enters a whole meeting at 23:3x within ~2.5 minutes (twice)
  const burstOfficer = userId('u-kamrul');
  for (const wk of [13, 20]) {
    const centre = centreByRef.get('c-sun-05');
    const date = meetingDate(centre, wk);
    const rows = out.entries.filter((e) => e.centre_id === centre.id && e.collection_date === date && e.entry_type !== 'savings_deposit' && !plantedIds.has(e.id)).slice(0, 24);
    rows.forEach((row, j) => {
      row.recorded_at_device = new Date(dhakaMoment(date, '23:31').getTime() + j * erng.int(4, 7) * 1000).toISOString();
      row.received_at_server = new Date(new Date(row.recorded_at_device).getTime() + 60000).toISOString();
      row.officer_id = burstOfficer;
      plant(row, 'burst_backfill');
    });
  }
  // late-night spike: Sabina's Dharmapasha entries for two weeks move to 22:00–01:00
  for (const wk of [9, 18]) {
    const centre = centreByRef.get('c-sun-04');
    const date = meetingDate(centre, wk);
    out.entries
      .filter((e) => e.centre_id === centre.id && e.collection_date === date)
      .forEach((row, j) => {
        row.recorded_at_device = new Date(dhakaMoment(date, '22:10').getTime() + j * erng.int(90, 240) * 1000).toISOString();
        row.received_at_server = new Date(new Date(row.recorded_at_device).getTime() + 5 * 60000).toISOString();
        if (row.entry_type !== 'savings_deposit' && !plantedIds.has(row.id)) plant(row, 'late_night_spike');
      });
  }
  // gradual skim: Mahmuda records 5–15% less than borrowers paid in Derai for window weeks 15–20
  {
    const centre = centreByRef.get('c-sun-01');
    out.entries
      .filter((e) => e.centre_id === centre.id && e.entry_type === 'instalment_payment' && windowWeekOf(e.collection_date) >= 15 && windowWeekOf(e.collection_date) <= 20 && !plantedIds.has(e.id))
      .forEach((row) => {
        if (erng.chance(0.8)) {
          row.amount_bdt = round10(row.amount_bdt * erng.float(0.85, 0.95));
          row.entry_type = 'short_payment';
          plant(row, 'gradual_skim');
        }
      });
  }

  /* ---------------- dual-officer collisions (5.3 step 3) ---------------- */
  const rina = userId('u-rina');
  const shapla = userId('u-shapla');
  const collisionRows = out.entries
    .filter((e) => (e.entry_type === 'instalment_payment' || e.entry_type === 'short_payment') && e.officer_id === rina && !out.planted_errors.some((pe) => pe.entry_id === e.id))
    .sort((a, b) => (a.collection_date < b.collection_date ? 1 : -1));
  const recent = collisionRows.filter((e) => diffDays(e.collection_date, anchor) <= 14);
  const older = collisionRows.filter((e) => diffDays(e.collection_date, anchor) > 21);
  const chosen = [...erng.shuffle(recent).slice(0, 3).map((r) => [r, 'open']), ...erng.shuffle(older).slice(0, 5).map((r, i) => [r, i < 2 ? 'keep_committed' : i < 4 ? 'accept_incoming' : 'keep_both'])];
  for (const [row, outcome] of chosen) {
    const p = people.get(row.borrower_id);
    const differ = erng.chance(0.6);
    const amount = differ ? Math.max(10, row.amount_bdt - round10(row.amount_bdt * 0.4)) : row.amount_bdt;
    const recorded = new Date(new Date(row.recorded_at_device).getTime() + erng.int(15, 45) * 60000);
    const natural = `${p.b.ref}:${row.week_no}:collision`;
    out.collisions.push({
      committed_entry_id: row.id,
      outcome,
      incoming: {
        client_tx_id: id('ctx', natural),
        loan_id: row.loan_id,
        borrower_id: row.borrower_id,
        centre_id: row.centre_id,
        officer_id: shapla,
        week_no: row.week_no,
        entry_type: amount >= p.loan.weekly_instalment_bdt ? 'instalment_payment' : 'short_payment',
        amount_bdt: amount,
        source: erng.chance(0.5) ? 'voice' : 'tap',
        recorded_at_device: recorded.toISOString(),
        collection_date: row.collection_date,
        device_id: 'phone-shapla-02',
        note: null,
      },
      received_at_server: new Date(recorded.getTime() + 70 * 60000).toISOString(),
    });
  }

  // Nothing may be recorded after the anchor day (late catch-ups can otherwise spill past "today").
  const future = new Set(out.entries.filter((e) => e.collection_date > anchor).map((e) => e.id));
  if (future.size) {
    out.entries = out.entries.filter((e) => !future.has(e.id));
    out.planted_errors = out.planted_errors.filter((p) => !future.has(p.entry_id));
    out.collisions = out.collisions.filter((c) => !future.has(c.committed_entry_id));
  }
  out.entries.sort((a, b) => (a.recorded_at_device < b.recorded_at_device ? -1 : a.recorded_at_device > b.recorded_at_device ? 1 : a.seq - b.seq));
  for (const e of out.entries) {
    delete e._used;
    delete e.seq;
  }
  out.meta.counts = Object.fromEntries(Object.entries(out).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length]));
  void byBorrower;
  Object.defineProperty(out, 'windowWeekOf', { value: windowWeekOf, enumerable: false });
  return out;
}
