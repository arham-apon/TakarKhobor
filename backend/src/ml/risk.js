/**
 * Early-Risk Radar runtime scorer (blueprint 11.2, 11.4). Reasons are the model's own arithmetic:
 * the top two reason-eligible features with contribution > 0.25. Language is supportive, never "defaulter".
 */
import { scoreLogistic } from './logistic.js';
import { toBnDigits } from '../lib/bn.js';

export const BAND_LABELS = {
  support: { bn: 'সহায়তা প্রয়োজন', en: 'Needs support' },
  watch: { bn: 'নজরে রাখুন', en: 'Keep watch' },
  regular: { bn: 'নিয়মিত', en: 'Regular' },
};

export const RISK_REASONS = {
  missed_last4: { bn: (f) => `গত ৪ কিস্তির ${toBnDigits(f.missed_last4)}টি বকেয়া`, en: (f) => `${f.missed_last4} of the last 4 instalments missed` },
  avg_days_late_last4: { bn: (f) => `গড়ে ${toBnDigits(Math.round(f.avg_days_late_last4))} দিন দেরিতে জমা`, en: (f) => `Pays ${Math.round(f.avg_days_late_last4)} days late on average` },
  short_ratio_last8: {
    bn: (f) => `গত ৮ সপ্তাহে ${toBnDigits(f._behaviour?.partial_last8 ?? Math.round(f.short_ratio_last8 * 8))} বার আংশিক কিস্তি`,
    en: (f) => `${f._behaviour?.partial_last8 ?? Math.round(f.short_ratio_last8 * 8)} partial payments in the last 8 weeks`,
  },
  pay_slope_last4: { bn: () => 'জমার পরিমাণ কমছে', en: () => 'Payment amounts are falling' },
  tenure_months: { bn: (f) => `নতুন সদস্য (${toBnDigits(Math.round(f.tenure_months))} মাস)`, en: (f) => `New member (${Math.round(f.tenure_months)} months)` },
  loan_size_rel: { bn: () => 'কেন্দ্রের তুলনায় বড় ঋণ', en: () => 'Loan is large for this centre' },
  centre_arrears_rate: { bn: () => 'কেন্দ্রে সামগ্রিক বকেয়া বেশি', en: () => 'High arrears across the centre' },
};

export const DISASTER_NOTE = { bn: 'বন্যার সময়ের বকেয়া গণনা থেকে বাদ', en: 'Arrears during the disaster are excluded' };

export function bandFor(p, bands) {
  if (p >= bands.support) return 'support';
  if (p >= bands.watch) return 'watch';
  return 'regular';
}

export function scoreRisk(model, features) {
  const raw = model.features.map((f) => features[f.name]);
  const { probability, logit, contributions } = scoreLogistic(model, raw);
  const byName = Object.fromEntries(model.features.map((f, j) => [f.name, Math.round(contributions[j] * 1e4) / 1e4]));
  const reasons = model.features
    .map((f, j) => ({ f, c: contributions[j] }))
    .filter(({ f, c }) => f.reason_eligible && c > 0.25)
    .sort((a, b) => b.c - a.c)
    .slice(0, 2);
  // A reason must be true: never cite missed instalments when there are none, etc.
  const truthful = reasons.filter(({ f }) => {
    if (f.name === 'missed_last4') return features.missed_last4 > 0;
    if (f.name === 'short_ratio_last8') return features.short_ratio_last8 > 0;
    if (f.name === 'avg_days_late_last4') return features.avg_days_late_last4 >= 1;
    if (f.name === 'pay_slope_last4') return features.pay_slope_last4 < 0;
    return true;
  });
  return {
    probability: Math.round(probability * 1e4) / 1e4,
    logit,
    band: bandFor(probability, model.bands),
    contributions: byName,
    reasons_bn: truthful.map(({ f }) => RISK_REASONS[f.name].bn(features)),
    reasons_en: truthful.map(({ f }) => RISK_REASONS[f.name].en(features)),
  };
}
