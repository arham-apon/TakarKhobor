import { describe, it, expect } from 'vitest';
import { escapeCsvField, buildCsv } from '@/domain/csv';

describe('CSV escaping (RFC-style + formula injection protection)', () => {
  it('quotes commas, quotes and line breaks; doubles inner quotes', () => {
    expect(escapeCsvField('রহিমা, খাতুন')).toBe('"রহিমা, খাতুন"');
    expect(escapeCsvField('তিনি "রহিমা" বলেন')).toBe('"তিনি ""রহিমা"" বলেন"');
    expect(escapeCsvField('লাইন১\nলাইন২')).toBe('"লাইন১\nলাইন২"');
    expect(escapeCsvField('সাধারণ')).toBe('সাধারণ');
  });
  it('prefixes formula-looking cells with a single quote', () => {
    expect(escapeCsvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeCsvField('+1')).toBe("'+1");
    expect(escapeCsvField('-1')).toBe("'-1");
    expect(escapeCsvField('@cmd')).toBe("'@cmd");
  });
  it('joins rows with CRLF', () => {
    const csv = buildCsv(['a', 'b'], [['1', 'x,y'], ['2', 'he said "hi"']]);
    expect(csv).toBe('a,b\r\n1,"x,y"\r\n2,"he said ""hi"""');
  });
  it('keeps numbers as plain ASCII so Excel can sum them', () => {
    expect(escapeCsvField(1850)).toBe('1850');
  });
});
