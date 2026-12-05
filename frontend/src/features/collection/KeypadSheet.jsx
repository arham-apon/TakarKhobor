import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/Overlays';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { Input } from '@/components/Fields';
import { Keypad } from '@/components/Keypad';
import { useRepo, useLang } from '@/data/hooks';
import { useStore } from '@/store';
import { classifyAmount } from '@/domain/ledger';
import { formatMoney, formatNumber, toAsciiDigits } from '@/lib/bn';

const SAVINGS_CHIPS = [10, 20, 50, 100];

// Repo/domain errors arrive as Bangla strings (data we must not modify).
// Map the known ones to dictionary keys so English mode translates them;
// unknown errors fall back to the original text. The Bangla strings below
// are lookup keys only — never rendered directly.
const REPO_ERROR_KEYS = {
  'এক সপ্তাহের বেশি অগ্রিম নেওয়া যায় না': 'officer.blockAdvance',
};

export function repoErrorText(error, t) {
  const key = REPO_ERROR_KEYS[error];
  return key ? t(key) : error;
}

/**
 * Partial / custom amount sheet (plan 5.1 step 5). Classification and blocking
 * come from the real domain rule (classifyAmount); 0 and advance need a second
 * confirm, blocked amounts disable confirm and show the translated reason.
 */
export function KeypadSheet({ open, onClose, borrower, due, arrears, weekly, onConfirm }) {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const name = bn ? borrower.nameBn : borrower.nameEn;
  const [value, setValue] = useState('');
  const [savings, setSavings] = useState(0);
  const [customSavings, setCustomSavings] = useState('');
  const [ask, setAsk] = useState(false);
  const [error, setError] = useState('');

  const amount = Number(value || 0);
  const cls = classifyAmount(amount, due, arrears, weekly);
  const remain = Math.max(0, due - amount);
  const totalCollectable = due + arrears;
  const effectiveSavings = customSavings ? Number(customSavings) : savings;

  const doConfirm = () => {
    const res = onConfirm(amount, effectiveSavings);
    if (res?.error) {
      setError(res.error);
      setAsk(false);
    }
  };

  const confirmClick = () => {
    setError('');
    if (cls.blocked || value === '') return;
    if (cls.confirmNeeded && !ask) {
      setAsk(true);
      return;
    }
    doConfirm();
  };

  return (
    <Sheet open={open} onClose={onClose} title={t('officer.amountTitle', { name })}>
      <div className="mb-3 grid grid-cols-3 gap-2 text-center">
        <div className="card p-2">
          <p className="xs text-muted">{t('common.due')}</p>
          <p className="sm font-medium text-ink">{formatMoney(due, lang)}</p>
        </div>
        <div className="card p-2">
          <p className="xs text-muted">{t('common.arrears')}</p>
          <p className="sm font-medium text-ink">{formatMoney(arrears, lang)}</p>
        </div>
        <div className="card p-2">
          <p className="xs text-muted">{t('officer.totalCollectable')}</p>
          <p className="sm font-medium text-ink">{formatMoney(totalCollectable, lang)}</p>
        </div>
      </div>

      <Keypad value={value} onChange={(v) => { setValue(v); setAsk(false); setError(''); }} />

      <p className="sm mt-3 text-body" aria-live="polite">
        {t('officer.willRemain', { amount: formatNumber(remain, lang) })}
      </p>
      {value !== '' && !cls.blocked ? (
        <p className="xs mt-1 text-muted">{t(`officer.class_${cls.kind}`)}{cls.confirmNeeded ? t('officer.needsConfirm') : ''}</p>
      ) : null}

      <div className="mt-3">
        <p className="sm mb-1 font-medium text-ink">{t('common.savings')}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          {SAVINGS_CHIPS.map((c) => (
            <Chip
              key={c}
              active={!customSavings && savings === c}
              onClick={() => { setSavings(c); setCustomSavings(''); }}
            >
              {formatNumber(c, lang)}
            </Chip>
          ))}
          <Input
            className="w-28"
            style={{ height: 34 }}
            inputMode="numeric"
            placeholder={t('officer.otherAmount')}
            aria-label={t('officer.savingsAmount')}
            value={customSavings}
            onChange={(e) => setCustomSavings(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
          />
        </div>
      </div>

      {cls.blocked ? <Alert tone="danger" className="mt-3">{t('officer.blockAdvance')}</Alert> : null}
      {error ? <Alert tone="danger" className="mt-3">{repoErrorText(error, t)}</Alert> : null}
      {ask && !cls.blocked ? (
        <Alert tone="warning" className="mt-3">
          <p className="sm">
            {cls.kind === 'missed'
              ? t('officer.confirmMissedQuestion', { name })
              : t('officer.confirmAdvanceQuestion', { amount: formatMoney(amount, lang) })}
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" onClick={doConfirm}>{t('common.confirm')}</Button>
            <Button size="sm" variant="ghost" onClick={() => setAsk(false)}>{t('common.cancel')}</Button>
          </div>
        </Alert>
      ) : null}

      <div className="mt-4 flex gap-2">
        <Button block disabled={value === '' || cls.blocked} onClick={confirmClick}>
          {cls.confirmNeeded && value !== '' ? `${t(`officer.class_${cls.kind}`)} — ${t('common.confirm')}` : t('common.confirm')}
        </Button>
        <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      </div>
      <p className="xs mt-2 text-muted">{t('officer.timingHint')}</p>
    </Sheet>
  );
}

/** Quick savings-only sheet opened from the "+ সঞ্চয়" toast action (plan 5.1 step 6). */
export function SavingsSheet({ open, onClose, borrower }) {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const name = bn ? borrower.nameBn : borrower.nameEn;
  const repo = useRepo();
  const pushToast = useStore((s) => s.pushToast);
  const [amount, setAmount] = useState(0);
  const [custom, setCustom] = useState('');
  const effective = custom ? Number(custom) : amount;

  const save = () => {
    if (!effective) return;
    const item = repo.addSavings(borrower.id, effective, 'tap');
    if (item) {
      pushToast({ kind: 'success', textBn: t('officer.savingsRecorded', { name, amount: formatMoney(effective, lang) }) });
    }
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={`${name} — ${t('common.savings')}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        {SAVINGS_CHIPS.map((c) => (
          <Chip key={c} active={!custom && amount === c} onClick={() => { setAmount(c); setCustom(''); }}>
            {formatNumber(c, lang)}
          </Chip>
        ))}
        <Input
          className="w-28"
          style={{ height: 34 }}
          inputMode="numeric"
          placeholder={t('officer.otherAmount')}
          aria-label={t('officer.savingsAmount')}
          value={custom}
          onChange={(e) => setCustom(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
        />
      </div>
      <p className="xs mt-2 text-muted">{t('officer.savingsHint')}</p>
      <div className="mt-4 flex gap-2">
        <Button block disabled={!effective} onClick={save}>{t('common.save')}</Button>
        <Button variant="outline" onClick={onClose}>{t('common.cancel')}</Button>
      </div>
    </Sheet>
  );
}