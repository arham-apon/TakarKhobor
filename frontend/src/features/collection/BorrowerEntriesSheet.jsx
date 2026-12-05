import { useTranslation } from 'react-i18next';
import { Sheet } from '@/components/Overlays';
import { Button } from '@/components/Button';
import { SyncLight } from '@/components/SyncLight';
import { EmptyState } from '@/components/Display';
import { useRepo, useQueue, useDemoNow, useLang } from '@/data/hooks';
import { formatMoney, formatTime, dateISO } from '@/lib/bn';

/**
 * Today's queue items for one borrower (plan 5.1 step 4). Undo is offered
 * only while the item is still `saved` on the phone — once it leaves the
 * phone, corrections belong to the manager. Entry-type labels come from
 * t('officer.type_<event type>').
 */
export function BorrowerEntriesSheet({ open, onClose, borrower }) {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const repo = useRepo();
  const queue = useQueue('rina');
  const now = useDemoNow();
  const today = dateISO(new Date(now).toISOString());
  const items = borrower
    ? queue.filter((q) => q.event.borrowerId === borrower.id && dateISO(q.event.recordedAt) === today)
    : [];

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={borrower
        ? t('officer.todaysEntriesTitle', { name: bn ? borrower.nameBn : borrower.nameEn })
        : t('officer.todaysEntries')}
    >
      {items.length === 0 ? (
        <EmptyState
          title={t('officer.noEntriesToday')}
          body={t('officer.noEntriesTodayBody')}
        />
      ) : (
        <ul className="space-y-3">
          {items.map((q) => (
            <li key={q.id} className="card flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="sm font-medium text-ink">
                  {t(`officer.type_${q.event.type}`, { defaultValue: q.event.type })}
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
      <p className="xs mt-3 text-muted">{t('officer.undoHint')}</p>
    </Sheet>
  );
}