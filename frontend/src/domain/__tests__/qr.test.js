import { describe, it, expect } from 'vitest';
import { encodeSnapshot, decodeSnapshot, snapshotItemsFromEvents, applySnapshot } from '@/domain/qr';
import { computeSchedule } from '@/domain/schedule';

describe('QR passbook snapshot', () => {
  it('encodes the illustrative example from the plan', () => {
    const s = encodeSnapshot({ borrowerId: 'b-01-03', hhmm: '0940', items: [{ week: 14, letter: 'S', amount: 300 }] });
    expect(s).toBe('v1.b-01-03.0940.14S300');
  });
  it('round-trips multiple items including savings and reversals', () => {
    const items = [
      { week: 14, letter: 'S', amount: 300 },
      { week: 0, letter: 'D', amount: 50 },
      { week: 9, letter: 'R', amount: -30 },
      { week: 9, letter: 'P', amount: 300 },
    ];
    const encoded = encodeSnapshot({ borrowerId: 'b-01-06', hhmm: '1015', items });
    const decoded = decodeSnapshot(`#s=${encoded}`);
    expect(decoded.borrowerId).toBe('b-01-06');
    expect(decoded.hhmm).toBe('1015');
    expect(decoded.items).toEqual(items);
  });
  it('rejects malformed hashes', () => {
    expect(decodeSnapshot('')).toBeNull();
    expect(decodeSnapshot('#x=1')).toBeNull();
    expect(decodeSnapshot('#s=v2.b.0900')).toBeNull();
    expect(decodeSnapshot('#s=v1.b.0900.14Z300')).toBeNull();
  });
  it('maps live events to letters and rebuilds them on another device', () => {
    const sched = computeSchedule(20500, '2026-09-21');
    const live = [
      { id: 'e900', type: 'short_payment', week: 14, amount: 300, recordedAt: '2026-12-21T09:40:00+06:00' },
      { id: 'e901', type: 'savings_deposit', week: 14, amount: 20, recordedAt: '2026-12-21T09:40:05+06:00' },
    ];
    const items = snapshotItemsFromEvents(live, sched, 14);
    expect(items).toEqual([{ week: 14, letter: 'S', amount: 300 }, { week: 0, letter: 'D', amount: 20 }]);
    const decoded = decodeSnapshot(`#s=${encodeSnapshot({ borrowerId: 'b-01-03', hhmm: '0940', items })}`);
    const rebuilt = applySnapshot(decoded, {
      borrower: { id: 'b-01-03' }, loan: { id: 'l-b-01-03' }, centre: { id: 'c-01' }, officerId: 'u-rina', dayISO: '2026-12-21',
    });
    expect(rebuilt).toHaveLength(2);
    expect(rebuilt[0].type).toBe('short_payment');
    expect(rebuilt[0].amount).toBe(300);
    expect(rebuilt[1].type).toBe('savings_deposit');
  });
});
