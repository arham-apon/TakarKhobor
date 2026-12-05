import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/Card';
import { Badge } from '@/components/Badge';
import { SampleTag } from '@/components/Labels';
import { PageHeader, EmptyState } from '@/components/Display';
import { Button } from '@/components/Button';
import { Modal } from '@/components/Overlays';
import { Field, Input } from '@/components/Fields';
import { Alert } from '@/components/Alert';
import { useFlags, useReference, useLang, useRepo } from '@/data/hooks';
import { useStore } from '@/store';
import { formatMoney, formatNumber, formatDateTime, toBnDigits, toAsciiDigits } from '@/lib/bn';
import { dueForWeek } from '@/domain/schedule';
import { firstName } from '@/domain/normalize';

const TYPO_RULE = 'R2_AMOUNT_OUT_OF_BOUNDS';

export function GuardScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const repo = useRepo();
  const reference = useReference();
  const flags = useFlags();
  const pushToast = useStore((s) => s.pushToast);

  const ruleFlags = flags.filter((f) => f.layer === 'rule');
  const modelFlags = flags.filter((f) => f.layer === 'model');

  // repo.dismissFlag patches the rule-layer slice only; model flags live in a
  // separate pre-written slice, so their dismissed state is tracked here too.
  const [modelDismissed, setModelDismissed] = useState([]);

  const [correcting, setCorrecting] = useState(null);
  const [suggested, setSuggested] = useState(0);
  const [amountStr, setAmountStr] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  const borrowerName = (id) => {
    const b = reference.borrowerById[id];
    return b ? (bn ? b.nameBn : b.nameEn) : id;
  };
  const officerName = (id) => {
    const u = reference.userById[id];
    return u ? (bn ? u.nameBn : u.nameEn) : id;
  };

  const openCorrect = (flag) => {
    let next = flag.amount;
    if (flag.rule === TYPO_RULE && flag.borrowerId) {
      const schedule = repo.schedule(flag.borrowerId);
      const due = schedule ? dueForWeek(schedule, flag.week) : 0;
      if (flag.amount * 10 === due) next = flag.amount * 10;
      else if (flag.amount === due * 10) next = Math.round(flag.amount / 10);
    }
    setSuggested(next);
    setAmountStr(String(next));
    setNote('');
    setError('');
    setCorrecting(flag);
  };

  const canConfirm = Boolean(amountStr) && Number(amountStr) > 0 && Boolean(note.trim());

  const confirmCorrect = () => {
    if (!correcting || !canConfirm) return;
    const ok = repo.correctFlag(correcting.id, Number(amountStr), note.trim());
    if (ok) {
      setCorrecting(null);
      pushToast({ kind: 'success', textBn: bn ? 'সংশোধন যোগ হয়েছে — ইতিহাস অক্ষত' : 'Correction appended — history intact' });
    } else {
      setError(bn ? 'সংশোধন করা যায়নি।' : 'Could not correct this entry.');
    }
  };

  const dismissModel = (id) => {
    repo.dismissFlag(id);
    setModelDismissed((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  // Group model flags by officer into one card (plan 7.3 step 4).
  const modelGroups = {};
  for (const f of modelFlags) {
    if (!modelGroups[f.officerId]) modelGroups[f.officerId] = [];
    modelGroups[f.officerId].push(f);
  }

  const isTypo = correcting && correcting.rule === TYPO_RULE;

  return (
    <div>
      <PageHeader title={t('manager.guardTitle')} tag={<SampleTag />} />

      <Alert tone="info">
        {bn
          ? 'নিয়ম ফ্ল্যাগ আসল লজিক থেকে (সিঙ্কে ও ইতিহাসে চলে); মডেল ফ্ল্যাগ পূর্বলিখিত ডেমো।'
          : 'Rule flags come from real logic (run at sync and over history); model flags are a pre-written demo.'}
        {modelFlags.length === 0 ? (
          <span className="xs mt-1 block">
            {bn ? 'মডেল ফ্ল্যাগ দেখতে ডিরেক্টরে "রাতের এন্ট্রি দেখান" চাপুন।' : 'Open the Director and press “Reveal night entries” to see model flags.'}
          </span>
        ) : null}
      </Alert>

      {flags.length === 0 ? (
        <div className="mt-3">
          <EmptyState
            title={bn ? 'কোনো ফ্ল্যাগ নেই' : 'No flags'}
            body={bn ? 'সিঙ্কের সময় নিয়ম ভাঙলে এন্ট্রি এখানে দেখা যাবে।' : 'Entries that break a rule at sync will appear here.'}
          />
        </div>
      ) : null}

      {/* Rule layer rows. */}
      <div className="mt-3 space-y-3">
        {ruleFlags.map((f) => {
          const centre = reference.centreById[f.centreId];
          const done = f.status !== 'open';
          return (
            <Card key={f.id} className="p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="h6">{borrowerName(f.borrowerId)}</h3>
                    {centre ? <Badge tone="outline">{centre.numberBn}</Badge> : null}
                    <Badge tone="neutral">{t('manager.ruleLayer')}</Badge>
                    {f.status === 'corrected' ? <Badge tone="success">{t('borrower.corrected')}</Badge> : null}
                    {f.status === 'dismissed' ? <Badge tone="neutral">{bn ? 'বাতিল' : 'Dismissed'}</Badge> : null}
                  </div>
                  <p className="xs mt-1 text-muted">
                    {t('common.week')} {formatNumber(f.week, lang)} · {formatMoney(f.amount, lang)} ·{' '}
                    {officerName(f.officerId)} · {formatDateTime(f.createdAt, lang)}
                  </p>
                  <p className="sm mt-1 text-body">{bn ? f.reasonBn : (f.reasonEn || f.reasonBn)}</p>
                  {f.note ? <p className="xs mt-1 text-muted">{bn ? 'নোট' : 'Note'}: {f.note}</p> : null}
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="secondary" disabled={done} onClick={() => repo.dismissFlag(f.id)}>
                    {t('manager.dismiss')}
                  </Button>
                  <Button size="sm" variant="primary" disabled={done} onClick={() => openCorrect(f)}>
                    {t('manager.correct')}
                  </Button>
                </div>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Model layer: one card per officer. */}
      <div className="mt-3 space-y-3">
        {Object.entries(modelGroups).map(([officerId, list]) => {
          const burst = list.find((f) => f.count > 0);
          const name = officerName(officerId);
          const header = burst
            ? `${firstName(name)} — ${bn ? toBnDigits(burst.count) : burst.count}${bn ? 'টি এন্ট্রি' : ' entries'}, ${burst.timeBn}`
            : name;
          return (
            <Card key={officerId} className="p-4">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="h6">{header}</h3>
                <Badge tone="brand">{t('manager.modelLayer')}</Badge>
              </div>
              <ul className="mt-2 divide-y divide-hairline">
                {list.map((f) => {
                  const dismissed = modelDismissed.includes(f.id) || f.status !== 'open';
                  return (
                    <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                      <div className="min-w-0">
                        <p className="sm text-body">{bn ? f.reasonBn : (f.reasonEn || f.reasonBn)}</p>
                        {dismissed ? <Badge tone="neutral" className="mt-1">{bn ? 'বাতিল' : 'Dismissed'}</Badge> : null}
                      </div>
                      <Button size="sm" variant="secondary" disabled={dismissed} onClick={() => dismissModel(f.id)}>
                        {t('manager.dismiss')}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          );
        })}
      </div>

      {/* Correction dialog — prefilled for the typo pattern, note required. */}
      <Modal
        open={Boolean(correcting)}
        onClose={() => setCorrecting(null)}
        title={t('manager.correct')}
        footer={(
          <>
            <Button variant="secondary" onClick={() => setCorrecting(null)}>{t('common.cancel')}</Button>
            <Button variant="primary" disabled={!canConfirm} onClick={confirmCorrect}>{t('common.confirm')}</Button>
          </>
        )}
      >
        {correcting ? (
          <div>
            <p className="sm text-body">
              {borrowerName(correcting.borrowerId)} · {t('common.week')} {formatNumber(correcting.week, lang)}
            </p>
            {isTypo ? (
              <Alert tone="info" className="mt-2">
                {formatMoney(correcting.amount, lang, false)} → {formatMoney(suggested, lang, false)}?
              </Alert>
            ) : null}
            <Field label={t('common.amount')} className="mt-3">
              <Input
                value={amountStr}
                inputMode="numeric"
                onChange={(e) => setAmountStr(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
              />
            </Field>
            <Field label={t('manager.correctionNote')} error={error} className="mt-3">
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <p className="xs mt-2 text-muted">
              {bn
                ? 'সংশোধন ইতিহাসে যোগ হয় (পুরোনো এন্ট্রি মোছা হয় না): ভুল amount-এর বিপরীত এন্ট্রি + নতুন সঠিক এন্ট্রি।'
                : 'A correction appends to history (nothing is deleted): a reversal of the wrong amount plus a new correct entry.'}
            </p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
