import { describe, it, expect } from 'vitest';
import { computeSchedule, dueForWeek, dueDateForWeek, SERVICE_CHARGE_RATE, LOAN_WEEKS } from '@/domain/schedule';

describe('loan schedule maths (46 weeks, 12% service charge)', () => {
  it('computes charge, total, weekly and final instalment for 20500', () => {
    const s = computeSchedule(20500, '2026-09-21');
    expect(s.serviceCharge).toBe(2460);
    expect(s.totalPayable).toBe(22960);
    expect(s.weeklyInstalment).toBe(500);
    expect(s.finalInstalment).toBe(460);
    expect(s.weeks).toBe(LOAN_WEEKS);
  });
  it('computes a 300 weekly for 12500 (ফাতেমা)', () => {
    const s = computeSchedule(12500, '2026-09-07');
    expect(s.weeklyInstalment).toBe(300);
    expect(s.finalInstalment).toBe(500);
  });
  it('computes for 10000 and 40000', () => {
    expect(computeSchedule(10000, '2026-01-05').weeklyInstalment).toBe(240);
    expect(computeSchedule(10000, '2026-01-05').finalInstalment).toBe(400);
    expect(computeSchedule(40000, '2026-01-05').weeklyInstalment).toBe(970);
    expect(computeSchedule(40000, '2026-01-05').finalInstalment).toBe(1150);
  });
  it('weekly * 45 + final always equals total payable', () => {
    for (const p of [10000, 12500, 15000, 20500, 25000, 30000, 35000, 40000]) {
      const s = computeSchedule(p, '2026-01-05');
      expect(s.weeklyInstalment * 45 + s.finalInstalment).toBe(s.totalPayable);
      expect(s.serviceCharge).toBe(Math.round(p * SERVICE_CHARGE_RATE));
    }
  });
  it('due dates step by 7 days and paused weeks move dues to the end', () => {
    const s = computeSchedule(20500, '2026-09-21');
    expect(dueDateForWeek(s, 1)).toBe('2026-09-21');
    expect(dueDateForWeek(s, 14)).toBe('2026-12-21');
    expect(dueForWeek(s, 14)).toBe(500);
    expect(dueForWeek(s, 46)).toBe(460);
    expect(dueForWeek(s, 14, [14, 15])).toBe(0);
    expect(dueForWeek(s, 47, [14, 15])).toBe(500);
  });
});
