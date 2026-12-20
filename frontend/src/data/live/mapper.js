/**
 * Backend → screen shapes. The screens were built against the demo store
 * (ids like "b-01-03", "c-01", "u-rina"); the backend seeds the same `ref`
 * values, so refs are the frontend ids and UUIDs stay behind this module.
 */
import { toBnDigits, addDaysISO, diffDaysISO } from '@/lib/bn';

/* ---------- id maps: ref <-> uuid ---------- */

const refByUuid = new Map();
const uuidByRef = new Map(); // `${kind}:${ref}` -> uuid

export function remember(kind, ref, uuid) {
  if (!ref || !uuid) return;
  refByUuid.set(uuid, ref);
  uuidByRef.set(`${kind}:${ref}`, uuid);
}

/** Ref for any known uuid (borrower, centre, user, loan); unknown uuids pass through. */
export function ref(uuid) {
  if (!uuid) return null;
  return refByUuid.get(uuid) ?? uuid;
}

export function uuidOf(kind, id) {
  return uuidByRef.get(`${kind}:${id}`) ?? null;
}

export const loanRefOf = (borrowerRef) => `l-${borrowerRef}`;

/* ---------- reference data ---------- */

/** Backend weekday 0 = Saturday … 6 = Friday → JS 0 = Sunday. */
export const toJsWeekday = (bp) => (Number(bp) + 6) % 7;

const PHONE_TYPE = { smartphone: 'smart', feature_phone: 'feature', none: 'none' };

export function mapCentre(c) {
  remember('centre', c.ref || c.id, c.id);
  return {
    id: c.ref || c.id,
    uuid: c.id,
    code: c.code,
    numberBn: toBnDigits(c.code),
    nameBn: c.name_bn,
    nameEn: c.name_en,
    villageBn: c.village_bn || '',
    weekday: toJsWeekday(c.collection_weekday),
    meetingTime: c.meeting_time || '09:00',
    officerId: ref(c.assigned_officer_id),
    floodProne: Boolean(c.flood_prone),
    gaugeStation: c.gauge_station || null,
  };
}

export function mapBorrower(b) {
  remember('borrower', b.ref, b.id);
  const last4 = b.phone_last4 || '';
  return {
    id: b.ref,
    uuid: b.id,
    memberNo: Number(b.member_no),
    centreId: ref(b.centre_id),
    nameBn: b.full_name_bn,
    nameEn: b.full_name_en,
    guardianBn: b.guardian_name_bn,
    guardianEn: b.guardian_name_en,
    phoneType: PHONE_TYPE[b.phone_type] || 'feature',
    messagePref: b.message_pref,
    phoneLast4: last4,
    phoneMasked: last4 ? `01*****${last4}` : '—',
    passbookCode: b.passbook_code,
    passbookToken: b.passbook_token,
    memberSince: b.member_since,
  };
}

/** Current collection week = the week of the latest meeting on or before today (demo rule). */
export function currentWeekFor(firstDueDate, today, maxWeek) {
  const days = diffDaysISO(firstDueDate, today);
  if (days < 0) return 1;
  return Math.max(1, Math.min(maxWeek, Math.floor(days / 7) + 1));
}

/** Original + server-effective schedule for one loan. */
export function mapSchedules(loan, rows) {
  const weekly = loan.weekly_instalment_bdt;
  const weeks = loan.duration_weeks;
  const total = loan.total_payable_bdt;
  const final = total - weekly * (weeks - 1);
  const original = {
    principal: loan.principal_bdt,
    serviceCharge: total - loan.principal_bdt,
    totalPayable: total,
    weeklyInstalment: weekly,
    finalInstalment: final,
    weeks,
    firstDueDate: loan.first_due_date,
  };
  const dueByWeek = {};
  const pausedWeeks = [];
  for (const r of rows) {
    const def = r.week_no === weeks ? final : weekly;
    if (r.paused && r.pause_type === 'disaster_hold') pausedWeeks.push(r.week_no);
    else if (r.paused) dueByWeek[r.week_no] = 0;
    else if (r.tail || r.amount_bdt !== def) dueByWeek[r.week_no] = r.amount_bdt;
  }
  // deriveAccount walks weeks + pausedWeeks.length, so the server's tail rows fit exactly
  const lastWeek = rows.reduce((m, r) => Math.max(m, r.week_no), weeks);
  const effective = {
    ...original,
    weeks: Math.max(weeks, lastWeek - pausedWeeks.length),
    dueByWeek,
    replanned: Boolean(loan.state?.replanned) || Object.keys(dueByWeek).length > 0,
  };
  return { original, effective, pausedWeeks };
}

/* ---------- ledger ---------- */

export function mapEntry(e) {
  const b = ref(e.borrower_id);
  return {
    id: e.id,
    clientTxId: e.client_tx_id,
    type: e.entry_type,
    borrowerId: b,
    loanId: loanRefOf(b),
    centreId: ref(e.centre_id),
    officerId: ref(e.officer_id),
    week: e.week_no,
    amount: e.amount_bdt,
    recordedAt: new Date(e.recorded_at_device).toISOString(),
    receivedAt: e.received_at_server ? new Date(e.received_at_server).toISOString() : null,
    source: e.source,
    note: e.note || '',
    parentId: e.parent_entry_id || null,
    reversed: false,
    flags: e.flags || [],
  };
}

export function mapAmendment(a) {
  const borrowerId = ref(a.borrower_id);
  const span = Array.from({ length: a.weeks }, (_, i) => a.from_week_no + i);
  const base = {
    id: a.id,
    borrowerId,
    status: 'approved',
    proposalId: a.proposal_id || null,
    approvedAt: a.approved_at,
    note: a.reason || '',
  };
  if (a.type === 'revocation') return { ...base, type: 'revocation', targetId: a.revokes_amendment_id };
  if (a.type === 'step_down') {
    return { ...base, type: 'step_down', startWeek: a.from_week_no, weeks: a.weeks, reduced: a.reduced_amount_bdt, recovery: a.recovery_option === 'tail_weeks' ? 'tail' : 'spread' };
  }
  return { ...base, type: a.type, weeks: span, startWeek: a.from_week_no, reduced: null, recovery: null };
}

/** Whole offline pack (officer or manager bootstrap) → store slices. */
export function mapPack(pack, { meRef, branch }) {
  for (const u of pack.users || []) remember('user', u.ref, u.id);
  const centres = pack.centres.map(mapCentre);
  const borrowers = pack.borrowers.map(mapBorrower);
  const centreIds = new Set(centres.map((c) => c.id));
  const today = pack.business_date;

  const rowsByLoan = new Map();
  for (const r of pack.schedule) {
    if (!rowsByLoan.has(r.loan_id)) rowsByLoan.set(r.loan_id, []);
    rowsByLoan.get(r.loan_id).push(r);
  }
  const schedules = {};
  const effectiveSchedules = {};
  const pausedWeeksMap = {};
  const currentWeeks = {};
  const loanState = {};
  const loans = [];
  for (const l of pack.loans) {
    const bRef = ref(l.borrower_id);
    remember('loan', loanRefOf(bRef), l.id);
    const { original, effective, pausedWeeks } = mapSchedules(l, rowsByLoan.get(l.id) || []);
    schedules[bRef] = original;
    effectiveSchedules[bRef] = effective;
    pausedWeeksMap[bRef] = pausedWeeks;
    currentWeeks[bRef] = currentWeekFor(l.first_due_date, today, l.duration_weeks + pausedWeeks.length);
    loanState[bRef] = l.state;
    loans.push({ id: loanRefOf(bRef), borrowerId: bRef, principal: l.principal_bdt, weeks: l.duration_weeks, firstDueDate: l.first_due_date });
  }
  // only borrowers with an active loan appear on the collection screens
  const withLoan = borrowers.filter((b) => schedules[b.id]);

  const users = (pack.users || []).map((u) => ({
    id: u.ref,
    uuid: u.id,
    role: u.role,
    nameBn: u.name_bn,
    nameEn: u.name_en,
    centreIds: centres.filter((c) => c.officerId === u.ref).map((c) => c.id),
  }));

  const events = pack.server_entries.map(mapEntry);
  const reversedParents = new Set(events.filter((e) => e.parentId).map((e) => e.parentId));
  for (const e of events) if (reversedParents.has(e.id)) e.reversed = true;
  events.sort((a, b) => (a.recordedAt === b.recordedAt ? a.id.localeCompare(b.id) : a.recordedAt < b.recordedAt ? -1 : 1));

  const reference = {
    branch: { id: branch?.id || 'branch', nameBn: branch?.nameBn || '', nameEn: branch?.nameEn || '' },
    users,
    centres,
    otherCentres: (pack.other_branch_centres || []).map((c) => ({ id: c.id, code: c.code, numberBn: toBnDigits(c.code), nameBn: c.name_bn, nameEn: c.name_en })),
    borrowers: withLoan,
    loans,
    schedules,
    effectiveSchedules,
    pausedWeeksMap,
    currentWeeks,
    loanState,
    meetings: {},
    borrowerById: Object.fromEntries(withLoan.map((b) => [b.id, b])),
    centreById: Object.fromEntries(centres.map((c) => [c.id, c])),
    userById: Object.fromEntries(users.map((u) => [u.id, u])),
    risk: {},
    disasterRisk: {},
    today,
    meRef,
    centreIds: [...centreIds],
  };
  const disasterEvents = pack.centres.filter((c) => c.disaster_event).map((c) => mapDisaster(c.disaster_event));
  return { reference, events, amendments: (pack.amendments || []).map(mapAmendment), disasterEvents };
}

/* ---------- server-side records ---------- */

export function mapDisaster(d) {
  return {
    id: d.id,
    uuid: d.id,
    centreId: ref(d.centre_id),
    kind: d.kind,
    feedTextBn: d.note_bn || (d.station ? `${d.station}${d.level_cm != null ? ` +${toBnDigits(d.level_cm)} সেমি` : ''}` : ''),
    labelBn: d.source === 'manual' ? 'ম্যানেজার চালু করেছেন' : 'সিমুলেটেড সতর্কতা',
    startedAt: d.created_at || `${d.starts_on}T06:00:00+06:00`,
    endedAt: d.active === false || d.ends_on ? (d.ends_on ? `${d.ends_on}T18:00:00+06:00` : d.created_at) : null,
  };
}

const KIND_BY_TEMPLATE = {
  RCPT_FULL: 'receipt',
  RCPT_PARTIAL: 'receipt',
  RCPT_WITH_SAVINGS: 'receipt',
  RCPT_SAVINGS: 'receipt',
  RCPT_CORRECTED: 'receipt',
  REMIND_DUE: 'reminder',
  DISASTER_SUPPORT: 'disaster',
  DISASTER_PAUSE: 'disaster',
  BALANCE_REPLY: 'balance_reply',
  BALANCE_WRONG_NUMBER: 'privacy_reply',
  BALANCE_HELP: 'usage_help',
  REPLAN_VOUCHER: 'replan',
  REPLAN_STEPDOWN: 'replan',
  INBOUND: 'inbound',
};

export function mapMessage(m) {
  return {
    id: m.id,
    kind: KIND_BY_TEMPLATE[m.template_code] || (m.direction === 'inbound' ? 'inbound' : 'receipt'),
    template: m.template_code,
    borrowerId: m.borrower_id ? ref(m.borrower_id) : null,
    centreId: m.centre_id ? ref(m.centre_id) : null,
    channel: m.channel === 'sms_inbound' ? 'sms' : m.channel,
    textBn: m.body_bn,
    relatedEventId: m.related_entry_id || null,
    audio: null,
    hasAudio: Boolean(m.has_audio),
    createdAt: m.created_at,
    targetDateISO: m.target_due_date || null,
    simulated: true,
  };
}

export function mapConflict(c) {
  const p = c.incoming_payload || {};
  const borrowerId = ref(p.borrower_id || c.committed?.borrower_id);
  const committed = c.committed ? mapEntry({ ...c.committed, flags: [] }) : null;
  const incoming = {
    ...mapEntry({ ...p, id: `incoming-${c.id}`, received_at_server: p.received_at_server, recorded_at_device: p.recorded_at_device || c.created_at }),
    clientTxId: c.incoming_client_tx_id,
  };
  return {
    id: c.id,
    borrowerId,
    loanId: loanRefOf(borrowerId),
    week: c.week_no,
    committedEventId: committed?.id || c.committed_entry_id,
    committedEvent: committed || incoming,
    incomingEvent: incoming,
    committedOfficerId: committed ? committed.officerId : null,
    incomingOfficerId: ref(c.incoming_officer_id),
    incomingPhoneId: null,
    incomingQueueItemId: null,
    status: c.status,
    decision: c.resolution,
    note: c.resolution_note || '',
    createdAt: c.created_at,
    resolvedAt: c.resolved_at,
  };
}

export function mapFlag(f) {
  return {
    id: f.id,
    layer: f.layer === 'rules' ? 'rule' : 'model',
    rule: f.rule_code,
    eventId: f.ledger_entry_id,
    borrowerId: ref(f.borrower_id),
    officerId: ref(f.officer_id),
    centreId: ref(f.centre_id),
    week: f.week_no,
    amount: f.amount_bdt,
    count: 0,
    score: f.score,
    reasonBn: f.reason_bn,
    reasonEn: f.reason_en,
    status: f.status,
    note: f.review_note || '',
    suggestion: f.suggestion || null,
    createdAt: f.created_at,
  };
}

export function mapCashRecord(c) {
  return {
    id: c.id,
    officerId: ref(c.officer_id),
    dayISO: c.collection_date,
    counted: c.counted_bdt,
    expectedPhone: c.client_expected_bdt,
    expectedServer: c.server_expected_bdt,
    variance: c.counted_bdt - c.client_expected_bdt,
    varianceServer: c.variance_bdt,
    status: c.status,
    state: 'synced',
    explainBn: c.variance_bdt === 0 && c.client_expected_bdt !== c.server_expected_bdt ? 'দ্বন্দ্বের কারণে' : 'যাচাই প্রয়োজন',
    createdAt: c.created_at || `${c.collection_date}T18:00:00+06:00`,
  };
}

/** Risk model contributions (logit units) → the 0–30 bars the radar draws. */
const CONTRIB_KEY = {
  missed_last4: 'arrears',
  avg_days_late_last4: 'late',
  short_ratio_last8: 'partial',
  pay_slope_last4: 'trend',
  tenure_months: 'tenure',
  loan_size_rel: 'loanSize',
  centre_arrears_rate: 'centre',
};

export function mapRiskRow(r, borrowerById) {
  const borrowerId = r.borrower_ref || ref(r.borrower_id);
  const contributions = {};
  for (const [k, v] of Object.entries(r.contributions || {})) {
    if (CONTRIB_KEY[k]) contributions[CONTRIB_KEY[k]] = Math.max(0, Math.min(30, Math.round(Number(v) * 10)));
  }
  const borrower = borrowerById[borrowerId] || {
    id: borrowerId,
    nameBn: r.name_bn,
    nameEn: r.name_en,
    memberNo: Number(r.member_no),
    centreId: ref(r.centre?.id),
  };
  return {
    borrowerId,
    probability: r.probability ?? (r.baseline_flag ? 0.5 : 0.05),
    score: r.score_0_100,
    band: r.band,
    reasonsBn: r.reasons_bn || [],
    reasonsEn: r.reasons_en || [],
    contributions,
    borrower,
    arrears: r.arrears_bdt,
    daysOverdue: r.days_overdue,
    lastPaymentAt: r.last_payment_date,
    disasterAdjusted: Boolean(r.disaster_adjusted),
    noteBn: r.disaster_note?.bn || (typeof r.disaster_note === 'string' ? r.disaster_note : null),
    newData: false,
    baselineFlag: Boolean(r.baseline_flag),
  };
}

const PROVISION = { regular: 1, watchful: 5, substandard: 25, doubtful: 75, bad: 100 };

export function mapProposal(p, amendments = []) {
  const borrowerId = ref(p.borrower_id);
  const pe = p.provision_estimate || {};
  const after = pe.preview?.after || [];
  const first = after.find((w) => w.reduced || w.paused) || after[0];
  let option = null;
  if (p.proposed_type === 'deferral_voucher') {
    const start = first?.week_no ?? null;
    option = { type: 'deferral_voucher', weeks: start ? Array.from({ length: p.proposed_weeks || 1 }, (_, i) => start + i) : [] };
  } else if (p.proposed_type === 'step_down') {
    option = {
      type: 'step_down',
      startWeek: first?.week_no ?? null,
      weeks: p.proposed_weeks || 4,
      reduced: after.find((w) => w.reduced)?.amount_bdt ?? null,
      recovery: p.recovery_option === 'tail_weeks' ? 'tail' : 'spread',
    };
  }
  const cashCost = Object.values(p.cash_cost_by_week || {}).reduce((s, v) => s + v, 0);
  const amendment = amendments.find((a) => a.proposalId === p.id && a.type !== 'revocation');
  return {
    id: p.id,
    borrowerId,
    class: p.replan_class,
    prob: p.shock_probability,
    reasonsBn: p.reasons_bn || [],
    reasonsEn: p.reasons_en || [],
    option,
    status: p.status,
    priority: p.priority_score || 0,
    days: pe.days_overdue ?? 0,
    loanClass: pe.current_class || 'regular',
    provision: PROVISION[pe.current_class] ?? 1,
    arrears: null,
    cashCost,
    gate: pe.gate || null,
    previewBefore: pe.preview?.before || [],
    previewAfter: after,
    fieldNote: p.field_note,
    fieldReason: p.field_reason,
    decisionNote: p.decision_note,
    createdAt: p.created_at,
    amendmentId: amendment?.id || null,
  };
}

/* ---------- visit plan ---------- */

const ACTION_IN = {
  gentle_reminder: 'reminder',
  home_visit: 'home_visit',
  manager_reschedule_discussion: 'talk_manager',
  welfare_check: 'welfare',
  replan_verification: 'replan_check',
};
export const ACTION_OUT = {
  reminder: 'gentle_reminder',
  collect: 'gentle_reminder',
  home_visit: 'home_visit',
  talk_manager: 'manager_reschedule_discussion',
  welfare: 'welfare_check',
  replan_check: 'replan_verification',
};

const PLAN_STATUS = { awaiting_review: 'draft', approved: 'approved', rejected: 'rejected' };

export function mapPlan(row) {
  if (!row) return null;
  const body = (row.status === 'approved' && row.final) || row.draft || { centres: [] };
  const items = [];
  for (const c of body.centres || []) {
    for (const it of c.items || []) {
      items.push({
        id: `pi-${it.short_id || it.borrower_id}`,
        borrowerId: ref(it.borrower_id),
        centreId: ref(c.centre_id),
        action: ACTION_IN[it.action] || 'reminder',
        reasonBn: it.reason_bn,
        band: it.band || null,
        order: items.length,
      });
    }
  }
  return {
    id: row.thread_id,
    threadId: row.thread_id,
    variant: 'live',
    generator: row.generator,
    generatedAt: row.created_at,
    approvedAt: row.decided_at,
    status: PLAN_STATUS[row.status] || 'draft',
    summaryBn: body.summary_bn || '',
    centreOrder: (body.centres || []).map((c) => ref(c.centre_id)),
    items,
    edits: [],
    errors: row.errors || [],
  };
}

/* ---------- KPIs, series, budget ---------- */

export function mapKpis(summary, local) {
  const k = summary.kpis;
  const disasterCentres = summary.centres.filter((c) => c.disaster).map((c) => ref(c.centre_id));
  return {
    weekDue: k.expected_this_week_bdt,
    weekCollected: k.collected_this_week_bdt,
    weekPct: k.collection_rate_this_week_pct,
    cumulativePct: k.cumulative_recovery_rate_pct,
    paidToDate: local.paidToDate,
    dueToDate: local.dueToDate,
    arrears: k.arrears_outstanding_bdt,
    arrearsCount: k.borrowers_with_arrears,
    support: k.support_count,
    watch: k.watch_count,
    openConflicts: k.open_conflicts,
    openFlags: k.open_flags,
    openCashGaps: k.open_cash_gaps,
    openItems: k.open_items,
    activeReplans: k.active_replans,
    activeLoans: k.active_loans,
    disasterCentres,
    byCentre: summary.centres.map((c) => ({
      centreId: ref(c.centre_id),
      numberBn: toBnDigits(c.code),
      due: 0,
      collected: 0,
      arrears: c.arrears_bdt,
      disaster: Boolean(c.disaster),
    })),
    loanClasses: summary.loan_classes,
  };
}

export function mapSeries(summary, today) {
  const trend = summary.trend_8_weeks || [];
  const out = trend.map((w, i) => ({
    offset: trend.length - i,
    label: w.week_start,
    pct: w.collection_rate_pct,
    due: w.due_bdt,
    paid: w.collected_bdt,
    live: false,
  }));
  out.push({
    offset: 0,
    label: today,
    pct: summary.kpis.collection_rate_this_week_pct,
    due: summary.kpis.expected_this_week_bdt,
    paid: summary.kpis.collected_this_week_bdt,
    live: true,
  });
  return out;
}

export function mapBudget(b, activeReplans = 0) {
  return {
    weeks: (b.weeks || []).map((w, i) => ({
      off: i,
      weekStart: w.week_start,
      expected: w.expected_collection_bdt,
      deferred: w.approved_deferred_bdt + w.proposed_deferred_bdt,
      approved: w.approved_deferred_bdt,
      proposed: w.proposed_deferred_bdt,
      pct: Number(w.used_pct) || 0,
      over: !w.within_limit,
    })),
    ceiling: b.ceiling_pct,
    activeReplans,
    disasterHolds: b.disaster_holds_bdt || 0,
    liquidity: b.liquidity || null,
  };
}

export function mapLlp(b) {
  const l = b?.llp_preview || {};
  return { current: l.required_now_bdt || 0, without: l.in_4_weeks_without_plan_bdt || 0, withPlan: l.in_4_weeks_with_plan_bdt || 0, labelBn: l.label_bn, labelEn: l.label_en };
}

/* ---------- brief ---------- */

const BRIEF_NUMBER_FIELDS = ['due_bdt', 'collected_bdt', 'collection_rate_pct', 'recovery_rate_pct', 'support_count', 'watch_count', 'open_cash_gaps', 'open_conflicts', 'open_flags', 'deferred_bdt', 'replans_approved', 'post_replan_recovery_pct', 'change_vs_last_week_pct_points'];

export function mapBrief(row) {
  if (!row) return null;
  const kpi = row.kpi || {};
  const raw = {};
  for (const f of BRIEF_NUMBER_FIELDS) if (kpi[f] != null) raw[f] = Math.abs(kpi[f]);
  // the week label carries its own day numbers (e.g. ১২–১৭ ডিসেম্বর)
  const dayNums = String(kpi.week_label || '').match(/[০-৯\d]+/g) || [];
  dayNums.forEach((d, i) => { raw[`week_day_${i}`] = Number(String(d).replace(/[০-৯]/g, (x) => '০১২৩৪৫৬৭৮৯'.indexOf(x))); });
  if (kpi.top_support_centre) {
    raw.top_centre_code = Number(kpi.top_support_centre.code);
    raw.top_centre_count = kpi.top_support_centre.count;
  }
  return {
    id: row.id,
    generatedAt: row.created_at,
    textBn: row.text_bn,
    sentences: row.sentences || [],
    verified: Boolean(row.verifier?.pass ?? row.verified),
    wrong: false,
    generator: row.generator,
    badgeBn: row.badge_bn || null,
    llmRejected: row.verifier?.llm_rejected || null,
    weekStart: row.week_start,
    numbers: { _raw: raw },
  };
}

/* ---------- passbook (public) ---------- */

export function mapPassbook(token, pb) {
  const b = pb.borrower;
  const s = pb.summary;
  const borrowerId = `pb-${token}`;
  const centreId = `pbc-${token}`;
  const history = pb.history || [];
  const weeks = history.map((w) => ({
    week: w.week_no,
    due: w.due_bdt,
    paid: w.allocated_bdt,
    status: w.status === 'reduced' ? 'paid' : w.status,
    paused: w.status === 'paused',
    date: w.due_date || w.original_due_date,
  }));
  const paused = weeks.filter((w) => w.paused).map((w) => w.week);
  const firstDue = history[0]?.original_due_date || history[0]?.due_date || addDaysISO(pb.next_due?.due_date || '2026-01-01', 0);
  const schedule = {
    principal: s.principal_bdt,
    serviceCharge: s.service_charge_bdt,
    totalPayable: s.total_payable_bdt,
    weeklyInstalment: s.weekly_instalment_bdt,
    finalInstalment: s.weekly_instalment_bdt,
    weeks: history.filter((w) => !w.tail).length || 46,
    firstDueDate: firstDue,
    replanned: Boolean(pb.replan_note) || Boolean(pb.previous_schedule),
  };
  const events = [];
  for (const w of history) {
    for (const [i, p] of (w.payments || []).entries()) {
      events.push({ id: `pp-${w.week_no}-${i}`, type: 'instalment_payment', borrowerId, week: w.week_no, amount: p.amount_bdt, recordedAt: `${p.date}T09:00:00+06:00`, corrected: p.corrected });
    }
  }
  for (const [i, sv] of (pb.savings_history || []).entries()) {
    events.push({ id: `ps-${i}`, type: 'savings_deposit', borrowerId, week: null, amount: sv.amount_bdt, recordedAt: `${sv.date}T09:00:00+06:00`, corrected: sv.corrected });
  }
  const lastPaidWeek = weeks.filter((w) => w.status !== 'upcoming').reduce((m, w) => Math.max(m, w.week), 1);
  const account = {
    weeks,
    arrears: s.arrears_bdt,
    arrearsWeeks: weeks.filter((w) => w.status === 'missed' || w.status === 'partial').map((w) => w.week),
    totalPaid: s.paid_to_date_bdt,
    totalDueToDate: weeks.filter((w) => w.week <= lastPaidWeek).reduce((t, w) => t + w.due, 0),
    remaining: s.remaining_bdt,
    savings: s.savings_balance_bdt,
    weekRemaining: 0,
    nextDue: pb.next_due ? { week: pb.next_due.week_no, date: pb.next_due.due_date, amount: pb.next_due.amount_bdt } : null,
    paidWeeks: weeks.filter((w) => w.status === 'paid').length,
  };
  const borrower = {
    id: borrowerId,
    centreId,
    nameBn: b.name_bn,
    nameEn: b.name_en,
    guardianBn: b.guardian_bn,
    guardianEn: b.guardian_bn,
    memberNo: Number(b.member_no),
    passbookCode: b.passbook_code,
    passbookToken: token,
  };
  const centre = { id: centreId, nameBn: b.centre_bn, nameEn: b.centre_en, numberBn: '' };
  return {
    borrower,
    centre,
    account,
    events,
    schedule,
    pausedWeeks: paused,
    currentWeek: lastPaidWeek,
    snapshotInfo: null,
    updatedAt: pb.footer?.updated_at || null,
    replanNote: pb.replan_note || null,
    disasterNote: pb.disaster_note || null,
  };
}
