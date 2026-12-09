/**
 * Kisti Sahayak stage 1 (blueprint 14.4): shock-vs-overload classifier + deterministic pre-checks
 * and eligibility gate. Outputs a class; it never sets repayment terms.
 */
import { scoreLogistic } from './logistic.js';
import { toBnDigits } from '../lib/bn.js';

export const CLASS_LABELS = {
  temporary_shock: { bn: 'সাময়িক সংকট — কিস্তি বিরতির যোগ্য', en: 'Temporary hardship — eligible for an instalment pause' },
  uncertain: { bn: 'যাচাই প্রয়োজন — মাঠকর্মী দেখবেন', en: 'Needs checking — the field officer will look' },
  chronic_overload: { bn: 'দীর্ঘমেয়াদি চাপ — ম্যানেজারের সাথে আলোচনা', en: 'Long-term pressure — discussion with the manager' },
  anomaly_review: { bn: 'খোলা এন্ট্রি গার্ড ফ্ল্যাগ — আগে এন্ট্রি যাচাই', en: 'Open Entry Guard flag — verify the entries first' },
};

/** Reason phrasing per feature, for the direction it pushes the class (never claims another loan). */
function reasonFor(name, f, towardShock) {
  const b = f._behaviour ?? {};
  switch (name) {
    case 'clean_streak_before_slip':
      return towardShock
        ? {
            bn: `আগে ${toBnDigits(f.clean_streak_before_slip)} সপ্তাহ নিয়মিত, হঠাৎ ${toBnDigits(f.weeks_since_slip_start)} সপ্তাহ ${b.missed_last4 ? 'বকেয়া' : 'আংশিক'}`,
            en: `${f.clean_streak_before_slip} regular weeks, then a sudden ${f.weeks_since_slip_start}-week dip`,
          }
        : { bn: 'আগেও নিয়মিত ছিলেন না', en: 'No long clean record before the slip' };
    case 'weeks_since_slip_start':
      return towardShock
        ? { bn: 'সমস্যা সবে শুরু হয়েছে', en: 'The difficulty started only recently' }
        : { bn: `${toBnDigits(f.weeks_since_slip_start)} সপ্তাহ ধরে জমা কম`, en: `Short payments for ${f.weeks_since_slip_start} weeks` };
    case 'peer_relative_shortfall':
      return towardShock
        ? { bn: 'কেন্দ্রের অন্যরাও একই সময়ে কম দিচ্ছেন — স্থানীয় সংকট', en: 'Neighbours are also paying less — a local shock' }
        : { bn: 'কেন্দ্রের অন্য সদস্যরা স্বাভাবিক জমা দিচ্ছেন', en: 'Centre neighbours are paying normally' };
    case 'recurring_shortfall_rhythm':
      return towardShock
        ? { bn: 'কম জমার কোনো নিয়মিত ছন্দ নেই', en: 'No repeating shortfall pattern' }
        : { bn: 'নির্দিষ্ট বিরতিতে বারবার কম জমা — অন্য ঋণের চাপ থাকতে পারে', en: 'A repeating shortfall pattern — may suggest extra repayment pressure' };
    case 'pay_slope_last4':
      return towardShock ? null : { bn: 'জমার পরিমাণ কয়েক সপ্তাহ ধরে কমছে', en: 'Payments falling for several weeks' };
    case 'short_ratio_last8':
      return towardShock ? null : { bn: 'বারবার আংশিক কিস্তি', en: 'Repeated partial payments' };
    case 'prior_relief_used':
      return towardShock ? null : { bn: 'এই ঋণে আগেও বিরতি নেওয়া হয়েছে', en: 'Relief already used on this loan' };
    case 'missed_last4':
      return towardShock ? null : { bn: `গত ৪ কিস্তির ${toBnDigits(f.missed_last4)}টি বকেয়া`, en: `${f.missed_last4} of the last 4 instalments missed` };
    default:
      return null;
  }
}

export function classifyShock(model, features) {
  const raw = model.features.map((f) => features[f.name]);
  const { probability, contributions } = scoreLogistic(model, raw);
  const cls = probability >= model.thresholds.shock ? 'temporary_shock' : probability >= model.thresholds.uncertain ? 'uncertain' : 'chronic_overload';
  const towardShock = cls !== 'chronic_overload';
  const ranked = model.features
    .map((f, j) => ({ f, c: contributions[j] }))
    .filter(({ f, c }) => f.reason_eligible && (towardShock ? c > 0.2 : c < -0.2))
    .sort((a, b) => (towardShock ? b.c - a.c : a.c - b.c));
  const reasons = [];
  for (const { f } of ranked) {
    const r = reasonFor(f.name, features, towardShock);
    if (r && !reasons.some((x) => x.bn === r.bn)) reasons.push(r);
    if (reasons.length === 2) break;
  }
  if (cls === 'uncertain' && !reasons.length) reasons.push({ bn: 'চিত্র অস্পষ্ট — মাঠকর্মী যাচাই করবেন', en: 'Unclear pattern — the field officer will verify' });
  return {
    shock_probability: Math.round(probability * 1e4) / 1e4,
    replan_class: cls,
    reasons_bn: reasons.map((r) => r.bn),
    reasons_en: reasons.map((r) => r.en),
    contributions: Object.fromEntries(model.features.map((f, j) => [f.name, Math.round(contributions[j] * 1e4) / 1e4])),
  };
}

/**
 * Deterministic eligibility gate for an automatic deferral voucher (14.4 step 9).
 * Returns { eligible, failed: [codes] }.
 */
export function voucherGate({ replanClass, features, vouchersUsed, maxVouchers, arrears, weekly, openFlags, inDisaster }) {
  const failed = [];
  if (replanClass !== 'temporary_shock') failed.push('NOT_TEMPORARY_SHOCK');
  if (features.clean_streak_before_slip < 8) failed.push('CLEAN_STREAK_UNDER_8');
  if (vouchersUsed >= maxVouchers) failed.push('VOUCHER_CAP_REACHED');
  if (arrears > weekly) failed.push('ARREARS_ABOVE_ONE_INSTALMENT');
  if (openFlags > 0) failed.push('OPEN_ENTRY_GUARD_FLAG');
  if (inDisaster) failed.push('IN_DISASTER_MODE');
  return { eligible: failed.length === 0, failed };
}
