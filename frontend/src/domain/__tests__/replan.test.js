import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import repo from '@/data/repo';
import { useStore } from '@/store';
import { loanClass, provisionRate, voucherEligible, REPLAN_CONFIG } from '@/domain/replan';
import { dueForWeek } from '@/domain/schedule';
import { stopEngine } from '@/mock/engine/syncSimulator';

beforeEach(() => { useStore.getState().resetAll(); useStore.getState().setSpeed('fast'); });

describe('effective schedule + guardrails', () => {
  it('total payable is identical before/after a voucher and arrears stay', () => {
    const id = 'b-01-26'; // সুফিয়া
    const before = repo.account(id, 'server');
    const orig = repo.schedule(id);
    repo.generateProposals();
    const p = repo.proposals().find((x) => x.borrowerId === id);
    expect(p.class).toBe('temporary_shock');
    expect(p.option.type).toBe('deferral_voucher');
    repo.approveProposal(p.id);
    const eff = repo.effectiveSchedule(id);
    const after = repo.account(id, 'server');
    expect(eff.totalPayable).toBe(orig.totalPayable);
    expect(after.remaining).toBe(before.remaining); // total payable unchanged
    expect(after.arrears).toBe(before.arrears); // existing arrears stay
    expect(eff.weeks).toBe(orig.weeks + p.option.weeks.length); // tenure extends
    expect(dueForWeek(eff, p.option.weeks[0])).toBe(0); // deferred week has no due
  });
  it('a third voucher in a cycle is impossible', () => {
    const id = 'b-01-11'; // already 1 seeded voucher
    expect(repo.vouchersUsed(id)).toBe(1);
    const ok = voucherEligible({ cleanStreak: 12, vouchers: 2, arrears: 0, weekly: 500, openFlag: false, inDisaster: false, slipWeeks: 1 });
    expect(ok).toBe(false);
  });
  it('revoking an amendment restores the original schedule', () => {
    const id = 'b-01-26';
    repo.generateProposals();
    const p = repo.proposals().find((x) => x.borrowerId === id);
    const am = repo.approveProposal(p.id);
    expect(repo.effectiveSchedule(id).weeks).toBe(repo.schedule(id).weeks + 1);
    repo.revokeAmendment(am.id);
    expect(repo.effectiveSchedule(id).weeks).toBe(repo.schedule(id).weeks);
    expect(repo.effectiveSchedule(id).replanned).toBe(false);
  });
  it('days overdue maps to loan class and provision rates', () => {
    expect(loanClass(0)).toBe('regular');
    expect(loanClass(10)).toBe('watchful');
    expect(loanClass(60)).toBe('substandard');
    expect(loanClass(200)).toBe('doubtful');
    expect(loanClass(400)).toBe('bad');
    expect(provisionRate('substandard')).toBe(25);
    expect(REPLAN_CONFIG.ceilingPct).toBe(10);
  });
});

describe('generation + ceiling', () => {
  it('ফাতেমা gets no proposal option (anomaly_review); exactly one queued_over_budget at 10%', () => {
    const props = repo.generateProposals();
    const fatema = props.find((p) => p.borrowerId === 'b-01-06');
    expect(fatema.status).toBe('anomaly_review');
    expect(fatema.option).toBeNull();
    const queued = props.filter((p) => p.status === 'queued_over_budget');
    expect(queued).toHaveLength(1);
    const accepted = props.filter((p) => p.status === 'proposed' && p.option);
    const budget = repo.replanBudget();
    for (const w of budget.weeks) expect(w.deferred).toBeLessThanOrEqual(w.expected * REPLAN_CONFIG.ceilingPct / 100 + 1e-9);
    expect(accepted.length).toBeGreaterThan(0);
  });
  it('lowering the ceiling changes which proposals are accepted', () => {
    const at10 = repo.generateProposals().filter((p) => p.status === 'proposed').length;
    useStore.getState().setReplanCeiling(2);
    const at2 = repo.generateProposals().filter((p) => p.status === 'proposed').length;
    expect(at2).toBeLessThan(at10);
  });
  it('approving writes a REPLAN_VOUCHER message and raises the budget', () => {
    const before = repo.replanBudget().weeks[0].deferred;
    repo.generateProposals();
    const p = repo.proposals().find((x) => x.borrowerId === 'b-01-26');
    repo.approveProposal(p.id);
    expect(repo.messages().some((m) => m.template === 'REPLAN_VOUCHER' && m.borrowerId === 'b-01-26')).toBe(true);
    expect(repo.replanBudget().weeks[0].deferred).toBeGreaterThan(before);
  });
  it('uncertain borrower is proposed for field verification and verify sets field_verified', () => {
    repo.generateProposals();
    const u = repo.proposals().find((p) => p.class === 'uncertain');
    expect(u).toBeTruthy();
    repo.verifyProposal(u.id, 'অসুস্থতা', 'জ্বর ছিল');
    expect(repo.proposals().find((p) => p.id === u.id).status).toBe('field_verified');
  });
});

afterAll(() => stopEngine());
