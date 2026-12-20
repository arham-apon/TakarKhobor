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
import { dateISO, weekdayOfISO, formatDate, formatTime, formatNumber, BN_DAYS, EN_DAYS } from '@/lib/bn';
import { useRepo } from '@/data/hooks';

function CentreCard({ centre, today, lang, otherDay = false }) {
  const { t } = useTranslation();
  const bn = lang === 'bn';
  const summary = useCentreSummary(centre.id, 'phone');
  const meetingISO = `${today}T${centre.meetingTime}:00+06:00`;
  return (
    <Link to={`/officer/centre/${centre.id}`} className="card block p-4 hover:bg-brand-softer">
      <div className="flex items-center justify-between gap-2">
        <p className="h6">{bn ? centre.nameBn : centre.nameEn}</p>
        {otherDay ? (
          <Badge tone="neutral">{t('live.nextMeeting', { day: (lang === 'bn' ? BN_DAYS : EN_DAYS)[centre.weekday], time: formatTime(meetingISO, lang) })}</Badge>
        ) : (
          <Badge tone="brand">{formatTime(meetingISO, lang)}</Badge>
        )}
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
  const repo = useRepo();
  const me = repo.live ? repo.me() : null;
  const myCentres = me ? centres.filter((c) => c.officerId === me) : centres;
  const todaysCentres = myCentres.filter((c) => c.weekday === weekday);
  const otherCentres = repo.live ? myCentres.filter((c) => c.weekday !== weekday) : [];
  const meUser = me ? repo.officer(me) : null;
  const firstName = meUser ? (lang === 'bn' ? meUser.nameBn : meUser.nameEn)?.split(' ')[0] : null;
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
        title={firstName ? `${t('officer.greeting').split(',')[0]}, ${firstName}` : t('officer.greeting')}
        sub={formatDate(nowIso, lang)}
        tag={<SampleTag />}
        actions={(
          <div className="flex items-center gap-2">
            <NetworkChip onClick={() => pushToast({ kind: 'info', textBn: t('officer.networkToast') })} />
            <Badge tone="brand">{t('common.unsynced')} {formatNumber(unsynced, lang)}</Badge>
          </div>
        )}
      />

      <section className="mb-5">
        <h2 className="h5 mb-2">{t('officer.todayCentres')}</h2>
        {todaysCentres.length === 0 ? (
          <Card className="p-4"><p className="sm text-muted">{t('officer.noMeetingToday')}</p></Card>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {todaysCentres.map((c) => <CentreCard key={c.id} centre={c} today={today} lang={lang} />)}
          </div>
        )}
      </section>

      {otherCentres.length ? (
        <section className="mb-5">
          <h2 className="h5">{t('live.otherCentres')}</h2>
          <p className="xs mb-2 text-muted">{t('live.otherCentresSub')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {otherCentres.map((c) => <CentreCard key={c.id} centre={c} today={today} lang={lang} otherDay />)}
          </div>
        </section>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="p-4">
          <h2 className="h6">{t('officer.visitPlanCard')}</h2>
          {plan ? (
            <>
              <p className="sm mt-1 text-body">{t(`officer.planSummary${plan.variant}`, { defaultValue: plan.summaryBn })}</p>
              <div className="mt-2">
                {plan.status === 'approved' ? (
                  <Badge tone="success">{t('common.approved')}, {formatTime(plan.approvedAt, lang)}</Badge>
                ) : (
                  <Badge tone="neutral">{t('officer.draftAwaitingApproval')}</Badge>
                )}
              </div>
              <Button size="sm" variant="secondary" className="mt-3" onClick={() => navigate('/officer/plan')}>
                {t('officer.viewPlan')}
              </Button>
            </>
          ) : (
            <>
              <p className="sm mt-1 text-muted">{t('officer.planIntro')}</p>
              <Button size="sm" className="mt-3" onClick={() => navigate('/officer/plan')}>
                {t('officer.makePlan')}
              </Button>
            </>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="h6">{t('officer.cashCard')}</h2>
          <p className="sm mt-1 text-muted">{t('officer.cashIntro')}</p>
          {cashReady ? (
            <Badge tone="success" className="mt-2">{t('officer.cashOpenNow')}</Badge>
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