/**
 * Startup bootstrap (plan 1.3): fixtures → expanded ledger → store initial state.
 * Also pre-flags the fixture typo week by running the real rule over history.
 */
import { buildReference, expandAll, snapshotFor, RINA_SNAPSHOT_AT, SHAPLA_SNAPSHOT_AT } from '@/mock/engine/expand';
import { addDaysISO } from '@/lib/bn';
import { REPLAN_CONFIG } from '@/domain/replan';
import { typoRule } from '@/domain/guard';
import { dueForWeek } from '@/domain/schedule';
import { todayISO } from '@/lib/clock/demoClock';
import guardModelFlags from '@/mock/scripts/guard-flags.json';

export function buildInitialState() {
  const today = todayISO();
  const ref = buildReference(today);
  const { events, nextId } = expandAll(ref, today);

  // Rule layer over fixture history: the ফাতেমা ৩০/৩০০ typo is pre-flagged at startup.
  const guardFlags = [];
  let flagN = 0;
  for (const e of events) {
    if (e.type !== 'short_payment') continue;
    const due = dueForWeek(ref.schedules[e.borrowerId], e.week);
    if (typoRule(e.amount, due)) {
      flagN += 1;
      guardFlags.push({
        id: `gf-r${flagN}`,
        layer: 'rule',
        rule: 'R2_AMOUNT_OUT_OF_BOUNDS',
        eventId: e.id,
        borrowerId: e.borrowerId,
        officerId: e.officerId,
        centreId: e.centreId,
        week: e.week,
        amount: e.amount,
        reasonBn: `সম্ভাব্য টাইপো: ${e.amount} টাকা (কিস্তি ${due} টাকার এক-দশমাংশ)`,
        reasonEn: `Possible typo: ${e.amount} (one tenth of the ${due} instalment)`,
        status: 'open',
        note: '',
        createdAt: e.recordedAt,
      });
    }
  }

  return {
    rev: 0,
    reference: ref,
    serverLedger: events,
    serverSide: {
      // Feature #21: two vouchers already approved last week (realistic history/budget).
      amendments: ['b-01-11', 'b-01-15'].map((id, i) => ({
        id: `am-seed-${i + 1}`,
        type: 'deferral_voucher',
        borrowerId: id,
        weeks: [ref.currentWeeks[id] - 1],
        recovery: null,
        reduced: null,
        startWeek: null,
        status: 'approved',
        proposalId: null,
        approvedAt: `${addDaysISO(today, -7)}T10:00:00+06:00`,
        note: 'গত সপ্তাহের অনুমোদিত ভাউচার',
      })),
      proposals: [],
      replanCeilingPct: REPLAN_CONFIG.ceilingPct,
      conflicts: [],
      guardFlags,
      modelFlags: guardModelFlags.map((f) => ({ ...f, createdAt: RINA_SNAPSHOT_AT })),
      nightBurstRevealed: false,
      cashRecords: [],
      messages: [],
      disasterEvents: [],
      pauses: [],
      approvedPlan: null,
      brief: null,
    },
    phones: {
      rina: {
        phoneId: 'rina',
        officerId: 'u-rina',
        deviceId: 'phone-rina-01',
        snapshot: snapshotFor(ref, events, 'u-rina', RINA_SNAPSHOT_AT),
        snapshotAt: RINA_SNAPSHOT_AT,
        lastSyncAt: RINA_SNAPSHOT_AT,
        queue: [],
        voiceQueue: [],
        cashQueue: [],
        plan: null,
      },
      shapla: {
        phoneId: 'shapla',
        officerId: 'u-shapla',
        deviceId: 'phone-shapla-02',
        snapshot: snapshotFor(ref, events, 'u-shapla', SHAPLA_SNAPSHOT_AT),
        snapshotAt: SHAPLA_SNAPSHOT_AT,
        lastSyncAt: SHAPLA_SNAPSHOT_AT,
        queue: [],
        voiceQueue: [],
        cashQueue: [],
        plan: null,
      },
    },
    network: {
      browserOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
      mode: 'auto',
      coldStart: false,
      speed: 'normal',
      flakyFailedOnce: false,
    },
    ui: {
      persona: null,
      officerPhone: 'rina',
      lang: 'bn',
      toasts: [],
      directorOpen: false,
      script: {},
      windowsConnected: 1,
    },
    seq: { event: nextId, queue: 0, voice: 0, cash: 0, conflict: 0, flag: flagN, message: 0, disaster: 0, pause: 0, plan: 0, brief: 0 },
    entryTimings: [],
  };
}
