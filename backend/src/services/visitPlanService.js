/**
 * Visit plan endpoints around the LangGraph graph (13.2–13.3). The awaiting_review row is written
 * here (around the graph), never inside the interrupting node.
 */
import { Command } from '@langchain/langgraph';
import { z } from 'zod';
import { clock } from '../lib/clock.js';
import { errors } from '../lib/errors.js';
import { insertPlan, latestApprovedPlanBefore, planByThread, plansForOfficerDay } from '../repos/ops.js';
import { ACTIONS } from '../ai/graphs/visitPlan.js';

export const GenerateBody = z.object({ regenerate: z.boolean().optional() }).strict();
export const ResumeBody = z
  .object({
    decision: z.enum(['approve', 'edit', 'reject']),
    edits: z
      .object({
        centre_order: z.array(z.string().max(10)).max(10).optional(),
        items: z.array(z.object({ borrower_id: z.string().uuid(), action: z.enum(ACTIONS), reason_bn: z.string().max(160).optional() }).strict()).max(10),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((b, ctx) => {
    if (b.decision === 'edit' && !b.edits) ctx.addIssue({ code: 'custom', path: ['edits'], message: 'edits are required for an edit decision' });
  });

const view = (row) =>
  row && {
    thread_id: row.thread_id,
    plan_date: row.plan_date,
    status: row.status,
    generator: row.generator,
    draft: row.draft_plan,
    final: row.final_plan,
    officer_edits: row.officer_edits,
    errors: row.errors,
    created_at: row.created_at,
    decided_at: row.decided_at,
  };

export async function todayPlan(app, user) {
  const date = clock.today();
  const rows = await plansForOfficerDay(app.db, user.id, date);
  const current = rows.find((r) => r.status !== 'rejected') ?? rows[0] ?? null;
  const yesterday = current ? null : await latestApprovedPlanBefore(app.db, user.id, date);
  return { plan: view(current), previous_approved: yesterday ? { ...view(yesterday), stale: true, note_bn: 'আজকের পরিকল্পনা পেতে ইন্টারনেট প্রয়োজন' } : null };
}

export async function generatePlan(app, user, { regenerate = false } = {}) {
  if (!app.visitPlanGraph) throw errors.unprocessable('PLANNER_UNAVAILABLE', 'The planner is not ready.', 'পরিকল্পনা এখন তৈরি করা যাচ্ছে না।');
  const date = clock.today();
  const rows = await plansForOfficerDay(app.db, user.id, date);
  const live = rows.find((r) => r.status !== 'rejected');
  if (live && !regenerate) return view(live);
  if (live && live.status === 'awaiting_review' && regenerate) {
    // regenerate = reject the pending draft first, then start a fresh thread
    await resumePlan(app, user, live.thread_id, { decision: 'reject' });
  }
  const threadId = `plan:${user.id}:${date}${rows.length ? `:${rows.length + 1}` : ''}`;
  const config = { configurable: { thread_id: threadId } };
  await app.visitPlanGraph.invoke({ officer_id: user.id, branch_id: user.branch_id, plan_date: date, thread_id: threadId }, config);
  const snap = await app.visitPlanGraph.getState(config);
  const s = snap.values;
  const row = await insertPlan(app.db, { officer_id: user.id, plan_date: date, thread_id: threadId, draft_plan: s.draft, generator: s.generator, errors: s.errors });
  return view(row);
}

export async function resumePlan(app, user, threadId, body) {
  const row = await planByThread(app.db, threadId);
  if (!row || row.officer_id !== user.id) throw errors.notFound('Visit plan');
  if (row.status !== 'awaiting_review') throw errors.conflict('ALREADY_DECIDED', 'This plan was already decided.', 'এই পরিকল্পনার সিদ্ধান্ত আগেই হয়েছে।');
  const config = { configurable: { thread_id: threadId } };
  const snap = await app.visitPlanGraph.getState(config);
  if (!snap?.values?.context) throw errors.conflict('THREAD_LOST', 'The plan thread could not be restored; please regenerate.', 'পরিকল্পনা পাওয়া যায়নি — আবার তৈরি করুন।');
  if (body.decision === 'edit') {
    const roster = new Map(snap.values.context.roster.map((r) => [r.borrower_id, r]));
    const problems = [];
    for (const [i, it] of body.edits.items.entries()) {
      const r = roster.get(it.borrower_id);
      if (!r) problems.push({ field: `edits.items.${i}.borrower_id`, message: 'borrower is not in today’s centres' });
      else if (r.disaster && it.action !== 'welfare_check') problems.push({ field: `edits.items.${i}.action`, message: 'only welfare_check is allowed in a disaster centre' });
      else if (it.action === 'replan_verification' && !r.open_proposal) problems.push({ field: `edits.items.${i}.action`, message: 'replan_verification needs an open Kisti Sahayak proposal' });
    }
    if (problems.length) throw errors.validation(problems, 'The edited plan breaks a rule.', 'পরিবর্তিত পরিকল্পনা নিয়ম মানছে না।');
  }
  await app.visitPlanGraph.invoke(new Command({ resume: body }), config);
  return view(await planByThread(app.db, threadId));
}
