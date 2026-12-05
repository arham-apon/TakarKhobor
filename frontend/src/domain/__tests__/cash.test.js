import { describe, it, expect } from 'vitest';
import { expectedCash, countTotal, cashVariance, breakdownFor, DENOMINATIONS } from '@/domain/cash';

const ev = (id, type, amount, officerId, at) => ({
  id, clientTxId: id, type, borrowerId: 'b', loanId: 'l', centreId: 'c-01', officerId,
  week: 14, amount, recordedAt: at, receivedAt: at, source: 'test', note: '', parentId: null, reversed: false,
});

describe('cash match (plan 5.4 example)', () => {
  const today = '2026-12-21';
  const events = [
    ev('e1', 'instalment_payment', 500, 'u-rina', '2026-12-21T07:31:00+06:00'),
    ev('e2', 'instalment_payment', 500, 'u-rina', '2026-12-21T07:32:00+06:00'),
    ev('e3', 'savings_deposit', 50, 'u-rina', '2026-12-21T07:32:05+06:00'),
    ev('e4', 'short_payment', 300, 'u-rina', '2026-12-21T07:33:00+06:00'),
    ev('e5', 'instalment_payment', 500, 'u-rina', '2026-12-21T07:34:00+06:00'),
    ev('e6', 'instalment_payment', 500, 'u-shapla', '2026-12-21T07:15:00+06:00'),
    ev('e7', 'missed_marker', 0, 'u-rina', '2026-12-21T07:35:00+06:00'),
    ev('e8', 'instalment_payment', 500, 'u-rina', '2026-12-14T08:00:00+06:00'),
  ];
  it('expected phone cash = 1850 for রিনা today', () => {
    expect(expectedCash(events, 'u-rina', today)).toBe(1850);
  });
  it('server expected after the held conflict = 1350', () => {
    const server = events.filter((e) => e.id !== 'e5');
    expect(expectedCash(server, 'u-rina', today)).toBe(1350);
  });
  it('denomination counter totals and variance', () => {
    const counts = { 1000: 1, 500: 1, 200: 0, 100: 3, 50: 1, 20: 0, 10: 0 };
    expect(countTotal(counts, 0)).toBe(1850);
    expect(cashVariance(1850, 1850)).toBe(0);
    expect(cashVariance(1850, 1350)).toBe(500);
    expect(cashVariance(1300, 1850)).toBe(-550);
  });
  it('breakdown helper reconstructs the expected total', () => {
    const { counts, coins } = breakdownFor(1850);
    expect(countTotal(counts, coins)).toBe(1850);
    expect(DENOMINATIONS).toEqual([1000, 500, 200, 100, 50, 20, 10]);
  });
});
