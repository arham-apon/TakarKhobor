/**
 * Fact-checked weekly Bangla branch brief (blueprint 14.1).
 * Our code computes every number; the LLM writes sentences; a deterministic verifier checks that
 * every number is allowed AND sits in a sentence that declares the field it belongs to.
 * Any failure (or AI outage) → the template brief built from the same KPI object.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { bnDateRange, bnMoney, toBnDigits, extractNumbers, findNumberWords } from '../lib/bn.js';
import { clock } from '../lib/clock.js';
import { addDays, weekStart } from '../lib/dates.js';
import { insertBrief, latestBrief, listConflicts, listFlags, openCashGaps, listProposals } from '../repos/ops.js';
import { centresOfBranch } from '../repos/directory.js';
import { computeRisk } from './riskService.js';
import { weekFigures } from './reportService.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PROMPT = fs.readFileSync(path.join(here, '..', 'ai', 'prompts', 'weekly-brief.txt'), 'utf8');

const BriefOutput = z
  .object({ sentences: z.array(z.object({ text: z.string().min(5).max(200), fields_used: z.array(z.string().max(60)).max(12) }).strict()).min(3).max(4) })
  .strict();

const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);

/** Last complete branch week (Saturday–Thursday) before `asOf`. */
export function lastCompleteWeek(asOf) {
  const thisStart = weekStart(asOf);
  const start = addDays(thisStart, -7);
  return { start, end: addDays(start, 5) };
}

export async function buildKpis(q, app, branchId, asOf) {
  const { start, end } = lastCompleteWeek(asOf);
  const risk = await computeRisk(q, app, branchId, end, { store: false });
  const bundles = risk.portfolio.bundles;
  const cur = weekFigures(bundles, start, end);
  const prev = weekFigures(bundles, addDays(start, -7), addDays(end, -7));
  const dueToDate = bundles.reduce((s, b) => s + b.state.due_to_date_bdt, 0);
  const paidToDate = bundles.reduce((s, b) => s + Math.min(b.state.paid_to_date_bdt, b.state.due_to_date_bdt + b.state.advance_bdt), 0);
  const supportRows = risk.rows.filter((r) => r.band === 'support');
  const byCentre = new Map();
  for (const r of supportRows) byCentre.set(r.bundle.centre.id, (byCentre.get(r.bundle.centre.id) ?? 0) + 1);
  const centres = await centresOfBranch(q, branchId);
  const topId = [...byCentre.entries()].sort((a, b) => b[1] - a[1])[0];
  const top = topId ? centres.find((c) => c.id === topId[0]) : null;
  const [conflicts, flags, gaps, proposals] = await Promise.all([listConflicts(q, { branchId }), listFlags(q, { branchId }), openCashGaps(q, branchId), listProposals(q, { branchId, status: 'approved' })]);
  const inWeek = proposals.filter((p) => p.decided_at && new Date(p.decided_at).toISOString().slice(0, 10) >= start && new Date(p.decided_at).toISOString().slice(0, 10) <= end);
  const deferred = inWeek.reduce((s, p) => s + Object.values(p.cash_cost_by_week ?? {}).reduce((a, v) => a + v, 0), 0);
  const replanned = bundles.filter((b) => b.state.replanned);
  const recovered = replanned.filter((b) => {
    const recent = b.state.weeks.filter((w) => w.due_date <= end && !w.paused).slice(-2);
    return recent.length && recent.every((w) => w.status === 'paid' || w.status === 'reduced');
  });
  const collectionRate = pct(cur.collected, cur.due);
  const prevRate = pct(prev.collected, prev.due);
  const disasters = risk.portfolio.events.filter((e) => e.active);
  return {
    week_start: start,
    kpi: {
      week_label: bnDateRange(start, end),
      collection_rate_pct: collectionRate,
      collected_bdt: cur.collected,
      due_bdt: cur.due,
      recovery_rate_pct: pct(paidToDate, dueToDate),
      support_count: supportRows.length,
      watch_count: risk.rows.filter((r) => r.band === 'watch').length,
      top_support_centre: top ? { code: top.code, name_bn: top.name_bn, count: topId[1] } : null,
      open_cash_gaps: gaps.length,
      open_conflicts: conflicts.length,
      open_flags: flags.length,
      disaster_centres: disasters.map((d) => ({ code: d.centre_code, name_bn: d.centre_name_bn })),
      change_vs_last_week_pct_points: collectionRate - prevRate,
      replans_approved: inWeek.length,
      deferred_bdt: deferred,
      post_replan_recovery_pct: replanned.length ? pct(recovered.length, replanned.length) : 0,
    },
    centres,
  };
}

/** Field name → numeric values that field may contribute. */
function fieldValues(kpi) {
  const m = new Map();
  for (const [k, v] of Object.entries(kpi)) {
    if (typeof v === 'number') m.set(k, [v, Math.abs(v)]);
    else if (k === 'top_support_centre') m.set(k, v ? [Number(v.code), v.count] : []);
    else if (k === 'disaster_centres') m.set(k, [v.length, ...v.map((c) => Number(c.code))]);
    else if (k === 'week_label') m.set(k, extractNumbers(v));
  }
  return m;
}

/** The deterministic verifier (14.1 step 4). */
export function verifyBrief(sentences, kpi, centres) {
  const result = { pass: false, numbers_found: [], unknown_numbers: [], misplaced_numbers: [], number_words: [], unknown_fields: [], unknown_centres: [], reason: null };
  const text = sentences.map((s) => s.text).join(' ');
  if (sentences.length < 3 || sentences.length > 4) result.reason = 'sentence_count';
  else if (text.length > 520) result.reason = 'too_long';
  const fv = fieldValues(kpi);
  const allowed = new Set([...fv.values()].flat());
  // the prompt view adds display copies like collected_bdt_bn; they mean the same KPI field
  const alias = (f) => (!fv.has(f) && f.endsWith('_bn') && fv.has(f.slice(0, -3)) ? f.slice(0, -3) : f);
  for (const raw of sentences) {
    const s = { ...raw, fields_used: raw.fields_used.map(alias) };
    const words = findNumberWords(s.text);
    if (words.length) result.number_words.push(...words);
    for (const f of s.fields_used) if (!fv.has(f)) result.unknown_fields.push(f);
    const nums = extractNumbers(s.text);
    result.numbers_found.push(...nums);
    // the week label is a date, not a KPI: its day numbers may appear in any sentence
    const own = new Set([...s.fields_used.flatMap((f) => fv.get(f) ?? []), ...(fv.get('week_label') ?? [])]);
    for (const n of nums) {
      if (!allowed.has(n)) result.unknown_numbers.push(n);
      else if (!own.has(n)) result.misplaced_numbers.push({ number: n, sentence: s.text.slice(0, 60) });
    }
    // centre names mentioned must be branch centres
    for (const m of s.text.matchAll(/([\u0980-\u09FF]+)\s+কেন্দ্র/gu)) {
      const name = m[1];
      if (/[০-৯0-9]/u.test(name)) continue; // "১টি কেন্দ্র" is a count, not a name
      if (['কবলিত', 'আক্রান্ত', 'প্রভাবিত', 'দুর্যোগপ্রবণ', 'বন্যাকবলিত', 'এই', 'ঐ', 'সেই', 'প্রতি', 'সব', 'কোন', 'কোনো', 'নং', 'একটি', 'বেশি', 'কম', 'সবচেয়ে', 'দুর্যোগকবলিত', 'ঝুঁকিপূর্ণ', 'অন্য', 'অন্যান্য', 'বাকি'].includes(name)) continue;
      if (!centres.some((c) => c.name_bn.includes(name))) result.unknown_centres.push(name);
    }
  }
  if (!result.reason) {
    if (result.number_words.length) result.reason = 'number_words';
    else if (result.unknown_numbers.length) result.reason = 'unknown_number';
    else if (result.misplaced_numbers.length) result.reason = 'number_in_wrong_place';
    else if (result.unknown_fields.length) result.reason = 'unknown_field';
    else if (result.unknown_centres.length) result.reason = 'unknown_centre';
  }
  result.pass = !result.reason;
  return result;
}

export function templateBrief(kpi) {
  const s = [];
  s.push({ text: `এই সপ্তাহে (${kpi.week_label}) আদায় ${toBnDigits(kpi.collection_rate_pct)}% — ${bnMoney(kpi.collected_bdt)} টাকা আদায় হয়েছে, প্রত্যাশিত ছিল ${bnMoney(kpi.due_bdt)} টাকা।`, fields_used: ['week_label', 'collection_rate_pct', 'collected_bdt', 'due_bdt'] });
  s.push({
    text: kpi.top_support_centre
      ? `${toBnDigits(kpi.support_count)} জন ঋণগ্রহীতার সহায়তা প্রয়োজন, সবচেয়ে বেশি কেন্দ্র ${toBnDigits(kpi.top_support_centre.code)}-এ।`
      : `${toBnDigits(kpi.support_count)} জন ঋণগ্রহীতার সহায়তা প্রয়োজন।`,
    fields_used: kpi.top_support_centre ? ['support_count', 'top_support_centre'] : ['support_count'],
  });
  s.push({ text: `${toBnDigits(kpi.open_cash_gaps)}টি নগদ গরমিল ও ${toBnDigits(kpi.open_conflicts)}টি দ্বন্দ্ব যাচাই বাকি।`, fields_used: ['open_cash_gaps', 'open_conflicts'] });
  if (kpi.disaster_centres.length) s.push({ text: `দুর্যোগ মোডে ${toBnDigits(kpi.disaster_centres.length)}টি কেন্দ্র: ${kpi.disaster_centres.map((c) => toBnDigits(c.code)).join(', ')}।`, fields_used: ['disaster_centres'] });
  return s;
}

export async function generateBrief(app, user, asOf = clock.today()) {
  // 1) numbers (read-only transaction) → 2) AI outside any transaction (the router logs each call) → 3) write
  const { kpi, week_start, centres } = await app.db.tx((q) => buildKpis(q, app, user.branch_id, asOf));
  let sentences = null;
  let generator = 'template';
  let verifier = null;
  try {
    const view = { ...kpi, collected_bdt_bn: bnMoney(kpi.collected_bdt), due_bdt_bn: bnMoney(kpi.due_bdt), deferred_bdt_bn: bnMoney(kpi.deferred_bdt) };
    const r = await app.ai.json({ feature: 'weekly_brief', schema: BriefOutput, system: PROMPT, user: JSON.stringify(view), allSample: true, timeoutMs: 12000 });
    verifier = verifyBrief(r.value.sentences, kpi, centres);
    if (verifier.pass) {
      sentences = r.value.sentences;
      generator = `llm:${r.model}`;
    }
  } catch (err) {
    verifier = { pass: false, reason: `ai_unavailable:${err.reason ?? 'error'}` };
  }
  if (!sentences) {
    const rejected = verifier;
    sentences = templateBrief(kpi);
    verifier = { ...verifyBrief(sentences, kpi, centres), llm_rejected: rejected };
    generator = 'template';
  }
  const row = await insertBrief(app.db, { branch_id: user.branch_id, week_start, kpi_json: kpi, text_bn: sentences.map((s) => s.text).join(' '), sentences, generator, verifier_result: verifier, is_sample: true });
  return briefView(row);
}

export const briefView = (row) =>
  row && {
    id: row.id,
    week_start: row.week_start,
    text_bn: row.text_bn,
    sentences: row.sentences,
    kpi: row.kpi_json,
    generator: row.generator,
    verifier: row.verifier_result,
    badge_bn: row.generator === 'template' ? 'টেমপ্লেট (যাচাইকৃত)' : 'সংখ্যা যাচাইকৃত ✓',
    created_at: row.created_at,
  };

export async function getLatestBrief(app, user) {
  return briefView(await latestBrief(app.db, user.branch_id));
}
