/**
 * Auth (6.2), officer bootstrap pack (7.2), Cash Match (8.3), new loans (4.4), AI usage (6.3).
 */
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { buildLoan, PRODUCT } from '../domain/schedule.js';
import { clock } from '../lib/clock.js';
import { addDays } from '../lib/dates.js';
import { errors } from '../lib/errors.js';
import { signToken } from '../http/middleware.js';
import { borrowersOfCentres, centresOfBranch, centresOfOfficer, findUserByLogin, getBorrower, getBranch, borrowerBranch, usersOfBranch } from '../repos/directory.js';
import { activeLoanOfBorrower, insertLoan, loadLoanBundles } from '../repos/loans.js';
import { aiUsageSince, cashByClientTx, conflictsForOfficer, disastersOfBranch, flagsForEntries, insertCash, officerDayCash, plansForOfficerDay } from '../repos/ops.js';
import { disasterIndex, stateOf } from './portfolio.js';

/* ---------------- auth ---------------- */

export const LoginBody = z.object({ login_id: z.string().min(3).max(40), pin: z.string().regex(/^\d{6}$/, 'PIN must be 6 digits') }).strict();

export async function login(app, { login_id, pin }) {
  const user = await findUserByLogin(app.db, login_id.trim().toLowerCase());
  const ok = user ? await bcrypt.compare(pin, user.pin_hash) : await bcrypt.compare(pin, '$2b$10$invalidinvalidinvalidinvalidinvalidinvalidinvalidinv');
  if (!user || !ok) throw errors.unauthorized('Wrong login ID or PIN.', 'লগইন আইডি বা পিন ভুল।');
  const centres = user.role === 'officer' ? await centresOfOfficer(app.db, user.id) : [];
  const branch = await getBranch(app.db, user.branch_id);
  const token = signToken(app.cfg, user, centres.map((c) => c.id));
  return {
    token,
    expires_in_hours: app.cfg.JWT_TTL_HOURS,
    user: { id: user.id, role: user.role, login_id: user.login_id, name_bn: user.full_name_bn, name_en: user.full_name_en, branch_id: user.branch_id, branch_bn: branch.name_bn, branch_en: branch.name_en, centre_ids: centres.map((c) => c.id) },
  };
}

/* ---------------- bootstrap (7.2) ---------------- */

/** Shared offline pack for a set of centres. `full` returns every entry and schedule week (no 8-week window). */
async function buildPack(app, user, scopeCentres, allCentres, { full = false, officerId = null } = {}) {
  const today = clock.today();
  const ids = scopeCentres.map((c) => c.id);
  const [borrowers, bundles, events, conflicts, plans, users] = await Promise.all([
    borrowersOfCentres(app.db, ids),
    loadLoanBundles(app.db, { centreIds: ids }),
    disastersOfBranch(app.db, user.branch_id, { activeOnly: true }),
    officerId ? conflictsForOfficer(app.db, officerId) : Promise.resolve([]),
    officerId ? plansForOfficerDay(app.db, officerId, today) : Promise.resolve([]),
    usersOfBranch(app.db, user.branch_id),
  ]);
  const dz = disasterIndex(events, today);
  const from = full ? '0000-01-01' : addDays(today, -56);
  const to = full ? '9999-12-31' : addDays(today, 28);
  const loans = [];
  const schedule = [];
  const serverEntries = [];
  const amendments = [];
  for (const b of bundles) {
    for (const a of b.amendments) amendments.push({ id: a.id, loan_id: a.loan_id, borrower_id: b.borrower.id, type: a.type, from_week_no: a.from_week_no, weeks: a.weeks, reduced_amount_bdt: a.reduced_amount_bdt, recovery_option: a.recovery_option, revokes_amendment_id: a.revokes_amendment_id, proposal_id: a.proposal_id, reason: a.reason, approved_at: a.approved_at });
    const st = stateOf(b, today, app.cfg);
    loans.push({
      id: b.loan.id,
      borrower_id: b.borrower.id,
      principal_bdt: b.loan.principal_bdt,
      total_payable_bdt: b.loan.total_payable_bdt,
      weekly_instalment_bdt: b.loan.weekly_instalment_bdt,
      duration_weeks: b.loan.duration_weeks,
      first_due_date: b.loan.first_due_date,
      state: {
        paid_to_date_bdt: st.paid_to_date_bdt,
        remaining_bdt: st.remaining_bdt,
        arrears_bdt: st.arrears_bdt,
        savings_balance_bdt: st.savings_balance_bdt,
        next_due: st.next_due,
        current_due: st.current_due,
        paused_today: st.paused_today,
        collectable_bdt: st.collectable_bdt,
        replanned: st.replanned,
      },
    });
    for (const w of st.weeks) {
      const d = w.due_date ?? w.original_due_date;
      if (full || (d >= from && d <= to)) schedule.push({ loan_id: b.loan.id, week_no: w.week_no, due_date: w.due_date, amount_bdt: w.amount, allocated_bdt: w.allocated, status: w.status, paused: w.paused, pause_type: w.pause_type, reduced: w.reduced, tail: Boolean(w.tail), original_due_date: w.original_due_date });
    }
    for (const e of b.entries) if (e.collection_date >= from) serverEntries.push(e);
  }
  const flags = serverEntries.length ? await flagsForEntries(app.db, serverEntries.map((e) => e.id)) : [];
  const flagMap = new Map();
  for (const f of flags) {
    if (!flagMap.has(f.ledger_entry_id)) flagMap.set(f.ledger_entry_id, []);
    flagMap.get(f.ledger_entry_id).push({ rule_code: f.rule_code, status: f.status });
  }
  return {
    generated_at: clock.now().toISOString(),
    business_date: today,
    centres: scopeCentres.map((c) => ({ ...c, disaster: dz.isInDisaster(c.id), disaster_event: dz.eventFor(c.id) })),
    other_branch_centres: allCentres.filter((c) => !ids.includes(c.id)).map((c) => ({ id: c.id, code: c.code, name_bn: c.name_bn, name_en: c.name_en, collection_weekday: c.collection_weekday })),
    users: users.map((u) => ({ id: u.id, ref: u.ref, role: u.role, name_bn: u.full_name_bn, name_en: u.full_name_en })),
    borrowers: borrowers.map(({ phone_msisdn, passbook_token, ...b }) => ({ ...b, phone_last4: phone_msisdn ? phone_msisdn.slice(-4) : null, passbook_token })),
    loans,
    schedule,
    server_entries: serverEntries.map((e) => ({ ...e, flags: flagMap.get(e.id) ?? [] })),
    amendments,
    conflict_outcomes: conflicts.map((c) => ({ client_tx_id: c.incoming_client_tx_id, conflict_id: c.id, status: c.status, resolution: c.resolution, resulting_entry_id: c.resulting_entry_id })),
    visit_plan: plans.find((p) => p.status !== 'rejected') ?? null,
  };
}

export async function officerBootstrap(app, user, { full = false } = {}) {
  const centres = await centresOfBranch(app.db, user.branch_id);
  const mine = centres.filter((c) => c.assigned_officer_id === user.id);
  return buildPack(app, user, mine, centres, { full, officerId: user.id });
}

/** Manager view of the whole branch (same shape as the officer pack, always full history). */
export async function managerBootstrap(app, user) {
  const centres = await centresOfBranch(app.db, user.branch_id);
  return buildPack(app, user, centres, centres, { full: true });
}

/* ---------------- Cash Match (8.3) ---------------- */

const DENOMS = ['1000', '500', '200', '100', '50', '20', '10'];
export const CashBody = z
  .object({
    client_tx_id: z.string().uuid(),
    collection_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    denomination_counts: z.object(Object.fromEntries(DENOMS.map((d) => [d, z.number().int().min(0).max(10000)]))).partial().strict(),
    coins_and_small_bdt: z.number().int().min(0).max(100000).default(0),
    client_expected_bdt: z.number().int().min(0).max(10000000),
    note: z.string().max(200).optional(),
  })
  .strict();

export async function saveCash(app, user, body) {
  const existing = await cashByClientTx(app.db, body.client_tx_id);
  if (existing) return { ...existing, replay: true };
  const counted = DENOMS.reduce((s, d) => s + Number(d) * (body.denomination_counts[d] ?? 0), 0) + body.coins_and_small_bdt;
  const server = await officerDayCash(app.db, user.id, body.collection_date);
  const variance = counted - server;
  const tol = app.cfg.CASH_VARIANCE_TOLERANCE_BDT;
  const status = Math.abs(variance) <= tol ? 'matched' : variance < 0 ? 'short' : 'over';
  const row = await insertCash(app.db, { client_tx_id: body.client_tx_id, officer_id: user.id, collection_date: body.collection_date, denomination_counts: body.denomination_counts, coins_and_small_bdt: body.coins_and_small_bdt, counted_bdt: counted, client_expected_bdt: body.client_expected_bdt, server_expected_bdt: server, variance_bdt: variance, status, note: body.note });
  const label = status === 'matched' ? 'মিলেছে' : status === 'short' ? `কম ${Math.abs(variance)} টাকা` : `বেশি ${variance} টাকা`;
  return { ...(row ?? (await cashByClientTx(app.db, body.client_tx_id))), label_bn: label, needs_manager_attention: status !== 'matched' || body.client_expected_bdt !== server, replay: !row };
}

/* ---------------- new loan (4.4) ---------------- */

export const LoanBody = z
  .object({
    borrower_id: z.string().uuid(),
    principal_bdt: z.number().int().min(PRODUCT.minPrincipal).max(PRODUCT.maxPrincipal),
    service_charge_rate: z.number().min(0.01).max(0.2).optional(),
    duration_weeks: z.number().int().optional(),
    disbursed_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    first_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .strict();

export async function createLoan(app, user, body) {
  const where = await borrowerBranch(app.db, body.borrower_id);
  if (!where || where.branch_id !== user.branch_id) throw errors.notFound('Borrower');
  const borrower = await getBorrower(app.db, body.borrower_id);
  if (await activeLoanOfBorrower(app.db, body.borrower_id)) throw errors.conflict('ACTIVE_LOAN_EXISTS', 'This borrower already has an active loan.', 'এই সদস্যের একটি সক্রিয় ঋণ আছে।');
  const built = buildLoan({
    principal: body.principal_bdt,
    rate: body.service_charge_rate ?? PRODUCT.defaultRate,
    weeks: body.duration_weeks ?? PRODUCT.durations[0],
    disbursedOn: body.disbursed_on,
    firstDueDate: body.first_due_date,
    capPct: app.cfg.MRA_SERVICE_CHARGE_CAP_PCT,
    minGraceDays: app.cfg.MRA_MIN_GRACE_DAYS,
  });
  if (!built.ok) throw errors.unprocessable('LOAN_RULES_FAILED', built.problems.map((p) => p.message_en).join(' '), built.problems.map((p) => p.message_bn).join(' '), built.problems);
  const row = await app.db.tx((q) =>
    insertLoan(
      q,
      {
        borrower_id: body.borrower_id,
        product_code: PRODUCT.code,
        principal_bdt: body.principal_bdt,
        service_charge_rate: body.service_charge_rate ?? PRODUCT.defaultRate,
        total_payable_bdt: built.terms.total,
        weekly_instalment_bdt: built.terms.weekly,
        final_instalment_bdt: built.terms.final,
        duration_weeks: built.terms.weeks,
        disbursed_on: body.disbursed_on,
        first_due_date: body.first_due_date,
        is_sample: borrower.is_sample,
      },
      built.schedule,
    ),
  );
  return { loan: row, annual_rate_pct_declining: built.annualRatePct, schedule: built.schedule };
}

/* ---------------- AI usage (6.3 step 9) ---------------- */

export async function aiUsage(app) {
  const rows = await aiUsageSince(app.db, 24);
  return { window_hours: 24, enabled: app.ai.enabled(), provider: 'gemini', models: { text: app.cfg.GEMINI_TEXT_MODELS, stt: app.cfg.GEMINI_STT_MODELS, tts: app.cfg.GEMINI_TTS_MODELS }, circuit: app.ai.circuitStates(), rows };
}
