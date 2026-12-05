import { describe, it, expect } from 'vitest';
import { computeSchedule } from '@/domain/schedule';
import { deriveAccount, classifyAmount } from '@/domain/ledger';

const sched = computeSchedule(20500, '2026-09-21'); // weekly 500, currentWeek 14 on 2026-12-21
const ev = (id, week, type, amount, at = '2026-12-01T08:00:00+06:00', extra = {}) => ({
  id, clientTxId: id, type, borrowerId: 'b', loanId: 'l', centreId: 'c-01', officerId: 'u-rina',
  week, amount, recordedAt: at, receivedAt: at, source: 'test', note: '', parentId: null, reversed: false, ...extra,
});

/** Full payments for weeks 1..n so later-week scenarios start from a clean book. */
const filled = (n) => Array.from({ length: n }, (_, i) => ev(`f${i + 1}`, i + 1, 'instalment_payment', 500, `2026-${String(Math.floor(i / 4) + 9).padStart(2, '0')}-01T08:00:00+06:00`));

describe('oldest-first allocation and arrears', () => {
  it('allocates a catch-up payment to the oldest unpaid weeks first', () => {
    const events = [
      ev('e1', 1, 'missed_marker', 0),
      ev('e2', 2, 'short_payment', 300),
      ev('e3', 3, 'instalment_payment', 1200),
    ];
    const acc = deriveAccount(events, sched, 4);
    expect(acc.weeks[0].paid).toBe(500);
    expect(acc.weeks[1].paid).toBe(500);
    expect(acc.weeks[2].paid).toBe(500);
    expect(acc.arrears).toBe(0);
    expect(acc.weeks[3].status).toBe('pending');
  });
  it('computes arrears only for past weeks, not the current one', () => {
    const events = [...filled(11), ev('e1', 12, 'missed_marker', 0), ev('e2', 13, 'short_payment', 300)];
    const acc = deriveAccount(events, sched, 14);
    expect(acc.arrears).toBe(700);
    expect(acc.arrearsWeeks).toEqual([12, 13]);
    expect(acc.weekRemaining).toBe(500);
  });
  it('marks paused weeks and excludes them from arrears', () => {
    const events = [...filled(12), ev('e1', 13, 'missed_marker', 0)];
    const acc = deriveAccount(events, sched, 14, { pausedWeeks: [13, 14] });
    expect(acc.weeks[12].status).toBe('paused');
    expect(acc.arrears).toBe(0);
  });
  it('tracks savings separately from loan balances', () => {
    const events = [...filled(13), ev('e1', 14, 'instalment_payment', 500), ev('e2', 14, 'savings_deposit', 50)];
    const acc = deriveAccount(events, sched, 14);
    expect(acc.savings).toBe(50);
    expect(acc.totalPaid).toBe(7000);
    expect(acc.remaining).toBe(sched.totalPayable - 7000);
  });
  it('next due skips paid and paused weeks', () => {
    const events = [...filled(14)];
    const acc = deriveAccount(events, sched, 14, { pausedWeeks: [15] });
    expect(acc.nextDue.week).toBe(16);
  });
});

describe('correction reversals keep the ledger append-only', () => {
  it('৩০ − ৩০ + ৩০০ = ৩০০ for the typo week (due 300)', () => {
    const s300 = computeSchedule(12500, '2026-09-07'); // weekly 300, currentWeek 16
    const fill300 = (weeks) => weeks.map((w) => ev(`f3-${w}`, w, 'instalment_payment', 300));
    const wrong = ev('e1', 9, 'short_payment', 30, '2026-11-02T08:00:00+06:00');
    const reversal = ev('e2', 9, 'correction_offset', -30, '2026-12-21T09:00:00+06:00', { parentId: 'e1' });
    const right = ev('e3', 9, 'instalment_payment', 300, '2026-12-21T09:00:01+06:00', { parentId: 'e1' });
    const others = [...fill300([1, 2, 3, 4, 5, 6, 7, 8]), ...fill300([10, 11, 12, 13, 14, 15])];
    const acc = deriveAccount([...others, wrong, reversal, right], s300, 16);
    expect(acc.weeks[8].paid).toBe(300);
    expect(acc.weeks[8].status).toBe('paid');
    expect(acc.totalPaid).toBe(14 * 300 + 300);
    expect(acc.arrears).toBe(0);
  });
});

describe('entry classification and blocking (blueprint 8.1)', () => {
  it('classifies 0 / short / full / catch-up / advance / blocked', () => {
    expect(classifyAmount(0, 500, 0, 500).kind).toBe('missed');
    expect(classifyAmount(0, 500, 0, 500).confirmNeeded).toBe(true);
    expect(classifyAmount(300, 500, 0, 500).kind).toBe('short');
    expect(classifyAmount(500, 500, 0, 500).kind).toBe('full');
    expect(classifyAmount(700, 500, 200, 500).kind).toBe('catchup');
    expect(classifyAmount(1200, 500, 200, 500).kind).toBe('advance');
    expect(classifyAmount(1200, 500, 200, 500).confirmNeeded).toBe(true);
    expect(classifyAmount(5000, 500, 0, 500).blocked).toBe(true);
    expect(classifyAmount(1300, 500, 200, 500).blocked).toBe(true);
  });
});
