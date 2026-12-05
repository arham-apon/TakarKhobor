import { describe, it, expect } from 'vitest';
import { buildReference, expandAll, currentMeetingDate, tokenFor } from '@/mock/engine/expand';
import { deriveAccount } from '@/domain/ledger';

const TODAY = '2026-12-21';

function setup() {
  const ref = buildReference(TODAY);
  const { events } = expandAll(ref, TODAY);
  const account = (id) => deriveAccount(
    events.filter((e) => e.borrowerId === id),
    ref.schedules[id],
    ref.currentWeeks[id],
  );
  return { ref, events, account };
}

describe('fixture topology and determinism', () => {
  it('has 1 branch, 4 centres, 2 officers, 1 manager, 112 borrowers, 112 loans', () => {
    const { ref } = setup();
    expect(ref.centres).toHaveLength(4);
    expect(ref.borrowers).toHaveLength(112);
    expect(ref.loans).toHaveLength(112);
    expect(ref.users.filter((u) => u.role === 'officer')).toHaveLength(2);
    expect(ref.users.filter((u) => u.role === 'manager')).toHaveLength(1);
    for (const c of ref.centres) expect(ref.borrowers.filter((b) => b.centreId === c.id)).toHaveLength(c.id === 'c-01' ? 37 : 25);
  });
  it('expanding twice gives identical ids, amounts and times', () => {
    const a = setup().events;
    const b = setup().events;
    expect(a).toEqual(b);
  });
  it('centres ০১/০২ meet today; ০৩ met yesterday; ০৪ last Tuesday', () => {
    const { ref } = setup();
    expect(currentMeetingDate(ref.centreById['c-01'], TODAY)).toBe('2026-12-21');
    expect(currentMeetingDate(ref.centreById['c-02'], TODAY)).toBe('2026-12-21');
    expect(currentMeetingDate(ref.centreById['c-03'], TODAY)).toBe('2026-12-20');
    expect(currentMeetingDate(ref.centreById['c-04'], TODAY)).toBe('2026-12-15');
  });
  it('centres ০১/০২ have no entry for the current week; ০৩/০৪ do', () => {
    const { ref, events } = setup();
    for (const b of ref.borrowers) {
      const cw = ref.currentWeeks[b.id];
      const has = events.some((e) => e.borrowerId === b.id && e.week === cw && e.clientTxId !== 'fx-preplanted-salma');
      if (b.centreId === 'c-01' || b.centreId === 'c-02') expect(has).toBe(false);
      else expect(has).toBe(true);
    }
  });
  it('the pre-planted শাপলা entry for সালমা is at 7:15, after রিনা’s 7:00 snapshot', () => {
    const { events } = setup();
    const pre = events.find((e) => e.clientTxId === 'fx-preplanted-salma');
    expect(pre.officerId).toBe('u-shapla');
    expect(pre.borrowerId).toBe('b-01-05');
    expect(pre.amount).toBe(500);
    expect(pre.recordedAt).toBe('2026-12-21T07:15:00+06:00');
  });
  it('passbook tokens are fixed 16-character strings', () => {
    const { ref } = setup();
    for (const b of ref.borrowers) expect(b.passbookToken).toHaveLength(16);
    expect(new Set(ref.borrowers.map((b) => b.passbookToken)).size).toBe(112);
    expect(tokenFor('b-01-03')).toHaveLength(16);
  });
});

describe('story-borrower arrears match hand calculations (docs/demo-fixtures.md)', () => {
  it('আমেনা PPPPPLSPSMSM short 300 → 1600', () => {
    expect(setup().account('b-01-04').arrears).toBe(1600);
  });
  it('নাসরিন PPPPPPPPMMSM → 1700', () => {
    expect(setup().account('b-02-02').arrears).toBe(1700);
  });
  it('ফাতেমা typo week ৩০ of ৩০০ → 270', () => {
    const { account, ref } = setup();
    expect(account('b-01-06').arrears).toBe(270);
    expect(ref.currentWeeks['b-01-06']).toBe(16);
  });
  it('regular story borrowers have zero arrears', () => {
    const { account } = setup();
    for (const id of ['b-01-01', 'b-01-02', 'b-01-03', 'b-01-05', 'b-02-01']) {
      expect(account(id).arrears).toBe(0);
    }
  });
  it('করিমা current week is 14 (QR example week)', () => {
    expect(setup().ref.currentWeeks['b-01-03']).toBe(14);
  });
  it('savings accumulate only in P/L/C weeks', () => {
    const { account } = setup();
    // রহিমা খাতুন: 1 pre-history + 12 full weeks × 50
    expect(account('b-01-01').savings).toBe(650);
    // আমেনা: 3 pre-history + P×6 + L×1 = 10 full weeks × 20 (S/M weeks get none)
    expect(account('b-01-04').savings).toBe(200);
  });
});
