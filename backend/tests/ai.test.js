import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, fakeGemini } from './helpers.js';
import { PostgresCheckpointer } from '../src/ai/checkpointer.js';
import { buildVisitPlanGraph } from '../src/ai/graphs/visitPlan.js';
import { verifyBrief, templateBrief } from '../src/services/briefService.js';
import { fallbackExtract } from '../src/services/voiceService.js';

let t;
let gemini;
let mode = 'good';
beforeAll(async () => {
  gemini = fakeGemini({
    json: ({ system, user }) => {
      if (system.includes('field officer in Bangladesh plan')) {
        const ids = [...user.matchAll(/^(B\d\d) \| (\d\d)/gm)].map((m) => m[1]);
        if (mode === 'bad_ids') return { centre_order: ['99'], priority: [{ id: 'B99', action: 'home_visit', reason_bn: 'x' }, { id: 'B98', action: 'home_visit', reason_bn: 'y' }], summary_bn: 'ভুল' };
        return {
          centre_order: [],
          priority: ids.slice(0, 3).map((id, i) => ({ id, action: i === 0 ? 'replan_verification' : 'gentle_reminder', reason_bn: i === 2 ? 'বকেয়া ৯৯৯৯ টাকা' : 'নরম করে মনে করিয়ে দিন' })),
          summary_bn: 'আজ তিনজনকে আগে দেখুন',
        };
      }
      if (system.includes('short weekly summary')) {
        return { sentences: [{ text: 'এই সপ্তাহে আদায় তিনশো টাকা।', fields_used: ['collected_bdt'] }, { text: 'ভালো।', fields_used: [] }, { text: 'ঠিক আছে।', fields_used: [] }] };
      }
      if (system.includes('ONE sentence spoken')) {
        return { entries: [{ borrower_query: 'রহিমা খাতুন', status: 'paid_full', paid_amount_bdt: null, savings_amount_bdt: null, stated_remaining_bdt: null }], language_note: null };
      }
      return {};
    },
  });
  t = await createTestApp({ aiClient: gemini, overrides: { AI_DISABLED: false, GEMINI_API_KEY: 'test-key-not-real', ALLOW_AI_FOR_REAL_DATA: false } });
});
afterAll(() => t?.close());

describe('Smart Visit Plan (LangGraph + human gate)', () => {
  it('pauses at the review gate, validates model output, then persists on approve', async () => {
    mode = 'good';
    const gen = await t.api('post', '/visit-plans/generate', { as: 'fo-sunamganj-3', body: {} });
    expect(gen.status).toBe(201);
    const plan = gen.body.data;
    expect(plan.status).toBe('awaiting_review');
    expect(plan.generator).toMatch(/^llm:/);
    const items = plan.draft.centres.flatMap((c) => c.items);
    // replan_verification without an open proposal is replaced; invented numbers are replaced
    expect(items.every((i) => i.action !== 'replan_verification' || plan.errors.every((e) => e.code !== 'REPLAN_VERIFICATION_NOT_ALLOWED' || e.value !== i.short_id))).toBe(true);
    expect(items.some((i) => i.reason_bn.includes('৯৯৯৯'))).toBe(false);
    expect(plan.errors.some((e) => e.code === 'REASON_NUMBER_MISMATCH')).toBe(true);

    const res = await t.api('post', `/visit-plans/${encodeURIComponent(plan.thread_id)}/resume`, { as: 'fo-sunamganj-3', body: { decision: 'approve' } });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('approved');
    expect(res.body.data.final.centres.length).toBeGreaterThan(0);
  });

  it('falls back to the deterministic planner when the model invents ids', async () => {
    mode = 'bad_ids';
    const gen = await t.api('post', '/visit-plans/generate', { as: 'fo-sunamganj-3', body: { regenerate: true } });
    expect(gen.status).toBe(201);
    expect(gen.body.data.generator).toBe('deterministic');
    expect(gen.body.data.errors.some((e) => e.code === 'AI_FALLBACK')).toBe(true);
    expect(gen.body.data.draft.centres.flatMap((c) => c.items).length).toBeGreaterThan(0);
  });

  it('survives a restart: a fresh checkpointer + graph resumes the paused thread', async () => {
    mode = 'good';
    const today = (await t.api('get', '/visit-plans/today', { as: 'fo-sunamganj-3' })).body.data.plan;
    expect(today.status).toBe('awaiting_review');
    // simulate a process restart: new checkpointer instance (empty memory) and a newly compiled graph
    const cp = await PostgresCheckpointer.setup(t.db);
    t.app.checkpointer = cp;
    t.app.visitPlanGraph = buildVisitPlanGraph(t.app, cp);
    const res = await t.api('post', `/visit-plans/${encodeURIComponent(today.thread_id)}/resume`, { as: 'fo-sunamganj-3', body: { decision: 'reject' } });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('rejected');
  });

  it('rejects an edit that breaks the disaster/replan rules', async () => {
    const gen = await t.api('post', '/visit-plans/generate', { as: 'fo-sunamganj-3', body: { regenerate: true } });
    const someone = gen.body.data.draft.centres.flatMap((c) => c.items)[0];
    const res = await t.api('post', `/visit-plans/${encodeURIComponent(gen.body.data.thread_id)}/resume`, {
      as: 'fo-sunamganj-3',
      body: { decision: 'edit', edits: { items: [{ borrower_id: someone.borrower_id, action: 'replan_verification' }] } },
    });
    // either the borrower has an open proposal (allowed) or the edit is refused with a field error
    expect([200, 400]).toContain(res.status);
    if (res.status === 400) expect(res.body.error.details[0].field).toMatch(/edits\.items\.0/);
  });
});

describe('fact-checked weekly brief', () => {
  it('rejects an LLM brief with number words and falls back to the verified template', async () => {
    const res = await t.api('post', '/briefs/weekly/generate', { as: 'bm-sirajganj' });
    expect(res.status).toBe(201);
    expect(res.body.data.generator).toBe('template');
    expect(res.body.data.verifier.pass).toBe(true);
    expect(['number_words', 'unknown_number', 'number_in_wrong_place', 'sentence_count']).toContain(res.body.data.verifier.llm_rejected.reason);
  });

  it('verifier: digits must belong to a declared field', () => {
    const kpi = { week_label: '১২–১৭ ডিসেম্বর', collection_rate_pct: 94, collected_bdt: 41500, due_bdt: 44000, support_count: 3, top_support_centre: { code: '02', count: 2 }, open_cash_gaps: 1, open_conflicts: 3, disaster_centres: [] };
    const centres = [{ code: '02', name_bn: 'চর কুতুবপুর কেন্দ্র ০২' }];
    expect(verifyBrief(templateBrief(kpi), kpi, centres).pass).toBe(true);
    const wrong = verifyBrief([{ text: 'আদায় ৯৪% হয়েছে।', fields_used: ['due_bdt'] }, { text: 'ক', fields_used: [] }, { text: 'খ', fields_used: [] }], kpi, centres);
    expect(wrong.reason).toBe('number_in_wrong_place');
    const words = verifyBrief([{ text: 'তিন জনের সহায়তা লাগবে।', fields_used: ['support_count'] }, { text: 'ক', fields_used: [] }, { text: 'খ', fields_used: [] }], kpi, centres);
    expect(words.reason).toBe('number_words');
    const made = verifyBrief([{ text: 'আদায় ৭৭% হয়েছে।', fields_used: ['collection_rate_pct'] }, { text: 'ক', fields_used: [] }, { text: 'খ', fields_used: [] }], kpi, centres);
    expect(made.reason).toBe('unknown_number');
  });

  it('verifier: week dates and counts of centres are not misread', () => {
    const kpi = { week_label: '১২–১৭ ডিসেম্বর', collection_rate_pct: 94, collected_bdt: 41500, due_bdt: 44000, support_count: 0, top_support_centre: null, open_cash_gaps: 1, open_conflicts: 2, disaster_centres: [{ code: '02', name_bn: 'চর কুতুবপুর কেন্দ্র ০২' }] };
    const centres = [{ code: '02', name_bn: 'চর কুতুবপুর কেন্দ্র ০২' }];
    expect(verifyBrief(templateBrief(kpi), kpi, centres).pass).toBe(true);
    const llm = verifyBrief([
      { text: '১২–১৭ ডিসেম্বর সপ্তাহে প্রত্যাশিত ৪৪,০০০ টাকার বিপরীতে ৪১,৫০০ টাকা আদায় হয়েছে।', fields_used: ['due_bdt', 'collected_bdt'] },
      { text: 'দুর্যোগ-কবলিত কেন্দ্র ০২-এ খোঁজ নিন।', fields_used: ['disaster_centres'] },
      { text: '১টি নগদ গরমিল ও ২টি দ্বন্দ্ব বাকি।', fields_used: ['open_cash_gaps', 'open_conflicts'] },
    ], kpi, centres);
    expect(llm.pass).toBe(true);
  });
});

describe('voice entry', () => {
  it('LLM drafts are re-checked against the schedule by our code', async () => {
    const centre = await t.db.one(`SELECT id FROM centres WHERE ref = 'c-01'`);
    const before = (await t.db.one('SELECT count(*)::int AS n FROM ledger_entries')).n;
    const res = await t.api('post', '/voice/parse', { as: 'fo-sirajganj-1', body: { text: 'রহিমা খাতুন পুরো দিয়েছে', centre_id: centre.id } });
    expect(res.status).toBe(200);
    expect(res.body.data.parser).toBe('llm');
    const d = res.body.data.drafts[0];
    expect(d.match).toBe('confident');
    expect(d.borrower.name_bn).toBe('রহিমা খাতুন');
    expect(d.checks.length).toBeGreaterThan(0);
    // nothing was written: drafts only
    expect((await t.db.one('SELECT count(*)::int AS n FROM ledger_entries')).n).toBe(before);
  });

  it('rejects a centre outside the officer’s branch', async () => {
    const centre = await t.db.one(`SELECT c.id FROM centres c JOIN branches b ON b.id = c.branch_id WHERE b.ref = 'br-sunamganj' LIMIT 1`);
    const res = await t.api('post', '/voice/parse', { as: 'fo-sirajganj-1', body: { text: 'রহিমা দিয়েছে', centre_id: centre.id } });
    expect(res.status).toBe(403);
  });

  it('deterministic fallback extractor understands Bangla number words', () => {
    const out = fallbackExtract('রহিমা খাতুন তিনশো দিয়েছে, দুইশো বাকি; শাহানা দেয়নি');
    expect(out.entries[0]).toMatchObject({ borrower_query: 'রহিমা খাতুন', status: 'paid_partial', paid_amount_bdt: 300, stated_remaining_bdt: 200 });
    expect(out.entries[1]).toMatchObject({ borrower_query: 'শাহানা', status: 'missed' });
  });
});

describe('AI call log', () => {
  it('records every attempt with feature, model and outcome', async () => {
    const res = await t.api('get', '/meta/ai-usage', { as: 'bm-sirajganj' });
    expect(res.status).toBe(200);
    const features = new Set(res.body.data.rows.map((r) => r.feature));
    expect(features.has('visit_plan')).toBe(true);
    expect(features.has('weekly_brief')).toBe(true);
    expect(features.has('voice_parse')).toBe(true);
  });
});
