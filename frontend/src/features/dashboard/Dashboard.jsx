import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line,
} from 'recharts';
import { Card } from '@/components/Card';
import { Badge } from '@/components/Badge';
import { SampleTag } from '@/components/Labels';
import { PageHeader, StatCard, ProgressBar } from '@/components/Display';
import {
  useKpis, useWeeklySeries, useCashGaps, useBrief, useReference, useDemoNow, useLang, useRepo,
} from '@/data/hooks';
import {
  formatMoney, formatNumber, formatPercent, formatDate, formatTime, formatDateTime,
  formatShortDate, dateISO, addDaysISO, toAsciiDigits,
} from '@/lib/bn';

const TEAL = '#024F46';
const AMBER = '#E3A968';
const WARNING = '#F97316';
const HAIRLINE = '#e9e6e6';
const MUTED = '#82817a';

// Cash-gap explanations are fixed repo strings (data); map them to chrome keys.
const GAP_REASON_KEYS = {
  'দ্বন্দ্বের কারণে': 'manager.gapReasonConflict',
  'শাপলার জমা গৃহীত': 'manager.gapReasonAccepted',
  'যাচাই প্রয়োজন': 'manager.gapReasonVerify',
};

/** Live (current) week gets a larger amber dot; history stays teal (plan 7.1). */
function liveDot(props) {
  const { cx, cy, payload, index } = props;
  if (cx == null || cy == null) return null;
  const live = Boolean(payload && payload.live);
  return (
    <circle
      key={`dot-${index}`}
      cx={cx}
      cy={cy}
      r={live ? 5 : 2.5}
      fill={live ? AMBER : TEAL}
      stroke="#ffffff"
      strokeWidth={live ? 2 : 1}
    />
  );
}

export function Dashboard() {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const k = useKpis();
  const series = useWeeklySeries();
  const gaps = useCashGaps();
  const brief = useBrief();
  const reference = useReference();
  const nowMs = useDemoNow();
  const nowIso = new Date(nowMs).toISOString();
  const today = dateISO(nowIso);

  const centreName = (id) => {
    const c = reference.centreById[id];
    return c ? (bn ? c.nameBn : c.nameEn) : id;
  };
  const officerName = (id) => {
    const u = reference.userById[id];
    return u ? (bn ? u.nameBn : u.nameEn) : id;
  };

  const barData = k.byCentre.map((c) => ({
    name: bn ? c.numberBn : toAsciiDigits(c.numberBn),
    fullName: centreName(c.centreId),
    arrears: c.arrears,
    disaster: c.disaster,
  }));
  const lineData = series.map((s) => ({
    label: formatShortDate(addDaysISO(today, -s.offset * 7), lang),
    pct: s.pct,
    live: s.live,
  }));
  const disasterNumbers = k.disasterCentres
    .map((id) => reference.centreById[id]?.numberBn)
    .filter(Boolean);

  const repo = useRepo();
  const replanBudget = repo.replanBudget();
  const llp = repo.llpPreview();

  return (
    <div>
      <PageHeader
        title={t('manager.greeting')}
        sub={`${formatDate(nowIso, lang)}, ${formatTime(nowIso, lang)}`}
        tag={<SampleTag />}
      />

      {/* Four headline numbers — each links to its screen (plan 7.1 step 2). */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label={t('manager.weekCollection')}
          value={formatPercent(k.weekPct, lang)}
          sub={`${formatMoney(k.weekCollected, lang)} / ${formatMoney(k.weekDue, lang)}`}
          to="/manager/reports"
          tone="teal"
        />
        <StatCard
          label={t('manager.cumulative')}
          value={formatPercent(k.cumulativePct, lang)}
          sub={`${formatMoney(k.paidToDate, lang)} / ${formatMoney(k.dueToDate, lang)}`}
          to="/manager/brief"
          tone="success"
        />
        <StatCard
          label={t('manager.arrearsKpi')}
          value={formatMoney(k.arrears, lang)}
          sub={`${formatNumber(k.arrearsCount, lang)} ${t('manager.peopleUnit')}`}
          to="/manager/risk"
          tone="warning"
        />
        <StatCard
          label={t('manager.supportNeeded')}
          value={formatNumber(k.support, lang)}
          sub={`${formatNumber(k.watch, lang)} ${t('manager.watchUnit')}`}
          to="/manager/disaster"
          tone="danger"
        />
      </div>

      {/* Open items + disaster mode indicators. */}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Link to="/manager/conflicts" className="card block p-4 hover:bg-brand-softer">
          <p className="xs text-muted">{t('manager.openItems')}</p>
          <p className="h3 mt-1 text-ink">{formatNumber(k.openItems, lang)}</p>
          <p className="xs mt-1 text-muted">
            {formatNumber(k.openConflicts, lang)} {t('manager.conflictsUnit')} ·{' '}
            {formatNumber(k.openFlags, lang)} {t('manager.flagsUnit')} ·{' '}
            {formatNumber(k.openCashGaps, lang)} {t('manager.cashGapsUnit')}
          </p>
        </Link>
        <Link to="/manager/disaster" className="card block p-4 hover:bg-brand-softer">
          <p className="xs text-muted">{t('manager.disasterMode')}</p>
          <div className="mt-2">
            {disasterNumbers.length ? (
              <Badge tone="warning">
                {t('manager.disasterOnBadge', { numbers: disasterNumbers.map((n) => (bn ? n : toAsciiDigits(n))).join(', ') })}
              </Badge>
            ) : (
              <Badge tone="neutral">{t('manager.disasterOffBadge')}</Badge>
            )}
          </div>
          <p className="xs mt-1 text-muted">
            {t('manager.floodFeedNote')}
          </p>
        </Link>
      </div>

      {/* Feature #21: weekly deferral budget + loan-class/provision (estimate). */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="h6">{t('replan.budgetCardTitle')}</h2>
            <span className="xs text-muted">{t('replan.activeReplans')}: {formatNumber(replanBudget.activeReplans, lang)}</span>
          </div>
          {replanBudget.weeks.map((w) => (
            <div key={w.off} className="mt-2">
              <div className="xs flex justify-between text-muted">
                <span>{t('replan.deferredThisWeek', { pct: formatNumber(w.pct.toFixed(1), lang) })}</span>
                <span className={w.over ? 'text-warning-strong' : 'text-success-strong'}>{w.over ? t('replan.budgetOver') : t('replan.budgetSafe')}</span>
              </div>
              <ProgressBar value={w.pct} max={Math.max(replanBudget.ceiling, w.pct)} tone={w.over ? 'warning' : 'teal'} />
            </div>
          ))}
        </Card>
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="h6">{t('replan.provisionCardTitle')}</h2>
            <span className="badge badge-warning">{t('replan.estimateLabel')}</span>
          </div>
          <p className="sm mt-2 text-body">
            {formatMoney(llp.current, lang)} → {formatMoney(llp.without, lang)} / {formatMoney(llp.withPlan, lang)}
          </p>
          <p className="xs mt-1 text-muted">{t('replan.totalUnchanged')} · {t('replan.arrearsStay')}</p>
        </Card>
      </div>

      {/* Charts: arrears by centre + weekly collection rate (theme colours). */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="h6">{t('manager.arrearsByCentre')}</h2>
            <span className="xs flex items-center gap-1 text-muted">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: WARNING }} />
              {t('manager.disasterCentreLegend')}
            </span>
          </div>
          <div className="mt-3" style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={HAIRLINE} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: MUTED }} axisLine={{ stroke: HAIRLINE }} tickLine={false} />
                <YAxis width={56} tick={{ fontSize: 11, fill: MUTED }} axisLine={false} tickLine={false} tickFormatter={(v) => formatNumber(v, lang)} />
                <Tooltip
                  formatter={(v) => formatMoney(v, lang)}
                  labelFormatter={(label, payload) => (payload && payload[0] ? payload[0].payload.fullName : label)}
                  cursor={{ fill: 'rgba(2,79,70,0.05)' }}
                />
                <Bar dataKey="arrears" radius={[6, 6, 0, 0]} maxBarSize={48}>
                  {barData.map((d) => (
                    <Cell key={d.name} fill={d.disaster ? WARNING : TEAL} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="h6">{t('manager.weeklyRate')}</h2>
            <span className="xs flex items-center gap-1 text-muted">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: AMBER }} />
              {t('manager.liveWeekLegend')}
            </span>
          </div>
          <div className="mt-3" style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={lineData} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={HAIRLINE} vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: MUTED }} axisLine={{ stroke: HAIRLINE }} tickLine={false} interval="preserveStartEnd" minTickGap={10} />
                <YAxis width={40} domain={[0, 100]} tick={{ fontSize: 11, fill: MUTED }} axisLine={false} tickLine={false} tickFormatter={(v) => formatPercent(v, lang)} />
                <Tooltip formatter={(v) => [formatPercent(v, lang), t('manager.weekCollection')]} />
                <Line type="monotone" dataKey="pct" stroke={TEAL} strokeWidth={2} dot={liveDot} activeDot={{ r: 5, fill: AMBER }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Cash gaps + latest brief. */}
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="h6">{t('manager.cashGaps')}</h2>
          {gaps.length === 0 ? (
            <p className="sm mt-2 text-muted">{t('manager.noCashGaps')}</p>
          ) : (
            <ul className="mt-2 divide-y divide-hairline">
              {gaps.map((c) => {
                const short = c.varianceServer < 0;
                return (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div>
                      <p className="sm text-ink">{officerName(c.officerId)}</p>
                      <p className="xs text-muted">
                        {formatDate(c.dayISO, lang, { withWeekday: false })} ·{' '}
                        {formatMoney(c.counted, lang)} / {formatMoney(c.expectedServer, lang)}
                      </p>
                    </div>
                    <div className="text-right">
                      {c.varianceServer === 0 && c.expectedPhone != null ? (
                        <Badge tone="neutral">{t('live.gapPhoneOnly', { amount: formatMoney(Math.abs(c.counted - c.expectedPhone), lang) })}</Badge>
                      ) : (
                        <Badge tone={short ? 'danger' : 'warning'}>
                          {formatMoney(Math.abs(c.varianceServer), lang)} {short ? t('manager.short') : t('manager.over')}
                        </Badge>
                      )}
                      <p className="xs mt-1 text-muted">{GAP_REASON_KEYS[c.explainBn] ? t(GAP_REASON_KEYS[c.explainBn]) : c.explainBn}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="h6">{t('manager.latestBrief')}</h2>
          {brief ? (
            <div className="mt-2">
              <div className="flex flex-wrap items-center gap-2">
                {brief.verified ? <Badge tone="success">{t('manager.verifiedBadge')}</Badge> : <Badge tone="danger">{t('manager.wrongDraftBadge')}</Badge>}
                <span className="xs text-muted">{formatDateTime(brief.generatedAt, lang)}</span>
              </div>
              <p className="sm mt-2 line-clamp-3 text-body">{brief.textBn}</p>
              <Link to="/manager/brief" className="link sm mt-2 inline-block">
                {t('manager.viewFullBrief')}
              </Link>
            </div>
          ) : (
            <div className="mt-2">
              <p className="sm text-muted">{t('manager.noBriefYet')}</p>
              <Link to="/manager/brief" className="btn btn-outline btn-sm mt-2">
                {t('manager.generateBrief')}
              </Link>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
