import { describe, it, expect } from 'vitest';
import { typoRule, checkEntry, RULES } from '@/domain/guard';

describe('Entry Guard typo rule', () => {
  it('flags one tenth and ten times', () => {
    expect(typoRule(30, 300)).toBe(true);
    expect(typoRule(3000, 300)).toBe(true);
    expect(typoRule(5000, 500)).toBe(true);
    expect(typoRule(50, 500)).toBe(true);
  });
  it('does not flag normal amounts', () => {
    expect(typoRule(300, 500)).toBe(false);
    expect(typoRule(500, 500)).toBe(false);
    expect(typoRule(0, 500)).toBe(false);
  });
});

describe('live rule checks at sync', () => {
  const centre = { id: 'c-01', weekday: 1 };
  const officer = { id: 'u-rina', centreIds: ['c-01', 'c-02'] };
  const base = { week: 14, amount: 500, recordedAt: '2026-12-21T08:00:00+06:00' };
  it('no flags for a clean Monday entry by the assigned officer', () => {
    expect(checkEntry(base, { due: 500, centre, officer, disasterActive: false })).toEqual([]);
  });
  it('R4 for an unassigned officer', () => {
    const flags = checkEntry(base, { due: 500, centre, officer: { id: 'u-shapla', centreIds: ['c-03'] }, disasterActive: false });
    expect(flags.map((f) => f.rule)).toContain(RULES.R4_UNASSIGNED_OFFICER);
  });
  it('R3 for an off-day entry, skipped in disaster mode', () => {
    const off = { ...base, recordedAt: '2026-12-22T08:00:00+06:00' };
    expect(checkEntry(off, { due: 500, centre, officer, disasterActive: false }).map((f) => f.rule)).toContain(RULES.R3_OFF_DAY);
    expect(checkEntry(off, { due: 500, centre, officer, disasterActive: true })).toEqual([]);
  });
  it('R2 for the typo amount', () => {
    const typo = { ...base, amount: 50 };
    expect(checkEntry(typo, { due: 500, centre, officer, disasterActive: false }).map((f) => f.rule)).toContain(RULES.R2_AMOUNT_OUT_OF_BOUNDS);
  });
});
