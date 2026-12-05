import { describe, it, expect } from 'vitest';
import { matchCandidates, normalizeName, parseBalanceCode, normalizeSms } from '@/domain/normalize';
import borrowers from '@/mock/fixtures/borrowers.json';

describe('name matching for voice entry', () => {
  it('finds exactly two রহিমা in centre ০১ with different guardians', () => {
    const c01 = borrowers.filter((b) => b.centreId === 'c-01');
    const candidates = matchCandidates('রহিমা', c01);
    expect(candidates).toHaveLength(2);
    expect(candidates.map((b) => b.guardianBn).sort()).toEqual(['করিম', 'জলিল'].sort());
  });
  it('matches Banglish and spelling variants', () => {
    const c02 = borrowers.filter((b) => b.centreId === 'c-02');
    expect(matchCandidates('Nasrin', c02).map((b) => b.id)).toEqual(['b-02-02']);
    expect(normalizeName('রহীমা')).toBe('রহিমা');
  });
  it('returns nothing for an unknown name', () => {
    expect(matchCandidates('অচেনা', borrowers)).toEqual([]);
  });
});

describe('SMS balance-check parsing', () => {
  it('normalises Bangla digits, case and spaces', () => {
    expect(normalizeSms('  tk ৪৮২১ ')).toBe('TK 4821');
    expect(parseBalanceCode('TK ৪৮২১')).toBe('4821');
    expect(parseBalanceCode('4821')).toBe('4821');
    expect(parseBalanceCode('tk4821')).toBe('4821');
  });
  it('rejects wrong shapes', () => {
    expect(parseBalanceCode('TK482')).toBeNull();
    expect(parseBalanceCode('hello')).toBeNull();
    expect(parseBalanceCode('48211')).toBeNull();
  });
});
