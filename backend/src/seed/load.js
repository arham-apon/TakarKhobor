/**
 * Seed loader (blueprint 5.x, 16.2): writes the deterministic synthetic dataset into the database,
 * then derives everything the demo needs through the SAME services the API uses:
 * Entry Guard flags (rules in received order, model by replay), sync conflicts (3 open, 5 resolved
 * through the resolver), receipts for the last 7 days, Cash Match records (2 gaps), risk scores,
 * Kisti Sahayak proposals and tomorrow's reminders.
 */
import bcrypt from 'bcryptjs';
import { generateDataset } from './generator.js';
import { PRODUCT } from '../domain/schedule.js';
import { PAYMENT_TYPES, moneyType } from '../domain/ledger.js';
import { evaluateRules } from '../ml/guard.js';
import { buildRuleContext } from '../ml/guardContext.js';
import { replayGuard } from '../ml/guardEngine.js';
import { clock } from '../lib/clock.js';
import { addDays } from '../lib/dates.js';
import { uuidv5 } from '../lib/ids.js';
import { dropAll, migrate } from '../db/index.js';
import { insertConflict, insertFlag, insertCash } from '../repos/ops.js';
import { insertLoanProduct, loadLoanBundles } from '../repos/loans.js';
import { writeReceipt } from '../services/ledgerWriter.js';
import { resolveConflictTx } from '../services/correctionService.js';
import { computeRisk } from '../services/riskService.js';
import { generateProposals } from '../services/replanService.js';
import { dispatchDueReminders } from '../services/messageService.js';
import { PostgresCheckpointer } from '../ai/checkpointer.js';

export const DEMO_PIN = '123456';

/** Bulk insert through json_populate_recordset (one parameter, any number of rows). */
async function bulk(q, table, cols, rows, chunk = 2000) {
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk).map((r) => Object.fromEntries(cols.map((c) => [c, r[c] ?? null])));
    await q.query(`INSERT INTO ${table} (${cols.join(', ')}) SELECT ${cols.join(', ')} FROM json_populate_recordset(NULL::${table}, $1::json)`, [JSON.stringify(part)]);
  }
}

const DENOMS = [1000, 500, 200, 100, 50, 20, 10];
function denominations(amount) {
  const counts = {};
  let left = amount;
  for (const d of DENOMS) {
    const n = Math.floor(left / d);
    if (n) counts[String(d)] = n;
    left -= n * d;
  }
  return { counts, coins: left };
}

export async function seedDatabase(db, cfg, { models, anchor = clock.today(), logger = null } = {}) {
  const log = (msg, extra) => logger?.info?.(extra ?? {}, msg);
  const t0 = Date.now();
  const ds = generateDataset({ anchor });
  const pinHash = bcrypt.hashSync(DEMO_PIN, 10);
  const app = { db, cfg, models, guard: null, logger };
  const managers = new Map(ds.users.filter((u) => u.role === 'manager').map((u) => [u.branch_id, u]));
  const branchOfCentre = new Map(ds.centres.map((c) => [c.id, c.branch_id]));

  await db.tx(async (q) => {
    await insertLoanProduct(q, { code: PRODUCT.code, name_bn: PRODUCT.nameBn, rate: PRODUCT.defaultRate, durations: PRODUCT.durations, minGraceDays: PRODUCT.minGraceDays, minPrincipal: PRODUCT.minPrincipal, maxPrincipal: PRODUCT.maxPrincipal, principalStep: PRODUCT.principalStep });
    const S = { is_sample: true };
    await bulk(q, 'branches', ['id', 'ref', 'name_bn', 'name_en', 'district', 'is_sample', 'created_at'], ds.branches.map((b) => ({ ...b, ...S, created_at: new Date().toISOString() })));
    await bulk(q, 'users', ['id', 'ref', 'branch_id', 'role', 'login_id', 'pin_hash', 'full_name_bn', 'full_name_en', 'active', 'is_sample', 'created_at'], ds.users.map((u) => ({ ...u, pin_hash: pinHash, active: true, ...S, created_at: new Date().toISOString() })));
    await bulk(q, 'centres', ['id', 'ref', 'branch_id', 'code', 'name_bn', 'name_en', 'village_bn', 'collection_weekday', 'meeting_time', 'assigned_officer_id', 'flood_prone', 'gauge_station', 'is_sample'], ds.centres.map((c) => ({ ...c, ...S })));
    await bulk(
      q,
      'borrowers',
      ['id', 'ref', 'centre_id', 'member_no', 'full_name_bn', 'full_name_en', 'guardian_name_bn', 'guardian_name_en', 'name_search_keys', 'phone_msisdn', 'phone_type', 'message_pref', 'passbook_code', 'passbook_token', 'member_since', 'is_sample'],
      ds.borrowers.map((b) => ({ ...b, guardian_name_en: b.guardian_name_en ?? '', ...S })),
    );
    await bulk(
      q,
      'loans',
      ['id', 'borrower_id', 'product_code', 'principal_bdt', 'service_charge_rate', 'total_payable_bdt', 'weekly_instalment_bdt', 'final_instalment_bdt', 'duration_weeks', 'disbursed_on', 'first_due_date', 'status', 'is_sample', 'created_at'],
      ds.loans.map((l) => ({ ...l, status: l.status ?? 'active', ...S, created_at: `${l.disbursed_on}T04:00:00Z` })),
    );
    await bulk(q, 'repayment_schedule', ['id', 'loan_id', 'week_no', 'due_date', 'amount_due_bdt'], ds.schedules);
    await bulk(
      q,
      'disaster_events',
      ['id', 'centre_id', 'kind', 'source', 'starts_on', 'ends_on', 'active', 'note_bn', 'station', 'level_cm', 'created_by', 'is_sample', 'created_at'],
      ds.disaster_events.map((d) => ({ ...d, ...S, created_at: `${d.starts_on}T03:00:00Z` })),
    );
    const ordered = [...ds.entries].sort((a, b) => (a.received_at_server < b.received_at_server ? -1 : a.received_at_server > b.received_at_server ? 1 : a.id.localeCompare(b.id)));
    await bulk(
      q,
      'ledger_entries',
      ['id', 'client_tx_id', 'loan_id', 'borrower_id', 'centre_id', 'officer_id', 'week_no', 'entry_type', 'amount_bdt', 'offset_of_type', 'parent_entry_id', 'stated_remaining_bdt', 'source', 'recorded_at_device', 'received_at_server', 'collection_date', 'device_id', 'note', 'is_sample'],
      ordered.map((e) => ({ ...e, device_id: e.device_id ?? 'seed', ...S })),
    );
    log('base tables loaded', { entries: ordered.length, ms: Date.now() - t0 });

    /* ---- Entry Guard: layer 1 rules in received order, exactly like live sync ---- */
    const loanById = new Map(ds.loans.map((l) => [l.id, l]));
    const centreById = new Map(ds.centres.map((c) => [c.id, c]));
    const borrowerById = new Map(ds.borrowers.map((b) => [b.id, b]));
    const scheduleByLoan = new Map();
    for (const s of ds.schedules) {
      if (!scheduleByLoan.has(s.loan_id)) scheduleByLoan.set(s.loan_id, []);
      scheduleByLoan.get(s.loan_id).push(s);
    }
    const disasterFor = (centreId, date) => ds.disaster_events.some((d) => d.centre_id === centreId && date >= d.starts_on && (!d.ends_on || date <= d.ends_on));
    const priorByLoan = new Map();
    const ruleFlagged = new Set();
    const flagRows = [];
    for (const e of ordered) {
      const prior = priorByLoan.get(e.loan_id) ?? [];
      const loan = loanById.get(e.loan_id);
      const centre = centreById.get(borrowerById.get(e.borrower_id).centre_id);
      const ctx = buildRuleContext({ entry: e, loan, schedule: scheduleByLoan.get(e.loan_id), amendments: [], priorEntries: prior, centre, inDisaster: disasterFor(e.centre_id, e.collection_date), serverNow: e.received_at_server });
      for (const f of evaluateRules(e, ctx)) {
        flagRows.push({ ledger_entry_id: e.id, ...f, created_at: e.received_at_server });
        ruleFlagged.add(e.id);
      }
      prior.push(e);
      priorByLoan.set(e.loan_id, prior);
    }
    /* ---- layer 2 drift model by replay (rule-flagged entries kept out of baselines) ---- */
    if (models?.guard) {
      const { flags } = replayGuard({
        model: models.guard,
        entries: ordered,
        enrich: (e) => ({ weekly: loanById.get(e.loan_id).weekly_instalment_bdt, inDisaster: disasterFor(e.centre_id, e.collection_date) }),
        exclude: ruleFlagged,
      });
      const byId = new Map(ordered.map((e) => [e.id, e]));
      for (const [id, f] of flags) flagRows.push({ ledger_entry_id: id, ...f, created_at: byId.get(id).received_at_server });
    }
    for (const f of flagRows) await insertFlag(q, { ...f, is_sample: true });
    log('entry guard flags', { rules: flagRows.filter((f) => f.layer === 'rules').length, model: flagRows.filter((f) => f.layer === 'model').length });

    /* ---- sync conflicts: insert all 8, resolve 5 through the real resolver ---- */
    for (const c of ds.collisions) {
      const incoming = { ...c.incoming, received_at_server: c.received_at_server, is_sample: true };
      const committed = ds.entries.find((e) => e.id === c.committed_entry_id);
      const row = await insertConflict(q, {
        loan_id: incoming.loan_id,
        week_no: incoming.week_no,
        committed_entry_id: c.committed_entry_id,
        incoming_payload: incoming,
        incoming_client_tx_id: incoming.client_tx_id,
        incoming_officer_id: incoming.officer_id,
        amounts_differ: committed.amount_bdt !== incoming.amount_bdt || committed.entry_type !== incoming.entry_type,
        reason_code: 'DIFFERENT_OFFICER_SAME_WEEK',
        created_at: c.received_at_server,
      });
      if (row && c.outcome !== 'open') {
        const mgr = managers.get(branchOfCentre.get(incoming.centre_id));
        const note = { keep_committed: 'আগের এন্ট্রি সঠিক — স্লিপ মিলিয়ে দেখা হয়েছে', accept_incoming: 'পরের এন্ট্রি সঠিক — স্লিপ মিলিয়ে দেখা হয়েছে', keep_both: 'দুই কর্মীই আলাদা টাকা পেয়েছেন' }[c.outcome];
        await resolveConflictTx(q, app, { id: mgr.id, role: 'system', branch_id: mgr.branch_id }, row.id, { resolution: c.outcome, note });
      }
    }

    /* ---- receipts for the last 7 days (one per borrower-day, payment + savings combined) ---- */
    const since = addDays(anchor, -7);
    const bundles = await loadLoanBundles(q, {});
    const bundleByLoan = new Map(bundles.map((b) => [b.loan.id, b]));
    const groups = new Map();
    for (const e of ordered) {
      if (e.collection_date < since) continue;
      const mt = moneyType(e);
      if (!PAYMENT_TYPES.has(mt) && mt !== 'savings_deposit') continue;
      const key = `${e.loan_id}|${e.collection_date}|${e.officer_id}`;
      const g = groups.get(key) ?? { payment: null, savings: null, created: e.received_at_server };
      if (mt === 'savings_deposit') g.savings = e;
      else if (!g.payment) g.payment = e;
      else {
        // a second payment the same day (duplicate typo) gets its own receipt, like live sync
        groups.set(`${key}|${e.id}`, { payment: e, savings: null, created: e.received_at_server });
        continue;
      }
      groups.set(key, g);
    }
    let receipts = 0;
    for (const g of groups.values()) {
      const anchorEntry = g.payment ?? g.savings;
      const m = await writeReceipt(q, cfg, { bundle: bundleByLoan.get(anchorEntry.loan_id), payment: g.payment, savings: g.savings, createdAt: g.created, asOf: anchorEntry.collection_date });
      if (m) receipts += 1;
    }
    log('receipts', { receipts });

    /* ---- Cash Match for the last 7 days: every officer-day matched except two planted gaps ---- */
    const days = await q.many(
      `SELECT officer_id, collection_date, cash_collected_bdt FROM v_officer_day_cash WHERE collection_date >= $1 AND collection_date <= $2 ORDER BY collection_date, officer_id`,
      [since, anchor],
    );
    const officerRef = new Map(ds.users.map((u) => [u.id, u.ref]));
    const lastDayOf = new Map();
    for (const d of days) lastDayOf.set(d.officer_id, d);
    const shortGap = lastDayOf.get([...officerRef].find(([, r]) => r === 'u-kamrul')?.[0]);
    const phoneGap = lastDayOf.get([...officerRef].find(([, r]) => r === 'u-shapla')?.[0]);
    for (const d of days) {
      let counted = d.cash_collected_bdt;
      let clientExpected = d.cash_collected_bdt;
      let note = null;
      if (d === shortGap) {
        counted -= 200;
        note = 'গণনায় ২০০ টাকা কম';
      }
      if (d === phoneGap) clientExpected += 495; // phone queue still held an entry that later became a conflict
      const { counts, coins } = denominations(counted);
      await insertCash(q, {
        client_tx_id: uuidv5(`cash:${d.officer_id}:${d.collection_date}`),
        officer_id: d.officer_id,
        collection_date: d.collection_date,
        denomination_counts: counts,
        coins_and_small_bdt: coins,
        counted_bdt: counted,
        client_expected_bdt: clientExpected,
        server_expected_bdt: d.cash_collected_bdt,
        variance_bdt: counted - d.cash_collected_bdt,
        status: counted === d.cash_collected_bdt ? 'matched' : counted < d.cash_collected_bdt ? 'short' : 'over',
        note,
        created_at: `${d.collection_date}T12:30:00Z`,
      });
    }

    /* ---- risk scores as of today ---- */
    if (models?.risk) for (const b of ds.branches) await computeRisk(q, app, b.id, anchor);
  });

  /* ---- Kisti Sahayak proposals and tomorrow's reminders (each runs its own transaction) ---- */
  const proposals = {};
  if (models?.replan && models?.risk) for (const b of ds.branches) proposals[b.ref] = (await generateProposals(app, b.id, anchor).catch((err) => ({ error: err.message }))) ?? null;
  const reminders = {};
  for (const b of ds.branches) reminders[b.ref] = await dispatchDueReminders(app, b.id, { tomorrow: addDays(anchor, 1) });

  const counts = await db.one(
    `SELECT (SELECT count(*) FROM borrowers)::int AS borrowers, (SELECT count(*) FROM ledger_entries)::int AS entries, (SELECT count(*) FROM entry_guard_flags)::int AS flags,
            (SELECT count(*) FROM sync_conflicts WHERE status = 'open')::int AS open_conflicts, (SELECT count(*) FROM simulated_messages)::int AS messages,
            (SELECT count(*) FROM replan_proposals)::int AS proposals, (SELECT count(*) FROM cash_reconciliations)::int AS cash_records`,
  );
  return { anchor, seconds: Math.round((Date.now() - t0) / 100) / 10, counts, proposals: Object.fromEntries(Object.entries(proposals).map(([k, v]) => [k, v?.created ?? v?.error ?? v])), reminders };
}

/** Demo reset (16.2): drop → migrate → seed → re-prime the in-memory Entry Guard and plan threads. */
export async function resetDemo(app) {
  await dropAll(app.db);
  await migrate(app.db);
  await PostgresCheckpointer.setup(app.db);
  const out = await seedDatabase(app.db, app.cfg, { models: app.models, logger: app.logger });
  await app.reprime();
  return { reset: true, ...out };
}
