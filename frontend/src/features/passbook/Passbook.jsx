import { useState } from 'react';
import { Link, useParams, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePassbook, useRepo } from '@/data/hooks';
import { formatMoney, formatDate, formatDateTime, toBnDigits } from '@/lib/bn';
import { weekStatusLabelBn } from '@/domain/ledger';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Alert } from '@/components/Alert';
import { SampleTag } from '@/components/Labels';
import { StatusChip } from '@/components/Display';
import { Modal } from '@/components/Overlays';
import { QrCode } from '@/components/Media';

/**
 * Borrower-facing digital passbook (plan 6.1). Always Bangla, larger type,
 * every business digit Bangla. Never shows phone, risk band, flags or notes.
 */
export function Passbook() {
  const { token } = useParams();
  const hash = useLocation().hash;
  const data = usePassbook(token, hash);
  const repo = useRepo();
  const { t } = useTranslation();
  const [qrValue, setQrValue] = useState('');

  if (!data) {
    return (
      <div className="body-lg py-12 text-center">
        <p className="h3">পাসবইটি পাওয়া যায়নি</p>
        <p className="mt-2 text-muted">লিঙ্কটি সম্ভবত ভুল বা পুরোনো। কোড দিয়ে আবার খুঁজে দেখুন।</p>
        <Link to="/p" className="btn btn-primary mt-6">পাসবই খুঁজুন</Link>
      </div>
    );
  }

  const { borrower, account, schedule, events, snapshotInfo } = data;
  const centre = repo.reference().centreById[borrower.centreId];
  const currentWeek = repo.currentWeek(borrower.id);
  const weeks = account.weeks.filter((w) => w.week <= currentWeek);
  const savings = events.filter((e) => e.type === 'savings_deposit');
  const lastUpdated = events.reduce((m, e) => (e.recordedAt > m ? e.recordedAt : m), events[0]?.recordedAt || '');

  const summary = [
    { label: 'ঋণ', value: schedule.principal },
    { label: 'সার্ভিস চার্জ', value: schedule.serviceCharge },
    { label: 'মোট পরিশোধযোগ্য', value: schedule.totalPayable },
    { label: 'মোট জমা', value: account.totalPaid },
    { label: 'মোট বাকি', value: account.remaining },
    ...(account.arrears > 0 ? [{ label: 'বকেয়া', value: account.arrears, danger: true }] : []),
    { label: 'সঞ্চয়', value: account.savings },
  ];

  const openQr = () => setQrValue(window.location.origin + repo.qrUrl(token));

  return (
    <div className="body-lg space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h3">টাকার খবর পাসবই</h1>
        <SampleTag />
      </div>

      <Card className="p-5">
        <p className="h4">{borrower.nameBn}</p>
        <div className="mt-2 grid gap-1 text-body sm:grid-cols-2">
          <p>অভিভাবক: {borrower.guardianBn}</p>
          <p>কেন্দ্র: {centre.nameBn}</p>
          <p>সদস্য নম্বর: {toBnDigits(borrower.memberNo)}</p>
          <p>পাসবই কোড: {borrower.passbookCode}</p>
        </div>
      </Card>

      {snapshotInfo ? (
        <Alert tone="info">
          {t('borrower.snapshotLine', { when: formatDateTime(snapshotInfo.when) })}
        </Alert>
      ) : null}

      <Card className="p-5">
        <h2 className="h5 mb-2">হিসাবের সারাংশ</h2>
        <div>
          {summary.map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-3 border-b border-hairline py-2 last:border-0">
              <span className="text-body">{r.label}</span>
              <span className={`font-medium ${r.danger ? 'text-danger-strong' : 'text-ink'}`}>{formatMoney(r.value)}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-5">
        {account.nextDue ? (
          <p className="h5">
            পরবর্তী কিস্তি: <span className="text-brand-strong">{formatMoney(account.nextDue.amount)}</span>, {formatDate(account.nextDue.date)}
          </p>
        ) : (
          <p className="h5 text-success-strong">পরবর্তী কিস্তি: নেই — সব কিস্তি পরিশোধিত</p>
        )}
      </Card>

      <Card className="p-5">
        <h2 className="h5 mb-3">লেনদেনের ইতিহাস</h2>
        <div className="overflow-x-auto">
          <table className="tbl" style={{ fontSize: 16 }}>
            <thead>
              <tr>
                <th>সপ্তাহ</th>
                <th>তারিখ</th>
                <th>কিস্তি</th>
                <th>জমা</th>
                <th>অবস্থা</th>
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
                    <td>{toBnDigits(w.week)}</td>
                    <td>{formatDate(w.date, 'bn', { withWeekday: false })}</td>
                    <td>{formatMoney(w.due)}</td>
                    <td>
                      {original ? (
                        <span className="inline-flex flex-wrap items-center gap-1">
                          <s className="text-muted">{formatMoney(original.amount)}</s>
                          <span className="font-medium text-ink">{formatMoney(replacement ? replacement.amount : w.paid)}</span>
                          <span className="badge badge-warning">সংশোধিত</span>
                        </span>
                      ) : formatMoney(w.paid)}
                    </td>
                    <td><StatusChip status={w.status} label={weekStatusLabelBn(w.status)} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <details>
          <summary className="h5 cursor-pointer">সঞ্চয়ের ইতিহাস</summary>
          <div className="mt-3">
            {savings.length ? (
              <table className="tbl" style={{ fontSize: 16 }}>
                <thead>
                  <tr><th>তারিখ</th><th>জমা</th></tr>
                </thead>
                <tbody>
                  {savings.map((e) => (
                    <tr key={e.id}>
                      <td>{formatDate(e.recordedAt, 'bn', { withWeekday: false })}</td>
                      <td>{formatMoney(e.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="text-muted">এখনো কোনো সঞ্চয় জমা হয়নি।</p>
            )}
          </div>
        </details>
      </Card>

      <div className="flex flex-wrap gap-3">
        <Button variant="secondary" onClick={openQr}>QR দেখান</Button>
        <Link to={`/p/${token}/print`} className="btn btn-primary">প্রিন্ট করুন</Link>
      </div>

      <div className="hairline-t pt-4 text-muted">
        <p>সর্বশেষ হালনাগাদ: {lastUpdated ? formatDateTime(lastUpdated) : '—'}</p>
      </div>

      <Modal open={Boolean(qrValue)} onClose={() => setQrValue('')} title="QR কোড">
        <div className="flex flex-col items-center gap-3">
          <QrCode value={qrValue} size={180} />
          <p className="xs break-all text-center text-muted">{qrValue}</p>
          <p className="sm text-center text-muted">অন্য ফোনে স্ক্যান করলে আজকের জমাসহ পাসবই খুলবে।</p>
        </div>
      </Modal>
    </div>
  );
}
