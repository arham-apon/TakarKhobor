/**
 * LiveRepo: the same Repo interface the screens already use, backed by the real
 * TakarKhobor API. Reads come from the offline pack (bootstrap) plus a few live
 * endpoints; writes go to the API (collections go through the offline outbox).
 * Applied over DemoRepo with Object.assign when VITE_API_URL is set.
 */
import { useStore } from '@/store';
import { alignToServer, nowISO, todayISO } from '@/lib/clock/demoClock';
import { toBnDigits, toAsciiDigits } from '@/lib/bn';
import { api, errorText } from '@/data/live/api';
import { getSession, setSession } from '@/data/live/session';
import {
  mapPack, mapConflict, mapFlag, mapMessage, mapDisaster, mapRiskRow, mapProposal, mapPlan, mapKpis,
  mapSeries, mapBudget, mapLlp, mapBrief, mapPassbook, mapCashRecord, uuidOf, ref, ACTION_OUT, remember,
} from '@/data/live/mapper';
import { liveSync, setOnSynced, restoreOutbox, watchOutbox, persistOutbox } from '@/data/live/outbox';
import { setSyncDriver, nudgeSync } from '@/mock/engine/syncSimulator';
import { breakdownFor } from '@/domain/cash';

/** The merged repo (set by installLive) so helpers can call shared DemoRepo reads. */
export const repoRef = { current: null };

const PHONE = 'rina';
const S = () => useStore.getState();
const lang = () => S().ui.lang;
const toast = (kind, textBn) => S().pushToast({ kind, textBn });
const fail = (err) => toast('error', errorText(err, lang()));

let booted = false;
const inflight = new Set();
let unwatch = null;

/* ---------- loading ---------- */

async function loadPack() {
  const s = getSession();
  const path = s.user.role === 'manager' ? '/bootstrap/manager' : '/bootstrap/officer?full=1';
  const [health, pack] = await Promise.all([api.get('/health', { auth: false }), api.get(path)]);
  alignToServer(health.data.time, health.data.business_date);
  const meRef = ref(s.user.id) === s.user.id ? null : ref(s.user.id);
  const mapped = mapPack(pack.data, { branch: { id: s.user.branch_id, nameBn: s.user.branch_bn, nameEn: s.user.branch_en } });
  const me = pack.data.users.find((u) => u.id === s.user.id);
  const myRef = me?.ref || meRef || 'me';
  remember('user', myRef, s.user.id);
  const mine = mapped.events.filter((e) => mapped.reference.centreIds.includes(e.centreId));
  const prev = S().phones[PHONE];
  S().hydrate({
    reference: { ...mapped.reference, meRef: myRef },
    serverLedger: mapped.events,
    phones: {
      ...S().phones,
      [PHONE]: { ...prev, officerId: myRef, deviceId: 'web', snapshot: mine, snapshotAt: nowISO(), lastSyncAt: nowISO() },
    },
    serverSide: {
      ...S().serverSide,
      amendments: mapped.amendments,
      disasterEvents: mapped.disasterEvents,
      modelFlags: [],
      nightBurstRevealed: false,
      pauses: [],
    },
  });
  return pack.data;
}

async function loadMessages() {
  const res = await api.get('/messages/simulated?limit=200');
  S().patchServerSide({ messages: res.data.map(mapMessage).reverse() });
}

async function loadDisasters() {
  const res = await api.get('/disasters');
  S().patchServerSide({ disasterEvents: res.data.map(mapDisaster) });
}

async function loadProposals() {
  const res = await api.get('/replan/proposals');
  const amendments = S().serverSide.amendments;
  const arrearsOf = (id) => repoRef.current?.account(id, 'server')?.arrears ?? 0;
  S().patchServerSide({ proposals: res.data.map((p) => mapProposal(p, amendments)).map((p) => ({ ...p, arrears: arrearsOf(p.borrowerId) })) });
}

async function loadPlan() {
  const res = await api.get('/visit-plans/today');
  const plan = mapPlan(res.data.plan);
  S().patchPhone(PHONE, { plan: plan && plan.status !== 'rejected' ? plan : null });
  S().patchServerSide({ approvedPlan: plan?.status === 'approved' ? plan : null });
}

async function loadManager() {
  const [dash, radar, flagsOpen, flagsDismissed, flagsCorrected, cOpen, cResolved, budget] = await Promise.all([
    api.get('/dashboard/summary'),
    api.get('/risk/radar?limit=500'),
    api.get('/entry-guard/flags?status=open'),
    api.get('/entry-guard/flags?status=dismissed'),
    api.get('/entry-guard/flags?status=corrected'),
    api.get('/conflicts?status=open'),
    api.get('/conflicts?status=resolved'),
    api.get('/replan/budget'),
  ]);
  const borrowerById = S().reference.borrowerById;
  S().patchServerSide({
    guardFlags: [...flagsOpen.data, ...flagsDismissed.data, ...flagsCorrected.data].map(mapFlag),
    conflicts: [...cOpen.data, ...cResolved.data].map(mapConflict),
    cashRecords: (dash.data.cash_gaps || []).map(mapCashRecord),
    brief: mapBrief(dash.data.latest_brief),
    replanCeilingPct: budget.data.ceiling_pct,
  });
  S().setLive({
    dashboard: dash.data,
    radar: radar.data.map((r) => mapRiskRow(r, borrowerById)),
    radarMeta: radar.meta || null,
    budget: budget.data,
  });
}

/** Full (re)load for the signed-in user. */
export async function refreshAll({ quiet = false } = {}) {
  const s = getSession();
  if (!s) return;
  if (!quiet) S().setLive({ status: S().live.status === 'ready' ? 'ready' : 'loading', error: null });
  try {
    await loadPack();
    const jobs = [loadMessages(), loadDisasters(), loadProposals()];
    if (s.user.role === 'officer') jobs.push(loadPlan());
    else jobs.push(loadManager());
    await Promise.all(jobs);
    S().setLive({ status: 'ready', role: s.user.role, loadedAt: nowISO(), error: null });
  } catch (err) {
    if (err.status === 401) return;
    S().setLive({ status: S().live.status === 'ready' ? 'ready' : 'error', error: errorText(err, lang()) });
    if (S().live.status === 'ready') fail(err);
  }
}

/** Refresh after a write; failures only toast. */
async function after(promise, { reload = true } = {}) {
  try {
    const out = await promise;
    if (reload) await refreshAll({ quiet: true });
    return out;
  } catch (err) {
    fail(err);
    await refreshAll({ quiet: true });
    return null;
  }
}

export async function login(loginId, pin) {
  const res = await api.post('/auth/login', { login_id: loginId, pin }, { auth: false });
  const exp = JSON.parse(atob(res.data.token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp;
  setSession({ token: res.data.token, user: res.data.user, expiresAt: new Date(exp * 1000).toISOString() });
  resetForUser();
  await startLive();
  return res.data.user;
}

export function logout() {
  persistOutbox();
  setSession(null);
  resetForUser();
}

function resetForUser() {
  booted = false;
  if (unwatch) unwatch();
  unwatch = null;
  const { persona, lang: keepLang } = S().ui;
  S().resetAll();
  S().setPersona(persona);
  S().setLang(keepLang);
  S().setLive({ status: 'idle', error: null, role: null, dashboard: null, radar: null, radarMeta: null, budget: null, passbooks: {} });
}

export async function startLive() {
  if (booted || !getSession()) return;
  booted = true;
  setSyncDriver(liveSync);
  setOnSynced(() => refreshAll({ quiet: true }));
  S().setLive({ status: 'loading' });
  restoreOutbox();
  unwatch = watchOutbox();
  await refreshAll();
  nudgeSync(500);
}

/* ---------- helpers ---------- */

const loanUuid = (borrowerId) => uuidOf('loan', `l-${borrowerId}`);
const borrowerUuid = (borrowerId) => uuidOf('borrower', borrowerId);
const centreUuid = (centreId) => uuidOf('centre', centreId);

function patchList(key, id, patch) {
  S().patchServerSide({ [key]: S().serverSide[key].map((x) => (x.id === id ? { ...x, ...patch } : x)) });
}

/* ---------- the overrides ---------- */

export const liveRepo = {
  live: true,
  login,
  logout,
  refreshAll,
  startLive,
  session: getSession,
  me: () => S().reference.meRef,

  officer: (id) => S().reference.userById[id || S().reference.meRef] || { id, nameBn: getSession()?.user?.name_bn, nameEn: getSession()?.user?.name_en },

  /* reads */
  effectiveSchedule: (id) => S().reference.effectiveSchedules?.[id] || S().reference.schedules[id],
  pausedWeeks: (id) => S().reference.pausedWeeksMap?.[id] || [],

  riskList() {
    const st = S();
    const rows = st.live.radar || [];
    const queueNew = new Set(st.phones[PHONE].queue.filter((q) => q.state === 'synced').map((q) => q.event.borrowerId));
    return rows.map((r) => ({ ...r, borrower: st.reference.borrowerById[r.borrowerId] || r.borrower, newData: queueNew.has(r.borrowerId) })).sort((a, b) => b.probability - a.probability);
  },
  riskMeta: () => S().live.radarMeta,

  kpis() {
    const st = S();
    const dash = st.live.dashboard;
    const accounts = this.accounts('server');
    let paidToDate = 0;
    let dueToDate = 0;
    for (const a of Object.values(accounts)) {
      paidToDate += a.totalPaid;
      dueToDate += a.totalDueToDate;
    }
    if (!dash) return { weekDue: 0, weekCollected: 0, weekPct: 0, cumulativePct: 0, paidToDate, dueToDate, arrears: 0, arrearsCount: 0, support: 0, watch: 0, openConflicts: 0, openFlags: 0, openCashGaps: 0, openItems: 0, disasterCentres: [], byCentre: [] };
    const k = mapKpis(dash, { paidToDate, dueToDate });
    // per-centre due/collected for this week from the derived accounts
    for (const row of k.byCentre) {
      for (const b of st.reference.borrowers.filter((x) => x.centreId === row.centreId)) {
        const w = accounts[b.id]?.weeks[st.reference.currentWeeks[b.id] - 1];
        if (w) {
          row.due += w.due;
          row.collected += Math.min(w.paid, w.due);
        }
      }
    }
    return k;
  },
  weeklySeries() {
    const dash = S().live.dashboard;
    return dash ? mapSeries(dash, todayISO()) : [];
  },
  cashGaps() {
    // the server already lists only gaps needing attention (count ≠ server, or phone ≠ server)
    return S().serverSide.cashRecords.filter((c) => c.varianceServer !== 0 || c.expectedPhone !== c.expectedServer);
  },
  replanBudget() {
    const b = S().live.budget;
    const active = S().live.dashboard?.kpis?.active_replans ?? 0;
    return b ? mapBudget(b, active) : { weeks: [], ceiling: S().serverSide.replanCeilingPct, activeReplans: 0 };
  },
  llpPreview() {
    return mapLlp(S().live.budget);
  },
  planVariants() {
    return {
      actions: ['reminder', 'home_visit', 'talk_manager', 'welfare', 'replan_check'],
      actionLabelsBn: {
        reminder: 'মনে করিয়ে দিন',
        home_visit: 'বাড়িতে যান',
        talk_manager: 'ম্যানেজারের সাথে আলোচনা',
        welfare: 'খোঁজখবর নিন',
        replan_check: 'কিস্তি সহায়ক যাচাই',
        collect: 'সংগ্রহ',
      },
    };
  },

  passbook(token) {
    const cached = S().live.passbooks[token];
    if (cached !== undefined || inflight.has(token)) return cached;
    inflight.add(token);
    const put = (value) => {
      S().setLive({ passbooks: { ...S().live.passbooks, [token]: value } });
      inflight.delete(token);
    };
    api.get(`/passbook/${encodeURIComponent(token)}`, { auth: false })
      .then((res) => put(mapPassbook(token, res.data)))
      .catch((err) => put(err.status === 404 || err.status === 400 ? null : { error: errorText(err, lang()) }));
    return undefined;
  },
  reloadPassbook(token) {
    const next = { ...S().live.passbooks };
    delete next[token];
    S().setLive({ passbooks: next });
  },
  qrUrl: (token) => `/p/${token}`,
  async lookup(code, last4) {
    const res = await api.post('/passbook/lookup', { passbook_code: String(code || '').toUpperCase().replace(/\s+/g, ''), verifier: String(last4 || '').trim() }, { auth: false });
    return { passbookToken: res.data.token };
  },
  async messageAudio(id) {
    const res = await api.get(`/messages/${id}/audio`);
    return res.data;
  },

  /* writes: phone */
  syncNow: () => liveSync(),

  async voiceFromAudio(blob, centreId) {
    const clip = this._newClip({ transcript: '', source: 'voice' });
    if (!navigator.onLine || S().network.mode === 'offline') return clip; // stays pending; voice needs the server
    try {
      const form = new FormData();
      form.append('centre_id', centreUuid(centreId));
      form.append('audio', blob, 'clip.webm');
      const heard = await api.upload('/voice/transcribe', form, { timeoutMs: 90000 });
      S().voiceSetState(PHONE, clip.id, 'pending_transcription', { transcript: heard.data.text, sttModel: heard.data.stt_model });
      const res = await api.post('/voice/parse', { text: heard.data.text, centre_id: centreUuid(centreId) }, { timeoutMs: 60000 });
      return this._fillClip(clip.id, { ...res.data, stt_model: heard.data.stt_model });
    } catch (err) {
      S().voiceSetState(PHONE, clip.id, 'failed', { errorBn: err.messageBn, errorEn: err.messageEn });
      return null;
    }
  },
  async voiceFromText(text, centreId) {
    const clip = this._newClip({ transcript: text, source: 'text' });
    try {
      const res = await api.post('/voice/parse', { text, centre_id: centreUuid(centreId) }, { timeoutMs: 60000 });
      return this._fillClip(clip.id, { ...res.data, transcript: text });
    } catch (err) {
      S().voiceSetState(PHONE, clip.id, 'failed', { errorBn: err.messageBn, errorEn: err.messageEn });
      return null;
    }
  },
  _newClip({ transcript, source }) {
    const clip = { id: `vq-live-${S().seq.voice + 1}`, transcript, drafts: [], state: 'pending_transcription', source, createdAt: nowISO(), live: true };
    S().voiceAdd(PHONE, clip);
    return clip;
  },
  _fillClip(clipId, data) {
    const drafts = (data.drafts || []).map((d, i) => ({
      id: `d-${i}`,
      borrower_query: d.heard?.borrower_query ?? '',
      status: d.heard?.status,
      paid_amount_bdt: d.heard?.paid_amount_bdt ?? null,
      savings_amount_bdt: d.savings_amount_bdt ?? d.heard?.savings_amount_bdt ?? null,
      stated_remaining_bdt: d.stated_remaining_bdt ?? d.heard?.stated_remaining_bdt ?? null,
      matchKind: d.match,
      borrowerId: d.borrower ? ref(d.borrower.borrower_id) : null,
      candidates: (d.candidates || []).map((c) => ({ ...c, borrowerId: ref(c.borrower_id) })),
      checks: d.checks || [],
      confirmable: Boolean(d.confirmable),
      proposedType: d.proposed_entry_type,
      proposedAmount: d.proposed_amount_bdt,
    }));
    S().voiceSetState(PHONE, clipId, 'needs_confirmation', {
      transcript: data.transcript ?? data.text ?? '',
      drafts,
      parser: data.parser || null,
      model: data.model || null,
      sttModel: data.stt_model || null,
    });
    S().markScript('voiceTranscribed');
    return S().phones[PHONE].voiceQueue.find((v) => v.id === clipId);
  },

  saveCash({ counts, coins }) {
    const st = S();
    const counted = Object.entries(counts || {}).reduce((t, [d, n]) => t + Number(d) * (Number(n) || 0), 0) + (Number(coins) || 0);
    const expectedPhone = this.expectedCashToday(PHONE);
    const record = {
      id: `cash-${st.seq.cash + 1}`,
      clientTxId: globalThis.crypto.randomUUID(),
      officerId: st.phones[PHONE].officerId,
      dayISO: todayISO(),
      counted,
      expectedPhone,
      variance: counted - expectedPhone,
      counts,
      coins,
      state: 'saved',
      createdAt: nowISO(),
    };
    st.cashAdd(PHONE, record);
    nudgeSync(500);
    return record;
  },

  async generatePlan({ regenerate = false } = {}) {
    try {
      const res = await api.post('/visit-plans/generate', { regenerate }, { timeoutMs: 90000 });
      const plan = mapPlan(res.data);
      S().setPhonePlan(PHONE, plan);
      return plan;
    } catch (err) {
      fail(err);
      return null;
    }
  },
  approvePlan() {
    const plan = S().phones[PHONE].plan;
    if (!plan) return null;
    const edited = plan.edits.length > 0;
    const body = edited
      ? {
        decision: 'edit',
        edits: {
          centre_order: plan.centreOrder.map(centreUuid).filter(Boolean),
          items: [...plan.items].sort((a, b) => a.order - b.order).map((it) => ({
            borrower_id: borrowerUuid(it.borrowerId),
            action: ACTION_OUT[it.action] || 'gentle_reminder',
            ...(it.reasonBn ? { reason_bn: String(it.reasonBn).slice(0, 120) } : {}),
          })),
        },
      }
      : { decision: 'approve' };
    const optimistic = { ...plan, status: 'approved', approvedAt: nowISO() };
    S().setPhonePlan(PHONE, optimistic);
    S().setApprovedPlan(optimistic);
    S().markScript('planApproved');
    api.post(`/visit-plans/${encodeURIComponent(plan.threadId)}/resume`, body)
      .then((res) => {
        const p = mapPlan(res.data);
        S().setPhonePlan(PHONE, p);
        S().setApprovedPlan(p);
      })
      .catch((err) => {
        fail(err);
        S().setPhonePlan(PHONE, plan);
        S().setApprovedPlan(null);
      });
    return optimistic;
  },
  rejectPlan() {
    const plan = S().phones[PHONE].plan;
    S().setPhonePlan(PHONE, null);
    if (plan?.threadId && plan.status === 'draft') api.post(`/visit-plans/${encodeURIComponent(plan.threadId)}/resume`, { decision: 'reject' }).catch(fail);
  },
  verifyProposal(id, reason, note) {
    patchList('proposals', id, { status: 'field_verified', fieldReason: reason, fieldNote: note || null });
    S().markScript('replanVerified');
    const code = { illness: 'illness', lostwork: 'lost_work', lost_work: 'lost_work', family: 'family_expense', family_expense: 'family_expense', crop: 'crop' }[reason] || 'other';
    return after(api.post(`/replan/proposals/${id}/verify`, { reason: code, ...(note ? { note } : {}) }));
  },

  /* writes: manager */
  resolveConflict(id, decision, note) {
    const c = S().serverSide.conflicts.find((x) => x.id === id);
    if (!c || c.status === 'resolved') return false;
    patchList('conflicts', id, { status: 'resolved', decision, note, resolvedAt: nowISO() });
    S().markScript('conflictResolved');
    after(api.post(`/conflicts/${id}/resolve`, { resolution: decision, ...(note ? { note } : {}) }));
    return true;
  },
  dismissFlag(id, note) {
    patchList('guardFlags', id, { status: 'dismissed' });
    after(api.post(`/entry-guard/flags/${id}/review`, { action: 'dismiss', ...(note ? { note } : {}) }));
  },
  correctFlag(id, newAmount, note) {
    const f = S().serverSide.guardFlags.find((x) => x.id === id);
    if (!f || !f.eventId) return false;
    patchList('guardFlags', id, { status: 'corrected', note });
    S().markScript('corrected');
    after(api.post(`/entry-guard/flags/${id}/review`, { action: 'correct', note: note || 'এন্ট্রি গার্ড সংশোধন', replacement: { amount_bdt: Number(newAmount) } }));
    return true;
  },

  async generateBrief() {
    try {
      const res = await api.post('/briefs/weekly/generate', {}, { timeoutMs: 90000 });
      const brief = mapBrief(res.data);
      S().setBrief(brief);
      S().markScript('brief');
      return brief;
    } catch (err) {
      fail(err);
      return null;
    }
  },
  showWrongDraft() {
    const b = S().serverSide.brief;
    if (!b) return;
    // Rehearsal: change the first number the way a careless model might, then let the checker catch it.
    let injected = null;
    const textBn = b.textBn.replace(/[০-৯\d][০-৯\d,.]*/, (m) => {
      const n = Number(toAsciiDigits(m).replace(/,/g, '')) || 0;
      injected = String(Math.round(n * 1.1 + 7));
      return toBnDigits(injected);
    });
    S().setBrief({ ...b, id: `${b.id}-wrong`, original: b, textBn, verified: false, wrong: true, injected });
  },
  restoreBrief() {
    const b = S().serverSide.brief;
    if (b?.original) S().setBrief(b.original);
  },
  verifyBrief() {
    const b = S().serverSide.brief;
    if (!b) return { ok: true, wrong: [] };
    if (b.wrong) return { ok: false, wrong: b.injected ? [b.injected] : [] };
    return { ok: b.verified, wrong: [] };
  },

  async sendBalanceSms({ senderBorrowerId, text }) {
    try {
      const res = senderBorrowerId
        ? await api.post('/sms/inbound-sim/as-borrower', { borrower_id: borrowerUuid(senderBorrowerId), body: text })
        : await api.post('/sms/inbound-sim', { from_msisdn: '+8801700000000', body: text }, { auth: false });
      await loadMessages();
      const code = res.data.template_code;
      return { kind: code === 'BALANCE_REPLY' ? 'balance' : code === 'BALANCE_WRONG_NUMBER' ? 'privacy' : 'usage', textBn: res.data.reply_bn };
    } catch (err) {
      fail(err);
      return null;
    }
  },
  async exportCsv(monthISO) {
    try {
      const res = await api.raw(`/reports/monthly.csv?month=${encodeURIComponent(monthISO)}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `takarkhobor_${monthISO}_sample.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      return this.csvRows(monthISO).length;
    } catch (err) {
      fail(err);
      return 0;
    }
  },

  /* Kisti Sahayak */
  async generateProposals() {
    const res = await after(api.post('/replan/proposals/generate', {}), { reload: false });
    await refreshAll({ quiet: true });
    S().markScript('replanGenerated');
    return res?.data || S().serverSide.proposals;
  },
  changeTemplate(id, option) {
    patchList('proposals', id, { option, changed: true });
  },
  rejectProposal(id, reason) {
    patchList('proposals', id, { status: 'rejected', decisionNote: reason });
    after(api.post(`/replan/proposals/${id}/decide`, { decision: 'reject', ...(reason ? { note: String(reason).slice(0, 300) } : {}) }));
  },
  approveProposal(id, recoveryOverride) {
    const p = S().serverSide.proposals.find((x) => x.id === id);
    if (!p || !p.option || ['approved', 'rejected', 'expired'].includes(p.status)) return null;
    const option = recoveryOverride ? { ...p.option, recovery: recoveryOverride } : p.option;
    const body = { decision: 'approve', confirm_over_budget: true, proposed_type: option.type };
    if (option.type === 'deferral_voucher') body.proposed_weeks = Math.min(2, Math.max(1, option.weeks?.length || 1));
    if (option.type === 'step_down') body.recovery_option = option.recovery === 'tail' ? 'tail_weeks' : 'catch_up_1_5x';
    patchList('proposals', id, { status: 'approved', option });
    S().markScript('replanApproved');
    after(api.post(`/replan/proposals/${id}/decide`, body));
    return { id: `pending-${id}`, type: option.type, borrowerId: p.borrowerId, status: 'approved' };
  },
  revokeAmendment(amendmentId) {
    const target = S().serverSide.amendments.find((a) => a.id === amendmentId);
    if (!target) return null;
    S().patchServerSide({ amendments: [...S().serverSide.amendments, { id: `rev-${amendmentId}`, type: 'revocation', targetId: amendmentId, borrowerId: target.borrowerId, status: 'approved', approvedAt: nowISO() }] });
    after(api.post(`/schedule-amendments/${amendmentId}/revoke`, { reason: 'রদ' }));
    return { id: `rev-${amendmentId}` };
  },
};

/* ---------- director (rehearsal panel) in live mode ---------- */

export function liveDirector(base) {
  return {
    ...base,
    live: true,
    async triggerFlood() {
      const st = S();
      const target = st.reference.centreById['c-02'] ? 'c-02' : st.reference.centres.find((c) => c.floodProne)?.id;
      if (!target) return false;
      if (st.serverSide.disasterEvents.some((d) => d.centreId === target && !d.endedAt)) {
        toast('info', lang() === 'en' ? 'Already on' : 'আগেই চালু');
        return false;
      }
      const out = await after(api.post('/disasters', { centre_ids: [centreUuid(target)], kind: 'flood', note_bn: 'যমুনা — বিপদসীমার উপরে (সিমুলেটেড)' }));
      if (out) {
        S().markScript('flood');
        toast('warning', lang() === 'en' ? `Flood warning on: Centre ${st.reference.centreById[target].code}` : `বন্যা সতর্কতা চালু: কেন্দ্র ${st.reference.centreById[target].numberBn}`);
      }
      return Boolean(out);
    },
    async endFlood(centreId) {
      const active = S().serverSide.disasterEvents.filter((d) => !d.endedAt && (!centreId || d.centreId === centreId));
      for (const d of active) await api.post(`/disasters/${d.uuid}/end`, {}).catch(fail);
      await refreshAll({ quiet: true });
      toast('info', lang() === 'en' ? 'Disaster mode off' : 'দুর্যোগ মোড বন্ধ');
    },
    async approvePauses(borrowerIds) {
      const st = S();
      const band = (id) => st.live.radar?.find((r) => r.borrowerId === id)?.band;
      const holds = borrowerIds.map((id) => ({ loan_id: loanUuid(id), weeks: band(id) === 'support' ? 4 : 2 })).filter((h) => h.loan_id);
      if (!holds.length) return [];
      const out = await after(api.post('/schedule-amendments/disaster-hold', { holds, note: 'বন্যার কারণে বিরতি' }));
      if (out) {
        S().markScript('pauses');
        toast('success', lang() === 'en' ? `Instalment pause approved for ${holds.length}` : `${toBnDigits(holds.length)} জনের কিস্তি বিরতি অনুমোদিত`);
      }
      return holds;
    },
    async createReminders() {
      const out = await after(api.post('/reminders/dispatch-due', {}));
      const n = (out?.data?.sms ?? 0) + (out?.data?.voice ?? 0);
      S().markScript('reminders');
      toast('success', lang() === 'en' ? `${n} reminders created (simulated)` : `${toBnDigits(n)}টি রিমাইন্ডার তৈরি (সিমুলেটেড)`);
      return n;
    },
    fillCashCounts: () => breakdownFor(repoRef.current.expectedCashToday(PHONE)),
    reset: () => refreshAll(),
    resetEverything: () => refreshAll(),
    resetClockOnly: () => {},
    jumpEvening: () => {},
    jumpNextMorning: () => {},
    shaplaSyncPath2: () => {},
    revealNightBurst: () => {},
  };
}

export { nowISO };
