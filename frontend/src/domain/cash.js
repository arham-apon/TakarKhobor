/** Cash Match (plan 5.4): expected cash from one view, denomination counter, variance. */
import { dateISO } from '@/lib/bn';

export const DENOMINATIONS = [1000, 500, 200, 100, 50, 20, 10];

const CASH_TYPES = ['instalment_payment', 'short_payment', 'advance_payment', 'savings_deposit'];

/** Sum of today's payments + savings recorded by one officer, in one view. */
export function expectedCash(events, officerId, dayISO) {
  return events
    .filter((e) => e.officerId === officerId && CASH_TYPES.includes(e.type) && dateISO(e.recordedAt) === dayISO)
    .reduce((s, e) => s + e.amount, 0);
}

export function countTotal(counts, coins = 0) {
  return DENOMINATIONS.reduce((s, d) => s + d * (Number(counts[d]) || 0), 0) + (Number(coins) || 0);
}

export function cashVariance(counted, expected) {
  return counted - expected;
}

export function emptyCounts() {
  return Object.fromEntries(DENOMINATIONS.map((d) => [d, 0]));
}

/** A greedy denomination breakdown used only by the Director's rehearsal helper. */
export function breakdownFor(total) {
  const counts = emptyCounts();
  let left = total;
  for (const d of DENOMINATIONS) {
    counts[d] = Math.floor(left / d);
    left -= counts[d] * d;
  }
  return { counts, coins: left };
}
