/**
 * Sync simulator (plan 4.3): plays the phone's sync worker AND a minimal stand-in
 * server. Four-state lifecycle, idempotent replay check, conflict injection,
 * live rule checks, receipts, snapshot refresh. Deleted after 11 Dec.
 */
import { useStore, isOnline, effectiveConnectivity } from '@/store';
import { nowISO } from '@/lib/clock/demoClock';
import { dateISO } from '@/lib/bn';
import { mulberry32, between } from '@/mock/engine/seededRandom';
import { dueForWeek } from '@/domain/schedule';
import { deriveAccount } from '@/domain/ledger';
import { checkEntry } from '@/domain/guard';
import { expectedCash } from '@/domain/cash';
import { renderTemplate, receiptTemplateFor } from '@/domain/messages';

const SEED = 20261221;
let rng = mulberry32(SEED);
let running = false;
let interval = null;
let nudgeTimer = null;

export function resetEngine() {
  rng = mulberry32(SEED);
  running = false;
}

function latency(ms) {
  return useStore.getState().network.speed === 'fast' ? ms / 2 : ms;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pausedWeeksFor(st, borrowerId) {
  return st.serverSide.pauses.filter((p) => p.borrowerId === borrowerId).flatMap((p) => p.weeks);
}

function serverAccept(phoneId, item) {
  const st = useStore.getState();
  const ev = item.event;
  const ref = st.reference;

  // 1. Replay check — idempotency.
  if (st.serverLedger.some((e) => e.clientTxId === ev.clientTxId)) {
    st.phoneQueueSetState(phoneId, item.id, 'synced', 'duplicate_replay');
    return;
  }
  // 2. Conflict check — a non-reversed entry for the same loan+week by another officer.
  const committed = st.serverLedger.find(
    (e) => e.loanId === ev.loanId && e.week === ev.week && e.officerId !== ev.officerId && !e.reversed
      && ['instalment_payment', 'short_payment', 'missed_marker', 'advance_payment'].includes(e.type),
  );
  if (committed) {
    const n = st.seq.conflict + 1;
    st.addConflict({
      id: `cf-${n}`,
      borrowerId: ev.borrowerId,
      loanId: ev.loanId,
      week: ev.week,
      committedEventId: committed.id,
      committedEvent: committed,
      incomingQueueItemId: item.id,
      incomingPhoneId: phoneId,
      incomingEvent: ev,
      committedOfficerId: committed.officerId,
      incomingOfficerId: ev.officerId,
      status: 'open',
      decision: null,
      note: '',
      createdAt: nowISO(),
      resolvedAt: null,
    });
    st.phoneQueueSetState(phoneId, item.id, 'conflict', 'ম্যানেজার দেখবেন');
    st.markScript('conflict');
    return;
  }
  // 3. Append with a received-at stamp.
  st.appendServer([{ ...ev, receivedAt: nowISO() }]);

  // 4. Live rule checks.
  const centre = ref.centreById[ev.centreId];
  const officer = ref.userById[ev.officerId];
  const disasterActive = st.serverSide.disasterEvents.some((d) => d.centreId === centre.id && !d.endedAt);
  const due = dueForWeek(ref.schedules[ev.borrowerId], ev.week);
  for (const f of checkEntry(ev, { due, centre, officer, disasterActive })) {
    const n = useStore.getState().seq.flag + 1;
    useStore.getState().addFlag({
      id: `gf-r${n}`, layer: 'rule', rule: f.rule, eventId: ev.id, borrowerId: ev.borrowerId,
      officerId: ev.officerId, centreId: ev.centreId, week: ev.week, amount: ev.amount,
      reasonBn: f.reasonBn, reasonEn: f.reasonEn, status: 'open', note: '', createdAt: nowISO(),
    });
  }

  // 5. Receipt for appended payments only.
  if (['instalment_payment', 'short_payment', 'advance_payment'].includes(ev.type)) {
    const after = useStore.getState();
    const borrower = ref.borrowerById[ev.borrowerId];
    const events = after.serverLedger.filter((e) => e.borrowerId === ev.borrowerId);
    const acc = deriveAccount(events, ref.schedules[ev.borrowerId], ref.currentWeeks[ev.borrowerId], { pausedWeeks: pausedWeeksFor(after, ev.borrowerId) });
    const day = dateISO(ev.recordedAt);
    const savings = events.filter((e) => e.type === 'savings_deposit' && dateISO(e.recordedAt) === day).reduce((s, e) => s + e.amount, 0);
    const template = receiptTemplateFor(ev, savings);
    const textBn = renderTemplate(template, { name: borrower.nameBn, amount: ev.amount, remaining: acc.weekRemaining, savings });
    const n = after.seq.message + 1;
    after.addMessage({
      id: `m-${n}`, kind: 'receipt', template, borrowerId: borrower.id, centreId: borrower.centreId,
      channel: borrower.phoneType === 'none' ? 'slip' : 'sms',
      textBn: borrower.phoneType === 'none' ? `ফোন নেই — স্লিপ দিন। ${textBn}` : textBn,
      relatedEventId: ev.id, audio: null, createdAt: nowISO(), targetDateISO: day, simulated: true,
    });
  }
  st.phoneQueueSetState(phoneId, item.id, 'synced');
  useStore.getState().markScript('entrySynced');
}

/** Live mode swaps the simulator for the real sync worker (src/data/live/outbox.js). */
let driver = null;
export function setSyncDriver(fn) {
  driver = fn;
}

export async function runSync(phoneId = 'rina') {
  if (driver) return driver(phoneId);
  if (running) return;
  const s0 = useStore.getState();
  if (!isOnline(s0.network)) return;
  const phone = s0.phones[phoneId];
  const saved = phone.queue.filter((q) => q.state === 'saved').slice(0, 50);
  const hasVoice = phone.voiceQueue.some((v) => v.state === 'pending_transcription');
  const hasCash = phone.cashQueue.some((c) => c.state === 'saved');
  if (!saved.length && !hasVoice && !hasCash) return;
  running = true;
  try {
    if (s0.network.coldStart) {
      s0.pushToast({ kind: 'info', textBn: 'সার্ভার চালু হচ্ছে… আপনার কাজ ফোনে সংরক্ষিত আছে' });
      await wait(latency(6000));
      useStore.getState().setColdStart(false);
    }
    if (saved.length) {
      saved.forEach((q) => useStore.getState().phoneQueueSetState(phoneId, q.id, 'syncing'));
      await wait(latency(between(rng, 800, 1500)));
      const st = useStore.getState();
      const conn = effectiveConnectivity(st.network);
      if (conn === 'offline' || (conn === 'flaky' && !st.network.flakyFailedOnce)) {
        if (conn === 'flaky') st.markFlakyFailed();
        saved.forEach((q) => useStore.getState().phoneQueueSetState(phoneId, q.id, 'saved'));
      } else {
        for (const q of saved) serverAccept(phoneId, q);
      }
    }
    for (const v of useStore.getState().phones[phoneId].voiceQueue.filter((x) => x.state === 'pending_transcription')) {
      if (!isOnline(useStore.getState().network)) break;
      await wait(latency(1200));
      useStore.getState().voiceSetState(phoneId, v.id, 'needs_confirmation');
      useStore.getState().markScript('voiceTranscribed');
    }
    for (const c of useStore.getState().phones[phoneId].cashQueue.filter((x) => x.state === 'saved')) {
      if (!isOnline(useStore.getState().network)) break;
      await wait(latency(400));
      const st = useStore.getState();
      const expectedServer = expectedCash(st.serverLedger, c.officerId, c.dayISO);
      st.addCashRecord({ ...c, state: 'synced', expectedServer, varianceServer: c.counted - expectedServer });
      st.cashSetState(phoneId, c.id, 'synced');
    }
    const st2 = useStore.getState();
    const centreIds = st2.reference.userById[st2.phones[phoneId].officerId].centreIds;
    st2.phoneSnapshotSet(phoneId, st2.serverLedger.filter((e) => centreIds.includes(e.centreId)), nowISO());
    st2.markScript('synced');
  } finally {
    running = false;
  }
}

export function nudgeSync(delay = 3000) {
  if (typeof window === 'undefined') return;
  if (nudgeTimer) clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => {
    if (isOnline(useStore.getState().network)) runSync('rina');
  }, latency(delay));
}

export function startEngine() {
  if (typeof window === 'undefined' || interval) return;
  window.addEventListener('online', () => {
    useStore.getState().setBrowserOnline(true);
    nudgeSync(500);
  });
  window.addEventListener('offline', () => useStore.getState().setBrowserOnline(false));
  interval = window.setInterval(() => {
    const st = useStore.getState();
    if (isOnline(st.network) && st.phones.rina.queue.some((q) => q.state === 'saved')) runSync('rina');
  }, 20000);
}

export function stopEngine() {
  if (interval) clearInterval(interval);
  if (nudgeTimer) clearTimeout(nudgeTimer);
  interval = null;
  nudgeTimer = null;
}
