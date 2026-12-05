import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Alert } from '@/components/Alert';
import { Field, Input, Stepper } from '@/components/Fields';
import { PageHeader } from '@/components/Display';
import { SampleTag } from '@/components/Labels';
import { SyncLight } from '@/components/SyncLight';
import {
  useRepo, useRev, useQueue, useCashQueue, useDirectorOpen, useDemoNow, useLang,
} from '@/data/hooks';
import { useStore } from '@/store';
import { DENOMINATIONS, countTotal, emptyCounts } from '@/domain/cash';
import { dateISO, formatMoney, formatNumber, formatTime, toAsciiDigits } from '@/lib/bn';

const CASH_TYPES = ['instalment_payment', 'short_payment', 'advance_payment', 'savings_deposit'];

/** Cash Match (/officer/cash) — plan 5.4. Fully offline; expected from the phone view. */
export function CashScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const repo = useRepo();
  const navigate = useNavigate();
  const rev = useRev();
  const expected = useMemo(() => repo.expectedCashToday('rina'), [repo, rev]);
  const queue = useQueue('rina');
  const cashQueue = useCashQueue();
  const directorOpen = useDirectorOpen();
  const pushToast = useStore((s) => s.pushToast);
  const now = useDemoNow();
  const today = dateISO(new Date(now).toISOString());

  const [counts, setCounts] = useState(emptyCounts);
  const [coins, setCoins] = useState('');

  const counted = countTotal(counts, Number(coins) || 0);
  const variance = counted - expected;
  const todays = queue.filter((q) => dateISO(q.event.recordedAt) === today && q.state !== 'discarded' && CASH_TYPES.includes(q.event.type));
  const unsynced = todays.filter((q) => q.state !== 'synced').length;

  const save = () => {
    repo.saveCash({ counts, coins: Number(coins) || 0 });
    pushToast({ kind: 'success', textBn: t('officer.cashSavedToast') });
  };

  const fill = () => {
    const f = repo.director.fillCashCounts();
    setCounts(f.counts);
    setCoins(String(f.coins));
  };

  return (
    <div>
      <PageHeader
        title={t('nav.cash')}
        sub={t('officer.cashSub')}
        tag={<SampleTag />}
        actions={directorOpen ? (
          <Button size="sm" variant="secondary" onClick={fill}>{t('director.fillCash')}</Button>
        ) : null}
      />

      <Card className="p-4">
        <div className="flex items-center justify-between gap-3">
          <p className="sm text-muted">{t('officer.expectedPhone')}</p>
          <p className="h5">{formatMoney(expected, lang)}</p>
        </div>
        <div className="mt-3">
          {DENOMINATIONS.map((d, i) => (
            <div key={d} className={`flex items-center justify-between gap-3 py-2 ${i < DENOMINATIONS.length - 1 ? 'hairline-b' : ''}`}>
              <span className="sm w-20 font-medium text-ink">৳ {formatNumber(d, lang)}</span>
              <span className="xs flex-1 text-muted">{formatMoney(d * (counts[d] || 0), lang)}</span>
              <Stepper value={counts[d] || 0} onChange={(v) => setCounts((c) => ({ ...c, [d]: v }))} />
            </div>
          ))}
          <div className="hairline-t mt-1 pt-3">
            <Field label={t('officer.coinsLabel')}>
              <Input
                inputMode="numeric"
                value={coins}
                placeholder={formatNumber(0, lang)}
                onChange={(e) => setCoins(toAsciiDigits(e.target.value).replace(/\D/g, ''))}
              />
            </Field>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="sm font-medium text-ink">{t('common.total')}</p>
          <p className="h5">{formatMoney(counted, lang)}</p>
        </div>
      </Card>

      <div className="mt-4 space-y-2">
        {variance === 0 ? (
          <Alert tone="success">{t('officer.cashMatched')}</Alert>
        ) : variance < 0 ? (
          <Alert tone="warning">{t('officer.cashShort', { amount: formatNumber(-variance, lang) })}</Alert>
        ) : (
          <Alert tone="warning">{t('officer.cashOver', { amount: formatNumber(variance, lang) })}</Alert>
        )}
        {unsynced > 0 ? (
          <Alert tone="warning">{t('officer.unsyncedEntries', { count: formatNumber(unsynced, lang) })}</Alert>
        ) : null}
      </div>

      {variance < 0 ? (
        <Card className="mt-4 p-4">
          <h2 className="h6">{t('officer.reconcileTitle')}</h2>
          {todays.length === 0 ? (
            <p className="xs mt-1 text-muted">{t('officer.noCashEntries')}</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {todays.map((q) => {
                const b = repo.borrower(q.event.borrowerId);
                return (
                  <li key={q.id} className="card flex items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <p className="sm truncate font-medium text-ink">{b ? (bn ? b.nameBn : b.nameEn) : q.event.borrowerId}</p>
                      <p className="xs text-muted">
                        {t(`officer.type_${q.event.type}`, { defaultValue: q.event.type })} · {formatMoney(q.event.amount, lang)} · {formatTime(q.event.recordedAt, lang)}
                      </p>
                    </div>
                    <SyncLight state={q.state} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : null}

      {variance > 0 ? (
        <div className="mt-4">
          <Button variant="secondary" onClick={() => navigate('/officer/centre/c-01')}>
            {t('officer.addPayment')}
          </Button>
        </div>
      ) : null}

      <div className="mt-4">
        <Button block size="lg" onClick={save}>{t('common.save')}</Button>
      </div>

      {cashQueue.length > 0 ? (
        <Card className="mt-4 p-4">
          <h2 className="h6">{t('officer.savedCashRecords')}</h2>
          <ul className="mt-2 space-y-2">
            {cashQueue.map((c) => (
              <li key={c.id} className="card flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="sm font-medium text-ink">{formatMoney(c.counted, lang)}</p>
                  <p className="xs text-muted">
                    {t('officer.expectedLine', { amount: formatMoney(c.expectedPhone, lang) })} · {formatTime(c.createdAt, lang)}
                  </p>
                </div>
                <SyncLight state={c.state} />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}