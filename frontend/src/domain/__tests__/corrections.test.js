import { describe, it, expect } from 'vitest';
import { buildCorrection, resolutionEvents, resetIdCounter } from '@/domain/corrections';
import { branchKpis, weeklySeries } from '@/domain/kpi';
import { computeSchedule } from '@/domain/schedule';
import { deriveAccount } from '@/domain/ledger';

describe('corrections and conflict resolutions', () => {
  it('buildCorrection emits a negative reversal parented to the wrong entry plus a replacement', () => {
    resetIdCounter();
    const original = { id: 'e1', amount: 30, week: 9, type: 'short_payment' };
    const { reversal, replacement } = buildCorrection(original, 300, { nowISO: '2026-12-21T09:00:00+06:00', officerId: 'u-manager', note: 'টাইপো', due: 300, clientTxId: 'tx' });
    expect(reversal.type).toBe('correction_offset');
    expect(reversal.amount).toBe(-30);
    expect(reversal.parentId).toBe('e1');
    expect(replacement.amount).toBe(300);
    expect(replacement.type).toBe('instalment_payment');
  });
  it('keep_committed appends nothing and discards the incoming item', () => {
    const conflict = { committedEvent: { id: 'c1', amount: 500 }, incomingEvent: { id: 'i1', amount: 500, type: 'instalment_payment' }, week: 15 };
    const r = resolutionEvents(conflict, 'keep_committed', { nowISO: 'x', officerId: 'm', note: '' });
    expect(r.events).toEqual([]);
    expect(r.queueState).toBe('discarded');
  });
  it('accept_incoming reverses the committed entry and appends the incoming one', () => {
    const conflict = { committedEvent: { id: 'c1', amount: 500 }, incomingEvent: { id: 'i1', amount: 500, type: 'instalment_payment' }, week: 15 };
    const r = resolutionEvents(conflict, 'accept_incoming', { nowISO: 'x', officerId: 'm', note: 'n' });
    expect(r.events).toHaveLength(2);
    expect(r.events[0].type).toBe('correction_offset');
    expect(r.events[0].amount).toBe(-500);
    expect(r.events[0].parentId).toBe('c1');
    expect(r.queueState).toBe('synced');
    expect(r.receipt).toBe('RCPT_CORRECTED');
  });
  it('keep_both appends only the incoming payment', () => {
    const conflict = { committedEvent: { id: 'c1', amount: 500 }, incomingEvent: { id: 'i1', amount: 500, type: 'instalment_payment' }, week: 15 };
    const r = resolutionEvents(conflict, 'keep_both', { nowISO: 'x', officerId: 'm', note: 'n' });
    expect(r.events).toHaveLength(1);
    expect(r.queueState).toBe('synced');
  });
});

describe('KPI derivation on a small known set', () => {
  const sched = computeSchedule(20500, '2026-09-21');
  const ev = (id, borrowerId, week, type, amount) => ({
    id, clientTxId: id, type, borrowerId, loanId: `l-${borrowerId}`, centreId: 'c-01', officerId: 'u-rina',
    week, amount, recordedAt: '2026-12-14T08:00:00+06:00', receivedAt: '2026-12-14T08:00:00+06:00',
    source: 'test', note: '', parentId: null, reversed: false,
  });
  const reference = {
    borrowers: [{ id: 'a', centreId: 'c-01' }, { id: 'b', centreId: 'c-01' }],
    centres: [{ id: 'c-01', numberBn: '০১' }],
    currentWeeks: { a: 14, b: 14 },
  };
  it('week collection, cumulative and arrears match hand maths', () => {
    const fill = (b) => Array.from({ length: 12 }, (_, i) => ev(`f-${b}-${i}`, b, i + 1, 'instalment_payment', 500));
    const events = [...fill('a'), ...fill('b'), ev('e1', 'a', 13, 'instalment_payment', 500), ev('e2', 'b', 13, 'short_payment', 300), ev('e3', 'a', 14, 'instalment_payment', 500)];
    const accounts = {
      a: deriveAccount(events.filter((e) => e.borrowerId === 'a'), sched, 14),
      b: deriveAccount(events.filter((e) => e.borrowerId === 'b'), sched, 14),
    };
    const k = branchKpis({
      accounts, reference,
      riskList: [{ band: 'support' }, { band: 'watch' }, { band: 'regular' }],
      conflicts: [{ status: 'open' }], flags: [{ status: 'open' }], cashGaps: [{}], disasterCentreIds: [],
    });
    expect(k.weekDue).toBe(1000);
    expect(k.weekCollected).toBe(500);
    expect(k.weekPct).toBe(50);
    expect(k.arrears).toBe(200);
    expect(k.arrearsCount).toBe(1);
    expect(k.support).toBe(1);
    expect(k.watch).toBe(1);
    expect(k.openItems).toBe(3);
  });
  it('weekly series returns 13 points with the live current week last', () => {
    const accounts = { a: deriveAccount([], sched, 14), b: deriveAccount([], sched, 14) };
    const series = weeklySeries({ accounts, reference, todayISO: '2026-12-21' });
    expect(series).toHaveLength(13);
    expect(series[12].live).toBe(true);
    expect(series[12].offset).toBe(0);
  });
});
