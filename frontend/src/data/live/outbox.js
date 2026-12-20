/**
 * Live sync worker. Entries are saved to the phone first (the same queue the demo
 * uses, persisted to localStorage), then sent to POST /sync/collections when the
 * network allows. The server is idempotent on client_tx_id, so retries are safe.
 */
import { useStore, isOnline } from '@/store';
import { nowISO, todayISO } from '@/lib/clock/demoClock';
import { dateISO } from '@/lib/bn';
import { api } from '@/data/live/api';
import { getSession, saveLocal, loadLocal } from '@/data/live/session';
import { uuidOf, mapCashRecord } from '@/data/live/mapper';

const PHONE = 'rina'; // the demo store's "my phone" slot; it holds whoever is signed in
let running = false;
let onSynced = null;

/** Called after a successful sync so the caller can refresh the offline pack. */
export function setOnSynced(fn) {
  onSynced = fn;
}

export function deviceId() {
  let id = loadLocal('tk.device.v1');
  if (!id) {
    id = `web-${globalThis.crypto?.randomUUID?.().slice(0, 8) ?? Math.random().toString(36).slice(2, 10)}`;
    saveLocal('tk.device.v1', id);
  }
  return id;
}

/* ---------- persistence: unsynced work survives a reload ---------- */

const outboxKey = () => `tk.outbox.v1.${getSession()?.user?.id || 'anon'}`;

export function persistOutbox() {
  const phone = useStore.getState().phones[PHONE];
  // unsynced work always; today's finished items too, so the Sync screen keeps its history
  const day = todayISO();
  const keep = (q) => (q.state !== 'synced' && q.state !== 'discarded') || dateISO(q.createdAt) === day;
  saveLocal(outboxKey(), {
    queue: phone.queue.filter(keep),
    cashQueue: phone.cashQueue.filter((c) => c.state === 'saved' || c.dayISO === day),
    savedAt: nowISO(),
  });
}

export function restoreOutbox() {
  const saved = loadLocal(outboxKey());
  if (!saved) return;
  const queue = (saved.queue || []).map((q) => (q.state === 'syncing' ? { ...q, state: 'saved' } : q));
  useStore.getState().patchPhone(PHONE, { queue, cashQueue: saved.cashQueue || [] });
}

let persistTimer = null;
export function watchOutbox() {
  let last = null;
  return useStore.subscribe((s) => {
    const p = s.phones[PHONE];
    if (p === last) return;
    last = p;
    clearTimeout(persistTimer);
    persistTimer = setTimeout(persistOutbox, 250);
  });
}

/* ---------- the worker ---------- */

const ENTRY_TYPE = {
  instalment_payment: 'instalment_payment',
  advance_payment: 'instalment_payment',
  short_payment: 'short_payment',
  missed_marker: 'missed_marker',
  savings_deposit: 'savings_deposit',
};
const SOURCE = { tap: 'tap', swipe: 'tap', voice: 'voice', text: 'text' };

function toWire(ev) {
  const loanId = uuidOf('loan', ev.loanId);
  const borrowerId = uuidOf('borrower', ev.borrowerId);
  if (!loanId || !borrowerId || !ENTRY_TYPE[ev.type]) return null;
  return {
    client_tx_id: ev.clientTxId,
    loan_id: loanId,
    borrower_id: borrowerId,
    week_no: ev.week,
    entry_type: ENTRY_TYPE[ev.type],
    amount_bdt: ev.amount,
    stated_remaining_bdt: ev.statedRemaining ?? null,
    source: SOURCE[ev.source] || 'tap',
    recorded_at_device: ev.recordedAt,
    note: ev.note ? String(ev.note).slice(0, 200) : null,
    device_id: deviceId(),
  };
}

function setState(item, state, note = null) {
  useStore.getState().phoneQueueSetState(PHONE, item.id, state, note);
}

async function sendEntries(items) {
  const st = useStore.getState();
  const wire = [];
  const byTx = new Map();
  for (const q of items) {
    const w = toWire(q.event);
    if (!w) {
      setState(q, 'discarded', 'এই ঋণটি সার্ভারে পাওয়া যায়নি');
      continue;
    }
    wire.push(w);
    byTx.set(w.client_tx_id, q);
  }
  if (!wire.length) return false;
  wire.forEach((w) => setState(byTx.get(w.client_tx_id), 'syncing'));
  let res;
  try {
    res = await api.post('/sync/collections', { device_id: deviceId(), entries: wire });
  } catch (err) {
    wire.forEach((w) => setState(byTx.get(w.client_tx_id), 'saved'));
    if (!err.isNetwork) st.pushToast({ kind: 'error', textBn: err.messageBn });
    throw err;
  }
  let flagged = 0;
  for (const r of res.data.results) {
    const q = byTx.get(r.client_tx_id);
    if (!q || !r) continue;
    if (r.result === 'accepted' || r.result === 'duplicate_replay') {
      if (r.flags?.length) flagged += 1;
      setState(q, 'synced', r.result === 'duplicate_replay' ? 'duplicate_replay' : r.message_bn || null);
    } else if (r.result === 'conflict') {
      setState(q, 'conflict', r.message_bn || 'ম্যানেজার দেখবেন');
      useStore.getState().markScript('conflict');
    } else {
      setState(q, 'discarded', r.message_bn || 'সার্ভার গ্রহণ করেনি');
    }
  }
  useStore.getState().markScript('entrySynced');
  if (flagged) useStore.getState().pushToast({ kind: 'info', textBn: `${flagged}টি এন্ট্রি ম্যানেজার যাচাই করবেন` });
  return true;
}

async function sendCash(records) {
  for (const c of records) {
    try {
      const res = await api.post('/cash-reconciliations', {
        client_tx_id: c.clientTxId,
        collection_date: c.dayISO,
        denomination_counts: Object.fromEntries(Object.entries(c.counts || {}).filter(([, n]) => Number(n) > 0).map(([d, n]) => [String(d), Number(n)])),
        coins_and_small_bdt: Number(c.coins) || 0,
        client_expected_bdt: c.expectedPhone,
      });
      useStore.getState().cashSetState(PHONE, c.id, 'synced');
      useStore.getState().addCashRecord({ ...c, ...mapCashRecord({ ...res.data, officer_id: getSession()?.user?.id }), id: c.id, state: 'synced' });
    } catch (err) {
      if (err.isNetwork) throw err;
      useStore.getState().cashSetState(PHONE, c.id, 'synced');
      useStore.getState().pushToast({ kind: 'error', textBn: err.messageBn });
    }
  }
}

/** The sync driver plugged into the demo engine's runSync(). */
export async function liveSync() {
  if (running) return;
  const st = useStore.getState();
  if (!getSession() || getSession().user.role !== 'officer') return;
  if (!isOnline(st.network)) return;
  const phone = st.phones[PHONE];
  const saved = phone.queue.filter((q) => q.state === 'saved').slice(0, 100);
  const cash = phone.cashQueue.filter((c) => c.state === 'saved');
  if (!saved.length && !cash.length) return;
  running = true;
  let changed = false;
  try {
    if (saved.length) changed = (await sendEntries(saved)) || changed;
    if (cash.length) {
      await sendCash(cash);
      changed = true;
    }
    useStore.getState().phoneSnapshotSet(PHONE, useStore.getState().phones[PHONE].snapshot, nowISO());
    useStore.getState().markScript('synced');
    if (changed && onSynced) await onSynced();
  } catch {
    /* offline or server asleep: everything stays saved on the phone */
  } finally {
    running = false;
    persistOutbox();
  }
}

export const today = () => todayISO();
