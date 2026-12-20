import { useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePassbook, useRepo, useLang } from '@/data/hooks';
import { formatMoney, formatDate, formatDateTime, formatNumber } from '@/lib/bn';
import { weekStatusLabel } from '@/domain/ledger';
import { dueForWeek } from '@/domain/schedule';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Alert } from '@/components/Alert';
import { SampleTag } from '@/components/Labels';
import { StatusChip } from '@/components/Display';
import { Modal } from '@/components/Overlays';
import { QrCode } from '@/components/Media';

/**
 * Borrower-facing digital passbook (plan 6.1). Larger type; UI follows the
 * header language while simulated receipt/SMS payloads stay Bangla.
 * Never shows phone, risk band, flags or notes.
 */
export function Passbook() {
  const { token } = useParams();
  const hash = useLocation().hash;
  const data = usePassbook(token, hash);
  const repo = useRepo();
  const { t } = useTranslation();
  const lang = useLang();
  const [qrValue, setQrValue] = useState('');

  if (data === undefined) {
    return <p className="body-lg py-12 text-center text-muted" role="status">{t('live.passbookLoading')}</p>;
  }
  if (!data || data.error) {
    return (
      <div className="body-lg py-12 text-center">
        <p className="h3">{t('borrower.notFoundTitle')}</p>
        <p className="mt-2 text-muted">{t('borrower.notFoundBody')}</p>
        <Link to="/p" className="btn btn-primary mt-6">{t('borrower.lookupTitle')}</Link>
      </div>
    );
  }

  const { borrower, account, schedule, events, snapshotInfo } = data;
  const centre = data.centre || repo.reference().centreById[borrower.centreId];
  const currentWeek = data.currentWeek ?? repo.currentWeek(borrower.id);
  const weeks = account.weeks.filter((w) => w.week <= currentWeek);
  const originalSchedule = schedule;
  const replanned = data.pausedWeeks ? Boolean(data.replanNote) || data.pausedWeeks.length > 0 : repo.effectiveSchedule(borrower.id).replanned || repo.pausedWeeks(borrower.id).length > 0;
  const savings = events.filter((e) => e.type === 'savings_deposit');
  const lastUpdated = events.reduce((m, e) => (e.recordedAt > m ? e.recordedAt : m), events[0]?.recordedAt || '');

  const summary = [
    { label: t('borrower.loan'), value: schedule.principal },
    { label: t('borrower.serviceCharge'), value: schedule.serviceCharge },
    { label: t('borrower.totalPayable'), value: schedule.totalPayable },
    { label: t('borrower.totalPaid'), value: account.totalPaid },
    { label: t('borrower.totalRemaining'), value: account.remaining },
    ...(account.arrears > 0 ? [{ label: t('borrower.arrears'), value: account.arrears, danger: true }] : []),
    { label: t('borrower.savings'), value: account.savings },
  ];

  const openQr = () => setQrValue(window.location.origin + repo.qrUrl(token));

  return (
    <div className="body-lg space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h3">{t('borrower.passbookTitle')}</h1>
        <SampleTag />
      </div>

      <Card className="p-5">
        <p className="h4">{lang === 'bn' ? borrower.nameBn : borrower.nameEn}</p>
        <div className="mt-2 grid gap-1 text-body sm:grid-cols-2">
          <p>{t('borrower.guardianLine', { name: borrower.guardianBn })}</p>
          <p>{t('borrower.centreLine', { name: lang === 'bn' ? centre.nameBn : centre.nameEn })}</p>
          <p>{t('borrower.memberNoLine', { no: formatNumber(borrower.memberNo, lang) })}</p>
          <p>{t('borrower.passbookCodeLine', { code: borrower.passbookCode })}</p>
        </div>
      </Card>

      {snapshotInfo ? (
        <Alert tone="info">
          {t('borrower.snapshotLine', { when: formatDateTime(snapshotInfo.when, lang) })}
        </Alert>
      ) : null}

      <Card className="p-5">
        <h2 className="h5 mb-2">{t('borrower.summaryTitle')}</h2>
        <div>
          {summary.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3 border-b border-hairline py-2 last:border-0">
              <span className="text-body">{r.label}</span>
              <span className={`font-medium ${r.danger ? 'text-danger-strong' : 'text-ink'}`}>{formatMoney(r.value, lang)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        {account.nextDue ? (
          <p className="h5">
            {t('borrower.nextDue')}: <span className="text-brand-strong">{formatMoney(account.nextDue.amount, lang)}</span>, {formatDate(account.nextDue.date, lang)}
          </p>
        ) : (
          <p className="h5 text-success-strong">{t('borrower.nextDue')}: {t('borrower.nextDueNone')}</p>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="h5 mb-3">{t('borrower.history')}</h2>
        <div className="overflow-x-auto">
          <table className="tbl" style={{ fontSize: 16 }}>
            <thead>
              <tr>
                <th>{t('borrower.colWeek')}</th>
                <th>{t('borrower.colDate')}</th>
                <th>{t('borrower.colDue')}</th>
                <th>{t('borrower.colPaid')}</th>
                <th>{t('borrower.colStatus')}</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => {
                const original = events.find((e) =>
                  e.week === w.week && e.amount > 0
                  && e.type !== 'correction_offset' && e.type !== 'savings_deposit'
                  && events.some((o) => o.type === 'correction_offset' && o.parentId === e.id));
                const replacement = original
                  ? events.find((e) => e.parentId === original.id && e.type !== 'correction_offset')
                  : null;
                return (
                  <tr key={w.week}>
                    <td>{formatNumber(w.week, lang)}</td>
                    <td>{formatDate(w.date, lang, { withWeekday: false })}</td>
                    <td>{formatMoney(w.due, lang)}</td>
                    <td>
                      {original ? (
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <s className="text-muted">{formatMoney(original.amount, lang)}</s>
                          <span className="font-medium text-ink">{formatMoney(replacement ? replacement.amount : w.paid, lang)}</span>
                          <span className="badge badge-warning">{t('borrower.corrected')}</span>
                        </span>
                      ) : formatMoney(w.paid, lang)}
                    </td>
                    <td>{w.due === 0 ? <span className="badge badge-teal">{t('replan.deferredTile')}</span> : <StatusChip status={w.status} label={weekStatusLabel(w.status, lang)} />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {replanned ? (
        <Card className="p-5">
          <p className="sm font-medium text-success-strong">{t('replan.supportLine')}</p>
          <details className="mt-2">
            <summary className="sm cursor-pointer text-muted">{t('replan.prevSchedule')}</summary>
            <table className="tbl mt-2">
              <thead><tr><th>{t('replan.week')}</th><th>{t('replan.before')}</th></tr></thead>
              <tbody>
                {weeks.map((w) => (
                  <tr key={w.week}><td>{formatNumber(w.week, lang)}</td><td>{formatMoney(dueForWeek(originalSchedule, w.week), lang)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        </Card>
      ) : null}

      <Card className="p-5">
        <details>
          <summary className="h5 cursor-pointer">{t('borrower.savingsHistory')}</summary>
          <div className="mt-3">
            {savings.length ? (
              <table className="tbl" style={{ fontSize: 16 }}>
                <thead>
                  <tr><th>{t('borrower.colDate')}</th><th>{t('borrower.colPaid')}</th></tr>
                </thead>
                <tbody>
                  {savings.map((e) => (
                    <tr key={e.id}>
                      <td>{formatDate(e.recordedAt, lang, { withWeekday: false })}</td>
                      <td>{formatMoney(e.amount, lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-muted">{t('borrower.noSavings')}</p>
            )}
          </div>
        </details>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={openQr}>{t('borrower.showQr')}</Button>
        <Link to={`/p/${token}/print`} className="btn btn-primary">{t('borrower.print')}</Link>
      </div>

      <div className="hairline-t pt-4 text-muted">
        <p>{t('borrower.lastUpdated')}: {lastUpdated ? formatDateTime(lastUpdated, lang) : '—'}</p>
      </div>

      <Modal open={Boolean(qrValue)} onClose={() => setQrValue('')} title={t('borrower.qrTitle')}>
        <div className="flex flex-col items-center gap-3">
          <QrCode value={qrValue} size={180} />
          <p className="xs break-all text-center text-muted">{qrValue}</p>
          <p className="sm text-center text-muted">{t('borrower.qrHint')}</p>
        </div>
      </Modal>
    </div>
  );
}
