import { describe, it, expect, afterAll } from 'vitest';
import repo from '@/data/repo';
import { useStore } from '@/store';
import { stopEngine } from '@/mock/engine/syncSimulator';
import { breakdownFor } from '@/domain/cash';

/**
 * End-to-end scenario (plan 8.1 S2–S16) driven through the Repo seam:
 * offline entries → sync → conflict → receipts → cash gap → resolution →
 * correction → disaster → reminders → brief → CSV → reset.
 */
afterAll(() => stopEngine());

describe('core demo scenario through the Repo seam', () => {
  it('offline entries change the phone view but not the server view', () => {
    useStore.getState().resetAll();
    useStore.getState().setNetworkMode('offline');
    useStore.getState().setSpeed('fast');
    const before = repo.kpis().byCentre.find((c) => c.centreId === 'c-01').collected;
    repo.recordEntry({ borrowerId: 'b-01-01', amount: 500, source: 'tap' });
    repo.recordEntry({ borrowerId: 'b-01-03', amount: 300, source: 'keypad' });
    repo.recordMissed('b-01-04', 'swipe');
    repo.recordEntry({ borrowerId: 'b-01-05', amount: 500, source: 'tap' });
    expect(repo.unsyncedCount()).toBe(4);
    expect(repo.queue().every((q) => q.state === 'saved')).toBe(true);
    expect(repo.kpis().byCentre.find((c) => c.centreId === 'c-01').collected).toBe(before);
    expect(repo.account('b-01-03', 'phone').weekRemaining).toBe(200);
    expect(repo.account('b-01-03', 'server').weekRemaining).toBe(500);
  });

  it('sync turns three green and holds সালমা as a conflict; receipts only for appended payments', async () => {
    useStore.getState().setNetworkMode('online');
    await repo.syncNow();
    const states = repo.queue().map((q) => q.state);
    expect(states.filter((s) => s === 'synced')).toHaveLength(3);
    expect(states.filter((s) => s === 'conflict')).toHaveLength(1);
    const conflict = repo.conflicts().find((c) => c.status === 'open');
    expect(conflict.borrowerId).toBe('b-01-05');
    expect(conflict.committedOfficerId).toBe('u-shapla');
    const receipts = repo.messages().filter((m) => m.kind === 'receipt');
    expect(receipts).toHaveLength(2); // রহিমা + করিমা; none for missed or held
    expect(repo.account('b-01-03', 'server').weekRemaining).toBe(200);
  });

  it('cash match shows the conflict-related gap, then closes after accept-incoming', async () => {
    const expected = repo.expectedCashToday();
    expect(expected).toBe(1300);
    const { counts, coins } = breakdownFor(expected);
    repo.saveCash({ counts, coins });
    await repo.syncNow();
    const gaps = repo.cashGaps();
    expect(gaps).toHaveLength(1);
    expect(gaps[0].varianceServer).toBe(500);
    expect(gaps[0].explainBn).toBe('দ্বন্দ্বের কারণে');

    const conflict = repo.conflicts().find((c) => c.status === 'open');
    expect(repo.resolveConflict(conflict.id, 'accept_incoming', 'রিনার এন্ট্রি গৃহীত')).toBe(true);
    expect(repo.resolveConflict(conflict.id, 'accept_incoming', 'again')).toBe(false);
    await repo.syncNow();
    expect(repo.cashGaps()).toHaveLength(0);
    expect(repo.messages().some((m) => m.template === 'RCPT_CORRECTED')).toBe(true);
    const salmaItem = repo.queue().find((q) => q.event.borrowerId === 'b-01-05');
    expect(salmaItem.state).toBe('synced');
  });

  it('Entry Guard correction reverses the typo and updates totals', () => {
    const flag = repo.flags().find((f) => f.layer === 'rule' && f.borrowerId === 'b-01-06' && f.status === 'open');
    expect(flag).toBeTruthy();
    expect(repo.account('b-01-06', 'server').arrears).toBe(270);
    expect(repo.correctFlag(flag.id, 300, '৩০ → ৩০০')).toBe(true);
    expect(repo.account('b-01-06', 'server').arrears).toBe(0);
    const events = repo.serverEvents('b-01-06');
    expect(events.some((e) => e.type === 'correction_offset' && e.amount === -30)).toBe(true);
    expect(events.some((e) => e.type === 'instalment_payment' && e.amount === 300 && e.parentId)).toBe(true);
    // append-only: the original ৩০ event is still present
    expect(events.some((e) => e.amount === 30 && e.type === 'short_payment')).toBe(true);
  });

  it('disaster mode swaps নাসরিন to the adjusted band and reminders use support templates', () => {
    expect(repo.riskList().find((r) => r.borrowerId === 'b-02-02').band).toBe('support');
    expect(repo.director.triggerFlood()).toBe(true);
    expect(repo.director.triggerFlood()).toBe(false); // already on
    expect(repo.disasterCentreIds()).toContain('c-02');
    const nasrin = repo.riskList().find((r) => r.borrowerId === 'b-02-02');
    expect(nasrin.band).toBe('watch');
    expect(nasrin.disasterAdjusted).toBe(true);
    repo.director.approvePauses(['b-02-02']);
    expect(repo.pausedWeeks('b-02-02').length).toBe(4);
    const created = repo.director.createReminders();
    expect(created).toBeGreaterThan(0);
    expect(repo.messages().some((m) => m.template === 'DISASTER_PAUSE' && m.borrowerId === 'b-02-02')).toBe(true);
    expect(repo.messages().some((m) => m.template === 'DISASTER_SUPPORT' && m.borrowerId === 'b-02-01')).toBe(true);
    // dedup: second call creates nothing new for the same target date
    const before = repo.messages().length;
    repo.director.createReminders();
    expect(repo.messages().length).toBe(before);
  });

  it('brief numbers verify and CSV exports rows', async () => {
    const brief = await repo.generateBrief();
    expect(brief.verified).toBe(true);
    expect(repo.verifyBrief().ok).toBe(true);
    repo.showWrongDraft();
    expect(repo.verifyBrief().ok).toBe(false);
    const rows = repo.csvRows('2026-12');
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r[12] === true)).toBe(true); // is_sample column
  });

  it('reset returns everything to the start state', () => {
    useStore.getState().resetAll();
    expect(repo.queue()).toHaveLength(0);
    expect(repo.conflicts()).toHaveLength(0);
    expect(repo.messages()).toHaveLength(0);
    expect(repo.unsyncedCount()).toBe(0);
    expect(repo.disasterCentreIds()).toHaveLength(0);
  });
});
