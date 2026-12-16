import { describe, expect, it } from 'vitest';
import { buildLoan, computeLoanTerms } from '../src/domain/schedule.js';
import { classifyAmount } from '../src/domain/ledger.js';
import { matchBorrower } from '../src/domain/names.js';
import { parseBnNumber, toBnDigits, bnMoney, findNumberWords } from '../src/lib/bn.js';
import { csvField } from '../src/services/reportService.js';
import { stepDownAmount } from '../src/services/replanService.js';
import { loadModels } from '../src/ml/models.js';
import { loadConfig } from '../src/config/env.js';
import { toPcm, pcmToWav } from '../src/ai/audio.js';
import { cleanSchema } from '../src/ai/router.js';
import { z } from 'zod';

describe('loan product (4.4)', () => {
  it('flat 11% over 46 weeks adds up exactly', () => {
    const t = computeLoanTerms(20500, 0.11, 46);
    expect(t.total).toBe(22755);
    expect(t.weekly * 45 + t.final).toBe(t.total);
    expect(t.final).toBeLessThanOrEqual(t.weekly);
  });
  it('enforces the MRA grace period and principal step', () => {
    expect(buildLoan({ principal: 20000, disbursedOn: '2026-12-01', firstDueDate: '2026-12-10' }).ok).toBe(false);
    expect(buildLoan({ principal: 20250, disbursedOn: '2026-12-01', firstDueDate: '2026-12-20' }).ok).toBe(false);
    const ok = buildLoan({ principal: 20000, disbursedOn: '2026-12-01', firstDueDate: '2026-12-20' });
    expect(ok.ok).toBe(true);
    expect(ok.schedule).toHaveLength(46);
    expect(ok.annualRatePct).toBeLessThan(24);
  });
});

describe('amount classification (9.3 check 3)', () => {
  it('classifies short, full, catch-up and advance; blocks over-advance and pointless misses', () => {
    const base = { due: 495, arrears: 200, next: 495 };
    expect(classifyAmount({ ...base, amount: 300 }).kind).toBe('short');
    expect(classifyAmount({ ...base, amount: 495 }).kind).toBe('full');
    expect(classifyAmount({ ...base, amount: 695 }).kind).toBe('catch_up');
    expect(classifyAmount({ ...base, amount: 900 }).kind).toBe('advance');
    expect(classifyAmount({ ...base, amount: 2000 }).blocked).toBe(true);
    expect(classifyAmount({ ...base, amount: 0 }).kind).toBe('missed');
    expect(classifyAmount({ due: 0, arrears: 0, next: 495, amount: 0 }).blocked).toBe(true);
    expect(classifyAmount({ ...base, amount: 0, paused: true }).blocked).toBe(true);
  });
});

describe('name matching (9.3 checks 1–2)', () => {
  const people = [
    { id: '1', full_name_bn: 'রহিমা খাতুন', full_name_en: 'Rahima Khatun', guardian_name_bn: 'করিম', guardian_name_en: 'Karim' },
    { id: '2', full_name_bn: 'রহিমা বেগম', full_name_en: 'Rahima Begum', guardian_name_bn: 'জলিল', guardian_name_en: 'Jalil' },
    { id: '3', full_name_bn: 'শাহানা খাতুন', full_name_en: 'Shahana Khatun', guardian_name_bn: 'দুলাল', guardian_name_en: 'Dulal' },
  ];
  it('full name is confident, first name alone is ambiguous, guardian resolves it', () => {
    expect(matchBorrower('রহিমা খাতুন', people).borrower.id).toBe('1');
    expect(matchBorrower('রহিমা', people).match).toBe('ambiguous');
    expect(matchBorrower('রহিমা', people, 'জলিলের বউ রহিমা দিয়েছে').borrower.id).toBe('2');
    expect(matchBorrower('shahana', people).borrower.id).toBe('3');
    expect(matchBorrower('সাহানা', people).borrower.id).toBe('3');
    expect(matchBorrower('মালেকা', people).match).toBe('none');
  });
});

describe('Bangla numbers', () => {
  it('parses number words and formats lakh grouping', () => {
    expect(parseBnNumber('তিনশো')).toBe(300);
    expect(parseBnNumber('দেড় হাজার')).toBe(1500);
    expect(parseBnNumber('আড়াইশো')).toBe(250);
    expect(parseBnNumber('সাড়ে তিন হাজার')).toBe(3500);
    expect(parseBnNumber('৫০০')).toBe(500);
    expect(toBnDigits(2026)).toBe('২০২৬');
    expect(bnMoney(123456)).toBe('১,২৩,৪৫৬');
    expect(findNumberWords('তিনজন এসেছে, ৯৪% আদায়')).toHaveLength(1);
  });
});

describe('CSV (12.3)', () => {
  it('quotes, doubles quotes and neutralises formula injection', () => {
    expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvField('+8801')).toBe("'+8801");
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField(-500, true)).toBe('-500');
    expect(csvField(null)).toBe('');
  });
});

describe('Kisti Sahayak', () => {
  it('step-down instalment is half, rounded up to 10 Taka', () => {
    expect(stepDownAmount(495)).toBe(250);
    expect(stepDownAmount(600)).toBe(300);
  });
});

describe('model artifacts (11.4 step 4)', () => {
  it('all three models load and pass their golden self-test', () => {
    const m = loadModels(loadConfig({ NODE_ENV: 'test' }), null);
    expect(m.degraded).toBe(false);
    expect(m.status.risk.golden_cases).toBeGreaterThan(0);
  });
  it('a corrupt artifact puts only that layer into degraded mode', () => {
    const m = loadModels(loadConfig({ NODE_ENV: 'test', RISK_MODEL_PATH: 'does-not-exist.json' }), null);
    expect(m.status.risk.available).toBe(false);
    expect(m.status.guard.available).toBe(true);
  });
});

describe('AI plumbing', () => {
  it('WAV from a TTS model is unwrapped to PCM with its real rate', () => {
    const pcm = Buffer.alloc(4800);
    const { pcm: out, rate } = toPcm(pcmToWav(pcm, 22050), 'audio/wav');
    expect(rate).toBe(22050);
    expect(out.length).toBe(4800);
  });
  it('JSON schema sent to Gemini has no $schema or ±2^53 bounds', () => {
    const s = JSON.stringify(cleanSchema(z.toJSONSchema(z.object({ n: z.number().int() }), { target: 'draft-7' })));
    expect(s).not.toContain('$schema');
    expect(s).not.toContain('9007199254740991');
  });
});
