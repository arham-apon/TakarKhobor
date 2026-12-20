/**
 * In-memory Zustand store (plan 4.1), split into slices.
 * THE key rule: ledger events are only ever appended. There is no action that
 * edits or deletes one; corrections are new reversing events. Queue items may
 * change state and may be removed only while `saved`.
 */
import { create } from 'zustand';
import { buildInitialState } from '@/mock/engine/bootstrap';

function bump(state) {
  return { rev: state.rev + 1 };
}

export const useStore = create((set, get) => ({
  ...buildInitialState(),

  /* ---- reference slice: read-only after startup ---- */

  /* ---- serverLedger slice (append-only) ---- */
  appendServer(events) {
    set((s) => ({ ...bump(s), serverLedger: [...s.serverLedger, ...events] }));
  },

  /* ---- serverSide slice ---- */
  addConflict(conflict) {
    set((s) => ({ ...bump(s), seq: { ...s.seq, conflict: s.seq.conflict + 1 }, serverSide: { ...s.serverSide, conflicts: [...s.serverSide.conflicts, conflict] } }));
  },
  patchConflict(id, patch) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, conflicts: s.serverSide.conflicts.map((c) => (c.id === id ? { ...c, ...patch } : c)) } }));
  },
  addFlag(flag) {
    set((s) => ({ ...bump(s), seq: { ...s.seq, flag: s.seq.flag + 1 }, serverSide: { ...s.serverSide, guardFlags: [...s.serverSide.guardFlags, flag] } }));
  },
  patchFlag(id, patch) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, guardFlags: s.serverSide.guardFlags.map((f) => (f.id === id ? { ...f, ...patch } : f)) } }));
  },
  addMessage(message) {
    set((s) => ({ ...bump(s), seq: { ...s.seq, message: s.seq.message + 1 }, serverSide: { ...s.serverSide, messages: [...s.serverSide.messages, message] } }));
  },
  addCashRecord(record) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, cashRecords: [...s.serverSide.cashRecords, record] } }));
  },
  addDisaster(event) {
    set((s) => ({ ...bump(s), seq: { ...s.seq, disaster: s.seq.disaster + 1 }, serverSide: { ...s.serverSide, disasterEvents: [...s.serverSide.disasterEvents, event] } }));
  },
  endDisaster(centreId, atISO) {
    set((s) => ({
      ...bump(s),
      serverSide: { ...s.serverSide, disasterEvents: s.serverSide.disasterEvents.map((d) => (d.centreId === centreId && !d.endedAt ? { ...d, endedAt: atISO } : d)) },
    }));
  },
  addPauses(pauses) {
    set((s) => ({ ...bump(s), seq: { ...s.seq, pause: s.seq.pause + pauses.length }, serverSide: { ...s.serverSide, pauses: [...s.serverSide.pauses, ...pauses] } }));
  },
  setApprovedPlan(plan) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, approvedPlan: plan } }));
  },
  setBrief(brief) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, brief } }));
  },
  /* ---- Feature #21: append-only amendments + proposals ---- */
  addAmendment(amendment) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, amendments: [...s.serverSide.amendments, amendment] } }));
  },
  setProposals(proposals) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, proposals } }));
  },
  patchProposal(id, patch) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, proposals: s.serverSide.proposals.map((p) => (p.id === id ? { ...p, ...patch } : p)) } }));
  },
  setReplanCeiling(pct) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, replanCeilingPct: pct } }));
  },
  revealNightBurst() {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, nightBurstRevealed: true } }));
  },

  /* ---- phones slice ---- */
  phoneQueueAdd(phoneId, item) {
    set((s) => ({
      ...bump(s),
      seq: { ...s.seq, queue: s.seq.queue + 1 },
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], queue: [...s.phones[phoneId].queue, item] } },
    }));
  },
  phoneQueueSetState(phoneId, itemId, state, resultNote = null) {
    set((s) => ({
      ...bump(s),
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], queue: s.phones[phoneId].queue.map((q) => (q.id === itemId ? { ...q, state, resultNote } : q)) } },
    }));
  },
  /** Undo is allowed only while the item is still `saved` on the phone. */
  phoneQueueRemove(phoneId, itemId) {
    const item = get().phones[phoneId].queue.find((q) => q.id === itemId);
    if (!item || item.state !== 'saved') return false;
    set((s) => ({
      ...bump(s),
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], queue: s.phones[phoneId].queue.filter((q) => q.id !== itemId) } },
    }));
    return true;
  },
  phoneSnapshotSet(phoneId, snapshot, atISO) {
    set((s) => ({
      ...bump(s),
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], snapshot, snapshotAt: atISO, lastSyncAt: atISO } },
    }));
  },
  voiceAdd(phoneId, clip) {
    set((s) => ({
      ...bump(s),
      seq: { ...s.seq, voice: s.seq.voice + 1 },
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], voiceQueue: [...s.phones[phoneId].voiceQueue, clip] } },
    }));
  },
  voiceSetState(phoneId, clipId, state, patch = {}) {
    set((s) => ({
      ...bump(s),
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], voiceQueue: s.phones[phoneId].voiceQueue.map((v) => (v.id === clipId ? { ...v, state, ...patch } : v)) } },
    }));
  },
  voiceRemove(phoneId, clipId) {
    set((s) => ({
      ...bump(s),
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], voiceQueue: s.phones[phoneId].voiceQueue.filter((v) => v.id !== clipId) } },
    }));
  },
  cashAdd(phoneId, record) {
    set((s) => ({
      ...bump(s),
      seq: { ...s.seq, cash: s.seq.cash + 1 },
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], cashQueue: [...s.phones[phoneId].cashQueue, record] } },
    }));
  },
  cashSetState(phoneId, recordId, state) {
    set((s) => ({
      ...bump(s),
      phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], cashQueue: s.phones[phoneId].cashQueue.map((c) => (c.id === recordId ? { ...c, state } : c)) } },
    }));
  },
  setPhonePlan(phoneId, plan) {
    set((s) => ({ ...bump(s), phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], plan } } }));
  },

  /* ---- network slice ---- */
  setBrowserOnline(online) {
    set((s) => ({ ...bump(s), network: { ...s.network, browserOnline: online } }));
  },
  setNetworkMode(mode) {
    set((s) => ({ ...bump(s), network: { ...s.network, mode, flakyFailedOnce: false } }));
  },
  setColdStart(on) {
    set((s) => ({ ...bump(s), network: { ...s.network, coldStart: on } }));
  },
  setSpeed(speed) {
    set((s) => ({ ...bump(s), network: { ...s.network, speed } }));
  },
  markFlakyFailed() {
    set((s) => ({ ...bump(s), network: { ...s.network, flakyFailedOnce: true } }));
  },

  /* ---- ui slice ---- */
  setPersona(persona) {
    set((s) => ({ ui: { ...s.ui, persona } }));
  },
  setLang(lang) {
    set((s) => ({ ui: { ...s.ui, lang } }));
  },
  setDirectorOpen(open) {
    set((s) => ({ ui: { ...s.ui, directorOpen: open } }));
  },
  pushToast(toast) {
    set((s) => ({ ui: { ...s.ui, toasts: [...s.ui.toasts, { id: `t-${s.rev}-${s.ui.toasts.length}`, ...toast }] } }));
  },
  dismissToast(id) {
    set((s) => ({ ui: { ...s.ui, toasts: s.ui.toasts.filter((t) => t.id !== id) } }));
  },
  markScript(key) {
    set((s) => (s.ui.script[key] ? s : { ui: { ...s.ui, script: { ...s.ui.script, [key]: true } } }));
  },
  setWindowsConnected(n) {
    set((s) => ({ ui: { ...s.ui, windowsConnected: n } }));
  },
  pushEntryTiming(ms) {
    set((s) => ({ entryTimings: [...s.entryTimings, ms] }));
  },

  /* ---- live mode (real API) ---- */
  live: { status: 'idle', error: null, role: null, loadedAt: null, dashboard: null, radarMeta: null, budget: null, passbooks: {}, busy: {} },
  /** Replace whole slices with server data (live mode only). */
  hydrate(patch) {
    set((s) => ({ ...bump(s), ...patch }));
  },
  setLive(patch) {
    set((s) => ({ ...bump(s), live: { ...s.live, ...patch } }));
  },
  patchServerSide(patch) {
    set((s) => ({ ...bump(s), serverSide: { ...s.serverSide, ...patch } }));
  },
  patchPhone(phoneId, patch) {
    set((s) => ({ ...bump(s), phones: { ...s.phones, [phoneId]: { ...s.phones[phoneId], ...patch } } }));
  },

  /* ---- reset ---- */
  resetAll() {
    set(() => ({ ...buildInitialState() }));
  },
}));

export function effectiveConnectivity(network) {
  if (network.mode === 'online') return 'online';
  if (network.mode === 'offline') return 'offline';
  if (network.mode === 'flaky') return 'flaky';
  return network.browserOnline ? 'online' : 'offline';
}

export function isOnline(network) {
  return effectiveConnectivity(network) !== 'offline';
}
