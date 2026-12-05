import { describe, it, expect } from 'vitest';
import { toBnDigits, toAsciiDigits, groupLakh, formatMoney, formatDate, formatTime, formatPercent, dateISO, addDaysISO, weekdayOfISO } from '@/lib/bn';

describe('Bangla digits and lakh grouping', () => {
  it('converts digits both ways', () => {
    expect(toBnDigits('1234567890')).toBe('১২৩৪৫৬৭৮৯০');
    expect(toAsciiDigits('১২৩৪৫৬৭৮৯০')).toBe('1234567890');
  });
  it('groups in the Indian lakh system', () => {
    expect(groupLakh(999)).toBe('999');
    expect(groupLakh(1000)).toBe('1,000');
    expect(groupLakh(99999)).toBe('99,999');
    expect(groupLakh(100000)).toBe('1,00,000');
    expect(groupLakh(1234567)).toBe('12,34,567');
    expect(groupLakh(-1234567)).toBe('-12,34,567');
  });
  it('formats money with Bangla digits and unit', () => {
    expect(formatMoney(125000)).toBe('১,২৫,০০০ টাকা');
    expect(formatMoney(125000, 'en')).toBe('৳1,25,000');
    expect(formatPercent(94)).toBe('৯৪%');
  });
});

describe('Dhaka-zone dates and times', () => {
  it('formats the demo Monday regardless of host zone', () => {
    expect(formatDate('2026-12-21T07:30:00+06:00')).toBe('২১ ডিসেম্বর, সোমবার');
    expect(formatDate('2026-12-21T07:30:00+06:00', 'en')).toBe('21 December, Monday');
  });
  it('uses সকাল/দুপুর/বিকাল/সন্ধ্যা/রাত', () => {
    expect(formatTime('2026-12-21T09:40:00+06:00')).toBe('সকাল ৯:৪০');
    expect(formatTime('2026-12-21T23:40:00+06:00')).toBe('রাত ১১:৪০');
    expect(formatTime('2026-12-21T15:00:00+06:00')).toBe('দুপুর ৩:০০');
    expect(formatTime('2026-12-21T18:00:00+06:00')).toBe('সন্ধ্যা ৬:০০');
  });
  it('a UTC instant still shows the Bangladesh calendar day', () => {
    expect(dateISO('2026-12-20T20:00:00Z')).toBe('2026-12-21');
    expect(weekdayOfISO('2026-12-21')).toBe(1);
    expect(addDaysISO('2026-12-21', 7)).toBe('2026-12-28');
  });
});
