/**
 * Manager corrections (4.2), dual-officer conflict resolution (12.1) and Entry Guard review.
 * Nothing is ever edited: a mistake is fixed by a full-reversal `correction_offset` plus, optionally,
 * a replacement entry, and the borrower gets a RCPT_CORRECTED receipt.
 */
import { z } from 'zod';
import { PAYMENT_TYPES, PHONE_ENTRY_TYPES } from '../domain/ledger.js';
import { clock } from '../lib/clock.js';
import { uuid } from '../lib/ids.js';
import { errors } from '../lib/errors.js';
import { getEntry, insertEntry, isReversed, loadLoanBundle, lockScheduleRow } from '../repos/loans.js';
import { getConflictForUpdate, getFlag, resolveConflict, reviewFlag, insertMessage } from '../repos/ops.js';
import { appendWithReceipt, writeReceipt } from './ledgerWriter.js';

export const CorrectionBody = z
  .object({
    entry_id: z.string().uuid(),
    reason: z.string().min(3).max(200),
    replacement: z
      .object({ entry_type: z.enum(PHONE_ENTRY_TYPES).optional(), amount_bdt: z.number().int().min(0).max(200000) })
      .strict()
      .nullable()
      .optional(),
  })
  .strict();

function replacementType(parent, rep) {
  if (rep.entry_type) return rep.entry_type;
  if (parent.entry_type === 'savings_deposit') return 'savings_deposit';
  if (rep.amount_bdt === 0) return 'missed_marker';
  return rep.amount_bdt >= parent.weekly ? 'instalment_payment' : 'short_payment';
}

/** Reverse `entryId` (and optionally replace it) inside transaction `q`. */
export async function correctEntryTx(q, app, user, { entry_id, reason, replacement }, { receipt = true } = {}) {
  const parent = await getEntry(q, entry_id);
  if (!parent) throw errors.notFound('Ledger entry');
  const bundle = await loadLoanBundle(q, parent.loan_id);
  if (bundle.centre.branch_id !== user.branch_id) throw errors.forbidden();
  if (parent.entry_type === 'correction_offset') throw errors.unprocessable('CANNOT_CORRECT_CORRECTION', 'A correction cannot be corrected.', 'সংশোধনী এন্ট্রি আবার সংশোধন করা যায় না।');
  await lockScheduleRow(q, parent.loan_id, Math.min(parent.week_no, bundle.loan.duration_weeks));
  if (await isReversed(q, parent.id)) throw errors.conflict('ALREADY_REVERSED', 'This entry was already reversed.', 'এই এন্ট্রি আগেই বাতিল করা হয়েছে।');
  const now = clock.now();
  const today = clock.today();
  const { row: offset } = await insertEntry(q, {
    client_tx_id: uuid(),
    loan_id: parent.loan_id,
    borrower_id: parent.borrower_id,
    centre_id: parent.centre_id,
    officer_id: user.id,
    week_no: parent.week_no,
    entry_type: 'correction_offset',
    amount_bdt: -parent.amount_bdt,
    offset_of_type: parent.entry_type,
    parent_entry_id: parent.id,
    source: 'system',
    recorded_at_device: now.toISOString(),
    received_at_server: now.toISOString(),
    collection_date: today,
    device_id: 'server',
    note: `সংশোধন: ${reason}`.slice(0, 200),
    is_sample: parent.is_sample,
  });
  let rep = null;
  if (replacement) {
    const type = replacementType({ ...parent, weekly: bundle.loan.weekly_instalment_bdt }, replacement);
    if (type === 'savings_deposit' && replacement.amount_bdt < 1) throw errors.validation([{ field: 'replacement.amount_bdt', message: 'savings must be positive' }]);
    if (type === 'missed_marker' && replacement.amount_bdt !== 0) throw errors.validation([{ field: 'replacement.amount_bdt', message: 'missed marker must be 0' }]);
    const out = await appendWithReceipt(q, app, {
      entry: {
        client_tx_id: uuid(),
        loan_id: parent.loan_id,
        borrower_id: parent.borrower_id,
        centre_id: parent.centre_id,
        officer_id: parent.officer_id,
        week_no: parent.week_no,
        entry_type: type,
        amount_bdt: replacement.amount_bdt,
        source: 'system',
        recorded_at_device: new Date(parent.recorded_at_device).toISOString(),
        received_at_server: now.toISOString(),
        collection_date: parent.collection_date,
        device_id: 'server',
        note: `প্রতিস্থাপন (${parent.id.slice(0, 8)}): ${reason}`.slice(0, 200),
        is_sample: parent.is_sample,
      },
      receipt: false,
    });
    rep = out.entry;
  }
  if (receipt && (PAYMENT_TYPES.has(parent.entry_type) || parent.entry_type === 'savings_deposit')) {
    await writeReceipt(q, app.cfg, {
      bundle: await loadLoanBundle(q, parent.loan_id),
      corrected: { entry: rep ?? offset, date: parent.collection_date, newAmount: rep ? rep.amount_bdt : 0 },
    });
  }
  return { offset, replacement: rep, parent };
}

export async function correctEntry(app, user, body) {
  return app.db.tx((q) => correctEntryTx(q, app, user, body));
}

/* ---------------- conflicts ---------------- */

export const ResolveBody = z
  .object({ resolution: z.enum(['keep_committed', 'accept_incoming', 'keep_both']), note: z.string().max(300).optional() })
  .strict()
  .superRefine((b, ctx) => {
    if (b.resolution !== 'keep_committed' && (!b.note || b.note.trim().length < 3)) ctx.addIssue({ code: 'custom', path: ['note'], message: 'a short note is required for this decision' });
  });

export async function resolveConflictTx(q, app, user, conflictId, { resolution, note }) {
  const c = await getConflictForUpdate(q, conflictId);
  if (!c) throw errors.notFound('Conflict');
  const bundle = await loadLoanBundle(q, c.loan_id);
  if (user.role !== 'system' && bundle.centre.branch_id !== user.branch_id) throw errors.forbidden();
  await lockScheduleRow(q, c.loan_id, Math.min(c.week_no, bundle.loan.duration_weeks));
  if (c.status !== 'open') throw errors.conflict('ALREADY_RESOLVED', 'This conflict was already resolved.', 'এই দ্বন্দ্ব আগেই নিষ্পত্তি হয়েছে।');
  const p = c.incoming_payload;
  let resulting = null;
  if (resolution === 'accept_incoming') {
    await correctEntryTx(q, app, user, { entry_id: c.committed_entry_id, reason: `দ্বন্দ্ব নিষ্পত্তি: পরেরটি গ্রহণ — ${note}` }, { receipt: false });
    const out = await appendWithReceipt(q, app, { entry: { ...p, received_at_server: p.received_at_server ?? clock.now().toISOString() }, receipt: false });
    resulting = out.entry;
    await writeReceipt(q, app.cfg, { bundle: await loadLoanBundle(q, c.loan_id), corrected: { entry: resulting, date: resulting.collection_date, newAmount: resulting.amount_bdt } });
  } else if (resolution === 'keep_both') {
    const out = await appendWithReceipt(q, app, { entry: { ...p, received_at_server: p.received_at_server ?? clock.now().toISOString() } });
    resulting = out.entry;
  }
  const resolved = await resolveConflict(q, c.id, { resolution, note, resolvedBy: user.id ?? null, resultingEntryId: resulting?.id ?? null });
  if (!resolved) throw errors.conflict('ALREADY_RESOLVED', 'This conflict was already resolved.', 'এই দ্বন্দ্ব আগেই নিষ্পত্তি হয়েছে।');
  return { conflict: resolved, resulting_entry: resulting };
}

export async function resolveConflictById(app, user, conflictId, body) {
  return app.db.tx((q) => resolveConflictTx(q, app, user, conflictId, body));
}

/* ---------------- Entry Guard review ---------------- */

export const ReviewBody = z
  .object({
    action: z.enum(['dismiss', 'correct']),
    note: z.string().max(300).optional(),
    replacement: z.object({ entry_type: z.enum(PHONE_ENTRY_TYPES).optional(), amount_bdt: z.number().int().min(0).max(200000) }).strict().nullable().optional(),
  })
  .strict();

export async function reviewFlagById(app, user, flagId, body) {
  return app.db.tx(async (q) => {
    const flag = await getFlag(q, flagId);
    if (!flag) throw errors.notFound('Flag');
    const entry = await getEntry(q, flag.ledger_entry_id);
    const bundle = await loadLoanBundle(q, entry.loan_id);
    if (bundle.centre.branch_id !== user.branch_id) throw errors.forbidden();
    if (flag.status !== 'open') throw errors.conflict('ALREADY_REVIEWED', 'This flag was already reviewed.', 'এই ফ্ল্যাগ আগেই দেখা হয়েছে।');
    if (body.action === 'dismiss') {
      return { flag: await reviewFlag(q, flagId, { status: 'dismissed', note: body.note, reviewedBy: user.id }) };
    }
    const fix = await correctEntryTx(q, app, user, { entry_id: entry.id, reason: body.note || `এন্ট্রি গার্ড: ${flag.rule_code}`, replacement: body.replacement ?? null });
    const anchorId = fix.replacement?.id ?? fix.offset.id;
    const updated = await reviewFlag(q, flagId, { status: 'corrected', note: body.note, reviewedBy: user.id, correctionEntryId: anchorId });
    // other open flags on the same entry are settled by the same correction
    await q.query(`UPDATE entry_guard_flags SET status = 'corrected', reviewed_by = $2, reviewed_at = now(), correction_entry_id = $3, review_note = 'একই সংশোধনে নিষ্পত্তি' WHERE ledger_entry_id = $1 AND status = 'open'`, [
      entry.id,
      user.id,
      anchorId,
    ]);
    return { flag: updated, correction: fix };
  });
}

/** Typo hint for the review dialog ("৩০ → ৩০০?"). */
export function typoSuggestion(flag) {
  if (flag.rule_code !== 'R2_AMOUNT_OUT_OF_BOUNDS') return null;
  const a = flag.amount_bdt;
  const w = flag.weekly_instalment_bdt;
  if (a * 10 === w || Math.abs(a * 10 - w) <= 10) return { amount_bdt: w, label_bn: `${a} → ${w}?` };
  if (a === w * 10) return { amount_bdt: w, label_bn: `${a} → ${w}?` };
  return null;
}

export { insertMessage };
