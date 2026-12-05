import { Link, useParams, useLocation } from 'react-router-dom';
import { usePassbook, useRepo, useDemoNow } from '@/data/hooks';
import { formatMoney, formatDate, toBnDigits } from '@/lib/bn';
import { Button } from '@/components/Button';
import { SampleTag } from '@/components/Labels';
import { QrCode } from '@/components/Media';

/** Status as black-&-white symbols, never colour (plan 6.2). */
const STATUS_SYMBOL = { paid: '✓', partial: '◐', missed: '✕', pending: '–', paused: 'বিরতি', upcoming: '–' };

/**
 * Printable half-A4 passbook slip (plan 6.2). Black & white, no colour fills,
 * symbols for status, QR carries the live snapshot hash. Always Bangla.
 */
export function PrintSlip() {
  const { token } = useParams();
  const hash = useLocation().hash;
  const data = usePassbook(token, hash);
  const repo = useRepo();
  const now = useDemoNow();

  if (!data) {
    return (
      <div className="body-lg py-12 text-center">
        <p className="h3">পাসবইটি পাওয়া যায়নি</p>
        <p className="mt-2 text-muted">লিঙ্কটি সম্ভবত ভুল বা পুরোনো। কোড দিয়ে আবার খুঁজে দেখুন।</p>
        <Link to="/p" className="btn btn-primary mt-6">পাসবই খুঁজুন</Link>
      </div>
    );
  }

  const { borrower, account, schedule } = data;
  const centre = repo.reference().centreById[borrower.centreId];
  const currentWeek = repo.currentWeek(borrower.id);
  const last8 = account.weeks.filter((w) => w.week <= currentWeek).slice(-8);
  const origin = typeof window === 'undefined' ? '' : window.location.origin;
  const qrValue = origin + repo.qrUrl(token);
  const printedDate = formatDate(new Date(now).toISOString());

  const summary = [
    ['ঋণ', schedule.principal],
    ['সার্ভিস চার্জ', schedule.serviceCharge],
    ['মোট পরিশোধযোগ্য', schedule.totalPayable],
    ['মোট জমা', account.totalPaid],
    ['মোট বাকি', account.remaining],
    ...(account.arrears > 0 ? [['বকেয়া', account.arrears]] : []),
    ['সঞ্চয়', account.savings],
  ];

  return (
    <div className="body-lg">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3">
        <Link to={`/p/${token}`} className="btn btn-ghost">← পাসবইয়ে ফিরুন</Link>
        <Button className="no-print" onClick={() => window.print()}>প্রিন্ট করুন</Button>
      </div>

      <div className="print-sheet mx-auto w-full max-w-[700px] border border-hairline bg-card p-6 text-ink">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="h4">টাকার খবর পাসবই</p>
            <p className="sm mt-1">{borrower.nameBn} · অভিভাবক: {borrower.guardianBn}</p>
            <p className="sm">সদস্য নম্বর: {toBnDigits(borrower.memberNo)} · কেন্দ্র: {centre.nameBn}</p>
            <p className="sm">পাসবই কোড: {borrower.passbookCode}</p>
          </div>
          <QrCode value={qrValue} size={104} />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-1 sm">
          {summary.map(([label, value]) => (
            <p key={label}>{label}: {formatMoney(value)}</p>
          ))}
        </div>

        <div className="mt-4 border-t border-hairline pt-3">
          <p className="sm text-muted">পরবর্তী কিস্তি</p>
          {account.nextDue ? (
            <p className="h3">{formatMoney(account.nextDue.amount)} · {formatDate(account.nextDue.date)}</p>
          ) : (
            <p className="h5">সব কিস্তি পরিশোধিত</p>
          )}
        </div>

        <table className="tbl mt-4" style={{ fontSize: 13 }}>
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
            {last8.map((w) => (
              <tr key={w.week}>
                <td>{toBnDigits(w.week)}</td>
                <td>{formatDate(w.date, 'bn', { withWeekday: false })}</td>
                <td>{formatMoney(w.due)}</td>
                <td>{formatMoney(w.paid)}</td>
                <td>{STATUS_SYMBOL[w.status] || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3 sm">
          <p>প্রিন্টের তারিখ: {printedDate}</p>
          <SampleTag />
        </div>
      </div>
    </div>
  );
}
