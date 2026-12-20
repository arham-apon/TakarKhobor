/**
 * Simulated comms (blueprint 10.1, 10.3–10.5, 14.3): passbook, due-date reminders, lazy voice audio,
 * inbound SMS balance check. No real SMS is ever sent; every message is labelled simulated.
 */
import { renderMessage, spokenScript, AI_VOICE_LABEL } from '../domain/messages.js';
import { toAsciiDigits } from '../lib/bn.js';
import { clock } from '../lib/clock.js';
import { addDays } from '../lib/dates.js';
import { errors } from '../lib/errors.js';
import { borrowerByCode, borrowerByToken, borrowerBranch, getBorrower, getBranch } from '../repos/directory.js';
import { activeLoanOfBorrower, loadLoanBundle, loadLoanBundles } from '../repos/loans.js';
import { getMessage, insertMessage, setMessageAudio, disastersOfBranch } from '../repos/ops.js';
import { disasterIndex, stateOf } from './portfolio.js';

/* ---------------- passbook ---------------- */

const STATUS_BN = { paid: 'পরিশোধিত', partial: 'আংশিক', missed: 'বকেয়া', paused: 'বিরতি', reduced: 'কমানো কিস্তি', upcoming: 'আসন্ন', pending: 'আজ' };

export async function passbookByToken(app, token) {
  if (!/^[A-Z0-9]{16}$/.test(token)) throw errors.notFound('Passbook', 'পাসবই খুঁজে পাওয়া যায়নি।');
  const b = await borrowerByToken(app.db, token);
  if (!b) throw errors.notFound('Passbook', 'পাসবই খুঁজে পাওয়া যায়নি।');
  return buildPassbook(app, b);
}

async function buildPassbook(app, borrower) {
  const loan = await activeLoanOfBorrower(app.db, borrower.id);
  if (!loan) throw errors.notFound('Passbook', 'সক্রিয় ঋণ নেই।');
  const bundle = await loadLoanBundle(app.db, loan.id);
  const today = clock.today();
  const st = stateOf(bundle, today, app.cfg);
  const branch = await getBranch(app.db, bundle.centre.branch_id);
  const reversed = new Set(bundle.entries.filter((e) => e.entry_type === 'correction_offset').map((e) => e.parent_entry_id));
  const paidByWeek = new Map();
  for (const e of bundle.entries) {
    if (e.entry_type === 'instalment_payment' || e.entry_type === 'short_payment') {
      if (!paidByWeek.has(e.week_no)) paidByWeek.set(e.week_no, []);
      paidByWeek.get(e.week_no).push({ amount_bdt: e.amount_bdt, date: e.collection_date, corrected: reversed.has(e.id) });
    }
  }
  const active = bundle.amendments.filter((a) => a.type !== 'revocation' && !bundle.amendments.some((r) => r.revokes_amendment_id === a.id));
  const events = await disastersOfBranch(app.db, bundle.centre.branch_id, { activeOnly: true });
  const dz = disasterIndex(events, today);
  return {
    header: { title_bn: 'টাকার খবর পাসবই', branch_bn: branch?.name_bn, sample: true },
    borrower: { name_bn: borrower.full_name_bn, name_en: borrower.full_name_en, guardian_bn: borrower.guardian_name_bn, member_no: borrower.member_no, passbook_code: borrower.passbook_code, centre_bn: bundle.centre.name_bn, centre_en: bundle.centre.name_en },
    summary: {
      principal_bdt: loan.principal_bdt,
      service_charge_bdt: loan.total_payable_bdt - loan.principal_bdt,
      total_payable_bdt: loan.total_payable_bdt,
      paid_to_date_bdt: st.paid_to_date_bdt,
      remaining_bdt: st.remaining_bdt,
      arrears_bdt: st.arrears_bdt,
      savings_balance_bdt: st.savings_balance_bdt,
      weekly_instalment_bdt: loan.weekly_instalment_bdt,
    },
    next_due: st.next_due,
    history: st.weeks.map((w) => ({
      week_no: w.week_no,
      due_date: w.due_date,
      due_bdt: w.amount,
      allocated_bdt: w.allocated,
      status: w.status,
      status_bn: STATUS_BN[w.status],
      original_due_date: w.original_due_date,
      original_amount_bdt: w.original_amount,
      tail: w.tail,
      payments: paidByWeek.get(w.week_no) ?? [],
    })),
    replan_note: active.some((a) => a.type === 'deferral_voucher' || a.type === 'step_down')
      ? { bn: 'কিস্তি সহায়তা অনুমোদিত, কোনো অতিরিক্ত চার্জ নেই', approved_on: active.find((a) => a.type !== 'disaster_hold')?.approved_at }
      : null,
    disaster_note: active.some((a) => a.type === 'disaster_hold') || dz.isInDisaster(bundle.centre.id) ? { bn: 'দুর্যোগকালীন বিরতি' } : null,
    previous_schedule: active.length ? bundle.schedule.map((s) => ({ week_no: s.week_no, due_date: s.due_date, amount_bdt: s.amount_due_bdt })) : null,
    savings_history: bundle.entries.filter((e) => e.entry_type === 'savings_deposit').map((e) => ({ date: e.collection_date, amount_bdt: e.amount_bdt, corrected: reversed.has(e.id) })),
    footer: { updated_at: clock.now().toISOString(), contact_bn: 'এই তথ্য নিয়ে প্রশ্ন থাকলে আপনার শাখায় যোগাযোগ করুন' },
  };
}

/** Short code + last 4 phone digits (or member number for no-phone borrowers) → token (10.1 step 2). */
export async function lookupPassbook(app, { passbook_code, verifier }) {
  const code = toAsciiDigits(passbook_code).toUpperCase().replace(/\s+/g, '');
  const b = await borrowerByCode(app.db, code);
  const v = toAsciiDigits(verifier).replace(/\D/g, '');
  const ok = b && ((b.phone_msisdn && b.phone_msisdn.slice(-4) === v) || (!b.phone_msisdn && Number(b.member_no) === Number(v)));
  if (!ok) throw errors.notFound('Passbook', 'কোড বা যাচাই নম্বর মিলছে না।');
  return { token: b.passbook_token };
}

/* ---------------- reminders (10.4) ---------------- */

export async function dispatchDueReminders(app, branchId, { tomorrow = addDays(clock.today(), 1) } = {}) {
  const today = addDays(tomorrow, -1);
  const result = await app.db.tx(async (q) => {
    const bundles = await loadLoanBundles(q, { branchId });
    const events = await disastersOfBranch(q, branchId, { activeOnly: true });
    const dz = disasterIndex(events, tomorrow);
    const counts = { sms: 0, voice: 0, skipped_duplicates: 0, borrowers: 0, disaster_support: 0, disaster_pause: 0 };
    for (const b of bundles) {
      const st = stateOf(b, today, app.cfg);
      const slot = st.weeks.find((w) => w.due_date === tomorrow);
      const event = dz.eventFor(b.centre.id);
      let code = null;
      let params = null;
      if (slot && slot.paused && slot.pause_type === 'disaster_hold') {
        // truthfulness rule: a pause message only when a manager approved a disaster_hold row
        const hold = b.amendments.find((a) => a.id === slot.amendment_id && a.type === 'disaster_hold');
        if (!hold) continue;
        const next = st.weeks.find((w) => !w.paused && w.due_date > tomorrow && w.allocated < w.amount);
        code = 'DISASTER_PAUSE';
        params = { name: b.borrower.full_name_bn, kind: event?.kind ?? 'flood', weeks: hold.weeks, nextDate: next?.due_date };
      } else if (event && slot && !slot.paused) {
        code = 'DISASTER_SUPPORT';
        params = { name: b.borrower.full_name_bn, kind: event.kind };
      } else if (slot && !slot.paused && slot.allocated < slot.amount) {
        code = 'REMIND_DUE';
        params = { name: b.borrower.full_name_bn, dueDate: tomorrow, amount: slot.amount - slot.allocated, arrears: st.arrears_bdt };
      }
      if (!code) continue;
      const body = renderMessage(code, params);
      const channels = b.borrower.message_pref === 'both' ? ['sms', 'voice'] : [b.borrower.message_pref];
      let any = false;
      for (const ch of channels) {
        const row = await insertMessage(q, {
          borrower_id: b.borrower.id,
          branch_id: branchId,
          channel: ch,
          template_code: code,
          body_bn: body,
          spoken_script_bn: ch === 'voice' ? spokenScript(body) : null,
          target_due_date: tomorrow,
          to_msisdn: b.borrower.phone_msisdn,
          label: ch === 'voice' ? `সিমুলেটেড ভয়েস — ${AI_VOICE_LABEL}` : null,
          is_sample: b.borrower.is_sample,
        });
        if (row) {
          counts[ch] += 1;
          any = true;
        } else counts.skipped_duplicates += 1;
      }
      if (any) {
        counts.borrowers += 1;
        if (code === 'DISASTER_SUPPORT') counts.disaster_support += 1;
        if (code === 'DISASTER_PAUSE') counts.disaster_pause += 1;
      }
    }
    return { target_date: tomorrow, ...counts };
  });
  // retention for paused visit-plan threads (13.1 step 4) — outside the transaction (it uses the pool)
  if (app.checkpointer) result.checkpoint_threads_cleaned = await app.checkpointer.cleanup(14).catch(() => 0);
  return result;
}

/* ---------------- lazy voice audio (10.4) ---------------- */

export async function messageAudio(app, user, id) {
  const m = await getMessage(app.db, id);
  if (!m || m.branch_id !== user.branch_id) throw errors.notFound('Message');
  if (m.channel !== 'voice') throw errors.unprocessable('NOT_VOICE', 'Only voice messages have audio.', 'শুধু ভয়েস বার্তার অডিও আছে।');
  if (m.audio_data_uri) return { audio_data_uri: m.audio_data_uri, provider: m.audio_provider, label: AI_VOICE_LABEL, cached: true };
  const script = m.spoken_script_bn ?? spokenScript(m.body_bn);
  try {
    const r = await app.ai.speak({ text: script, allSample: m.is_sample });
    const provider = `gemini:${r.model}`;
    await setMessageAudio(app.db, id, r.value.dataUri, provider);
    return { audio_data_uri: r.value.dataUri, provider, label: AI_VOICE_LABEL, cached: false, seconds: Math.round(r.value.seconds * 10) / 10 };
  } catch (err) {
    return { audio_data_uri: null, provider: null, label: AI_VOICE_LABEL, unavailable: true, text_bn: m.body_bn, message_bn: 'অডিও এখন পাওয়া যাচ্ছে না', reason: err.reason ?? 'error' };
  }
}

/* ---------------- inbound SMS balance check (10.5) ---------------- */

export async function inboundSms(app, { from_msisdn, body }) {
  const prefix = app.cfg.PASSBOOK_CODE_PREFIX;
  const normalised = toAsciiDigits(body).toUpperCase().replace(/\s+/g, ' ').trim();
  const re = new RegExp(`(?:^|\\s)(?:${prefix}|ব্যালেন্স)?\\s?(\\d{4})(?:\\s|$)`, 'u');
  const m = re.exec(normalised);
  return app.db.tx(async (q) => {
    let borrower = null;
    let reply;
    let code = null;
    if (m) {
      borrower = await borrowerByCode(q, `${prefix}${m[1]}`);
    }
    if (!m || !borrower) {
      code = 'BALANCE_HELP';
      reply = renderMessage('BALANCE_HELP', { prefix });
    } else if (borrower.phone_msisdn !== from_msisdn) {
      code = 'BALANCE_WRONG_NUMBER';
      reply = renderMessage('BALANCE_WRONG_NUMBER', {});
      borrower = null; // never reveal or log against someone else's passbook
    } else {
      const loan = await activeLoanOfBorrower(q, borrower.id);
      const st = stateOf(await loadLoanBundle(q, loan.id), clock.today(), app.cfg);
      code = 'BALANCE_REPLY';
      reply = renderMessage('BALANCE_REPLY', { code: borrower.passbook_code, remaining: st.remaining_bdt, nextAmount: st.next_due?.amount_bdt ?? null, nextDate: st.next_due?.due_date, savings: st.savings_balance_bdt });
    }
    const branchId = borrower ? (await q.maybe('SELECT branch_id FROM centres WHERE id = $1', [borrower.centre_id]))?.branch_id : null;
    const inbound = await insertMessage(q, { borrower_id: borrower?.id ?? null, branch_id: branchId, channel: 'sms_inbound', direction: 'inbound', template_code: 'INBOUND', body_bn: body.slice(0, 160), from_msisdn });
    const outbound = await insertMessage(q, { borrower_id: borrower?.id ?? null, branch_id: branchId, channel: 'sms', direction: 'outbound', template_code: code, body_bn: reply, to_msisdn: from_msisdn });
    return { matched: code === 'BALANCE_REPLY', template_code: code, reply_bn: reply, inbound_id: inbound?.id, outbound_id: outbound?.id };
  });
}

/** Simulator helper for staff: the reply goes to the chosen borrower's own number (never shown). */
export async function inboundSmsAsBorrower(app, user, { borrower_id, body }) {
  const b = await getBorrower(app.db, borrower_id);
  const branch = b ? await borrowerBranch(app.db, b.id) : null;
  if (!b || !branch || branch.branch_id !== user.branch_id) throw errors.notFound('Borrower');
  if (!b.phone_msisdn) throw errors.unprocessable('NO_PHONE', 'This member has no phone on file.', 'এই সদস্যের কোনো ফোন নম্বর নেই।');
  return inboundSms(app, { from_msisdn: b.phone_msisdn, body });
}
