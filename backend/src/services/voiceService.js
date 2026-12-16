/**
 * Bangla voice & text entry (blueprint 9.2–9.3).
 * AI does only what it is good at: speech → text, and messy sentence → structured drafts.
 * The LLM never sees the roster, balances or schedules. Our deterministic code then matches the
 * name within the centre, disambiguates duplicates and checks the amount against the schedule.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { classifyAmount, classificationInputs } from '../domain/ledger.js';
import { matchBorrower, isLatin, normalizeName } from '../domain/names.js';
import { bnMoney, parseBnNumber, toAsciiDigits, toBnDigits } from '../lib/bn.js';
import { clock } from '../lib/clock.js';
import { errors } from '../lib/errors.js';
import { borrowersOfCentres, getCentre } from '../repos/directory.js';
import { loadLoanBundles } from '../repos/loans.js';
import { stateOf } from './portfolio.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PROMPT = fs.readFileSync(path.join(here, '..', 'ai', 'prompts', 'voice-parse.txt'), 'utf8');

export const ParsedEntries = z
  .object({
    entries: z
      .array(
        z
          .object({
            borrower_query: z.string().min(1).max(60),
            status: z.enum(['paid_full', 'paid_partial', 'missed', 'unclear']),
            paid_amount_bdt: z.number().int().min(0).max(200000).nullable(),
            savings_amount_bdt: z.number().int().min(0).max(5000).nullable(),
            stated_remaining_bdt: z.number().int().min(0).max(200000).nullable(),
          })
          .strict(),
      )
      .min(1)
      .max(5),
    language_note: z.string().max(200).nullable().optional(),
  })
  .strict();

export const ParseBody = z
  .object({
    text: z.string().trim().min(1).max(300),
    centre_id: z.string().uuid(),
    local_entries: z.array(z.object({ loan_id: z.string().uuid(), amount_bdt: z.number().int(), entry_type: z.string() }).strict()).max(200).optional(),
  })
  .strict();

async function centreForOfficer(app, user, centreId) {
  const centre = await getCentre(app.db, centreId);
  if (!centre || centre.branch_id !== user.branch_id) throw errors.forbidden();
  return centre;
}

/** Audio → Bangla text, with the centre's first names as spelling context (9.2 transcription). */
export async function transcribe(app, user, { centreId, audio, mimeType }) {
  const centre = await centreForOfficer(app, user, centreId);
  const borrowers = await borrowersOfCentres(app.db, [centre.id]);
  const names = [...new Set(borrowers.map((b) => b.full_name_bn.split(' ')[0]))].join(', ');
  const prompt = `Transcribe this Bangla speech exactly as spoken, in Bangla script. It is a microfinance field officer reporting weekly instalment payments. Borrower first names you may hear: ${names}. Write amounts as spoken. Output only the transcript.`;
  try {
    const r = await app.ai.transcribe({ audio, mimeType, prompt, allSample: centre.is_sample });
    return { text: r.value, stt_model: r.model, provider: r.provider };
  } catch (err) {
    throw errors.aiUnavailable('Speech-to-text is not available right now; the clip stays pending on the phone.');
  }
}

/* ---------- deterministic fallback extractor (used when AI is unavailable) ---------- */

const MISSED_RE = /(দেয়নি|দেয় নি|দেয় নাই|দেয়নাই|দেয়নি|আসেনি|আসে নি|আসে নাই|পারেনি|দিতে পারে নাই|missed|dey ?ni|ashe ?ni|dei ?nai)/iu;
const FULL_RE = /(পুরো|পুরা|সব|ফুল|full|puro|pura)/iu;
const SAVINGS_RE = /(সঞ্চয়|সঞ্চয়|সেভিংস|savings|sonchoy)/iu;
const REMAIN_RE = /(বাকি|baki)/iu;

export function fallbackExtract(text) {
  const raw = toAsciiDigits(text)
    .split(/[,،;।]|\s+(?:আর|এবং|and|ar)\s+/u)
    .map((s) => s.trim())
    .filter(Boolean);
  // a clause that starts with an amount or "বাকি" ("…তিনশো দিয়েছে, দুইশো বাকি") belongs to the previous borrower
  const parts = [];
  for (const p of raw) {
    const first = p.split(/\s+/)[0];
    if (parts.length && (/\d/.test(first) || parseBnNumber(first) !== null || REMAIN_RE.test(first) || SAVINGS_RE.test(first))) parts[parts.length - 1] += ` ${p}`;
    else parts.push(p);
  }
  parts.splice(5);
  const entries = [];
  for (const p of parts) {
    const words = p.split(/\s+/);
    const nameWords = [];
    for (const w of words) {
      if (/\d/.test(w) || parseBnNumber(w) !== null || MISSED_RE.test(w) || FULL_RE.test(w) || SAVINGS_RE.test(w) || /^(আজ|aj|aaj)$/iu.test(w)) break;
      nameWords.push(w);
      if (nameWords.length === 2) break;
    }
    if (!nameWords.length) continue;
    const rest = p.slice(p.indexOf(nameWords[nameWords.length - 1]) + nameWords[nameWords.length - 1].length);
    const savSplit = rest.split(SAVINGS_RE);
    const remSplit = savSplit[0].split(REMAIN_RE);
    const num = (s) => {
      const n = parseBnNumber(s ?? '');
      return n === null ? null : n;
    };
    let paid = num(remSplit[0]);
    let remaining = null;
    if (remSplit.length > 1) {
      // "তিনশো দিয়েছে, দুইশো বাকি" → the number right before বাকি is the remainder
      const before = remSplit[0].split(/দিয়েছে|দিয়েছে|দিসে|dise|diyeche/iu);
      if (before.length > 1) {
        paid = num(before[0]);
        remaining = num(before[1]);
      }
    }
    const savings = savSplit.length > 2 ? num(savSplit[2]) : null;
    let status = 'unclear';
    if (MISSED_RE.test(rest)) {
      status = 'missed';
      paid = null;
    } else if (FULL_RE.test(rest)) status = 'paid_full';
    else if (paid !== null) status = remaining ? 'paid_partial' : 'paid_full';
    entries.push({ borrower_query: nameWords.join(' ').slice(0, 60), status, paid_amount_bdt: paid, savings_amount_bdt: savings, stated_remaining_bdt: remaining });
  }
  return entries.length ? { entries, language_note: null } : null;
}

/* ---------- deterministic checks (9.3) ---------- */

function candidateView(b, stateByBorrower) {
  const st = stateByBorrower.get(b.id);
  return {
    borrower_id: b.id,
    name_bn: b.full_name_bn,
    name_en: b.full_name_en,
    guardian_bn: b.guardian_name_bn,
    member_no: b.member_no,
    due_this_week_bdt: st?.inputs.due ?? null,
  };
}

function checkEntry(draft, ctx, sentence) {
  const { borrowers, stateByBorrower, localByLoan } = ctx;
  const m = matchBorrower(draft.borrower_query, borrowers, sentence);
  const out = { heard: draft, match: m.match, borrower: null, candidates: [], loan_id: null, week_no: null, proposed_entry_type: null, proposed_amount_bdt: null, savings_amount_bdt: draft.savings_amount_bdt ?? null, stated_remaining_bdt: draft.stated_remaining_bdt ?? null, checks: [], confirmable: false };
  if (m.match === 'none') {
    out.checks.push({ code: 'NAME_NOT_FOUND', ok: false, message_bn: 'নাম খুঁজে পাওয়া যায়নি' });
    return out;
  }
  if (m.match === 'ambiguous') {
    out.candidates = m.candidates.map((c) => candidateView(c.borrower, stateByBorrower));
    out.checks.push({ code: 'AMBIGUOUS_NAME', ok: false, message_bn: `কাছাকাছি নামের ${toBnDigits(m.candidates.length)} জন — একজন বেছে নিন` });
    return out;
  }
  const b = m.borrower;
  out.borrower = candidateView(b, stateByBorrower);
  if (m.resolved_by === 'guardian_name') out.checks.push({ code: 'RESOLVED_BY_GUARDIAN', ok: true, message_bn: `অভিভাবকের নাম দিয়ে চিহ্নিত: ${b.guardian_name_bn}` });
  const s = stateByBorrower.get(b.id);
  if (!s) {
    out.checks.push({ code: 'NO_ACTIVE_LOAN', ok: false, message_bn: 'সক্রিয় ঋণ নেই' });
    return out;
  }
  out.loan_id = s.loan_id;
  const { due, arrears, next, paused } = s.inputs;
  out.week_no = s.week_no;
  let amount = draft.paid_amount_bdt;
  if (draft.status === 'missed') amount = 0;
  if (draft.status === 'paid_full' && amount === null) amount = due > 0 ? due : s.weekly;
  if (amount === null) {
    out.checks.push({ code: 'AMOUNT_MISSING', ok: false, message_bn: 'পরিমাণ বোঝা যায়নি — লিখে দিন' });
    return out;
  }
  const cls = classifyAmount({ amount, due, arrears, next, paused });
  out.proposed_amount_bdt = amount;
  out.proposed_entry_type = cls.entry_type;
  out.classification = cls.kind;
  if (cls.blocked) {
    out.checks.push({ code: 'AMOUNT_BLOCKED', ok: false, message_bn: cls.reason_bn });
    return out;
  }
  if (amount > s.remaining) {
    out.checks.push({ code: 'ABOVE_REMAINING', ok: false, message_bn: `মোট বাকি ${bnMoney(s.remaining)} টাকার বেশি` });
    return out;
  }
  if (draft.status === 'paid_full' && cls.kind === 'short') out.checks.push({ code: 'STATUS_MISMATCH', ok: true, warning: true, message_bn: `আপনি 'পুরো' বলেছেন, কিন্তু ${bnMoney(amount)} টাকা কিস্তির চেয়ে কম` });
  if (draft.status === 'paid_partial' && cls.kind === 'full') out.checks.push({ code: 'STATUS_MISMATCH', ok: true, warning: true, message_bn: `আপনি 'আংশিক' বলেছেন, কিন্তু ${bnMoney(amount)} টাকা পুরো কিস্তি` });
  if (cls.kind === 'advance') out.checks.push({ code: 'ADVANCE_CONFIRM', ok: true, warning: true, message_bn: 'অগ্রিম জমা — নিশ্চিত করুন' });
  if (draft.stated_remaining_bdt != null && cls.kind !== 'missed') {
    const okWeek = amount + draft.stated_remaining_bdt === due;
    const okAll = amount + draft.stated_remaining_bdt === due + arrears;
    out.checks.push(
      okWeek || okAll
        ? { code: 'REMAINING_MATCHES', ok: true, message_bn: `বাকি ${bnMoney(draft.stated_remaining_bdt)} — হিসাব মিলেছে` }
        : { code: 'REMAINING_MISMATCH', ok: true, warning: true, message_bn: `বলা বাকি ${bnMoney(draft.stated_remaining_bdt)}, হিসাবে বাকি ${bnMoney(Math.max(0, due - amount))}` },
    );
  }
  const already = (s.todayPaid ?? 0) + (localByLoan.get(s.loan_id) ?? 0);
  if (already > 0) out.checks.push({ code: 'ALREADY_RECORDED_TODAY', ok: true, warning: true, message_bn: `আজ আগেই ${bnMoney(already)} জমা হয়েছে` });
  out.checks.push({ code: 'SCHEDULE_OK', ok: true, message_bn: `${cls.label_bn} · এই সপ্তাহে দেয় ${bnMoney(due)}${arrears ? ` · বকেয়া ${bnMoney(arrears)}` : ''}` });
  out.confirmable = true;
  return out;
}

/** Text → validated drafts (never saved: the officer must confirm on the phone, 9.4). */
export async function parseText(app, user, { text, centre_id, local_entries = [] }) {
  const centre = await centreForOfficer(app, user, centre_id);
  let parsed = null;
  let parser = null;
  let model = null;
  try {
    const r = await app.ai.json({ feature: 'voice_parse', schema: ParsedEntries, system: PROMPT, user: `Sentence: ${text}`, allSample: centre.is_sample, timeoutMs: 8000 });
    parsed = r.value;
    parser = 'llm';
    model = r.model;
  } catch {
    parsed = fallbackExtract(text);
    parser = parsed ? 'deterministic' : null;
  }
  if (!parsed) throw errors.unprocessable('PARSE_FAILED', 'The sentence could not be understood; please use the keypad.', 'বাক্যটি বোঝা যায়নি — কিপ্যাড ব্যবহার করুন');

  const today = clock.today();
  const borrowers = await borrowersOfCentres(app.db, [centre.id]);
  const bundles = await loadLoanBundles(app.db, { centreIds: [centre.id] });
  const stateByBorrower = new Map();
  for (const b of bundles) {
    const st = stateOf(b, today, app.cfg);
    const inputs = classificationInputs(st);
    const todayPaid = b.entries.filter((e) => e.collection_date === today && (e.entry_type === 'instalment_payment' || e.entry_type === 'short_payment')).reduce((s, e) => s + e.amount_bdt, 0);
    stateByBorrower.set(b.borrower.id, { loan_id: b.loan.id, week_no: st.current_due?.week_no ?? st.next_due?.week_no ?? 1, inputs, remaining: st.remaining_bdt, weekly: b.loan.weekly_instalment_bdt, todayPaid });
  }
  const localByLoan = new Map();
  for (const e of local_entries) if (e.entry_type === 'instalment_payment' || e.entry_type === 'short_payment') localByLoan.set(e.loan_id, (localByLoan.get(e.loan_id) ?? 0) + e.amount_bdt);
  const drafts = parsed.entries.map((d) => checkEntry(d, { borrowers, stateByBorrower, localByLoan }, text));
  return {
    transcript: text,
    drafts,
    parser,
    model,
    language_note: parsed.language_note ?? null,
    note_for_ledger: text.slice(0, 200),
    script: isLatin(text) ? 'latin' : 'bangla',
    normalised_query_example: drafts[0] ? normalizeName(drafts[0].heard.borrower_query) : null,
  };
}

/** Re-run check 3 for an officer's edit (picked borrower / changed amount) — 9.4 step "re-run checks". */
export const RecheckBody = z
  .object({
    centre_id: z.string().uuid(),
    borrower_id: z.string().uuid(),
    status: z.enum(['paid_full', 'paid_partial', 'missed']),
    paid_amount_bdt: z.number().int().min(0).max(200000).nullable(),
    savings_amount_bdt: z.number().int().min(0).max(5000).nullable().optional(),
    stated_remaining_bdt: z.number().int().min(0).max(200000).nullable().optional(),
  })
  .strict();

export async function recheck(app, user, body) {
  const centre = await centreForOfficer(app, user, body.centre_id);
  const borrowers = (await borrowersOfCentres(app.db, [centre.id])).filter((b) => b.id === body.borrower_id);
  if (!borrowers.length) throw errors.notFound('Borrower');
  const today = clock.today();
  const bundles = await loadLoanBundles(app.db, { centreIds: [centre.id] });
  const stateByBorrower = new Map();
  for (const b of bundles.filter((x) => x.borrower.id === body.borrower_id)) {
    const st = stateOf(b, today, app.cfg);
    stateByBorrower.set(b.borrower.id, { loan_id: b.loan.id, week_no: st.current_due?.week_no ?? st.next_due?.week_no ?? 1, inputs: classificationInputs(st), remaining: st.remaining_bdt, weekly: b.loan.weekly_instalment_bdt, todayPaid: 0 });
  }
  const draft = { borrower_query: borrowers[0].full_name_bn, status: body.status, paid_amount_bdt: body.paid_amount_bdt, savings_amount_bdt: body.savings_amount_bdt ?? null, stated_remaining_bdt: body.stated_remaining_bdt ?? null };
  return checkEntry(draft, { borrowers, stateByBorrower, localByLoan: new Map() }, '');
}
