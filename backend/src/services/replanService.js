/**
 * Kisti Sahayak (blueprint 14.4–14.6): candidates → deterministic pre-checks → classifier → gate →
 * greedy liquidity optimizer under MRA guardrails → proposals → human approval → append-only amendment.
 * No AI sets repayment terms; nothing changes without a manager's approval.
 */
import { z } from 'zod';
import { effectiveSchedule, computeLoanState, loanClassFor, llpRateFor, LOAN_CLASSES } from '../domain/ledger.js';
import { renderMessage, stepDownRecoveryText, spokenScript } from '../domain/messages.js';
import { clock } from '../lib/clock.js';
import { addDays, weekStart } from '../lib/dates.js';
import { errors } from '../lib/errors.js';
import { buildTimeline, centreContext, replanFeatures } from '../ml/features.js';
import { classifyShock, voucherGate, CLASS_LABELS } from '../ml/replan.js';
import { insertAmendment, loadLoanBundle, getAmendment, lockScheduleRow } from '../repos/loans.js';
import {
  insertProposal,
  openProposalsOfBranch,
  expireOldProposals,
  getProposal,
  decideProposal,
  verifyProposal,
  openFlagsByLoan,
  openFlagsForLoanSince,
  latestLiquidity,
  insertMessage,
} from '../repos/ops.js';
import { computeRisk } from './riskService.js';
import { loadBranchPortfolio, stateOf } from './portfolio.js';

const HORIZON_WEEKS = 4;
/** Step-down instalment: half the weekly instalment, rounded up to 10 Taka (14.5). */
export const stepDownAmount = (weekly) => Math.ceil(weekly / 2 / 10) * 10;

/** Future open (unpaused, unpaid) slots of a loan after `asOf`, in due order. */
function futureSlots(state, asOf) {
  return state.weeks.filter((w) => !w.paused && w.due_date > asOf && w.allocated < w.amount);
}

/** Cash cost by branch week (week start → Taka) of an option (14.5 step 3). */
export function optionCost(state, asOf, option) {
  const slots = futureSlots(state, asOf);
  const cost = {};
  const add = (date, amt) => {
    const k = weekStart(date);
    cost[k] = (cost[k] ?? 0) + amt;
  };
  if (option.type === 'deferral_voucher') slots.slice(0, option.weeks).forEach((s) => add(s.due_date, s.amount - s.allocated));
  if (option.type === 'step_down') slots.slice(0, 4).forEach((s) => add(s.due_date, Math.max(0, s.amount - stepDownAmount(state.weekly_instalment_bdt))));
  return cost;
}

/** The amendment row an option would create. */
function amendmentFor(state, asOf, option) {
  const first = futureSlots(state, asOf)[0];
  if (!first) return null;
  if (option.type === 'deferral_voucher') return { type: 'deferral_voucher', from_week_no: first.week_no, weeks: option.weeks };
  return { type: 'step_down', from_week_no: first.week_no, weeks: 4, reduced_amount_bdt: stepDownAmount(state.weekly_instalment_bdt), recovery_option: option.recovery_option ?? 'catch_up_1_5x' };
}

/** Guardrails (14.5 step 2): total payable unchanged, tenure never shorter, arrears unchanged. */
export function checkGuardrails(bundle, asOf, amendment, cfg) {
  const before = computeLoanState({ loan: bundle.loan, schedule: bundle.schedule, amendments: bundle.amendments, entries: bundle.entries, asOf, llpRates: cfg.LLP_RATES });
  const fake = { id: 'preview', ...amendment, approved_at: clock.now().toISOString() };
  const after = computeLoanState({ loan: bundle.loan, schedule: bundle.schedule, amendments: [...bundle.amendments, fake], entries: bundle.entries, asOf, llpRates: cfg.LLP_RATES });
  const sum = (st) => st.weeks.reduce((s, w) => s + w.amount, 0);
  const lastDue = (st) => st.weeks.reduce((m, w) => (w.due_date > m ? w.due_date : m), '0000-00-00');
  const problems = [];
  if (sum(after) !== sum(before) || sum(after) !== bundle.loan.total_payable_bdt) problems.push('TOTAL_PAYABLE_CHANGED');
  if (lastDue(after) < lastDue(before)) problems.push('TENURE_SHORTENED');
  if (after.arrears_bdt !== before.arrears_bdt) problems.push('ARREARS_CHANGED');
  return { ok: problems.length === 0, problems, before, after };
}

/** Before/after preview of the next 8 weeks. */
function preview(before, after, asOf) {
  const pick = (st) => st.weeks.filter((w) => w.due_date > asOf || w.original_due_date > asOf).slice(0, 8).map((w) => ({ week_no: w.week_no, due_date: w.due_date, amount_bdt: w.amount, paused: w.paused, reduced: w.reduced, tail: w.tail }));
  return { before: pick(before), after: pick(after) };
}

/** Expected branch collection per week start for the next weeks (effective schedules). */
function expectedByWeek(bundles, asOf, weeks = HORIZON_WEEKS) {
  const starts = Array.from({ length: weeks }, (_, i) => addDays(weekStart(addDays(asOf, 7)), i * 7));
  const out = Object.fromEntries(starts.map((s) => [s, 0]));
  for (const b of bundles) {
    for (const w of b.state.weeks) {
      if (w.paused) continue;
      const k = weekStart(w.due_date);
      if (k in out) out[k] += w.amount;
    }
  }
  return out;
}

/** Cash already committed by approved routine amendments in the horizon (vouchers & step-downs). */
function committedCost(bundles, asOf, weekKeys) {
  const out = Object.fromEntries(weekKeys.map((k) => [k, 0]));
  for (const b of bundles) {
    for (const w of b.state.weeks) {
      if (w.tail || !w.original_due_date) continue; // tail weeks added by a pause have no original slot
      const k = weekStart(w.original_due_date);
      if (!(k in out)) continue;
      if (w.paused && w.pause_type === 'deferral_voucher') out[k] += w.original_amount;
      if (w.reduced) out[k] += w.original_amount - w.amount;
    }
  }
  return out;
}

const totalSavings = (bundles) => bundles.reduce((s, b) => s + b.state.savings_balance_bdt, 0);

/** Budget view (GET /api/replan/budget) and the optimizer's working numbers. */
export async function computeBudget(q, app, branchId, asOf, pf = null) {
  const portfolio = pf ?? (await loadBranchPortfolio(q, app.cfg, branchId, asOf));
  const expected = expectedByWeek(portfolio.bundles, asOf);
  const keys = Object.keys(expected);
  const committed = committedCost(portfolio.bundles, asOf, keys);
  const proposals = await openProposalsOfBranch(q, branchId);
  const proposed = Object.fromEntries(keys.map((k) => [k, 0]));
  for (const p of proposals) for (const [k, v] of Object.entries(p.cash_cost_by_week ?? {})) if (k in proposed && p.status !== 'queued_over_budget') proposed[k] += v;
  const pct = app.cfg.REPLAN_WEEKLY_CEILING_PCT;
  const weeks = keys.map((k) => {
    const ceiling = Math.floor((expected[k] * pct) / 100);
    const used = committed[k] + proposed[k];
    return { week_start: k, expected_collection_bdt: expected[k], ceiling_bdt: ceiling, approved_deferred_bdt: committed[k], proposed_deferred_bdt: proposed[k], used_pct: expected[k] ? Math.round((used / expected[k]) * 1000) / 10 : 0, within_limit: used <= ceiling };
  });
  // disaster holds are shown separately and never count against the routine ceiling
  let disasterHeld = 0;
  for (const b of portfolio.bundles) for (const w of b.state.weeks) if (w.paused && w.pause_type === 'disaster_hold' && w.original_due_date && keys.includes(weekStart(w.original_due_date))) disasterHeld += w.original_amount;
  const liq = await latestLiquidity(q, branchId);
  const savings = totalSavings(portfolio.bundles);
  const floor = Math.ceil((savings * app.cfg.MRA_LIQUIDITY_RESERVE_PCT) / 100);
  const liquidity = liq
    ? { entered: true, bank_reserve_bdt: liq.bank_reserve_bdt, as_of_date: liq.as_of_date, member_savings_bdt: savings, floor_bdt: floor, below_floor: liq.bank_reserve_bdt < floor }
    : { entered: false, label_bn: 'তথ্য দেওয়া হয়নি', label_en: 'Not entered', member_savings_bdt: savings, floor_bdt: floor, below_floor: false };
  // LLP preview (illustrative): now vs 4-week projection with/without the open proposals
  const llp = llpPreview(portfolio.bundles, asOf, proposals, app.cfg);
  return { ceiling_pct: pct, weeks, disaster_holds_bdt: disasterHeld, liquidity, llp_preview: llp, portfolio };
}

function llpPreview(bundles, asOf, proposals, cfg) {
  const now = bundles.reduce((s, b) => s + b.state.provision_bdt, 0);
  const proposedLoans = new Set(proposals.map((p) => p.loan_id));
  let without = 0;
  let withPlan = 0;
  for (const b of bundles) {
    const st = b.state;
    const outstanding = Math.max(0, st.remaining_bdt);
    const grownDays = st.days_overdue > 0 ? st.days_overdue + 28 : 0;
    if (proposedLoans.has(b.loan.id)) {
      const proj = st.days_overdue > 0 ? grownDays : 0;
      without += Math.round(outstanding * llpRateFor(loanClassFor(proj), cfg.LLP_RATES));
      withPlan += Math.round(outstanding * llpRateFor(loanClassFor(st.days_overdue), cfg.LLP_RATES));
    } else {
      const p = Math.round(outstanding * llpRateFor(loanClassFor(grownDays), cfg.LLP_RATES));
      without += p;
      withPlan += p;
    }
  }
  return { label_bn: 'আনুমানিক — ধারণাভিত্তিক হিসাব', label_en: 'Estimate — scenario-based calculation', required_now_bdt: now, in_4_weeks_without_plan_bdt: without, in_4_weeks_with_plan_bdt: withPlan };
}

/** Run classifier + gate + optimizer and write proposals (14.4–14.5). */
export async function generateProposals(app, branchId, asOf = clock.today()) {
  if (!app.models?.replan) throw errors.unprocessable('MODEL_UNAVAILABLE', 'The Kisti Sahayak classifier is not loaded (degraded mode).', 'কিস্তি সহায়ক মডেল এখন চালু নেই।');
  return app.db.tx(async (q) => {
    await expireOldProposals(q, branchId, addDays(asOf, -7));
    const risk = await computeRisk(q, app, branchId, asOf);
    const pf = risk.portfolio;
    const flagsByLoan = new Map((await openFlagsByLoan(q, branchId, addDays(asOf, -28))).map((r) => [r.loan_id, r.n]));
    const open = new Map((await openProposalsOfBranch(q, branchId)).map((p) => [p.loan_id, p]));
    const riskByLoan = new Map(risk.rows.map((r) => [r.bundle.loan.id, r]));

    // centre peer context for the classifier
    const byCentre = new Map();
    for (const b of pf.bundles) {
      if (!byCentre.has(b.centre.id)) byCentre.set(b.centre.id, []);
      byCentre.get(b.centre.id).push(b);
    }
    const peerCtx = new Map();
    for (const [, group] of byCentre) {
      const ctxs = centreContext(group.map((g) => g.timeline), asOf);
      group.forEach((g, i) => peerCtx.set(g.loan.id, ctxs[i]));
    }

    const candidates = [];
    for (const b of pf.bundles) {
      if (open.has(b.loan.id)) continue;
      const r = riskByLoan.get(b.loan.id);
      const recent = b.state.weeks.filter((w) => w.due_date <= asOf && !w.paused).slice(-3);
      const slips = recent.filter((w) => w.status === 'missed' || w.status === 'partial').length;
      if (!(r && (r.band === 'support' || r.band === 'watch')) && slips < 2) continue;
      if (pf.disasters.isInDisaster(b.centre.id)) continue; // disaster path (14.3), not routine relief
      candidates.push(b);
    }

    const scored = [];
    for (const b of candidates) {
      const f = replanFeatures(b.timeline, asOf, peerCtx.get(b.loan.id));
      const flags = flagsByLoan.get(b.loan.id) ?? 0;
      let cls;
      if (flags > 0) cls = { replan_class: 'anomaly_review', shock_probability: null, reasons_bn: [CLASS_LABELS.anomaly_review.bn], reasons_en: [CLASS_LABELS.anomaly_review.en] };
      else cls = classifyShock(app.models.replan, f);
      const gate = voucherGate({ replanClass: cls.replan_class, features: f, vouchersUsed: b.state.vouchers_used, maxVouchers: app.cfg.REPLAN_MAX_VOUCHERS_PER_CYCLE, arrears: b.state.arrears_bdt, weekly: b.loan.weekly_instalment_bdt, openFlags: flags, inDisaster: false });
      const prob = riskByLoan.get(b.loan.id)?.probability ?? 0.5;
      const outstanding = Math.max(0, b.state.remaining_bdt);
      const cur = b.state.loan_class;
      const next = LOAN_CLASSES[Math.min(LOAN_CLASSES.length - 1, LOAN_CLASSES.indexOf(cur) + 1)];
      const avoided = outstanding * (llpRateFor(next, app.cfg.LLP_RATES) - llpRateFor(cur, app.cfg.LLP_RATES)) * prob;
      scored.push({ b, f, cls, gate, avoided, prob });
    }

    const budget = await computeBudget(q, app, branchId, asOf, pf);
    const used = Object.fromEntries(budget.weeks.map((w) => [w.week_start, w.approved_deferred_bdt + w.proposed_deferred_bdt]));
    const ceiling = Object.fromEntries(budget.weeks.map((w) => [w.week_start, w.ceiling_bdt]));
    const liquidityBlocks = budget.liquidity.below_floor;

    const options = (s) => {
      if (s.cls.replan_class === 'anomaly_review') return [];
      const slipped = Math.min(2, Math.max(1, s.f.weeks_since_slip_start || 1));
      if (s.gate.eligible) return [{ type: 'deferral_voucher', weeks: slipped === 2 ? 2 : 1 }, { type: 'deferral_voucher', weeks: 2 }].filter((o, i, a) => a.findIndex((x) => x.weeks === o.weeks) === i);
      return [
        { type: 'step_down', recovery_option: 'catch_up_1_5x' },
        { type: 'step_down', recovery_option: 'tail_weeks' },
      ];
    };

    // greedy: highest provision-avoided per Taka first
    const plans = scored.map((s) => {
      const opts = options(s).map((o) => ({ ...o, cost: optionCost(s.b.state, asOf, o) }));
      const total = opts[0] ? Object.values(opts[0].cost).reduce((a, c) => a + c, 0) : 0;
      return { ...s, opts, priority: total ? s.avoided / total : 0 };
    });
    plans.sort((a, b) => b.priority - a.priority || b.prob - a.prob);

    const created = [];
    for (const p of plans) {
      let chosen = null;
      let status = 'proposed';
      if (p.opts.length) {
        for (const o of p.opts) {
          const fits = Object.entries(o.cost).every(([k, v]) => !(k in ceiling) || used[k] + v <= ceiling[k]);
          if (fits && !(o.type === 'deferral_voucher' && liquidityBlocks)) {
            chosen = o;
            break;
          }
        }
        if (!chosen) {
          chosen = p.opts[0];
          status = 'queued_over_budget';
        } else for (const [k, v] of Object.entries(chosen.cost)) if (k in used) used[k] += v;
      }
      let amendment = chosen ? amendmentFor(p.b.state, asOf, chosen) : null;
      let guard = amendment ? checkGuardrails(p.b, asOf, amendment, app.cfg) : null;
      if (guard && !guard.ok) {
        amendment = null;
        chosen = null;
      }
      const row = await insertProposal(q, {
        loan_id: p.b.loan.id,
        borrower_id: p.b.borrower.id,
        branch_id: branchId,
        as_of_date: asOf,
        replan_class: p.cls.replan_class,
        shock_probability: p.cls.shock_probability,
        reasons_bn: p.cls.reasons_bn,
        reasons_en: p.cls.reasons_en,
        proposed_type: chosen?.type ?? null,
        proposed_weeks: chosen ? (chosen.type === 'deferral_voucher' ? chosen.weeks : 4) : null,
        recovery_option: chosen?.recovery_option ?? null,
        alternatives: p.opts.filter((o) => o !== chosen).map(({ cost, ...o }) => ({ ...o, cash_cost_by_week: cost })),
        cash_cost_by_week: chosen?.cost ?? {},
        priority_score: Math.round(p.priority * 1e6) / 1e6,
        provision_estimate: {
          label_bn: 'আনুমানিক',
          current_class: p.b.state.loan_class,
          days_overdue: p.b.state.days_overdue,
          outstanding_bdt: p.b.state.remaining_bdt,
          expected_provision_avoided_bdt: Math.round(p.avoided),
          gate: p.gate,
          liquidity_blocked: Boolean(liquidityBlocks && p.gate.eligible),
          preview: guard ? preview(guard.before, guard.after, asOf) : null,
        },
        status,
        model_version: app.models.replan.version,
        is_sample: p.b.borrower.is_sample,
      });
      if (row) created.push(row);
    }
    return { created: created.length, candidates: candidates.length, proposals: created };
  });
}

export const VerifyBody = z
  .object({ reason: z.enum(['illness', 'lost_work', 'family_expense', 'crop', 'other']), note: z.string().max(300).optional() })
  .strict();
export const FIELD_REASONS_BN = { illness: 'অসুস্থতা', lost_work: 'কাজ হারানো', family_expense: 'পারিবারিক খরচ', crop: 'ফসল', other: 'অন্যান্য' };

export async function verify(app, user, id, body) {
  return app.db.tx(async (q) => {
    const p = await getProposal(q, id);
    if (!p || p.branch_id !== user.branch_id) throw errors.notFound('Proposal');
    const row = await verifyProposal(q, id, { reason: body.reason, note: body.note, by: user.id });
    if (!row) throw errors.conflict('NOT_VERIFIABLE', 'This proposal can no longer be verified.', 'এই প্রস্তাব এখন যাচাই করা যাবে না।');
    return row;
  });
}

export const DecideBody = z
  .object({
    decision: z.enum(['approve', 'reject']),
    proposed_type: z.enum(['deferral_voucher', 'step_down']).optional(),
    proposed_weeks: z.number().int().min(1).max(2).optional(),
    recovery_option: z.enum(['catch_up_1_5x', 'tail_weeks']).optional(),
    note: z.string().max(300).optional(),
    confirm_over_budget: z.boolean().optional(),
  })
  .strict();

/** Approve / change / reject (14.6 step 3) — one transaction, re-validated with the latest numbers. */
export async function decide(app, user, id, body) {
  const asOf = clock.today();
  return app.db.tx(async (q) => {
    const p = await getProposal(q, id, true);
    if (!p || p.branch_id !== user.branch_id) throw errors.notFound('Proposal');
    if (!['proposed', 'queued_over_budget', 'field_verified'].includes(p.status)) throw errors.conflict('ALREADY_DECIDED', 'This proposal was already decided.', 'এই প্রস্তাবের সিদ্ধান্ত আগেই হয়েছে।');
    if (body.decision === 'reject') {
      if (!body.note) throw errors.validation([{ field: 'note', message: 'a reason is required to reject' }]);
      return { proposal: await decideProposal(q, id, { status: 'rejected', by: user.id, note: body.note }) };
    }
    const bundle = await loadLoanBundle(q, p.loan_id);
    await lockScheduleRow(q, p.loan_id, 1);
    const state = stateOf(bundle, asOf, app.cfg);
    const type = body.proposed_type ?? p.proposed_type;
    if (!type) throw errors.unprocessable('NO_TEMPLATE', 'This proposal has no schedule option (anomaly review).', 'এই প্রস্তাবে কোনো সময়সূচি পরিবর্তন নেই।');
    if (p.replan_class === 'anomaly_review') throw errors.unprocessable('ANOMALY_FIRST', 'Resolve the Entry Guard flags first.', 'আগে এন্ট্রি গার্ড ফ্ল্যাগ যাচাই করুন।');
    const weeks = type === 'deferral_voucher' ? body.proposed_weeks ?? p.proposed_weeks ?? 1 : 4;
    if (type === 'deferral_voucher') {
      if (state.vouchers_used >= app.cfg.REPLAN_MAX_VOUCHERS_PER_CYCLE) throw errors.unprocessable('VOUCHER_CAP_REACHED', 'The voucher limit for this loan cycle is reached.', 'এই ঋণে বিরতির সীমা শেষ।');
      if (p.replan_class !== 'temporary_shock') throw errors.unprocessable('VOUCHER_NOT_ALLOWED', 'Vouchers are only for temporary shocks; use a step-down.', 'বিরতি শুধু সাময়িক সংকটে; কিস্তি কমানোর পরিকল্পনা নিন।');
      if (state.arrears_bdt > bundle.loan.weekly_instalment_bdt) throw errors.unprocessable('ARREARS_ABOVE_ONE_INSTALMENT', 'Arrears are above one instalment; a voucher would hide overdue debt.', 'বকেয়া এক কিস্তির বেশি — বিরতি দেওয়া যাবে না।');
    }
    if ((await openFlagsForLoanSince(q, p.loan_id, addDays(asOf, -28))) > 0) throw errors.unprocessable('OPEN_ENTRY_GUARD_FLAG', 'An Entry Guard flag is open for this loan.', 'এই ঋণে খোলা এন্ট্রি গার্ড ফ্ল্যাগ আছে।');
    const option = { type, weeks, recovery_option: body.recovery_option ?? p.recovery_option ?? 'catch_up_1_5x' };
    const amendment = amendmentFor(state, asOf, option);
    if (!amendment) throw errors.unprocessable('NOTHING_TO_AMEND', 'No future instalments to amend.', 'সামনে কোনো কিস্তি নেই।');
    const guard = checkGuardrails(bundle, asOf, amendment, app.cfg);
    if (!guard.ok) throw errors.unprocessable('GUARDRAIL_FAILED', `Guardrail failed: ${guard.problems.join(', ')}`, 'নিয়ম ভঙ্গ হবে — অনুমোদন করা যাবে না।', guard.problems);
    // ceiling with the latest numbers
    const budget = await computeBudget(q, app, p.branch_id, asOf);
    const cost = optionCost(state, asOf, option);
    const over = budget.weeks.some((w) => w.approved_deferred_bdt + (cost[w.week_start] ?? 0) > w.ceiling_bdt);
    if (over && !body.confirm_over_budget) throw errors.conflict('OVER_BUDGET_CONFIRM', 'This will exceed the weekly deferral limit. Confirm to approve anyway.', 'সীমা ছাড়িয়ে যাবে — নিশ্চিত?', { cost });
    const am = await insertAmendment(q, { loan_id: p.loan_id, ...amendment, proposal_id: p.id, reason: `কিস্তি সহায়ক: ${p.replan_class}${body.note ? ` — ${body.note}` : ''}`.slice(0, 300), approved_by: user.id, is_sample: bundle.borrower.is_sample });
    const decided = await decideProposal(q, id, { status: 'approved', by: user.id, note: body.note, type, weeks, recovery: amendment.recovery_option });
    const after = stateOf(await loadLoanBundle(q, p.loan_id), asOf, app.cfg);
    const messages = await writeReplanMessage(q, bundle, am, state, after);
    return { proposal: decided, amendment: am, messages, preview: preview(guard.before, guard.after, asOf) };
  });
}

async function writeReplanMessage(q, bundle, am, before, after) {
  const b = bundle.borrower;
  let code;
  let params;
  if (am.type === 'deferral_voucher') {
    const firstPaused = before.weeks.find((w) => w.week_no === am.from_week_no);
    code = 'REPLAN_VOUCHER';
    params = { name: b.full_name_bn, date: firstPaused?.due_date, weeks: am.weeks, nextDate: after.next_due?.due_date, amount: after.next_due?.amount_bdt ?? bundle.loan.weekly_instalment_bdt };
  } else {
    code = 'REPLAN_STEPDOWN';
    const tailWeeks = Math.ceil((4 * (bundle.loan.weekly_instalment_bdt - am.reduced_amount_bdt)) / bundle.loan.weekly_instalment_bdt);
    params = {
      name: b.full_name_bn,
      weeks: 4,
      reduced: am.reduced_amount_bdt,
      recoveryText: stepDownRecoveryText(am.recovery_option, { catchUpAmount: Math.round(bundle.loan.weekly_instalment_bdt * 1.5), tailWeeks, weekly: bundle.loan.weekly_instalment_bdt }),
    };
  }
  const body = renderMessage(code, params);
  const channels = b.message_pref === 'both' ? ['sms', 'voice'] : [b.message_pref];
  const out = [];
  for (const ch of channels) {
    const m = await insertMessage(q, { borrower_id: b.id, branch_id: bundle.centre.branch_id, channel: ch, template_code: code, body_bn: body, spoken_script_bn: ch === 'voice' ? spokenScript(body) : null, to_msisdn: b.phone_msisdn, target_due_date: null, is_sample: b.is_sample });
    if (m) out.push(m);
  }
  return out;
}

/** Revoke an amendment before it takes effect (14.6) — a new `revocation` row, never an edit. */
export async function revokeAmendment(app, user, amendmentId, reason) {
  const asOf = clock.today();
  return app.db.tx(async (q) => {
    const am = await getAmendment(q, amendmentId);
    if (!am || am.type === 'revocation') throw errors.notFound('Amendment');
    const bundle = await loadLoanBundle(q, am.loan_id);
    if (bundle.centre.branch_id !== user.branch_id) throw errors.forbidden();
    if (bundle.amendments.some((a) => a.revokes_amendment_id === am.id)) throw errors.conflict('ALREADY_REVOKED', 'Already revoked.', 'আগেই বাতিল করা হয়েছে।');
    const slot = effectiveSchedule(bundle.schedule, bundle.amendments, bundle.loan.weekly_instalment_bdt).find((s) => s.amendment_id === am.id && !s.tail);
    if (slot && slot.original_due_date <= asOf) throw errors.unprocessable('ALREADY_IN_EFFECT', 'This amendment has already taken effect.', 'এই পরিবর্তন ইতিমধ্যে কার্যকর হয়েছে।');
    return insertAmendment(q, { loan_id: am.loan_id, type: 'revocation', from_week_no: am.from_week_no, weeks: am.weeks, revokes_amendment_id: am.id, reason: reason ?? 'বাতিল', approved_by: user.id, is_sample: bundle.borrower.is_sample });
  });
}

export const LiquidityBody = z.object({ bank_reserve_bdt: z.number().int().min(0).max(1e10), as_of_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict();
