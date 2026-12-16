/**
 * Manager dashboard KPIs (12.2) and the RFC-4180 UTF-8-BOM monthly CSV (12.3).
 * Both read the same ledger engine, so the dashboard, CSV and passbook always agree.
 */
import { PAYMENT_TYPES, moneyType } from '../domain/ledger.js';
import { clock } from '../lib/clock.js';
import { addDays, weekStart, lastDayOfMonth } from '../lib/dates.js';
import { errors } from '../lib/errors.js';
import { getBranch, usersOfBranch } from '../repos/directory.js';
import { listConflicts, listFlags, openCashGaps, latestBrief } from '../repos/ops.js';
import { computeRisk } from './riskService.js';
import { computeBudget } from './replanService.js';
import { loadBranchPortfolio, stateOf } from './portfolio.js';

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : null);

/** Due (pause-adjusted) and collected Taka for a date range [from, to]. */
export function weekFigures(bundles, from, to) {
  let due = 0;
  let collected = 0;
  for (const b of bundles) {
    for (const w of b.state.weeks) if (!w.paused && w.due_date >= from && w.due_date <= to) due += w.amount;
    for (const e of b.entries) {
      const attributed = e.entry_type === 'correction_offset' ? b.entries.find((p) => p.id === e.parent_entry_id)?.collection_date ?? e.collection_date : e.collection_date;
      if (PAYMENT_TYPES.has(moneyType(e)) && attributed >= from && attributed <= to) collected += e.amount_bdt;
    }
  }
  return { due, collected };
}

export async function dashboardSummary(app, user, asOf = clock.today()) {
  return app.db.tx(async (q) => {
    const risk = await computeRisk(q, app, user.branch_id, asOf);
    const pf = risk.portfolio;
    const bundles = pf.bundles;
    const ws = weekStart(asOf);
    const thisWeek = weekFigures(bundles, ws, asOf);
    const dueToDate = bundles.reduce((s, b) => s + b.state.due_to_date_bdt, 0);
    const paidToDate = bundles.reduce((s, b) => s + Math.min(b.state.paid_to_date_bdt, b.state.due_to_date_bdt + b.state.advance_bdt), 0);
    const arrears = bundles.reduce((s, b) => s + b.state.arrears_bdt, 0);
    const withArrears = bundles.filter((b) => b.state.arrears_bdt > 0).length;
    const [conflicts, flags, gaps, brief, budget] = await Promise.all([listConflicts(q, { branchId: user.branch_id }), listFlags(q, { branchId: user.branch_id }), openCashGaps(q, user.branch_id), latestBrief(q, user.branch_id), computeBudget(q, app, user.branch_id, asOf, pf)]);
    const classes = {};
    let provision = 0;
    for (const b of bundles) {
      classes[b.state.loan_class] = (classes[b.state.loan_class] ?? 0) + 1;
      provision += b.state.provision_bdt;
    }
    const centres = new Map();
    for (const b of bundles) {
      const c = centres.get(b.centre.id) ?? { centre_id: b.centre.id, code: b.centre.code, name_bn: b.centre.name_bn, name_en: b.centre.name_en, arrears_bdt: 0, borrowers_with_arrears: 0, borrowers: 0, disaster: pf.disasters.isInDisaster(b.centre.id) };
      c.arrears_bdt += b.state.arrears_bdt;
      c.borrowers += 1;
      if (b.state.arrears_bdt > 0) c.borrowers_with_arrears += 1;
      centres.set(b.centre.id, c);
    }
    const trend = [];
    for (let i = 7; i >= 0; i -= 1) {
      const from = addDays(ws, -7 * i);
      const to = i === 0 ? asOf : addDays(from, 6);
      const f = weekFigures(bundles, from, to);
      trend.push({ week_start: from, due_bdt: f.due, collected_bdt: f.collected, collection_rate_pct: pct(f.collected, f.due) });
    }
    const replanned = bundles.filter((b) => b.state.replanned);
    const support = risk.rows.filter((r) => r.band === 'support').length;
    const watch = risk.rows.filter((r) => r.band === 'watch').length;
    const disasterCentres = [...centres.values()].filter((c) => c.disaster);
    const { portfolio: _p, ...budgetView } = budget;
    return {
      as_of: asOf,
      week_start: ws,
      kpis: {
        collection_rate_this_week_pct: pct(thisWeek.collected, thisWeek.due),
        expected_this_week_bdt: thisWeek.due,
        collected_this_week_bdt: thisWeek.collected,
        cumulative_recovery_rate_pct: pct(paidToDate, dueToDate),
        arrears_outstanding_bdt: arrears,
        borrowers_with_arrears: withArrears,
        support_count: support,
        watch_count: watch,
        open_cash_gaps: gaps.length,
        open_conflicts: conflicts.length,
        open_flags: flags.length,
        open_items: gaps.length + conflicts.length + flags.length,
        active_replans: replanned.length,
        disaster_centres: disasterCentres.length,
        active_loans: bundles.length,
      },
      loan_classes: { counts: classes, required_provision_bdt: provision, label_bn: 'আনুমানিক', label_en: 'Estimate' },
      centres: [...centres.values()],
      trend_8_weeks: trend,
      cash_gaps: gaps.map((g) => ({ id: g.id, officer_id: g.officer_id, officer_name_bn: g.officer_name_bn, officer_name_en: g.officer_name_en, collection_date: g.collection_date, variance_bdt: g.variance_bdt, client_expected_bdt: g.client_expected_bdt, server_expected_bdt: g.server_expected_bdt, counted_bdt: g.counted_bdt, status: g.status })),
      replan_budget: budgetView,
      latest_brief: brief ? { id: brief.id, week_start: brief.week_start, text_bn: brief.text_bn, generator: brief.generator, verified: brief.verifier_result?.pass ?? false } : null,
      disaster_note_bn: disasterCentres.length ? `দুর্যোগ মোডে ${disasterCentres.length.toString().replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[d])}টি কেন্দ্র` : null,
      model_status: app.models?.status ?? {},
    };
  });
}

/* ---------------- CSV (12.3) ---------------- */

const COLUMNS = [
  'branch', 'centre_code', 'centre_name_bn', 'officer', 'member_no', 'borrower_name_bn', 'passbook_code', 'loan_id', 'principal_bdt', 'total_payable_bdt', 'weekly_instalment_bdt',
  'due_in_month_bdt', 'collected_in_month_bdt', 'cumulative_due_bdt', 'cumulative_paid_bdt', 'arrears_bdt', 'remaining_bdt', 'savings_deposited_in_month_bdt', 'savings_balance_bdt',
  'weeks_missed_in_month', 'weeks_partial_in_month', 'risk_band', 'disaster_mode', 'days_overdue', 'loan_class', 'replanned', 'replan_type', 'vouchers_used', 'is_sample',
];
const NUMERIC = new Set(['principal_bdt', 'total_payable_bdt', 'weekly_instalment_bdt', 'due_in_month_bdt', 'collected_in_month_bdt', 'cumulative_due_bdt', 'cumulative_paid_bdt', 'arrears_bdt', 'remaining_bdt', 'savings_deposited_in_month_bdt', 'savings_balance_bdt', 'weeks_missed_in_month', 'weeks_partial_in_month', 'days_overdue', 'vouchers_used']);

/** RFC 4180 field: quote when needed, double inner quotes, neutralise formula injection in text cells. */
export function csvField(value, numeric = false) {
  if (value === null || value === undefined) return '';
  if (numeric && typeof value === 'number') return String(value);
  let s = String(value);
  if (!numeric && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function* monthlyCsv(app, user, month) {
  const today = clock.today();
  const first = `${month}-01`;
  if (first > today) throw errors.validation([{ field: 'month', message: 'month is in the future' }]);
  const last = lastDayOfMonth(month);
  const asOf = last < today ? last : today;
  const branch = await getBranch(app.db, user.branch_id);
  const officers = new Map((await usersOfBranch(app.db, user.branch_id)).map((u) => [u.id, u]));
  const risk = await app.db.tx((q) => computeRisk(q, app, user.branch_id, asOf, { store: false }));
  const pf = risk.portfolio;
  const bandByLoan = new Map(risk.rows.map((r) => [r.bundle.loan.id, r.band]));
  yield '\uFEFF';
  yield `${COLUMNS.join(',')}\r\n`;
  for (const b of pf.bundles) {
    if (b.loan.disbursed_on > asOf) continue;
    const st = stateOf(b, asOf, app.cfg);
    const inMonth = (d) => d >= first && d <= asOf;
    const dueInMonth = st.weeks.filter((w) => !w.paused && inMonth(w.due_date)).reduce((s, w) => s + w.amount, 0);
    let collected = 0;
    let savingsIn = 0;
    for (const e of b.entries) {
      const mt = moneyType(e);
      if (!inMonth(e.collection_date)) continue;
      if (PAYMENT_TYPES.has(mt)) collected += e.amount_bdt;
      if (mt === 'savings_deposit') savingsIn += e.amount_bdt;
    }
    const row = {
      branch: branch.name_en,
      centre_code: b.centre.code,
      centre_name_bn: b.centre.name_bn,
      officer: officers.get(b.centre.assigned_officer_id)?.full_name_en ?? '',
      member_no: b.borrower.member_no,
      borrower_name_bn: b.borrower.full_name_bn,
      passbook_code: b.borrower.passbook_code,
      loan_id: b.loan.id,
      principal_bdt: b.loan.principal_bdt,
      total_payable_bdt: b.loan.total_payable_bdt,
      weekly_instalment_bdt: b.loan.weekly_instalment_bdt,
      due_in_month_bdt: dueInMonth,
      collected_in_month_bdt: collected,
      cumulative_due_bdt: st.due_to_date_bdt,
      cumulative_paid_bdt: st.paid_to_date_bdt,
      arrears_bdt: st.arrears_bdt,
      remaining_bdt: st.remaining_bdt,
      savings_deposited_in_month_bdt: savingsIn,
      savings_balance_bdt: st.savings_balance_bdt,
      weeks_missed_in_month: st.weeks.filter((w) => inMonth(w.due_date) && w.status === 'missed').length,
      weeks_partial_in_month: st.weeks.filter((w) => inMonth(w.due_date) && w.status === 'partial').length,
      risk_band: bandByLoan.get(b.loan.id) ?? '',
      disaster_mode: pf.disasters.isInDisaster(b.centre.id) ? 'true' : 'false',
      days_overdue: st.days_overdue,
      loan_class: st.loan_class,
      replanned: st.replanned ? 'true' : 'false',
      replan_type: st.replan_type ?? '',
      vouchers_used: st.vouchers_used,
      is_sample: b.borrower.is_sample ? 'true' : 'false',
    };
    yield `${COLUMNS.map((c) => csvField(row[c], NUMERIC.has(c))).join(',')}\r\n`;
  }
}

export async function csvFilename(app, user, month) {
  const branch = await getBranch(app.db, user.branch_id);
  return `takarkhobor_${branch.ref.replace(/^br-/, '')}_${month}${branch.is_sample ? '_sample' : ''}.csv`;
}

export { loadBranchPortfolio };
