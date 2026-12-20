/**
 * DemoRepo — the Repo seam (plan 1.3). Screens talk ONLY to this interface through
 * hooks. After 11 Dec it is replaced by LiveRepo (real API + IndexedDB) unchanged.
 * Reads derive figures via domain logic; writes append events / change queue state.
 */
import { useStore, effectiveConnectivity } from '@/store';
import { nowISO, todayISO } from '@/lib/clock/demoClock';
import { dateISO, formatDate, toAsciiDigits, toBnDigits } from '@/lib/bn';
import { dueForWeek, dueDateForWeek } from '@/domain/schedule';
import { deriveAccount, classifyAmount } from '@/domain/ledger';
import { expectedCash, countTotal } from '@/domain/cash';
import { branchKpis, weeklySeries } from '@/domain/kpi';
import { buildCorrection, resolutionEvents, nextId } from '@/domain/corrections';
import { renderTemplate } from '@/domain/messages';
import { encodeSnapshot, decodeSnapshot, snapshotItemsFromEvents, applySnapshot } from '@/domain/qr';
import { buildCsv, CSV_COLUMNS } from '@/domain/csv';
import {
  effectiveSchedule, vouchersUsed, daysOverdue, loanClass, provisionRate,
  voucherEligible, optionCashCost, expectedWeekCollection, greedySelect, priorityScore, llpScenario,
} from '@/domain/replan';
import replanClass from '@/mock/scripts/replan-class.json';
import { parseBalanceCode } from '@/domain/normalize';
import { runSync, nudgeSync } from '@/mock/engine/syncSimulator';
import * as director from '@/mock/engine/director';
import visitPlans from '@/mock/scripts/visit-plans.json';
import briefTemplate from '@/mock/scripts/brief-template.json';
import voiceScript from '@/mock/scripts/voice-script.json';
import { LIVE } from '@/data/live/config';
import { liveRepo, liveDirector, repoRef } from '@/data/live/liveRepo';

let voiceCursor = 0;

const accountCache = { rev: -1, view: null, map: null };

function uuid() {
  return globalThis.crypto?.randomUUID?.() ?? `tx-${nextId('u')}-${Math.random().toString(36).slice(2, 10)}`;
}

function amendmentsFor(st, borrowerId) {
  return st.serverSide.amendments.filter((a) => a.borrowerId === borrowerId);
}

/** Disaster holds live on the same amendment mechanism (type disaster_hold). */
function pausedWeeksFor(st, borrowerId) {
  if (st.reference.pausedWeeksMap) return st.reference.pausedWeeksMap[borrowerId] || []; // live: server schedule
  const revoked = new Set(st.serverSide.amendments.filter((a) => a.type === 'revocation').map((a) => a.targetId));
  return amendmentsFor(st, borrowerId)
    .filter((a) => a.type === 'disaster_hold' && a.status === 'approved' && !revoked.has(a.id))
    .flatMap((a) => a.weeks);
}

/** ONE effective-schedule function: original schedule + amendments applied in order. */
function effectiveScheduleFor(st, borrowerId) {
  if (st.reference.effectiveSchedules) return st.reference.effectiveSchedules[borrowerId]; // live: server schedule
  return effectiveSchedule(st.reference.schedules[borrowerId], amendmentsFor(st, borrowerId));
}

function accountsFor(st, view) {
  if (accountCache.rev === st.rev && accountCache.view === view) return accountCache.map;
  const map = {};
  for (const b of st.reference.borrowers) {
    const events = view === 'phone'
      ? repo.phoneEvents(b.id, 'rina')
      : st.serverLedger.filter((e) => e.borrowerId === b.id);
    map[b.id] = deriveAccount(events, effectiveScheduleFor(st, b.id), st.reference.currentWeeks[b.id], { pausedWeeks: pausedWeeksFor(st, b.id) });
  }
  accountCache.rev = st.rev;
  accountCache.view = view;
  accountCache.map = map;
  return map;
}

export const repo = {
  /* ---------- reads ---------- */
  state: () => useStore.getState(),
  reference: () => useStore.getState().reference,
  centres: () => useStore.getState().reference.centres,
  borrowers: (centreId) => useStore.getState().reference.borrowers.filter((b) => !centreId || b.centreId === centreId),
  borrower: (id) => useStore.getState().reference.borrowerById[id],
  borrowerByToken: (token) => useStore.getState().reference.borrowers.find((b) => b.passbookToken === token),
  schedule: (id) => useStore.getState().reference.schedules[id],
  currentWeek: (id) => useStore.getState().reference.currentWeeks[id],
  officer: (id = 'u-rina') => useStore.getState().reference.userById[id],

  phoneEvents(borrowerId, phoneId = 'rina') {
    const st = useStore.getState();
    const phone = st.phones[phoneId];
    const snap = phone.snapshot.filter((e) => e.borrowerId === borrowerId);
    // Once synced, an event lives in the snapshot; do not layer the queue copy again.
    const seen = new Set(snap.map((e) => e.clientTxId));
    const queued = phone.queue
      .filter((q) => q.state !== 'discarded' && q.event.borrowerId === borrowerId && !seen.has(q.event.clientTxId))
      .map((q) => q.event);
    return [...snap, ...queued];
  },
  serverEvents(borrowerId) {
    return useStore.getState().serverLedger.filter((e) => e.borrowerId === borrowerId);
  },
  account(borrowerId, view = 'server') {
    return accountsFor(useStore.getState(), view)[borrowerId];
  },
  accounts(view = 'server') {
    return accountsFor(useStore.getState(), view);
  },
  centreSummary(centreId, view = 'phone') {
    const st = useStore.getState();
    const accounts = accountsFor(st, view);
    const list = st.reference.borrowers.filter((b) => b.centreId === centreId);
    let done = 0; let paid = 0; let partial = 0; let missed = 0;
    for (const b of list) {
      const row = accounts[b.id].weeks[st.reference.currentWeeks[b.id] - 1];
      if (!row) continue;
      if (row.status === 'paid') { done += 1; paid += 1; }
      else if (row.status === 'partial') { done += 1; partial += 1; }
      else if (row.status === 'missed') { done += 1; missed += 1; }
    }
    return { total: list.length, done, paid, partial, missed, remaining: list.length - done };
  },
  expectedCashToday(phoneId = 'rina') {
    const st = useStore.getState();
    return expectedCash(director.phoneViewEvents(st, phoneId), st.phones[phoneId].officerId, todayISO());
  },
  queue: (phoneId = 'rina') => useStore.getState().phones[phoneId].queue,
  voiceQueue: (phoneId = 'rina') => useStore.getState().phones[phoneId].voiceQueue,
  cashQueue: (phoneId = 'rina') => useStore.getState().phones[phoneId].cashQueue,
  unsyncedCount(phoneId = 'rina') {
    const p = useStore.getState().phones[phoneId];
    return p.queue.filter((q) => ['saved', 'syncing', 'conflict'].includes(q.state)).length
      + p.voiceQueue.filter((v) => v.state === 'pending_transcription').length;
  },
  network() {
    const n = useStore.getState().network;
    return { ...n, effective: effectiveConnectivity(n) };
  },
  messages: () => useStore.getState().serverSide.messages,
  conflicts: () => useStore.getState().serverSide.conflicts,
  flags() {
    const ss = useStore.getState().serverSide;
    return [...ss.guardFlags, ...(ss.nightBurstRevealed ? ss.modelFlags : [])];
  },
  cashRecords: () => useStore.getState().serverSide.cashRecords,
  cashGaps() {
    const st = useStore.getState();
    return st.serverSide.cashRecords
      .filter((c) => c.state === 'synced')
      .map((c) => {
        // Recompute against the LIVE server view so resolving a conflict closes the gap.
        const expectedServer = expectedCash(st.serverLedger, c.officerId, c.dayISO);
        const variance = c.counted - expectedServer;
        const open = st.serverSide.conflicts.some((f) => f.status === 'open');
        const resolvedKeep = st.serverSide.conflicts.some((f) => f.status === 'resolved' && f.decision === 'keep_committed');
        return { ...c, expectedServer, varianceServer: variance, explainBn: open ? 'দ্বন্দ্বের কারণে' : resolvedKeep ? 'শাপলার জমা গৃহীত' : 'যাচাই প্রয়োজন' };
      })
      .filter((c) => c.varianceServer !== 0);
  },
  disasterEvents: () => useStore.getState().serverSide.disasterEvents,
  disasterCentreIds: () => director.activeDisasterCentreIds(),
  pauses: () => useStore.getState().serverSide.pauses,
  pausedWeeks: (borrowerId) => pausedWeeksFor(useStore.getState(), borrowerId),

  riskList() {
    const st = useStore.getState();
    const disaster = director.activeDisasterCentreIds(st);
    const accounts = accountsFor(st, 'server');
    const list = st.reference.borrowers.map((b) => {
      const base = st.reference.risk[b.id] || {
        borrowerId: b.id, probability: 0.08, band: 'regular', reasonsBn: [], reasonsEn: [],
        contributions: { arrears: 2, late: 1, partial: 1, trend: 1, tenure: 1, loanSize: 1, centre: 1 },
      };
      const adj = disaster.includes(b.centreId) ? st.reference.disasterRisk[b.id] : null;
      const score = adj || base;
      const acc = accounts[b.id];
      const lastPayment = [...st.serverLedger].reverse().find((e) => e.borrowerId === b.id && e.amount > 0 && e.type !== 'savings_deposit');
      return {
        ...score, borrower: b, arrears: acc.arrears,
        lastPaymentAt: lastPayment?.recordedAt || null,
        disasterAdjusted: Boolean(adj), noteBn: adj?.noteBn || null,
        newData: st.phones.rina.queue.some((q) => q.event.borrowerId === b.id && q.state === 'synced' && q.event.week === st.reference.currentWeeks[b.id]),
      };
    });
    return list.sort((a, b) => b.probability - a.probability);
  },
  kpis() {
    const st = useStore.getState();
    return branchKpis({
      accounts: accountsFor(st, 'server'),
      reference: st.reference,
      riskList: repo.riskList(),
      conflicts: st.serverSide.conflicts,
      flags: repo.flags(),
      cashGaps: repo.cashGaps(),
      disasterCentreIds: director.activeDisasterCentreIds(st),
    });
  },
  weeklySeries() {
    const st = useStore.getState();
    return weeklySeries({ accounts: accountsFor(st, 'server'), reference: st.reference, todayISO: todayISO() });
  },
  voiceUtterances: () => voiceScript,
  nextUtterance() {
    const u = voiceScript[voiceCursor % voiceScript.length];
    voiceCursor += 1;
    return u;
  },
  resetVoiceCursor() {
    voiceCursor = 0;
  },
  plan: (phoneId = 'rina') => useStore.getState().phones[phoneId].plan,
  approvedPlan: () => useStore.getState().serverSide.approvedPlan,
  brief: () => useStore.getState().serverSide.brief,
  planVariants: () => visitPlans,

  passbook(token, hash) {
    const st = useStore.getState();
    const borrower = repo.borrowerByToken(token);
    if (!borrower) return null;
    const decoded = decodeSnapshot(hash);
    const fixtureEvents = st.serverLedger.filter((e) => e.borrowerId === borrower.id && e.source === 'fixture');
    let events = st.serverLedger.filter((e) => e.borrowerId === borrower.id);
    let snapshotInfo = null;
    if (decoded && decoded.borrowerId === borrower.id) {
      const live = applySnapshot(decoded, {
        borrower, loan: { id: `l-${borrower.id}` }, centre: st.reference.centreById[borrower.centreId],
        officerId: 'u-rina', dayISO: todayISO(),
      });
      events = [...fixtureEvents, ...live];
      snapshotInfo = { hhmm: decoded.hhmm, when: `${dateISO(nowISO())}T${decoded.hhmm.slice(0, 2)}:${decoded.hhmm.slice(2, 4)}:00+06:00` };
    }
    const account = deriveAccount(events, st.reference.schedules[borrower.id], st.reference.currentWeeks[borrower.id], { pausedWeeks: pausedWeeksFor(st, borrower.id) });
    return { borrower, events, account, snapshotInfo, schedule: st.reference.schedules[borrower.id] };
  },
  qrUrl(token) {
    const st = useStore.getState();
    const borrower = repo.borrowerByToken(token);
    const fixtureIds = new Set(st.serverLedger.filter((e) => e.source === 'fixture').map((e) => e.id));
    const live = st.serverLedger.filter((e) => e.borrowerId === borrower.id && !fixtureIds.has(e.id));
    const p = nowISO();
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(p));
    const h = parts.find((x) => x.type === 'hour').value;
    const m = parts.find((x) => x.type === 'minute').value;
    const items = snapshotItemsFromEvents(live, st.reference.schedules[borrower.id], st.reference.currentWeeks[borrower.id]);
    return `/p/${token}#s=${encodeSnapshot({ borrowerId: borrower.id, hhmm: `${h}${m}`, items })}`;
  },
  lookup(code, last4) {
    const c = String(code || '').toUpperCase().replace(/\s+/g, '');
    const exact = useStore.getState().reference.borrowers.find((b) => b.passbookCode === c && b.phoneLast4 === String(last4 || '').trim());
    // Demo convenience: ANY input (even "abc / abc") opens the single demo passbook.
    return exact || useStore.getState().reference.borrowerById['b-01-03'] || null;
  },
  csvRows(monthISO = '2026-12') {
    const st = useStore.getState();
    return st.serverLedger
      .filter((e) => dateISO(e.recordedAt).startsWith(monthISO))
      .map((e) => {
        const b = st.reference.borrowerById[e.borrowerId];
        if (!b || !st.reference.centreById[e.centreId]) return null;
        const queueItem = st.phones.rina.queue.find((q) => q.event.id === e.id);
        const eff = effectiveScheduleFor(st, b.id);
        const acc = repo.account(b.id, 'server');
        const days = daysOverdue(acc, eff, st.reference.currentWeeks[b.id], todayISO());
        const types = amendmentsFor(st, b.id).filter((a) => a.status === 'approved' && a.type !== 'revocation').map((a) => a.type);
        return [
          e.id, dateISO(e.recordedAt), st.reference.centreById[e.centreId].numberBn, b.id, b.nameBn, b.memberNo,
          e.week, e.type, e.amount, st.reference.userById[e.officerId]?.nameEn || '', e.source,
          queueItem ? queueItem.state : 'synced', true,
          eff.replanned, types.join('|') || 'none', vouchersUsed(st.serverSide.amendments, b.id), days, loanClass(days),
        ];
      })
      .filter(Boolean);
  },

  /* ---------- Feature #21: Kisti Sahayak ---------- */
  replanClassFixture: () => replanClass,
  amendments: () => useStore.getState().serverSide.amendments,
  proposals: () => useStore.getState().serverSide.proposals,
  replanCeiling: () => useStore.getState().serverSide.replanCeilingPct,
  effectiveSchedule: (borrowerId) => effectiveScheduleFor(useStore.getState(), borrowerId),
  vouchersUsed: (borrowerId) => vouchersUsed(useStore.getState().serverSide.amendments, borrowerId),

  /** Build candidate list with pre-written class + deterministic gate/priority/option. */
  replanCandidates() {
    const st = useStore.getState();
    const today = todayISO();
    const disaster = st.serverSide.disasterEvents.filter((d) => !d.endedAt).map((d) => d.centreId);
    const accounts = accountsFor(st, 'server');
    const out = [];
    for (const b of st.reference.borrowers) {
      const cls = replanClass.classes[b.id];
      if (!cls) continue;
      if (disaster.includes(b.centreId)) continue; // disaster centres use the disaster hold
      const acc = accounts[b.id];
      const sched = st.reference.schedules[b.id];
      const cw = st.reference.currentWeeks[b.id];
      const eff = effectiveScheduleFor(st, b.id);
      const openFlag = st.serverSide.guardFlags.some((f) => f.borrowerId === b.id && f.status === 'open');
      // recent slip = trailing short/missed weeks; clean streak = paid weeks before them
      let slip = 0;
      for (let w = cw - 1; w >= 1; w -= 1) {
        const row = acc.weeks[w - 1];
        if (row && (row.status === 'partial' || row.status === 'missed')) slip += 1; else break;
      }
      let clean = 0;
      for (let w = cw - 1 - slip; w >= 1; w -= 1) {
        const row = acc.weeks[w - 1];
        if (row && row.status === 'paid') clean += 1; else break;
      }
      const days = daysOverdue(acc, eff, cw, today);
      const klass = loanClass(days);
      const vouchers = vouchersUsed(st.serverSide.amendments, b.id);
      const eligible = voucherEligible({ cleanStreak: clean, vouchers, arrears: acc.arrears, weekly: sched.weeklyInstalment, openFlag, inDisaster: false, slipWeeks: slip });
      let option = null;
      if (cls.class === 'temporary_shock' && eligible) {
        option = { type: 'deferral_voucher', weeks: Array.from({ length: Math.min(2, Math.max(1, slip)) }, (_, i) => cw + i) };
      } else if (cls.class === 'chronic_overload' || cls.class === 'uncertain') {
        option = { type: 'step_down', startWeek: cw, weeks: 4, reduced: Math.round(sched.weeklyInstalment / 2), recovery: 'spread' };
      }
      const cashCost = option ? Object.values(optionCashCost(option, sched, cw)).reduce((a, v) => a + v, 0) : 0;
      out.push({
        borrowerId: b.id, class: cls.class, prob: cls.prob, reasonsBn: cls.reasonsBn, reasonsEn: cls.reasonsEn,
        arrears: acc.arrears, days, loanClass: klass, provision: provisionRate(klass), vouchers, cleanStreak: clean, slipWeeks: slip,
        openFlag, eligible, option, cashCost, schedule: sched, currentWeek: cw, remaining: acc.remaining,
        priority: option ? priorityScore({ remaining: acc.remaining, days, prob: cls.prob, cashCost }) : 0,
        blocked: cls.class === 'anomaly_review',
      });
    }
    return out;
  },

  /** Greedy selection under the weekly ceiling; writes the proposals slice. */
  generateProposals() {
    const st = useStore.getState();
    const accounts = accountsFor(st, 'server');
    const expectedByWeek = {};
    for (let off = 0; off < 4; off += 1) expectedByWeek[off] = expectedWeekCollection(st.reference, accounts, off);
    const candidates = repo.replanCandidates();
    const { accepted } = greedySelect(candidates, expectedByWeek, st.serverSide.replanCeilingPct);
    const proposals = accepted.map((c, i) => ({
      id: `rp-${i + 1}`, borrowerId: c.borrowerId, class: c.class, prob: c.prob,
      reasonsBn: c.reasonsBn, reasonsEn: c.reasonsEn, option: c.option, status: c.blocked ? 'anomaly_review' : c.status,
      priority: c.priority, days: c.days, loanClass: c.loanClass, arrears: c.arrears, cashCost: c.cashCost,
      fieldNote: null, fieldReason: null, decisionNote: null, createdAt: nowISO(), amendmentId: null,
    }));
    useStore.getState().setProposals(proposals);
    useStore.getState().markScript('replanGenerated');
    return proposals;
  },

  replanBudget() {
    const st = useStore.getState();
    const accounts = accountsFor(st, 'server');
    const expectedByWeek = {};
    const deferred = {};
    for (let off = 0; off < 4; off += 1) { expectedByWeek[off] = expectedWeekCollection(st.reference, accounts, off); deferred[off] = 0; }
    const revoked = new Set(st.serverSide.amendments.filter((a) => a.type === 'revocation').map((a) => a.targetId));
    for (const a of st.serverSide.amendments) {
      if (a.status !== 'approved' || revoked.has(a.id) || a.type === 'disaster_hold' || a.type === 'revocation') continue;
      const cw = st.reference.currentWeeks[a.borrowerId];
      const cost = optionCashCost(a.type === 'deferral_voucher' ? { type: a.type, weeks: a.weeks } : { type: a.type, startWeek: a.startWeek, weeks: a.weeks, reduced: a.reduced }, st.reference.schedules[a.borrowerId], cw);
      for (const [off, v] of Object.entries(cost)) deferred[off] = (deferred[off] || 0) + v;
    }
    const ceiling = st.serverSide.replanCeilingPct;
    const weeks = [0, 1, 2, 3].map((off) => ({
      off, expected: expectedByWeek[off], deferred: deferred[off],
      pct: expectedByWeek[off] ? (deferred[off] / expectedByWeek[off]) * 100 : 0,
      over: deferred[off] > expectedByWeek[off] * ceiling / 100,
    }));
    return { weeks, ceiling, activeReplans: st.serverSide.amendments.filter((a) => a.status === 'approved' && a.type !== 'revocation' && a.type !== 'disaster_hold' && !revoked.has(a.id)).length };
  },

  llpPreview() {
    const st = useStore.getState();
    const accounts = accountsFor(st, 'server');
    const today = todayISO();
    const rows = st.reference.borrowers.map((b) => {
      const eff = effectiveScheduleFor(st, b.id);
      const days = daysOverdue(accounts[b.id], eff, st.reference.currentWeeks[b.id], today);
      return { remaining: accounts[b.id].remaining, days, replanned: eff.replanned };
    });
    return llpScenario(rows);
  },

  verifyProposal(id, reason, note) {
    useStore.getState().patchProposal(id, { status: 'field_verified', fieldReason: reason, fieldNote: note || null });
    useStore.getState().markScript('replanVerified');
  },
  changeTemplate(id, option) {
    useStore.getState().patchProposal(id, { option });
  },
  rejectProposal(id, reason) {
    useStore.getState().patchProposal(id, { status: 'rejected', decisionNote: reason });
  },
  approveProposal(id, recoveryOverride) {
    const st = useStore.getState();
    const p = st.serverSide.proposals.find((x) => x.id === id);
    if (!p || !p.option || ['approved', 'rejected', 'expired'].includes(p.status)) return null;
    const option = recoveryOverride ? { ...p.option, recovery: recoveryOverride } : p.option;
    const amendment = {
      id: `am-${st.serverSide.amendments.length + 1}`, type: option.type, borrowerId: p.borrowerId,
      weeks: option.weeks || null, startWeek: option.startWeek ?? null, reduced: option.reduced ?? null,
      recovery: option.recovery ?? null, status: 'approved', proposalId: p.id, approvedAt: nowISO(), note: p.decisionNote || '',
    };
    useStore.getState().addAmendment(amendment);
    useStore.getState().patchProposal(id, { status: 'approved', amendmentId: amendment.id, option });
    // simulated SMS (+ voice row if the borrower prefers voice)
    const b = st.reference.borrowerById[p.borrowerId];
    const eff = effectiveScheduleFor(useStore.getState(), p.borrowerId);
    const acc = repo.account(p.borrowerId, 'server');
    const template = option.type === 'deferral_voucher' ? 'REPLAN_VOUCHER' : 'REPLAN_STEPDOWN';
    const slots = option.type === 'deferral_voucher'
      ? { name: b.nameBn, date: formatDate(dueDateForWeek(eff, option.weeks[0]), 'bn', { withWeekday: false }), weeks: option.weeks.length, next_date: acc.nextDue ? formatDate(acc.nextDue.date, 'bn', { withWeekday: false }) : '—', amount: acc.nextDue?.amount || 0 }
      : { name: b.nameBn, reduced: option.reduced, recovery_text: option.recovery === 'spread' ? 'পরবর্তী ৪ সপ্তাহ ১.৫ গুণ জমা' : 'শেষে ২টি অতিরিক্ত সপ্তাহ' };
    const push = (channel, audio) => {
      const n = useStore.getState().seq.message + 1;
      useStore.getState().addMessage({ id: `m-${n}`, kind: 'replan', template, borrowerId: b.id, centreId: b.centreId, channel, textBn: renderTemplate(template, slots), relatedEventId: null, audio, createdAt: nowISO(), targetDateISO: todayISO(), simulated: true });
    };
    push(b.phoneType === 'none' ? 'slip' : 'sms', null);
    if (b.messagePref === 'voice' || b.messagePref === 'both') push('voice', null);
    useStore.getState().markScript('replanApproved');
    nudgeSync(300);
    return amendment;
  },
  revokeAmendment(amendmentId) {
    const st = useStore.getState();
    const target = st.serverSide.amendments.find((a) => a.id === amendmentId);
    if (!target) return null;
    const rev = { id: `am-${st.serverSide.amendments.length + 1}`, type: 'revocation', targetId: amendmentId, borrowerId: target.borrowerId, status: 'approved', approvedAt: nowISO(), note: 'রদ' };
    useStore.getState().addAmendment(rev);
    if (target.proposalId) useStore.getState().patchProposal(target.proposalId, { status: 'expired' });
    nudgeSync(300);
    return rev;
  },

  /* ---------- writes ---------- */
  recordEntry({ borrowerId, amount, savings = 0, source = 'tap', note = '', timingMs = null, savingsOnly = false }) {
    const st = useStore.getState();
    const borrower = st.reference.borrowerById[borrowerId];
    const schedule = st.reference.effectiveSchedules?.[borrowerId] || st.reference.schedules[borrowerId];
    const cw = st.reference.currentWeeks[borrowerId];
    const acc = repo.account(borrowerId, 'phone');
    const due = dueForWeek(schedule, cw, pausedWeeksFor(st, borrowerId));
    const cls = classifyAmount(amount, due, acc.arrears, schedule.weeklyInstalment);
    if (cls.blocked) return { error: cls.blockReasonBn };
    const officerId = st.phones.rina.officerId;
    const mk = (type, amt, extra = {}) => {
      const ev = {
        id: nextId('e'), clientTxId: uuid(), type, borrowerId, loanId: `l-${borrowerId}`,
        centreId: borrower.centreId, officerId, week: cw, amount: amt,
        recordedAt: nowISO(), receivedAt: null, source, note, parentId: null, reversed: false, ...extra,
      };
      const item = { id: `q-${st.seq.queue + 1}-${ev.id}`, clientTxId: ev.clientTxId, event: ev, state: 'saved', createdAt: nowISO(), resultNote: null };
      useStore.getState().phoneQueueAdd('rina', item);
      return item;
    };
    const items = savingsOnly ? [] : [mk(cls.type, amount)];
    if (savings > 0) items.push(mk('savings_deposit', savings, { note: 'সঞ্চয়' }));
    if (timingMs != null) useStore.getState().pushEntryTiming(timingMs);
    useStore.getState().markScript(director.activeDisasterCentreIds(st).length ? 'entriesDisaster' : 'entries');
    nudgeSync(3000);
    return { items, classification: cls };
  },
  recordMissed(borrowerId, source = 'swipe') {
    return repo.recordEntry({ borrowerId, amount: 0, source });
  },
  addSavings(borrowerId, amount, source = 'tap') {
    return repo.recordEntry({ borrowerId, amount: 0, savings: amount, source, savingsOnly: true }).items?.[0] || null;
  },
  undo(itemId) {
    const ok = useStore.getState().phoneQueueRemove('rina', itemId);
    if (ok) useStore.getState().pushToast({ kind: 'info', textBn: 'এন্ট্রি বাতিল হয়েছে (ফোন থেকে)' });
    return ok;
  },
  syncNow() {
    return runSync('rina');
  },
  addVoiceClip(utterance) {
    const st = useStore.getState();
    const clip = {
      id: `vq-${st.seq.voice + 1}`, utteranceId: utterance.id, transcript: utterance.transcript,
      drafts: utterance.drafts, state: 'pending_transcription', createdAt: nowISO(),
    };
    st.voiceAdd('rina', clip);
    nudgeSync(1500);
    return clip;
  },
  confirmVoice(clipId, resolvedDrafts) {
    const st = useStore.getState();
    for (const d of resolvedDrafts) {
      repo.recordEntry({ borrowerId: d.borrowerId, amount: d.amount, savings: d.savings || 0, source: d.source || 'voice', note: d.transcript || '' });
    }
    st.voiceSetState('rina', clipId, 'confirmed');
    st.markScript('voiceConfirmed');
  },
  discardVoice(clipId) {
    useStore.getState().voiceRemove('rina', clipId);
  },
  resolveConflict(id, decision, note) {
    const st = useStore.getState();
    const conflict = st.serverSide.conflicts.find((c) => c.id === id);
    if (!conflict || conflict.status === 'resolved') return false;
    const { events, queueState, receipt } = resolutionEvents(conflict, decision, {
      nowISO: nowISO(), officerId: 'u-manager', note, clientTxId: uuid(),
      borrowerId: conflict.borrowerId, loanId: conflict.loanId,
      centreId: conflict.incomingEvent.centreId, week: conflict.week,
    });
    if (events.length) useStore.getState().appendServer(events);
    useStore.getState().patchConflict(id, { status: 'resolved', decision, note, resolvedAt: nowISO() });
    if (conflict.incomingPhoneId && conflict.incomingQueueItemId) {
      useStore.getState().phoneQueueSetState(conflict.incomingPhoneId, conflict.incomingQueueItemId, queueState, decision === 'keep_committed' ? 'বাতিল — ম্যানেজারের সিদ্ধান্ত' : null);
    }
    if (receipt) {
      const b = st.reference.borrowerById[conflict.borrowerId];
      const acc = repo.account(conflict.borrowerId, 'server');
      const n = useStore.getState().seq.message + 1;
      useStore.getState().addMessage({
        id: `m-${n}`, kind: 'receipt', template: receipt, borrowerId: b.id, centreId: b.centreId,
        channel: b.phoneType === 'none' ? 'slip' : 'sms',
        textBn: renderTemplate(receipt, { name: b.nameBn, oldAmount: conflict.committedEvent.amount, newAmount: conflict.incomingEvent.amount, remaining: acc.remaining, amount: conflict.incomingEvent.amount }),
        relatedEventId: events[events.length - 1]?.id || null, audio: null, createdAt: nowISO(), targetDateISO: todayISO(), simulated: true,
      });
    }
    useStore.getState().markScript('conflictResolved');
    nudgeSync(300);
    return true;
  },
  dismissFlag(id) {
    useStore.getState().patchFlag(id, { status: 'dismissed' });
  },
  correctFlag(id, newAmount, note) {
    const st = useStore.getState();
    const flag = st.serverSide.guardFlags.find((f) => f.id === id);
    if (!flag || !flag.eventId) return false;
    const original = st.serverLedger.find((e) => e.id === flag.eventId);
    const due = dueForWeek(st.reference.schedules[flag.borrowerId], flag.week);
    const { reversal, replacement } = buildCorrection(original, newAmount, {
      nowISO: nowISO(), officerId: 'u-manager', note, due, clientTxId: uuid(),
      borrowerId: original.borrowerId, loanId: original.loanId, centreId: original.centreId, week: original.week,
    });
    useStore.getState().appendServer([reversal, replacement]);
    useStore.getState().patchFlag(id, { status: 'corrected', note });
    const b = st.reference.borrowerById[flag.borrowerId];
    const acc = repo.account(flag.borrowerId, 'server');
    const n = useStore.getState().seq.message + 1;
    useStore.getState().addMessage({
      id: `m-${n}`, kind: 'receipt', template: 'RCPT_CORRECTED', borrowerId: b.id, centreId: b.centreId,
      channel: b.phoneType === 'none' ? 'slip' : 'sms',
      textBn: renderTemplate('RCPT_CORRECTED', { name: b.nameBn, oldAmount: original.amount, newAmount, remaining: acc.remaining }),
      relatedEventId: replacement.id, audio: null, createdAt: nowISO(), targetDateISO: todayISO(), simulated: true,
    });
    useStore.getState().markScript('corrected');
    nudgeSync(300);
    return true;
  },
  saveCash({ counts, coins }) {
    const st = useStore.getState();
    const counted = countTotal(counts, coins);
    const expectedPhone = expectedCash(director.phoneViewEvents(st, 'rina'), 'u-rina', todayISO());
    const record = {
      id: `cash-${st.seq.cash + 1}`, officerId: 'u-rina', dayISO: todayISO(), counted, expectedPhone,
      variance: counted - expectedPhone, counts, coins, state: 'saved', createdAt: nowISO(),
    };
    st.cashAdd('rina', record);
    nudgeSync(1000);
    return record;
  },
  async generatePlan({ regenerate = false } = {}) {
    const st = useStore.getState();
    await new Promise((r) => setTimeout(r, st.network.speed === 'fast' ? 1250 : 2500));
    const disaster = director.activeDisasterCentreIds(useStore.getState());
    let variant = 'A';
    if (disaster.includes('c-02')) variant = 'C';
    else if (regenerate) variant = st.phones.rina.plan?.variant === 'A' ? 'B' : 'A';
    const v = visitPlans[variant];
    let items = v.items.map((it, i) => ({ ...it, id: `pi-${i + 1}`, centreId: useStore.getState().reference.borrowerById[it.borrowerId].centreId, order: i }));
    if (v.welfareForAllInDisasterCentre) {
      const welfare = useStore.getState().reference.borrowers
        .filter((b) => b.centreId === v.disasterCentreId)
        .map((b, i) => ({ id: `pi-w${i + 1}`, borrowerId: b.id, centreId: b.centreId, action: 'welfare', reasonBn: 'বন্যায় খোঁজখবর নিন', order: i }));
      items = [...welfare, ...items.map((it, i) => ({ ...it, order: welfare.length + i }))];
    }
    const plan = {
      id: `plan-${useStore.getState().seq.plan + 1}`, variant, generatedAt: nowISO(), approvedAt: null,
      status: 'draft', summaryBn: v.summaryBn, centreOrder: v.centreOrder, items, edits: [],
    };
    useStore.getState().setPhonePlan('rina', plan);
    return plan;
  },
  editPlan(patch) {
    const st = useStore.getState();
    const plan = st.phones.rina.plan;
    if (!plan) return null;
    const next = { ...plan, ...patch, edits: [...plan.edits, { at: nowISO(), patch: Object.keys(patch) }] };
    st.setPhonePlan('rina', next);
    return next;
  },
  approvePlan() {
    const st = useStore.getState();
    const plan = st.phones.rina.plan;
    if (!plan) return null;
    const approved = { ...plan, status: 'approved', approvedAt: nowISO() };
    st.setPhonePlan('rina', approved);
    st.setApprovedPlan(approved);
    st.markScript('planApproved');
    return approved;
  },
  rejectPlan() {
    useStore.getState().setPhonePlan('rina', null);
  },
  async generateBrief() {
    const st = useStore.getState();
    await new Promise((r) => setTimeout(r, st.network.speed === 'fast' ? 1000 : 2000));
    const numbers = repo.lastWeekNumbers();
    const rb = repo.replanBudget();
    numbers._raw.replanCount = rb.activeReplans;
    numbers._raw.replanDeferred = rb.weeks[0].deferred;
    const replanSentence = ` কিস্তি সহায়ক: ${toBnDigits(rb.activeReplans)}টি অনুমোদিত, ${toBnDigits(rb.weeks[0].deferred)} টাকা স্থগিত।`;
    const textBn = briefTemplate.sentences.map((s) => fillSlots(s, numbers)).join(' ') + replanSentence;
    const brief = { id: `brief-${useStore.getState().seq.brief + 1}`, generatedAt: nowISO(), textBn, verified: true, wrong: false, numbers };
    useStore.getState().setBrief(brief);
    useStore.getState().markScript('brief');
    return brief;
  },
  lastWeekNumbers() {
    const series = repo.weeklySeries();
    const last = series.find((s) => s.offset === 1);
    const k = repo.kpis();
    return {
      weekCollected: toBnDigits(last.paid), weekDue: toBnDigits(last.due), weekPct: toBnDigits(last.pct),
      arrears: toBnDigits(k.arrears), arrearsCount: toBnDigits(k.arrearsCount),
      support: toBnDigits(k.support), watch: toBnDigits(k.watch), cumulativePct: toBnDigits(k.cumulativePct),
      _raw: { weekCollected: last.paid, weekDue: last.due, weekPct: last.pct, arrears: k.arrears, arrearsCount: k.arrearsCount, support: k.support, watch: k.watch, cumulativePct: k.cumulativePct },
    };
  },
  showWrongDraft() {
    const st = useStore.getState();
    const numbers = repo.lastWeekNumbers();
    const textBn = fillSlots(briefTemplate.wrongDraft, numbers);
    st.setBrief({ ...(st.serverSide.brief || {}), id: 'brief-wrong', generatedAt: nowISO(), textBn, verified: false, wrong: true, numbers });
  },
  verifyBrief() {
    const brief = useStore.getState().serverSide.brief;
    if (!brief) return { ok: true, wrong: [] };
    const expected = Object.values(brief.numbers._raw).map(String);
    const found = (toAsciiDigits(brief.textBn).match(/\d[\d,]*/g) || []).map((s) => s.replace(/,/g, ''));
    const wrong = found.filter((n) => !expected.includes(n));
    return { ok: wrong.length === 0, wrong };
  },
  sendBalanceSms({ senderBorrowerId, text }) {
    const st = useStore.getState();
    const code = parseBalanceCode(text);
    const push = (kind, template, borrowerId, textBn, channel = 'sms') => {
      const n = useStore.getState().seq.message + 1;
      useStore.getState().addMessage({ id: `m-${n}`, kind, template, borrowerId, centreId: borrowerId ? st.reference.borrowerById[borrowerId].centreId : null, channel, textBn, relatedEventId: null, audio: null, createdAt: nowISO(), targetDateISO: todayISO(), simulated: true });
    };
    push('inbound', 'INBOUND', senderBorrowerId, text);
    if (!code) {
      push('usage_help', 'USAGE_HELP', senderBorrowerId, renderTemplate('USAGE_HELP', {}));
      return { kind: 'usage' };
    }
    const owner = st.reference.borrowers.find((b) => b.passbookCode === `TK${code}`);
    if (!owner || owner.id !== senderBorrowerId) {
      push('privacy_reply', 'PRIVACY_REPLY', senderBorrowerId, renderTemplate('PRIVACY_REPLY', {}));
      return { kind: 'privacy' };
    }
    const acc = repo.account(owner.id, 'server');
    const textBn = renderTemplate('BALANCE_REPLY', {
      code: owner.passbookCode, remaining: acc.remaining,
      nextAmount: acc.nextDue?.amount || 0, arrears: acc.arrears,
      date: acc.nextDue ? formatDate(acc.nextDue.date, 'bn', { withWeekday: false }) : '—', savings: acc.savings,
    });
    push('balance_reply', 'BALANCE_REPLY', owner.id, textBn);
    return { kind: 'balance', textBn };
  },
  exportCsv(monthISO = '2026-12') {
    const rows = repo.csvRows(monthISO);
    const csv = buildCsv(CSV_COLUMNS, rows);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `takarkhobor_sirajganj_${monthISO}_sample.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return rows.length;
  },

  /* ---------- director ---------- */
  director: {
    ...director,
    setMode: (mode) => useStore.getState().setNetworkMode(mode),
    setColdStart: (on) => useStore.getState().setColdStart(on),
    setSpeed: (speed) => useStore.getState().setSpeed(speed),
    reset: () => director.resetEverything(),
  },
};

if (LIVE) {
  Object.assign(repo, liveRepo);
  repo.director = liveDirector(repo.director);
  repoRef.current = repo;
}

function fillSlots(sentence, numbers) {
  return sentence.replace(/\{\{(\w+)\}\}/g, (_, key) => String(numbers[key] ?? ''));
}

export default repo;
