import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/Card';
import { Badge } from '@/components/Badge';
import { SampleTag } from '@/components/Labels';
import { PageHeader, EmptyState, StatusChip } from '@/components/Display';
import { Button } from '@/components/Button';
import { Modal } from '@/components/Overlays';
import { Field, Textarea } from '@/components/Fields';
import { Alert } from '@/components/Alert';
import {
  useConflicts, useAccount, useCashRecords, useReference, useDemoNow, useLang, useRepo,
} from '@/data/hooks';
import { formatMoney, formatNumber, formatDateTime, dateISO } from '@/lib/bn';
import { weekStatusLabelBn } from '@/domain/ledger';

const EN_STATUS = { paid: 'Paid', partial: 'Partial', missed: 'Missed', pending: 'Due', paused: 'Paused', upcoming: 'Upcoming' };

function SideCard({ title, officer, amount, at, source, lang }) {
  return (
    <Card className="p-3">
      <p className="xs text-muted">{title}</p>
      <p className="sm mt-1 font-medium text-ink">{officer}</p>
      <p className="h5 mt-1">{formatMoney(amount, lang)}</p>
      <p className="xs mt-1 text-muted">{formatDateTime(at, lang)}</p>
      {source ? <Badge tone="outline" className="mt-1">{source}</Badge> : null}
    </Card>
  );
}

function ConflictCard({ conflict }) {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const repo = useRepo();
  const reference = useReference();
  const account = useAccount(conflict.borrowerId, 'server');
  const cashRecords = useCashRecords();
  const nowMs = useDemoNow();
  const todayIso = dateISO(new Date(nowMs).toISOString());

  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const b = reference.borrowerById[conflict.borrowerId];
  const name = b ? (bn ? b.nameBn : b.nameEn) : conflict.borrowerId;
  const officerName = (id) => {
    const u = reference.userById[id];
    return u ? (bn ? u.nameBn : u.nameEn) : id;
  };
  const weeks = account ? account.weeks.slice(-6) : [];
  const todaysCash = cashRecords.filter(
    (c) => c.dayISO === todayIso
      && (c.officerId === conflict.committedOfficerId || c.officerId === conflict.incomingOfficerId),
  );

  const decide = (decision) => {
    if (decision !== 'keep_committed' && !note.trim()) {
      setError(bn ? 'সিদ্ধান্তের নোট আবশ্যক।' : 'A decision note is required.');
      return;
    }
    setError('');
    if (decision === 'keep_both') {
      setConfirmOpen(true);
      return;
    }
    repo.resolveConflict(conflict.id, decision, note.trim());
  };

  const confirmKeepBoth = () => {
    repo.resolveConflict(conflict.id, 'keep_both', note.trim());
    setConfirmOpen(false);
  };

  const statusLabel = (s) => (bn ? weekStatusLabelBn(s) : (EN_STATUS[s] || s));

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="h6">{name}</h3>
        <Badge tone="outline">{reference.centreById[b?.centreId]?.numberBn}</Badge>
        <span className="xs text-muted">{t('common.week')} {formatNumber(conflict.week, lang)}</span>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <SideCard
          title={t('manager.committed')}
          officer={officerName(conflict.committedOfficerId)}
          amount={conflict.committedEvent.amount}
          at={conflict.committedEvent.recordedAt}
          lang={lang}
        />
        <SideCard
          title={t('manager.incoming')}
          officer={officerName(conflict.incomingOfficerId)}
          amount={conflict.incomingEvent.amount}
          at={conflict.incomingEvent.recordedAt}
          source={conflict.incomingEvent.source}
          lang={lang}
        />
      </div>

      {/* Context: last 6 weeks + both officers' cash records today. */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div className="rounded-md bg-control p-3">
          <p className="xs mb-2 text-muted">{bn ? 'সদস্যের গত ৬ সপ্তাহ' : 'Member’s last 6 weeks'}</p>
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('common.week')}</th>
                <th>{t('common.due')}</th>
                <th>{t('common.paid')}</th>
                <th>{t('common.status')}</th>
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.week}>
                  <td>{formatNumber(w.week, lang)}</td>
                  <td>{formatMoney(w.due, lang, false)}</td>
                  <td>{formatMoney(w.paid, lang, false)}</td>
                  <td><StatusChip status={w.status} label={statusLabel(w.status)} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="rounded-md bg-control p-3">
          <p className="xs mb-2 text-muted">{bn ? 'আজকের ক্যাশ রেকর্ড (দুই কর্মকর্তা)' : 'Today’s cash records (both officers)'}</p>
          {todaysCash.length === 0 ? (
            <p className="sm text-muted">{bn ? 'আজ কোনো ক্যাশ রেকর্ড নেই।' : 'No cash records today.'}</p>
          ) : (
            <ul className="space-y-1">
              {todaysCash.map((c) => (
                <li key={c.id} className="sm text-body">
                  {officerName(c.officerId)}: {formatMoney(c.counted, lang)}
                  {c.varianceServer != null ? (
                    <span className="xs text-muted"> ({bn ? 'পার্থক্য' : 'variance'} {formatMoney(c.varianceServer, lang)})</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Field
        label={bn ? 'সিদ্ধান্তের নোট' : 'Decision note'}
        error={error}
        hint={bn ? '“পরেরটি নিন” ও “দুটোই রাখুন” — নোট আবশ্যক।' : 'Required for “Accept incoming” and “Keep both”.'}
        className="mt-3"
      >
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => decide('keep_committed')}>{t('manager.keepCommitted')}</Button>
        <Button variant="primary" onClick={() => decide('accept_incoming')}>{t('manager.acceptIncoming')}</Button>
        <Button variant="warning" onClick={() => decide('keep_both')}>{t('manager.keepBoth')}</Button>
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('manager.keepBoth')}
        footer={(
          <>
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>{t('common.cancel')}</Button>
            <Button variant="warning" onClick={confirmKeepBoth}>{t('common.confirm')}</Button>
          </>
        )}
      >
        <Alert tone="warning">
          {bn
            ? 'সদস্য দুইবার জমা দিয়েছেন। দুটোই রাখলে দ্বিতীয় জমাটি অতিরিক্ত পরিশোধ হিসেবে যোগ হবে — বাকি ঋণ কমে যাবে। নিশ্চিত?'
            : 'The member paid twice. Keeping both adds the second payment as an extra repayment — the remaining loan drops. Confirm?'}
        </Alert>
      </Modal>
    </Card>
  );
}

export function ConflictsScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const conflicts = useConflicts();
  const reference = useReference();

  const open = conflicts.filter((c) => c.status === 'open');
  const resolved = conflicts.filter((c) => c.status === 'resolved');

  const decisionLabel = (d) => ({
    keep_committed: t('manager.keepCommitted'),
    accept_incoming: t('manager.acceptIncoming'),
    keep_both: t('manager.keepBoth'),
  }[d] || d);
  const borrowerName = (id) => {
    const b = reference.borrowerById[id];
    return b ? (bn ? b.nameBn : b.nameEn) : id;
  };

  return (
    <div>
      <PageHeader title={t('manager.conflictsTitle')} tag={<SampleTag />} />

      {conflicts.length === 0 ? (
        <EmptyState
          title={bn ? 'কোনো দ্বন্দ্ব নেই' : 'No conflicts'}
          body={bn
            ? 'দুই কর্মকর্তা একই সপ্তাহে একই সদস্যের জমা দিলে দ্বন্দ্ব তৈরি হয় — সিঙ্কের পর এখানে দেখা যাবে।'
            : 'A conflict appears when two officers record the same member’s week — it shows here after sync.'}
        />
      ) : null}

      <div className="space-y-3">
        {open.map((c) => <ConflictCard key={c.id} conflict={c} />)}
      </div>

      {resolved.length ? (
        <div className="mt-5">
          <h2 className="h6 mb-2">{bn ? 'সমাধান হয়েছে' : 'Resolved'}</h2>
          <div className="space-y-3">
            {resolved.map((c) => (
              <Card key={c.id} className="p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="sm font-medium text-ink">
                      {borrowerName(c.borrowerId)} · {t('common.week')} {formatNumber(c.week, lang)}
                    </p>
                    <p className="xs mt-1 text-muted">
                      <Badge tone="success">{decisionLabel(c.decision)}</Badge>
                      {c.note ? ` — ${c.note}` : ''}
                      {c.resolvedAt ? ` · ${formatDateTime(c.resolvedAt, lang)}` : ''}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" disabled>{t('manager.resolvedAlready')}</Button>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
