/**
 * Atomic batch sync (blueprint 7.4). Each entry (or a payment + its same-day savings) runs in its
 * own transaction, so one bad entry never sinks the batch. Idempotent on client_tx_id.
 */
import { z } from 'zod';
import { PAYMENT_TYPES, PHONE_ENTRY_TYPES, effectiveSchedule } from '../domain/ledger.js';
import { clock } from '../lib/clock.js';
import { dhakaDate } from '../lib/dates.js';
import { entryByClientTx, loadLoanBundle, lockScheduleRow, otherOfficerEntriesForWeek } from '../repos/loans.js';
import { conflictByIncomingTx, insertConflict } from '../repos/ops.js';
import { appendWithReceipt, writeReceipt } from './ledgerWriter.js';
import { stateOf } from './portfolio.js';

export const SyncEntry = z
  .object({
    client_tx_id: z.string().uuid(),
    loan_id: z.string().uuid(),
    borrower_id: z.string().uuid(),
    week_no: z.number().int().min(1).max(80),
    entry_type: z.enum(PHONE_ENTRY_TYPES),
    amount_bdt: z.number().int().min(0).max(200000),
    stated_remaining_bdt: z.number().int().min(0).max(200000).nullable().optional(),
    source: z.enum(['tap', 'voice', 'text']),
    recorded_at_device: z.string().datetime({ offset: true }),
    note: z.string().max(200).nullable().optional(),
    device_id: z.string().min(1).max(64).optional(),
  })
  .strict()
  .superRefine((e, ctx) => {
    if (e.entry_type === 'missed_marker' && e.amount_bdt !== 0) ctx.addIssue({ code: 'custom', path: ['amount_bdt'], message: 'missed_marker amount must be 0' });
    if (PAYMENT_TYPES.has(e.entry_type) && e.amount_bdt <= 0) ctx.addIssue({ code: 'custom', path: ['amount_bdt'], message: 'payment amount must be positive' });
    if (e.entry_type === 'savings_deposit' && (e.amount_bdt < 1 || e.amount_bdt > 5000)) ctx.addIssue({ code: 'custom', path: ['amount_bdt'], message: 'savings deposit must be 1–5,000 Taka (deposits only)' });
  });

export const SyncBatch = z.object({ device_id: z.string().min(1).max(64), entries: z.array(SyncEntry).min(1).max(100) }).strict();

const reject = (item, code, message_bn) => ({ client_tx_id: item.client_tx_id, result: 'rejected', error_code: code, message_bn });

/** Hard business validation (7.4 step 3). Returns an error result or null. */
function businessCheck(item, bundle, user) {
  if (!bundle || bundle.loan.status !== 'active') return reject(item, 'LOAN_NOT_ACTIVE', 'ঋণটি সক্রিয় নয়');
  if (bundle.loan.borrower_id !== item.borrower_id) return reject(item, 'BORROWER_LOAN_MISMATCH', 'ঋণগ্রহীতা ও ঋণ মিলছে না');
  if (bundle.centre.branch_id !== user.branch_id) return reject(item, 'OTHER_BRANCH', 'অন্য শাখার ঋণ');
  const maxWeek = effectiveSchedule(bundle.schedule, bundle.amendments, bundle.loan.weekly_instalment_bdt).reduce((m, s) => Math.max(m, s.week_no), 0);
  if (item.week_no > maxWeek) return reject(item, 'WEEK_OUT_OF_SCHEDULE', 'সপ্তাহ নম্বর সময়সূচিতে নেই');
  if (PAYMENT_TYPES.has(item.entry_type)) {
    const paid = bundle.entries.reduce((s, e) => s + (PAYMENT_TYPES.has(e.offset_of_type ?? e.entry_type) ? e.amount_bdt : 0), 0);
    if (item.amount_bdt > bundle.loan.total_payable_bdt - paid) return reject(item, 'AMOUNT_ABOVE_REMAINING', 'পরিমাণ মোট বাকির চেয়ে বেশি');
  }
  return null;
}

function toRow(item, user, deviceId, bundle) {
  const recorded = new Date(item.recorded_at_device);
  return {
    client_tx_id: item.client_tx_id,
    loan_id: item.loan_id,
    borrower_id: item.borrower_id,
    centre_id: bundle.centre.id,
    officer_id: user.id,
    week_no: item.week_no,
    entry_type: item.entry_type,
    amount_bdt: item.amount_bdt,
    stated_remaining_bdt: item.stated_remaining_bdt ?? null,
    source: item.source,
    recorded_at_device: recorded.toISOString(),
    received_at_server: clock.now().toISOString(),
    collection_date: dhakaDate(recorded),
    device_id: item.device_id ?? deviceId,
    note: item.note ?? null,
    is_sample: bundle.borrower.is_sample,
  };
}

async function processGroup(app, user, deviceId, payment, savings) {
  return app.db.tx(async (q) => {
    const results = [];
    const anchor = payment ?? savings;
    const bundle = await loadLoanBundle(q, anchor.loan_id);
    let paymentRow = null;

    for (const item of [payment, savings].filter(Boolean)) {
      const existing = await entryByClientTx(q, item.client_tx_id);
      if (existing) {
        results.push({ client_tx_id: item.client_tx_id, result: 'duplicate_replay', entry_id: existing.id });
        continue;
      }
      const held = await conflictByIncomingTx(q, item.client_tx_id);
      if (held) {
        results.push({ client_tx_id: item.client_tx_id, result: 'conflict', conflict_id: held.id, message_bn: 'ম্যানেজার দেখবেন' });
        continue;
      }
      const bad = businessCheck(item, bundle, user);
      if (bad) {
        results.push(bad);
        continue;
      }
      await lockScheduleRow(q, item.loan_id, Math.min(item.week_no, bundle.loan.duration_weeks));
      if (item.entry_type !== 'savings_deposit') {
        const [other] = await otherOfficerEntriesForWeek(q, item.loan_id, item.week_no, user.id);
        if (other) {
          const row = toRow(item, user, deviceId, bundle);
          const conflict = await insertConflict(q, {
            loan_id: item.loan_id,
            week_no: item.week_no,
            committed_entry_id: other.id,
            incoming_payload: row,
            incoming_client_tx_id: item.client_tx_id,
            incoming_officer_id: user.id,
            amounts_differ: other.amount_bdt !== item.amount_bdt || other.entry_type !== item.entry_type,
            reason_code: 'DIFFERENT_OFFICER_SAME_WEEK',
            is_sample: bundle.borrower.is_sample,
          });
          const c = conflict ?? (await conflictByIncomingTx(q, item.client_tx_id));
          results.push({ client_tx_id: item.client_tx_id, result: 'conflict', conflict_id: c.id, message_bn: 'ম্যানেজার দেখবেন' });
          continue;
        }
      }
      const row = toRow(item, user, deviceId, bundle);
      const isPayment = PAYMENT_TYPES.has(item.entry_type);
      // savings that follow an accepted payment share its receipt (RCPT_WITH_SAVINGS)
      const out = await appendWithReceipt(q, app, { entry: row, receipt: isPayment ? !savings : !paymentRow });
      if (isPayment) paymentRow = out.entry;
      bundle.entries.push(out.entry);
      results.push({ client_tx_id: item.client_tx_id, result: out.replay ? 'duplicate_replay' : 'accepted', entry_id: out.entry.id, flags: out.flags.map((f) => f.rule_code), message_bn: out.flags.length ? 'যাচাই করা হবে' : undefined, _row: out.entry });
    }

    // combined or single receipt for a payment+savings pair
    const accepted = results.filter((r) => r.result === 'accepted');
    if (payment && savings && accepted.length) {
      const pay = accepted.find((r) => r.client_tx_id === payment.client_tx_id)?._row ?? null;
      const sav = accepted.find((r) => r.client_tx_id === savings.client_tx_id)?._row ?? null;
      if (pay) await writeReceipt(q, app.cfg, { bundle: await loadLoanBundle(q, anchor.loan_id), payment: pay, savings: sav });
    }
    for (const r of results) delete r._row;
    return results;
  });
}

/** Pair each payment with a same-loan, same-day savings item from the same batch. */
function pairItems(items) {
  const used = new Set();
  const groups = [];
  items.forEach((it, i) => {
    if (used.has(i)) return;
    if (PAYMENT_TYPES.has(it.entry_type)) {
      const day = dhakaDate(new Date(it.recorded_at_device));
      const j = items.findIndex((s, k) => k !== i && !used.has(k) && s.entry_type === 'savings_deposit' && s.loan_id === it.loan_id && dhakaDate(new Date(s.recorded_at_device)) === day);
      used.add(i);
      if (j >= 0) {
        used.add(j);
        groups.push({ payment: it, savings: items[j], idx: [i, j] });
      } else groups.push({ payment: it, savings: null, idx: [i] });
    } else if (it.entry_type === 'savings_deposit') {
      used.add(i);
      groups.push({ payment: null, savings: it, idx: [i] });
    } else {
      used.add(i);
      groups.push({ payment: it, savings: null, idx: [i] });
    }
  });
  return groups;
}

export async function syncBatch(app, user, batch) {
  const byTx = new Map();
  for (const g of pairItems(batch.entries)) {
    let res;
    try {
      res = await processGroup(app, user, batch.device_id, g.payment, g.savings);
    } catch (err) {
      app.logger.warn({ err: err.message, code: err.code }, 'sync entry failed');
      res = [g.payment, g.savings].filter(Boolean).map((it) => reject(it, err.code === '23514' ? 'DATA_RULE' : 'SERVER_ERROR', 'সার্ভারে সমস্যা — আবার পাঠানো হবে'));
    }
    for (const r of res) byTx.set(r.client_tx_id, r);
  }
  const results = batch.entries.map((it) => byTx.get(it.client_tx_id));
  const loanIds = [...new Set(batch.entries.map((e) => e.loan_id))];
  const balances = {};
  const today = clock.today();
  for (const id of loanIds) {
    const b = await loadLoanBundle(app.db, id);
    if (!b || b.centre.branch_id !== user.branch_id) continue;
    const st = stateOf(b, today, app.cfg);
    balances[id] = { paid_to_date_bdt: st.paid_to_date_bdt, remaining_bdt: st.remaining_bdt, arrears_bdt: st.arrears_bdt, savings_balance_bdt: st.savings_balance_bdt, next_due: st.next_due };
  }
  return { results, balances };
}
