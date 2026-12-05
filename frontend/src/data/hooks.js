/**
 * React hooks over the Repo seam (plan 1.3). Screens never import mock/ or the
 * store directly for data; they use these hooks and `useRepo()` for mutations.
 */
import { useSyncExternalStore, useMemo } from 'react';
import { useStore } from '@/store';
import repo from '@/data/repo';
import { subscribe, getSnapshot } from '@/lib/clock/demoClock';

export function useRepo() {
  return repo;
}

export function useDemoNow() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function useReference() {
  return useStore((s) => s.reference);
}
export function useCentres() {
  return useStore((s) => s.reference.centres);
}
export function useBorrowers(centreId) {
  // Selector must return a STABLE reference (zustand v5 / useSyncExternalStore),
  // so select the whole array and filter in a memo.
  const all = useStore((s) => s.reference.borrowers);
  return useMemo(() => all.filter((b) => !centreId || b.centreId === centreId), [all, centreId]);
}
export function useBorrower(id) {
  return useStore((s) => s.reference.borrowerById[id]);
}
export function useRev() {
  return useStore((s) => s.rev);
}

/** Derived account for one borrower; recomputed only when the ledger/queue changes. */
export function useAccount(borrowerId, view = 'server') {
  const rev = useRev();
  return useMemo(() => (borrowerId ? repo.account(borrowerId, view) : null), [borrowerId, view, rev]);
}

export function useCentreSummary(centreId, view = 'phone') {
  const rev = useRev();
  return useMemo(() => repo.centreSummary(centreId, view), [centreId, view, rev]);
}

export function useQueue(phoneId = 'rina') {
  return useStore((s) => s.phones[phoneId].queue);
}
export function usePhone(phoneId = 'rina') {
  return useStore((s) => s.phones[phoneId]);
}
export function useVoiceQueue(phoneId = 'rina') {
  return useStore((s) => s.phones[phoneId].voiceQueue);
}
export function useCashQueue(phoneId = 'rina') {
  return useStore((s) => s.phones[phoneId].cashQueue);
}
export function useUnsyncedCount(phoneId = 'rina') {
  const queue = useQueue(phoneId);
  const voice = useVoiceQueue(phoneId);
  return queue.filter((q) => ['saved', 'syncing', 'conflict'].includes(q.state)).length
    + voice.filter((v) => v.state === 'pending_transcription').length;
}

export function useNetwork() {
  return useStore((s) => s.network);
}
export function useEffectiveNetwork() {
  const n = useNetwork();
  return useMemo(() => repo.network(), [n]);
}

export function useMessages() {
  return useStore((s) => s.serverSide.messages);
}
export function useConflicts() {
  return useStore((s) => s.serverSide.conflicts);
}
export function useFlags() {
  const flags = useStore((s) => s.serverSide.guardFlags);
  const model = useStore((s) => s.serverSide.modelFlags);
  const revealed = useStore((s) => s.serverSide.nightBurstRevealed);
  return useMemo(() => [...flags, ...(revealed ? model : [])], [flags, model, revealed]);
}
export function useCashRecords() {
  return useStore((s) => s.serverSide.cashRecords);
}
export function useCashGaps() {
  const rev = useRev();
  return useMemo(() => repo.cashGaps(), [rev]);
}
export function useDisasterEvents() {
  return useStore((s) => s.serverSide.disasterEvents);
}
export function useDisasterCentreIds() {
  const events = useDisasterEvents();
  return useMemo(() => events.filter((d) => !d.endedAt).map((d) => d.centreId), [events]);
}
export function usePauses() {
  const amendments = useStore((s) => s.serverSide.amendments);
  return useMemo(() => {
    const revoked = new Set(amendments.filter((a) => a.type === 'revocation').map((a) => a.targetId));
    return amendments
      .filter((a) => a.type === 'disaster_hold' && a.status === 'approved' && !revoked.has(a.id))
      .map((a) => ({ ...a, weeksCount: a.weeks.length }));
  }, [amendments]);
}
export function useProposals() {
  return useStore((s) => s.serverSide.proposals);
}
export function useAmendments() {
  return useStore((s) => s.serverSide.amendments);
}
export function useReplanCeiling() {
  return useStore((s) => s.serverSide.replanCeilingPct);
}

export function useRiskList() {
  const rev = useRev();
  return useMemo(() => repo.riskList(), [rev]);
}
export function useKpis() {
  const rev = useRev();
  return useMemo(() => repo.kpis(), [rev]);
}
export function useWeeklySeries() {
  const rev = useRev();
  return useMemo(() => repo.weeklySeries(), [rev]);
}
export function usePlan(phoneId = 'rina') {
  return useStore((s) => s.phones[phoneId].plan);
}
export function useApprovedPlan() {
  return useStore((s) => s.serverSide.approvedPlan);
}
export function useBrief() {
  return useStore((s) => s.serverSide.brief);
}

export function useToasts() {
  return useStore((s) => s.ui.toasts);
}
export function usePersona() {
  return useStore((s) => s.ui.persona);
}
export function useLang() {
  return useStore((s) => s.ui.lang);
}
export function useDirectorOpen() {
  return useStore((s) => s.ui.directorOpen);
}
export function useScript() {
  return useStore((s) => s.ui.script);
}
export function useEntryTimings() {
  return useStore((s) => s.entryTimings);
}

export function usePassbook(token, hash) {
  const rev = useRev();
  return useMemo(() => repo.passbook(token, hash), [token, hash, rev]);
}
