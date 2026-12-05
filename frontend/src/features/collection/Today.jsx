import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { PageHeader, ProgressBar } from '@/components/Display';
import { SampleTag } from '@/components/Labels';
import { NetworkChip } from '@/components/NetworkChip';
import {
  useDemoNow, useCentres, useCentreSummary, usePlan, useUnsyncedCount, useLang,
} from '@/data/hooks';
import { useStore } from '@/store';
import { dateISO, weekdayOfISO, formatDate, formatTime, formatNumber } from '@/lib/bn';

function CentreCard({ centre, today, lang }) {
  const { t } = useTranslation();
  const summary = useCentreSummary(centre.id, 'phone');
  const meetingISO = `${today}T${centre.meetingTime}:00+06:00`;
  return (
    <Link to={`/officer/centre/${centre.id}`} className="card block p-4 hover:bg-brand-softer">
      <div className="flex items-center justify-between gap-2">
        <p className="h6">{centre.nameBn}</p>
        <Badge tone="brand">{formatTime(meetingISO, lang)}</Badge>
      </div>
      <p className="sm mt-1 text-muted">
        {t('officer.collectedOf', {
          total: formatNumber(summary.total, lang),
          done: formatNumber(summary.done, lang),
        })}
      </p>
      <ProgressBar className="mt-3" value={summary.done} max={summary.total} tone="brand" />
    </Link>
  );
}

/** Officer home (/officer): greeting, demo-clock date, today's centres, plan and cash cards (plan 5.1 step 1). */
export function Today() {
  const { t } = useTranslation();
  const lang = useLang();
  const navigate = useNavigate();
  const now = useDemoNow();
  const nowIso = new Date(now).toISOString();
  const today = dateISO(nowIso);
  const weekday = weekdayOfISO(today);
  const centres = useCentres();
  const todaysCentres = centres.filter((c) => c.weekday === weekday);
  const plan = usePlan();
  const unsynced = useUnsyncedCount();
  const pushToast = useStore((s) => s.pushToast);

  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Dhaka', hour: '2-digit', hour12: false,
  }).format(new Date(nowIso))) % 24;
  const cashReady = hour >= 18;

  return (
    <div>
      <PageHeader
        title={t('officer.greeting')}
        sub={formatDate(nowIso, lang)}
        tag={<SampleTag />}
        actions={(
          <div className="flex items-center gap-2">
            <NetworkChip onClick={() => pushToast({ kind: 'info', textBn: 'নেটওয়ার্ক অবস্থা ডিরেক্টর প্যানেল থেকে বদলানো যায়; অফলাইনে কাজ ফোনে সংরক্ষিত থাকে।' })} />
            <Badge tone="brand">{t('common.unsynced')} {formatNumber(unsynced, lang)}</Badge>
          </div>
        )}
      />

      <section className="mb-5">
        <h2 className="h5 mb-2">{t('officer.todayCentres')}</h2>
        {todaysCentres.length === 0 ? (
          <Card className="p-4"><p className="sm text-muted">আজ কোনো কেন্দ্রের সভা নেই।</p></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {todaysCentres.map((c) => <CentreCard key={c.id} centre={c} today={today} lang={lang} />)}
          </div>
        )}
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <h2 className="h6">{t('officer.visitPlanCard')}</h2>
          {plan ? (
            <>
              <p className="sm mt-1 text-body">{plan.summaryBn}</p>
              <div className="mt-2">
                {plan.status === 'approved' ? (
                  <Badge tone="success">{t('common.approved')}, {formatTime(plan.approvedAt, lang)}</Badge>
                ) : (
                  <Badge tone="neutral">খসড়া — আপনার অনুমোদনের অপেক্ষায়</Badge>
                )}
              </div>
              <Button size="sm" variant="secondary" className="mt-3" onClick={() => navigate('/officer/plan')}>
                পরিকল্পনা দেখুন
              </Button>
            </>
          ) : (
            <>
              <p className="sm mt-1 text-muted">AI সহায়ক আজকের সফরের পরিকল্পনা তৈরি করবে — আপনি অনুমোদন করলে তবেই ব্যবহার হবে।</p>
              <Button size="sm" className="mt-3" onClick={() => navigate('/officer/plan')}>
                {t('officer.makePlan')}
              </Button>
            </>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="h6">{t('officer.cashCard')}</h2>
          <p className="sm mt-1 text-muted">দিনের নগদ টাকা মিলিয়ে দেখুন — অফলাইনেও কাজ করে।</p>
          {cashReady ? (
            <Badge tone="success" className="mt-2">সন্ধ্যা ৬টা — এখন খোলা</Badge>
          ) : (
            <p className="xs mt-2 text-warning-strong">{t('officer.cashNote')}</p>
          )}
          <div className="mt-3">
            <Button size="sm" variant="secondary" onClick={() => navigate('/officer/cash')}>
              {t('officer.cashCard')}
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}