import { useTranslation } from 'react-i18next';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { PageHeader, EmptyState } from '@/components/Display';
import { SampleTag } from '@/components/Labels';
import { NetworkChip } from '@/components/NetworkChip';
import { SyncLight } from '@/components/SyncLight';
import {
  useRepo, useQueue, usePhone, useVoiceQueue, useCashQueue, useUnsyncedCount,
  useEffectiveNetwork, useDemoNow, useLang,
} from '@/data/hooks';
import { useStore } from '@/store';
import { dateISO, formatMoney, formatTime, formatNumber } from '@/lib/bn';
import { entryTypeLabelBn } from '@/features/collection/BorrowerEntriesSheet';

const GROUP_ORDER = ['conflict', 'syncing', 'saved', 'synced', 'discarded'];

/** Sync screen (/officer/sync) — plan 5.3. Conflicts first; every light is labelled. */
export function SyncScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const queue = useQueue('rina');
  const phone = usePhone('rina');
  const voiceQueue = useVoiceQueue();
  const cashQueue = useCashQueue();
  const unsynced = useUnsyncedCount();
  const net = useEffectiveNetwork();
  const now = useDemoNow();
  const today = dateISO(new Date(now).toISOString());
  const pushToast = useStore((s) => s.pushToast);

  const offline = net.effective === 'offline';
  const todays = queue.filter((q) => dateISO(q.event.recordedAt) === today);
  const groups = GROUP_ORDER
    .map((state) => ({ state, items: todays.filter((q) => q.state === state) }))
    .filter((g) => g.items.length > 0);
  const waitingVoice = voiceQueue.filter((v) => v.state === 'pending_transcription' || v.state === 'needs_confirmation');
  const pendingCash = cashQueue.filter((c) => c.state === 'saved');

  const explainConflict = () => pushToast({ kind: 'warning', textBn: t('officer.conflictExplain') });

  return (
    <div>
      <PageHeader
        title={t('nav.sync')}
        sub={`${t('officer.lastSync')}: ${formatTime(phone.lastSyncAt, lang)}`}
        tag={<SampleTag />}
        actions={(
          <div className="flex items-center gap-2">
            <NetworkChip onClick={() => pushToast({ kind: 'info', textBn: 'নেটওয়ার্ক অবস্থা ডিরেক্টর প্যানেল থেকে বদলানো যায়; অফলাইনে কাজ ফোনে সংরক্ষিত থাকে।' })} />
            <Badge tone="brand">{t('common.unsynced')} {formatNumber(unsynced, lang)}</Badge>
          </div>
        )}
      />

      <div className="mb-4">
        <Button block size="lg" disabled={offline} onClick={() => repo.syncNow()}>
          {t('common.syncNow')}
        </Button>
        {offline ? <Alert tone="info" className="mt-2">{t('officer.syncOfflineReason')}</Alert> : null}
      </div>

      {groups.length === 0 ? (
        <EmptyState title="আজ কোনো এন্ট্রি নেই" body="সংগ্রহ গ্রিড থেকে এন্ট্রি করলে এখানে দেখা যাবে।" />
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <section key={g.state}>
              <div className="mb-2 flex items-center gap-2">
                <SyncLight state={g.state} />
                <span className="xs text-muted">({formatNumber(g.items.length, lang)})</span>
              </div>
              <ul className="space-y-2">
                {g.items.map((q) => {
                  const b = repo.borrower(q.event.borrowerId);
                  const isConflict = q.state === 'conflict';
                  return (
                    <li key={q.id}>
                      <div
                        className={`card flex items-center justify-between gap-3 p-3 ${isConflict ? 'cursor-pointer hover:bg-brand-softer' : ''}`}
                        onClick={isConflict ? explainConflict : undefined}
                        role={isConflict ? 'button' : undefined}
                        tabIndex={isConflict ? 0 : undefined}
                        onKeyDown={isConflict ? (e) => { if (e.key === 'Enter') explainConflict(); } : undefined}
                      >
                        <div className="min-w-0">
                          <p className="sm truncate font-medium text-ink">{b ? b.nameBn : q.event.borrowerId}</p>
                          <p className="xs text-muted">
                            {entryTypeLabelBn(q.event.type)}
                            {' · '}
                            {q.event.type === 'missed_marker' ? '—' : formatMoney(q.event.amount, lang)}
                            {' · '}
                            {formatTime(q.event.recordedAt, lang)}
                          </p>
                        </div>
                        <SyncLight state={q.state} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Card className="mt-4 p-4">
        <h2 className="h6">{t('officer.pendingTranscription')}</h2>
        {waitingVoice.length === 0 ? (
          <p className="xs mt-1 text-muted">কোনো ভয়েস ক্লিপ অপেক্ষায় নেই।</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {waitingVoice.map((v) => (
              <li key={v.id} className="card flex items-center justify-between gap-3 p-3">
                <p className="sm min-w-0 truncate text-ink">“{v.transcript}”</p>
                {v.state === 'pending_transcription' ? (
                  <Badge tone="neutral">{t('officer.pendingTranscription')}</Badge>
                ) : (
                  <Badge tone="brand">নিশ্চিত করার অপেক্ষায়</Badge>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="mt-4 p-4">
        <h2 className="h6">ক্যাশ রেকর্ড</h2>
        {pendingCash.length === 0 ? (
          <p className="xs mt-1 text-muted">কোনো ক্যাশ রেকর্ড পাঠানোর অপেক্ষায় নেই।</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {pendingCash.map((c) => (
              <li key={c.id} className="card flex items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="sm font-medium text-ink">{formatMoney(c.counted, lang)}</p>
                  <p className="xs text-muted">
                    প্রত্যাশিত {formatMoney(c.expectedPhone, lang)} · {formatTime(c.createdAt, lang)}
                  </p>
                </div>
                <SyncLight state={c.state} />
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}