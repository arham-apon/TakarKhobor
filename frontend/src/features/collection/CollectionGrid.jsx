import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import { Button } from '@/components/Button';
import { Badge, Chip } from '@/components/Badge';
import { PageHeader, Avatar, StatusChip, EmptyState } from '@/components/Display';
import { SampleTag } from '@/components/Labels';
import { SyncLight } from '@/components/SyncLight';
import { SearchInput } from '@/components/Chrome';
import {
  useRepo, useDemoNow, useCentres, useBorrowers, useQueue, useCentreSummary,
  useAccount, usePlan, useApprovedPlan, useLang,
} from '@/data/hooks';
import { useStore } from '@/store';
import { dueForWeek } from '@/domain/schedule';
import { weekStatusLabelBn } from '@/domain/ledger';
import { dateISO, formatMoney, formatNumber, formatTime, toBnDigits, toAsciiDigits, BN_DAYS } from '@/lib/bn';
import { KeypadSheet, SavingsSheet } from '@/features/collection/KeypadSheet';
import { BorrowerEntriesSheet } from '@/features/collection/BorrowerEntriesSheet';
import { VoiceEntry } from '@/features/voice/VoiceEntry';

const stop = (e) => e.stopPropagation();

/**
 * One borrower tile (plan 5.1). Pointer gestures: tap = full instalment,
 * long-press 500ms = keypad, swipe left > 60px = missed. Visible buttons give
 * mouse/keyboard users the same actions. Timing starts at first touch.
 */
function BorrowerTile({ borrower, today, queue, planIds, onFull, onMissed, onKeypad, onEntries }) {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const acc = useAccount(borrower.id, 'phone');
  const cw = repo.currentWeek(borrower.id);
  const weekRow = acc ? acc.weeks[cw - 1] : null;
  const due = weekRow ? weekRow.due : 0;
  const arrears = acc ? acc.arrears : 0;
  const items = queue.filter((q) => q.event.borrowerId === borrower.id);
  const todays = items.filter((q) => q.state !== 'discarded' && dateISO(q.event.recordedAt) === today);
  const latest = items.length ? items[items.length - 1] : null;
  const recorded = todays.length > 0 || ['paid', 'partial', 'missed'].includes(weekRow?.status);

  const gesture = useRef({ active: false, x: 0, y: 0, t: 0, moved: false, consumed: false });
  const timer = useRef(null);
  const [dx, setDx] = useState(0);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    gesture.current = { active: true, x: e.clientX, y: e.clientY, t: performance.now(), moved: false, consumed: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (gesture.current.active && !gesture.current.moved) {
        gesture.current.consumed = true;
        onKeypad(borrower, gesture.current.t);
      }
    }, 500);
  };

  const move = (e) => {
    const g = gesture.current;
    if (!g.active) return;
    const ddx = e.clientX - g.x;
    const ddy = e.clientY - g.y;
    if (Math.abs(ddx) > 10 || Math.abs(ddy) > 10) {
      g.moved = true;
      if (timer.current) clearTimeout(timer.current);
    }
    if (ddx < 0 && Math.abs(ddy) < 60) setDx(Math.max(-140, ddx));
  };

  const up = (e) => {
    const g = gesture.current;
    if (!g.active) return;
    g.active = false;
    if (timer.current) clearTimeout(timer.current);
    const ddx = e.clientX - g.x;
    const ddy = e.clientY - g.y;
    setDx(0);
    if (g.consumed) return;
    if (ddx < -60 && Math.abs(ddy) < 60) {
      onMissed(borrower, 'swipe');
      return;
    }
    if (!g.moved) {
      if (recorded) onEntries(borrower);
      else onFull(borrower, g.t);
    }
  };

  const cancel = () => {
    gesture.current.active = false;
    gesture.current.consumed = true;
    if (timer.current) clearTimeout(timer.current);
    setDx(0);
  };

  return (
    <div
      className="card relative select-none overflow-hidden p-3"
      style={{ touchAction: 'pan-y' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      aria-label={`${borrower.nameBn}, ${t('common.due')} ${formatMoney(due, lang)}`}
    >
      {dx < -60 ? (
        <span className="xs absolute inset-y-0 right-0 flex items-center px-3 font-medium text-danger-strong">
          {t('officer.swipeMissed')}
        </span>
      ) : null}
      <div className="relative bg-card" style={{ transform: `translateX(${dx}px)` }}>
        <div className="flex items-start gap-3">
          <Avatar name={borrower.nameBn} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="sm truncate font-medium text-ink">{borrower.nameBn}</p>
              <span className="xs shrink-0 text-muted">#{toBnDigits(borrower.memberNo)}</span>
            </div>
            <p className="xs truncate text-muted">{t('common.guardian')}: {borrower.guardianBn}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="sm font-medium text-ink">{formatMoney(due, lang)}</span>
              {arrears > 0 ? <Badge tone="warning">{t('common.arrears')} {formatMoney(arrears, lang)}</Badge> : null}
              {weekRow ? <StatusChip status={weekRow.status} label={weekStatusLabelBn(weekRow.status)} /> : null}
              {planIds.has(borrower.id) ? <Badge tone="brand"><MapPin size={11} /> প্ল্যান</Badge> : null}
            </div>
            <div className="mt-1">
              {latest ? <SyncLight state={latest.state} /> : <span className="xs text-muted">—</span>}
            </div>
          </div>
        </div>
        <div className="mt-2 flex gap-2">
          {recorded ? (
            <Button size="sm" variant="secondary" block onPointerDown={stop} onKeyDown={stop} onClick={() => onEntries(borrower)}>
              এন্ট্রি দেখুন
            </Button>
          ) : (
            <>
              <Button size="sm" variant="secondary" block onPointerDown={stop} onKeyDown={stop} onClick={() => onKeypad(borrower, performance.now())}>
                {t('officer.partial')}
              </Button>
              <Button size="sm" variant="outline" block onPointerDown={stop} onKeyDown={stop} onClick={() => onMissed(borrower, 'button')}>
                {t('officer.swipeMissed')}
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** Collection grid (/officer/centre/:centreId) — plan 5.1 steps 2–8. */
export function CollectionGrid() {
  const { centreId } = useParams();
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const navigate = useNavigate();
  const now = useDemoNow();
  const today = dateISO(new Date(now).toISOString());
  const centres = useCentres();
  const centre = centres.find((c) => c.id === centreId);
  const borrowers = useBorrowers(centreId);
  const queue = useQueue('rina');
  const summary = useCentreSummary(centreId, 'phone');
  const plan = usePlan();
  const approved = useApprovedPlan();
  const pushToast = useStore((s) => s.pushToast);
  const dismissToast = useStore((s) => s.dismissToast);

  const [search, setSearch] = useState('');
  const [onlyRemaining, setOnlyRemaining] = useState(false);
  const [keypadFor, setKeypadFor] = useState(null);
  const [entriesFor, setEntriesFor] = useState(null);
  const [savingsFor, setSavingsFor] = useState(null);

  const planIds = new Set([...(approved?.items || []), ...(plan?.items || [])].map((it) => it.borrowerId));

  const isRecorded = (b) => {
    const acc = repo.account(b.id, 'phone');
    const row = acc.weeks[repo.currentWeek(b.id) - 1];
    return queue.some((q) => q.event.borrowerId === b.id && q.state !== 'discarded' && dateISO(q.event.recordedAt) === today)
      || ['paid', 'partial', 'missed'].includes(row?.status);
  };

  const q = search.trim();
  const qa = toAsciiDigits(q).toLowerCase();
  const matches = (b) => !q
    || b.nameBn.includes(q)
    || b.nameEn.toLowerCase().includes(qa)
    || String(b.memberNo).includes(qa)
    || toBnDigits(b.memberNo).includes(q);

  const filtered = borrowers
    .filter((b) => matches(b) && (!onlyRemaining || !isRecorded(b)))
    .sort((a, b) => a.memberNo - b.memberNo);

  const dismissToastByText = (textBn) => {
    const me = useStore.getState().ui.toasts.find((x) => x.textBn === textBn);
    if (me) dismissToast(me.id);
  };

  const successToast = (b, amount, labelBn) => {
    const textBn = `${b.nameBn} — ${labelBn} ${formatMoney(amount, lang)} জমা হয়েছে`;
    pushToast({
      kind: 'success',
      textBn,
      ms: 5000,
      action: {
        label: t('officer.addSavings'),
        onClick: () => { dismissToastByText(textBn); setSavingsFor(b.id); },
      },
    });
  };

  const handleFull = (b, startedAt) => {
    const timingMs = Math.round(performance.now() - startedAt);
    const due = dueForWeek(repo.schedule(b.id), repo.currentWeek(b.id), repo.pausedWeeks(b.id));
    const acc = repo.account(b.id, 'phone');
    const res = repo.recordEntry({ borrowerId: b.id, amount: due, source: 'tap', timingMs });
    if (res.error) {
      pushToast({ kind: 'danger', textBn: res.error });
      return;
    }
    successToast(b, due, res.classification.labelBn);
    if (acc.arrears > 0) {
      const item = res.items[0];
      const textBn = `${b.nameBn}: বকেয়া ${formatMoney(acc.arrears, lang)}। ${t('officer.includeArrears')}`;
      pushToast({
        kind: 'info',
        textBn,
        ms: 5000,
        action: {
          label: 'বকেয়াসহ নিন',
          onClick: () => {
            dismissToastByText(textBn);
            const ok = repo.undo(item.id);
            if (!ok) {
              pushToast({ kind: 'warning', textBn: 'এন্ট্রি পাঠানো শুরু হয়ে গেছে — বকেয়াসহ নতুন এন্ট্রি করা যায়নি' });
              return;
            }
            const r2 = repo.recordEntry({
              borrowerId: b.id,
              amount: due + acc.arrears,
              source: 'tap',
              timingMs: Math.round(performance.now() - startedAt),
            });
            if (r2.error) pushToast({ kind: 'danger', textBn: r2.error });
            else successToast(b, due + acc.arrears, r2.classification.labelBn);
          },
        },
      });
    }
  };

  const handleMissed = (b, source) => {
    const res = repo.recordMissed(b.id, source);
    if (res.error) {
      pushToast({ kind: 'danger', textBn: res.error });
      return;
    }
    const item = res.items[0];
    const textBn = `${b.nameBn} — দেয়নি চিহ্নিত`;
    pushToast({
      kind: 'info',
      textBn,
      ms: 3000,
      action: {
        label: t('common.undo'),
        onClick: () => { dismissToastByText(textBn); repo.undo(item.id); },
      },
    });
  };

  const handleKeypadConfirm = (b, startedAt, amount, savings) => {
    const res = repo.recordEntry({
      borrowerId: b.id,
      amount,
      savings,
      source: 'keypad',
      timingMs: Math.round(performance.now() - startedAt),
    });
    if (!res.error) {
      successToast(b, amount, res.classification.labelBn);
      setKeypadFor(null);
    }
    return res;
  };

  if (!centre) {
    return (
      <EmptyState
        title={t('common.notFound')}
        body="কেন্দ্রটি পাওয়া যায়নি।"
        action={<Button onClick={() => navigate('/officer')}>{t('nav.today')}</Button>}
      />
    );
  }

  const meetingISO = `${today}T${centre.meetingTime}:00+06:00`;
  const counters = [
    ['paid', summary.paid],
    ['partial', summary.partial],
    ['missed', summary.missed],
    ['remaining', summary.remaining],
  ];

  const keypadBorrower = keypadFor ? repo.borrower(keypadFor.id) : null;
  const keypadDue = keypadBorrower
    ? dueForWeek(repo.schedule(keypadBorrower.id), repo.currentWeek(keypadBorrower.id), repo.pausedWeeks(keypadBorrower.id))
    : 0;
  const keypadArrears = keypadBorrower ? repo.account(keypadBorrower.id, 'phone').arrears : 0;
  const keypadWeekly = keypadBorrower ? repo.schedule(keypadBorrower.id).weeklyInstalment : 0;

  return (
    <div>
      <PageHeader
        title={centre.nameBn}
        sub={`${BN_DAYS[centre.weekday]} · ${formatTime(meetingISO, lang)}`}
        tag={<SampleTag />}
        actions={<Button size="sm" variant="outline" onClick={() => navigate('/officer')}>{t('nav.today')}</Button>}
      />

      <div className="mb-4 grid grid-cols-4 gap-2">
        {counters.map(([key, value]) => (
          <div key={key} className="card p-2 text-center">
            <p className="h6">{formatNumber(value, lang)}</p>
            <p className="xs text-muted">{t(`common.${key}`)}</p>
          </div>
        ))}
      </div>

      <VoiceEntry centreId={centre.id} />

      <div className="my-4 flex flex-wrap items-center gap-2">
        <div className="min-w-52 flex-1">
          <SearchInput value={search} onChange={setSearch} />
        </div>
        <Chip active={onlyRemaining} onClick={() => setOnlyRemaining((v) => !v)}>
          {t('common.remaining')}
        </Chip>
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="কাউকে পাওয়া যায়নি" body="খোঁজার শব্দ বদলে দেখুন, অথবা ফিল্টার বন্ধ করুন।" />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((b) => (
            <BorrowerTile
              key={b.id}
              borrower={b}
              today={today}
              queue={queue}
              planIds={planIds}
              onFull={handleFull}
              onMissed={handleMissed}
              onKeypad={(bor, startedAt) => setKeypadFor({ id: bor.id, startedAt })}
              onEntries={(bor) => setEntriesFor(bor.id)}
            />
          ))}
        </div>
      )}

      {keypadFor && keypadBorrower ? (
        <KeypadSheet
          open
          onClose={() => setKeypadFor(null)}
          borrower={keypadBorrower}
          due={keypadDue}
          arrears={keypadArrears}
          weekly={keypadWeekly}
          onConfirm={(amount, savings) => handleKeypadConfirm(keypadBorrower, keypadFor.startedAt, amount, savings)}
        />
      ) : null}
      {entriesFor ? (
        <BorrowerEntriesSheet open onClose={() => setEntriesFor(null)} borrower={repo.borrower(entriesFor)} />
      ) : null}
      {savingsFor ? (
        <SavingsSheet open onClose={() => setSavingsFor(null)} borrower={repo.borrower(savingsFor)} />
      ) : null}
    </div>
  );
}