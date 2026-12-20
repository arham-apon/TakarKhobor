import { Link, useParams, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePassbook, useRepo, useDemoNow, useLang } from '@/data/hooks';
import { formatMoney, formatDate, formatNumber } from '@/lib/bn';
import { Button } from '@/components/Button';
import { SampleTag } from '@/components/Labels';
import { QrCode } from '@/components/Media';

/** Status as black-&-white symbols, never colour (plan 6.2). Paused uses a word. */
const STATUS_SYMBOL = { paid: '✓', partial: '◐', missed: '✕', pending: '–', upcoming: '–' };

/**
 * Printable half-A4 passbook slip (plan 6.2). Black & white, no colour fills,
 * symbols for status, QR carries the live snapshot hash. UI follows the header
 * language; the QR/snapshot payload itself is unchanged.
 */
export function PrintSlip() {
  const { token } = useParams();
  const hash = useLocation().hash;
  const data = usePassbook(token, hash);
  const repo = useRepo();
  const now = useDemoNow();
  const { t } = useTranslation();
  const lang = useLang();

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

  const { borrower, account, schedule } = data;
  const centre = data.centre || repo.reference().centreById[borrower.centreId];
  const currentWeek = data.currentWeek ?? repo.currentWeek(borrower.id);
  const last8 = account.weeks.filter((w) => w.week <= currentWeek).slice(-8);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const qrValue = origin + repo.qrUrl(token);
  const printedDate = formatDate(new Date(now).toISOString(), lang);

  const summary = [
    [t('borrower.loan'), schedule.principal],
    [t('borrower.serviceCharge'), schedule.serviceCharge],
    [t('borrower.totalPayable'), schedule.totalPayable],
    [t('borrower.totalPaid'), account.totalPaid],
    [t('borrower.totalRemaining'), account.remaining],
    ...(account.arrears > 0 ? [[t('borrower.arrears'), account.arrears]] : []),
    [t('borrower.savings'), account.savings],
  ];

  return (
    <div className="body-lg">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={`/p/${token}`} className="btn btn-ghost">← {t('borrower.backToPassbook')}</Link>
        <Button className="no-print" onClick={() => window.print()}>{t('borrower.print')}</Button>
      </div>

      <div className="print-sheet mx-auto w-full max-w-[700px] border border-hairline bg-card p-6 text-ink">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="h4">{t('borrower.passbookTitle')}</p>
            <p className="sm mt-1">{lang === 'bn' ? borrower.nameBn : borrower.nameEn} · {t('borrower.guardianLine', { name: lang === 'bn' ? borrower.guardianBn : borrower.guardianEn })}</p>
            <p className="sm">{t('borrower.memberNoLine', { no: formatNumber(borrower.memberNo, lang) })} · {t('borrower.centreLine', { name: lang === 'bn' ? centre.nameBn : centre.nameEn })}</p>
            <p className="sm">{t('borrower.passbookCodeLine', { code: borrower.passbookCode })}</p>
          </div>
          <QrCode value={qrValue} size={104} />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 sm">
          {summary.map(([label, value]) => (
            <p key={label}>{label}: {formatMoney(value, lang)}</p>
          ))}
        </div>

        <div className="mt-4 border-t border-hairline pt-3">
          <p className="sm text-muted">{t('borrower.nextDue')}</p>
          {account.nextDue ? (
            <p className="h3">{formatMoney(account.nextDue.amount, lang)} · {formatDate(account.nextDue.date, lang)}</p>
          ) : (
            <p className="h5">{t('borrower.allPaid')}</p>
          )}
        </div>

        <table className="tbl mt-4" style={{ fontSize: 13 }}>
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
            {last8.map((w) => (
              <tr key={w.week}>
                <td>{formatNumber(w.week, lang)}</td>
                <td>{formatDate(w.date, lang, { withWeekday: false })}</td>
                <td>{formatMoney(w.due, lang)}</td>
                <td>{formatMoney(w.paid, lang)}</td>
                <td>{w.status === 'paused' ? t('borrower.paused') : (STATUS_SYMBOL[w.status] || '–')}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3 sm">
          <p>{t('borrower.printedDate')}: {printedDate}</p>
          <SampleTag />
        </div>
      </div>
    </div>
  );
}
