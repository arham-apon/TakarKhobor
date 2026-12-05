/**
 * Entry Guard rule layer (plan 7.3): real deterministic checks run live at sync
 * and over fixture history at startup. Model-layer flags are pre-written fixtures.
 */
import { dateISO, weekdayOfISO } from '@/lib/bn';
import { toBnDigits } from '@/lib/bn';

export const RULES = {
  R2_AMOUNT_OUT_OF_BOUNDS: 'R2_AMOUNT_OUT_OF_BOUNDS',
  R4_UNASSIGNED_OFFICER: 'R4_UNASSIGNED_OFFICER',
  R3_OFF_DAY: 'R3_OFF_DAY',
};

/** Typo pattern: exactly one tenth or ten times the week's instalment. */
export function typoRule(amount, due) {
  if (!amount || !due) return false;
  return amount * 10 === due || amount === due * 10;
}

export function checkEntry(event, ctx) {
  const { due, centre, officer, disasterActive } = ctx;
  const flags = [];
  if (typoRule(event.amount, due)) {
    flags.push({
      rule: RULES.R2_AMOUNT_OUT_OF_BOUNDS,
      reasonBn: `সম্ভাব্য টাইপো: ${toBnDigits(event.amount)} টাকা (কিস্তি ${toBnDigits(due)} টাকার এক-দশমাংশ বা দশগুণ)`,
      reasonEn: `Possible typo: ${event.amount} (one tenth or ten times the ${due} instalment)`,
    });
  }
  if (officer && !officer.centreIds.includes(centre.id)) {
    flags.push({
      rule: RULES.R4_UNASSIGNED_OFFICER,
      reasonBn: 'এই কেন্দ্রের দায়িত্বে নেই এমন কর্মকর্তার এন্ট্রি',
      reasonEn: 'Entry by an officer not assigned to this centre',
    });
  }
  if (!disasterActive && weekdayOfISO(dateISO(event.recordedAt)) !== centre.weekday) {
    flags.push({
      rule: RULES.R3_OFF_DAY,
      reasonBn: 'কেন্দ্রের নির্ধারিত দিন ছাড়া অন্য দিনে এন্ট্রি',
      reasonEn: 'Entry recorded on a day that is not the centre meeting day',
    });
  }
  return flags;
}
