/**
 * Ledger writer: the only code path that appends money rows outside the seed.
 * Used by sync (7.4), corrections (4.2), conflict resolution (12.1) and Entry Guard review.
 * Inside ONE transaction it inserts the row, runs Entry Guard (flags never block), and writes the
 * deterministic receipt from figures recomputed after the insert (10.3).
 */
import { PAYMENT_TYPES } from '../domain/ledger.js';
import { renderMessage } from '../domain/messages.js';
import { clock } from '../lib/clock.js';
import { evaluateRules } from '../ml/guard.js';
import { buildRuleContext } from '../ml/guardContext.js';
import { insertEntry, loadLoanBundle } from '../repos/loans.js';
import { insertFlag, insertMessage, activeDisasterForCentre } from '../repos/ops.js';
import { stateOf } from './portfolio.js';

const NO_PHONE_LABEL = 'সিমুলেটেড — ফোন নেই, শুধু স্লিপ';

/**
 * Run Entry Guard for an entry that was just inserted. `prior` = loan entries before this one.
 * Returns the inserted flags.
 */
export async function guardEntry(q, app, { entry, bundle, prior }) {
  const disaster = await activeDisasterForCentre(q, entry.centre_id);
  const inDisaster = Boolean(disaster && entry.collection_date >= disaster.starts_on);
  const ctx = buildRuleContext({ entry, loan: bundle.loan, schedule: bundle.schedule, amendments: bundle.amendments, priorEntries: prior, centre: bundle.centre, inDisaster, serverNow: entry.received_at_server });
  const flags = evaluateRules(entry, ctx);
  if (app.guard) {
    const { flag } = app.guard.observe({ ...entry, recorded_at_device: new Date(entry.recorded_at_device).toISOString(), weekly: bundle.loan.weekly_instalment_bdt, inDisaster });
    if (flag) flags.push(flag);
  }
  const out = [];
  for (const f of flags) {
    const row = await insertFlag(q, { ledger_entry_id: entry.id, ...f, is_sample: entry.is_sample });
    if (row) out.push(row);
  }
  return out;
}

/**
 * Write the receipt(s) for accepted entries of one borrower in one go.
 * `payment` and/or `savings` are inserted ledger rows; `corrected` switches to RCPT_CORRECTED.
 */
export async function writeReceipt(q, cfg, { bundle, payment = null, savings = null, corrected = null, createdAt = null, asOf = null }) {
  const anchor = payment ?? savings ?? corrected?.entry;
  if (!anchor) return null;
  const today = clock.today();
  const st = stateOf(bundle, asOf ?? (today > anchor.collection_date ? today : anchor.collection_date), cfg);
  const b = bundle.borrower;
  let code;
  let params;
  if (corrected) {
    code = 'RCPT_CORRECTED';
    params = { name: b.full_name_bn, date: corrected.date, newAmount: corrected.newAmount, remaining: st.remaining_bdt };
  } else if (payment && savings) {
    code = 'RCPT_WITH_SAVINGS';
    params = { name: b.full_name_bn, amount: payment.amount_bdt, savings: savings.amount_bdt, remaining: st.remaining_bdt, savingsTotal: st.savings_balance_bdt };
  } else if (payment) {
    const wk = st.weeks.find((w) => w.week_no === payment.week_no);
    const weekRemaining = wk ? Math.max(0, wk.amount - wk.allocated) : 0;
    code = payment.entry_type === 'short_payment' && weekRemaining > 0 ? 'RCPT_PARTIAL' : 'RCPT_FULL';
    params = { name: b.full_name_bn, amount: payment.amount_bdt, remaining: st.remaining_bdt, weekRemaining };
  } else {
    code = 'RCPT_SAVINGS';
    params = { name: b.full_name_bn, savings: savings.amount_bdt, savingsTotal: st.savings_balance_bdt };
  }
  return insertMessage(q, {
    borrower_id: b.id,
    branch_id: bundle.centre.branch_id,
    channel: 'sms',
    direction: 'outbound',
    template_code: code,
    body_bn: renderMessage(code, params),
    related_entry_id: anchor.id,
    to_msisdn: b.phone_msisdn,
    label: b.phone_msisdn ? null : NO_PHONE_LABEL,
    is_sample: b.is_sample,
    created_at: createdAt,
  });
}

/**
 * Append one entry (+ optional same-borrower savings) with guard + receipt.
 * Returns { entry, savings, flags, receipt, replay }.
 */
export async function appendWithReceipt(q, app, { entry, savingsEntry = null, receipt = true }) {
  const before = await loadLoanBundle(q, entry.loan_id);
  const prior = before.entries;
  const ins = await insertEntry(q, entry);
  if (!ins.inserted) return { entry: ins.row, replay: true, flags: [] };
  const flags = await guardEntry(q, app, { entry: ins.row, bundle: before, prior });
  let sav = null;
  if (savingsEntry) {
    const s = await insertEntry(q, savingsEntry);
    sav = s.row;
    if (s.inserted) flags.push(...(await guardEntry(q, app, { entry: sav, bundle: before, prior: [...prior, ins.row] })));
  }
  let msg = null;
  if (receipt && (PAYMENT_TYPES.has(ins.row.entry_type) || ins.row.entry_type === 'savings_deposit')) {
    const after = await loadLoanBundle(q, entry.loan_id);
    msg = await writeReceipt(q, app.cfg, {
      bundle: after,
      payment: PAYMENT_TYPES.has(ins.row.entry_type) ? ins.row : null,
      savings: ins.row.entry_type === 'savings_deposit' ? ins.row : sav,
    });
  }
  return { entry: ins.row, savings: sav, flags, receipt: msg, replay: false };
}
