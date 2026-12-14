/**
 * Smart Visit Plan — LangGraph StateGraph with a human-in-the-loop gate (blueprint 13.1–13.3).
 *   gather_context (SQL, no AI) → plan_route_and_actions (AI + validator, deterministic fallback)
 *   → human_review_gate (interrupt) → persist_approved_plan
 * The plan is guidance only: it never contacts a borrower, creates an entry or sends a message.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Annotation, StateGraph, START, END, interrupt } from '@langchain/langgraph';
import { z } from 'zod';
import { bdWeekday } from '../../lib/dates.js';
import { extractNumbers, toBnDigits } from '../../lib/bn.js';
import { centresOfOfficer, borrowersOfCentres } from '../../repos/directory.js';
import { openProposalsOfBranch, decidePlan } from '../../repos/ops.js';
import { computeRisk } from '../../services/riskService.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PROMPT = fs.readFileSync(path.join(here, '..', 'prompts', 'visit-plan.txt'), 'utf8');

export const ACTIONS = ['gentle_reminder', 'home_visit', 'manager_reschedule_discussion', 'welfare_check', 'replan_verification'];
export const ACTION_LABELS = {
  gentle_reminder: { bn: 'নরম অনুস্মারক', en: 'Gentle reminder' },
  home_visit: { bn: 'বাড়িতে যান', en: 'Home visit' },
  manager_reschedule_discussion: { bn: 'ম্যানেজারের সাথে আলোচনা', en: 'Discuss with manager' },
  welfare_check: { bn: 'খোঁজখবর নিন', en: 'Welfare check' },
  replan_verification: { bn: 'কিস্তি সহায়তা যাচাই করুন', en: 'Check instalment support' },
};

const PlanOutput = z
  .object({
    centre_order: z.array(z.string().max(10)).max(10),
    priority: z.array(z.object({ id: z.string().max(6), action: z.enum(ACTIONS), reason_bn: z.string().max(160) }).strict()).max(12),
    summary_bn: z.string().max(240),
  })
  .strict();

const PlanState = Annotation.Root({
  officer_id: Annotation(),
  branch_id: Annotation(),
  plan_date: Annotation(),
  thread_id: Annotation(),
  context: Annotation(),
  candidates: Annotation(),
  draft: Annotation(),
  generator: Annotation(),
  decision: Annotation(),
  edits: Annotation(),
  final: Annotation(),
  errors: Annotation({ reducer: (a, b) => [...(a ?? []), ...(b ?? [])], default: () => [] }),
});

function cutReason(text, max = 80) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const sp = cut.lastIndexOf(' ');
  return `${sp > 40 ? cut.slice(0, sp) : cut}…`;
}

/** Deterministic action rules (13.2 step 5) — also the fallback planner. */
function ruleAction(c) {
  if (c.disaster) return 'welfare_check';
  if (c.open_proposal) return 'replan_verification';
  if (c.arrears_bdt >= 4 * c.weekly || (c.band === 'support' && (c.probability ?? 0) >= 0.9)) return 'manager_reschedule_discussion';
  if (c.missed_last4 >= 2 || (c.missed_last4 >= 1 && c.pay_slope < 0)) return 'home_visit';
  return 'gentle_reminder';
}
function ruleReason(c) {
  if (c.disaster) return 'দুর্যোগ এলাকা — কুশল জিজ্ঞেস করুন';
  if (c.open_proposal) return 'কিস্তি সহায়তার প্রস্তাব আছে — অবস্থা জেনে নিন';
  if (c.reasons_bn?.length) return cutReason(c.reasons_bn.slice(0, 2).join(', '));
  if (c.arrears_bdt > 0) return `বকেয়া ${toBnDigits(c.arrears_bdt)} টাকা`;
  return 'নিয়মিত খোঁজ নিন';
}

/** Numbers a reason may mention for this borrower (same idea as the brief verifier, 14.1). */
function allowedNumbers(c) {
  return new Set([c.arrears_bdt, c.weekly, c.missed_last4, c.partial_last8, Math.round(c.days_late ?? 0), 4, 8, Number(c.centre_code)].filter((n) => Number.isFinite(n)));
}

/**
 * Validator applied to the model's output AND to officer edits (13.2 step 4, 13.3).
 * Returns { draft, errors } with every rule enforced.
 */
export function validatePlan({ context, candidates, raw, allowAdd = false }) {
  const errors = [];
  const centreByCode = new Map(context.centres.map((c) => [c.code, c]));
  const candById = new Map(candidates.map((c) => [c.short_id, c]));
  const order = [];
  for (const code of raw.centre_order ?? []) {
    if (centreByCode.has(code) && !order.includes(code)) order.push(code);
    else if (!centreByCode.has(code)) errors.push({ code: 'UNKNOWN_CENTRE', value: code });
  }
  for (const c of [...context.centres].sort((a, b) => a.meeting_time.localeCompare(b.meeting_time))) if (!order.includes(c.code)) order.push(c.code);
  const seen = new Set();
  const items = [];
  for (const p of raw.priority ?? []) {
    let cand = candById.get(p.id);
    if (!cand && allowAdd) cand = context.roster?.find((r) => r.short_id === p.id || r.borrower_id === p.borrower_id);
    if (!cand) {
      errors.push({ code: 'UNKNOWN_ID', value: p.id });
      continue;
    }
    if (seen.has(cand.borrower_id)) continue;
    seen.add(cand.borrower_id);
    let action = ACTIONS.includes(p.action) ? p.action : ruleAction(cand);
    if (cand.disaster && action !== 'welfare_check') {
      errors.push({ code: 'DISASTER_ACTION_REPLACED', value: p.id });
      action = 'welfare_check';
    }
    if (action === 'replan_verification' && !cand.open_proposal) {
      errors.push({ code: 'REPLAN_VERIFICATION_NOT_ALLOWED', value: p.id });
      action = ruleAction({ ...cand, open_proposal: false });
    }
    if (cand.open_proposal && action === 'manager_reschedule_discussion') action = 'replan_verification';
    let reason = cutReason(String(p.reason_bn ?? '').trim() || ruleReason(cand));
    const nums = extractNumbers(reason);
    const ok = allowedNumbers(cand);
    if (nums.some((n) => !ok.has(n))) {
      errors.push({ code: 'REASON_NUMBER_MISMATCH', value: p.id });
      reason = ruleReason(cand);
    }
    items.push({
      short_id: cand.short_id,
      borrower_id: cand.borrower_id,
      loan_id: cand.loan_id,
      name_bn: cand.name_bn,
      name_en: cand.name_en,
      centre_code: cand.centre_code,
      action,
      action_label: ACTION_LABELS[action],
      reason_bn: reason,
      band: cand.band,
    });
    if (items.length === 10) break;
  }
  const centres = order.map((code) => {
    const c = centreByCode.get(code);
    return { code, centre_id: c.id, name_bn: c.name_bn, name_en: c.name_en, meeting_time: c.meeting_time, disaster: c.disaster, items: items.filter((i) => i.centre_code === code) };
  });
  return { draft: { centres, summary_bn: cutReason(String(raw.summary_bn ?? '').trim() || 'আজকের পরিকল্পনা', 160) }, errors };
}

function deterministicPlan(context, candidates) {
  const raw = {
    centre_order: [...context.centres].sort((a, b) => (b.disaster - a.disaster) || a.meeting_time.localeCompare(b.meeting_time)).map((c) => c.code),
    priority: candidates.slice(0, 10).map((c) => ({ id: c.short_id, action: ruleAction(c), reason_bn: ruleReason(c) })),
    summary_bn: candidates.length ? `আজ ${toBnDigits(context.centres.length)}টি কেন্দ্র, ${toBnDigits(Math.min(10, candidates.length))} জনকে আগে দেখুন` : 'সব নিয়মিত — নিয়মিত সংগ্রহ',
  };
  return validatePlan({ context, candidates, raw });
}

export function buildVisitPlanGraph(app, checkpointer) {
  async function gatherContext(state) {
    const db = app.db;
    const date = state.plan_date;
    const wd = bdWeekday(date);
    const centresAll = await centresOfOfficer(db, state.officer_id);
    const risk = await db.tx((q) => computeRisk(q, app, state.branch_id, date, { store: false }));
    const pf = risk.portfolio;
    const centres = centresAll
      .filter((c) => c.collection_weekday === wd || pf.disasters.isInDisaster(c.id))
      .map((c) => ({ id: c.id, code: c.code, name_bn: c.name_bn, name_en: c.name_en, meeting_time: c.meeting_time, disaster: pf.disasters.isInDisaster(c.id) }));
    const ids = new Set(centres.map((c) => c.id));
    const proposals = new Set((await openProposalsOfBranch(db, state.branch_id)).map((p) => p.loan_id));
    const pool = risk.rows
      .filter((r) => ids.has(r.bundle.centre.id))
      .map((r) => {
        const st = r.bundle.state;
        const lastDue = st.weeks.filter((w) => w.due_date < date && !w.paused).slice(-1)[0];
        const disaster = pf.disasters.isInDisaster(r.bundle.centre.id);
        const weekly = r.bundle.loan.weekly_instalment_bdt;
        const missedLast = lastDue ? lastDue.status === 'missed' : false;
        const score = (r.probability ?? (r.baseline_flag ? 0.6 : 0.1)) * 0.5 + Math.min(4, st.arrears_bdt / weekly) * 0.1 + (missedLast ? 0.2 : 0) + (disaster ? 0.3 : 0);
        return {
          borrower_id: r.bundle.borrower.id,
          loan_id: r.bundle.loan.id,
          name_bn: r.bundle.borrower.full_name_bn,
          name_en: r.bundle.borrower.full_name_en,
          centre_code: r.bundle.centre.code,
          band: r.band,
          probability: r.probability,
          reasons_bn: r.reasons_bn,
          arrears_bdt: st.arrears_bdt,
          weekly,
          missed_last4: r.features.missed_last4,
          partial_last8: r.features._behaviour?.partial_last8 ?? 0,
          days_late: r.features.avg_days_late_last4,
          pay_slope: r.features.pay_slope_last4,
          last_outcome: lastDue ? lastDue.status : 'none',
          disaster,
          open_proposal: proposals.has(r.bundle.loan.id),
          priority: Math.round(score * 1000) / 1000,
        };
      })
      .sort((a, b) => b.priority - a.priority);
    // every disaster-centre borrower must be reachable; otherwise keep the top 15 by priority
    const top = pool.filter((p) => p.priority >= 0.1 || p.disaster).slice(0, 15);
    const candidates = top.map((c, i) => ({ ...c, short_id: `B${String(i + 1).padStart(2, '0')}` }));
    const roster = pool.map((c, i) => ({ ...c, short_id: candidates.find((x) => x.borrower_id === c.borrower_id)?.short_id ?? `R${String(i + 1).padStart(3, '0')}` }));
    return { context: { centres, roster, weekday: wd }, candidates };
  }

  async function planRouteAndActions(state) {
    const { context, candidates } = state;
    if (!context.centres.length || !candidates.length) {
      const { draft } = deterministicPlan(context, candidates);
      if (!context.centres.length) draft.summary_bn = 'আজ কোনো কেন্দ্রের সভা নেই';
      return { draft, generator: 'deterministic', errors: [] };
    }
    const table = [
      'CENTRES (code | meeting time | disaster)',
      ...context.centres.map((c) => `${c.code} | ${c.meeting_time} | ${c.disaster ? 'yes' : 'no'}`),
      '',
      'CANDIDATES (id | centre | band | reasons | arrears_bdt | last outcome | open proposal)',
      ...candidates.map((c) => `${c.short_id} | ${c.centre_code} | ${c.band} | ${(c.reasons_bn ?? []).join('; ') || '-'} | ${c.arrears_bdt} | ${c.last_outcome} | ${c.open_proposal ? 'yes' : 'no'}`),
    ].join('\n');
    try {
      const r = await app.ai.json({ feature: 'visit_plan', schema: PlanOutput, system: PROMPT, user: table, allSample: true, timeoutMs: 20000 });
      const unknown = r.value.priority.filter((p) => !candidates.some((c) => c.short_id === p.id)).length;
      if (r.value.priority.length && unknown > r.value.priority.length / 2) throw new Error('too many invalid ids');
      const { draft, errors } = validatePlan({ context, candidates, raw: r.value });
      if (!draft.centres.some((c) => c.items.length) && candidates.length) throw new Error('empty plan');
      return { draft, generator: `llm:${r.model}`, errors };
    } catch (err) {
      const { draft, errors } = deterministicPlan(context, candidates);
      draft.note_bn = 'স্বয়ংক্রিয় পরিকল্পনা (AI ছাড়া)';
      return { draft, generator: 'deterministic', errors: [...errors, { code: 'AI_FALLBACK', value: String(err.reason ?? err.message).slice(0, 80) }] };
    }
  }

  // No side effects before interrupt(): this node re-runs from the top on resume.
  function humanReviewGate(state) {
    const answer = interrupt({ thread_id: state.thread_id, draft: state.draft, generator: state.generator });
    const decision = answer?.decision;
    if (decision === 'reject') return { decision: 'reject', final: null };
    if (decision === 'edit') {
      const raw = {
        centre_order: answer.edits?.centre_order ?? state.draft.centres.map((c) => c.code),
        priority: (answer.edits?.items ?? []).map((i) => {
          const known = state.context.roster.find((r) => r.borrower_id === i.borrower_id);
          return { id: known?.short_id ?? 'X', borrower_id: i.borrower_id, action: i.action, reason_bn: i.reason_bn ?? '' };
        }),
        summary_bn: state.draft.summary_bn,
      };
      const { draft, errors } = validatePlan({ context: state.context, candidates: state.candidates, raw, allowAdd: true });
      return { decision: 'edit', edits: answer.edits, final: draft, errors };
    }
    return { decision: 'approve', final: state.draft };
  }

  async function persistApprovedPlan(state) {
    const status = state.decision === 'reject' ? 'rejected' : 'approved';
    await decidePlan(app.db, state.thread_id, { status, finalPlan: state.final, edits: state.decision === 'edit' ? state.edits : null });
    return {};
  }

  return new StateGraph(PlanState)
    .addNode('gather_context', gatherContext)
    .addNode('plan_route_and_actions', planRouteAndActions)
    .addNode('human_review_gate', humanReviewGate)
    .addNode('persist_approved_plan', persistApprovedPlan)
    .addEdge(START, 'gather_context')
    .addEdge('gather_context', 'plan_route_and_actions')
    .addEdge('plan_route_and_actions', 'human_review_gate')
    .addEdge('human_review_gate', 'persist_approved_plan')
    .addEdge('persist_approved_plan', END)
    .compile({ checkpointer });
}
