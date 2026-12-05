import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/Overlays';
import { Button } from '@/components/Button';
import { SyncLight } from '@/components/SyncLight';
import { EmptyState } from '@/components/Display';
import { useRepo, useQueue, useDemoNow, useLang } from '@/data/hooks';
import { formatMoney, formatTime, dateISO } from '@/lib/bn';

const TYPE_LABEL_BN = {
  instalment_payment: 'কিস্তি',
  short_payment: 'আংশিক',
  missed_marker: 'দেয়নি',
  advance_payment: 'অগ্রিম',
  savings_deposit: 'সঞ্চয়',
  correction_offset: 'সংশোধন',
};

export function entryTypeLabelBn(type) {
  return TYPE_LABEL_BN[type] || type;
}

/**
 * Today's queue items for one borrower (plan 5.1 step 4). "বাতিল" (undo) is
 * offered only while the item is still `saved` on the phone — once it leaves
 * the phone, corrections belong to the manager.
 */
export function BorrowerEntriesSheet({ open, onClose, borrower }) {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const queue = useQueue('rina');
  const now = useDemoNow();
  const today = dateISO(new Date(now).toISOString());
  const items = borrower
    ? queue.filter((q) => q.event.borrowerId === borrower.id && dateISO(q.event.recordedAt) === today)
    : [];

  return (
    <Sheet open={open} onClose={onClose} title={borrower ? `${borrower.nameBn} — আজকের এন্ট্রি` : 'আজকের এন্ট্রি'}>
      {items.length === 0 ? (
        <EmptyState
          title="আজকের এন্ট্রি নেই"
          body="এই সদস্যের জন্য আজ ফোনে কোনো এন্ট্রি সংরক্ষিত নেই।"
        />
      ) : (
        <ul className="space-y-3">
          {items.map((q) => (
            <li key={q.id} className="card flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="sm font-medium text-ink">
                  {entryTypeLabelBn(q.event.type)}
                  {' · '}
                  {q.event.type === 'missed_marker' ? '—' : formatMoney(q.event.amount, lang)}
                </p>
                <p className="xs mt-0.5 text-muted">{formatTime(q.event.recordedAt, lang)}</p>
                <SyncLight state={q.state} className="mt-1" />
              </div>
              {q.state === 'saved' ? (
                <Button size="sm" variant="outline" onClick={() => repo.undo(q.id)}>
                  {t('common.undo')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <p className="xs mt-3 text-muted">বাতিল শুধু ফোনে সংরক্ষিত অবস্থায় সম্ভব; পাঠানো হয়ে গেলে ম্যানেজার সংশোধন করবেন।</p>
    </Sheet>
  );
}