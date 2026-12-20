import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Card } from '@/components/Card';
import { Badge, Chip } from '@/components/Badge';
import { SampleTag } from '@/components/Labels';
import { PageHeader, ProgressBar, EmptyState } from '@/components/Display';
import { Button } from '@/components/Button';
import { Select } from '@/components/Fields';
import { useRiskList, useCentres, useDisasterCentreIds, useLang, useProposals, useRepo } from '@/data/hooks';
import { formatMoney, formatDate, formatNumber, toAsciiDigits, toBnDigits } from '@/lib/bn';

/** Seven model contributions; labels live in the manager dictionary (plan 7.2 step 5). */
const CONTRIBUTIONS = [
  ['arrears', 'contribArrears'],
  ['late', 'contribLate'],
  ['partial', 'contribPartial'],
  ['trend', 'contribTrend'],
  ['tenure', 'contribTenure'],
  ['loanSize', 'contribLoanSize'],
  ['centre', 'contribCentre'],
];

const BAND_TONE = { support: 'danger', watch: 'warning', regular: 'success' };
const CLASS_TONE = { temporary_shock: 'teal', uncertain: 'warning', chronic_overload: 'danger', anomaly_review: 'danger' };
const BAR_TONE = { support: 'danger', watch: 'warning', regular: 'teal' };

function RiskRow({ row, lang, t, centreNumber }) {
  const [open, setOpen] = useState(false);
  const proposals = useProposals();
  const bn = lang === 'bn';
  const b = row.borrower;
  const proposal = proposals.find((p) => p.borrowerId === b.id) || null;
  const bandLabel = t(`manager.${row.band}`);
  const reasons = (bn ? row.reasonsBn : row.reasonsEn) || row.reasonsBn || [];

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="h6">{bn ? b.nameBn : b.nameEn}</h3>
            <Badge tone="outline">{centreNumber}</Badge>
            <Badge tone={BAND_TONE[row.band] || 'neutral'}>{bandLabel}</Badge>
            {row.disasterAdjusted ? <Badge tone="teal">{t('manager.disasterAdjusted')}</Badge> : null}
            {proposal ? <Badge tone={CLASS_TONE[proposal.class] || 'warning'}>{t(`replan.class_${proposal.class}`)}</Badge> : null}
          </div>
          {proposal ? (
            <Link to="/manager/replan" className="btn btn-link sm mt-1">{t('replan.viewProposal')}</Link>
          ) : null}
          <p className="xs mt-1 text-muted">
            {t('common.memberNo')} {formatNumber(b.memberNo, lang)}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          {t('manager.why')} {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </Button>
      </div>

      <ProgressBar value={Math.round(row.probability * 100)} max={100} tone={BAR_TONE[row.band] || 'brand'} className="mt-3" />

      {reasons.slice(0, 2).length ? (
        <ul className="mt-2 space-y-0.5">
          {reasons.slice(0, 2).map((r) => (
            <li key={r} className="sm text-body">· {r}</li>
          ))}
        </ul>
      ) : null}

      <p className="xs mt-2 text-muted">
        {t('common.arrears')}: <span className="text-ink">{formatMoney(row.arrears, lang)}</span>
        {' · '}
        {t('manager.lastPayment')}:{' '}
        <span className="text-ink">{row.lastPaymentAt ? formatDate(row.lastPaymentAt, lang, { withWeekday: false }) : '—'}</span>
      </p>

      {row.disasterAdjusted ? (
        <p className="xs mt-1 text-teal">{bn && row.noteBn ? row.noteBn : t('manager.floodNote')}</p>
      ) : null}
      {row.newData ? (
        <p className="xs mt-1"><Badge tone="brand">{t('manager.newDataNote')}</Badge></p>
      ) : null}

      {open ? (
        <div className="mt-3 rounded-md bg-control p-3">
          <p className="xs mb-2 text-muted">{t('manager.modelArithmetic')}</p>
          <ul className="space-y-2">
            {CONTRIBUTIONS.map(([key, labelKey]) => (
              <li key={key} className="flex items-center gap-3">
                <span className="xs w-32 shrink-0 text-body">{t(`manager.${labelKey}`)}</span>
                <ProgressBar value={row.contributions?.[key] ?? 0} max={30} tone="teal" className="flex-1" />
                <span className="xs w-8 shrink-0 text-right text-muted">{formatNumber(row.contributions?.[key] ?? 0, lang)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Card>
  );
}

/** Live mode: the server's own back-test of the risk model against the simple rule. */
function LiveBenchmark({ meta, lang, t }) {
  const b = meta?.benchmark;
  if (!b) return <Card className="p-4"><p className="xs text-muted">{t('live.noBenchmark')}</p></Card>;
  const pct = (v) => (v == null ? '—' : `${formatNumber(Math.round(v * 1000) / 10, lang)}%`);
  const rows = [
    ['precision@10', b.model?.precision_at_10, b.baseline?.precision_at_10],
    [t('live.benchPrecision'), b.model?.precision_at_support, b.baseline?.precision],
    [t('live.benchRecall'), b.model?.recall_at_support, b.baseline?.recall],
  ];
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="xs text-muted">{t('live.benchmarkLive')}</p>
        {meta.model ? <Badge tone="teal">{meta.model.version}</Badge> : null}
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        {rows.map(([label, m, base]) => (
          <div key={label} className="rounded-md bg-control p-3">
            <p className="xs text-muted">{label}</p>
            <p className="sm mt-1 text-ink">
              {t('manager.model')} <strong>{pct(m)}</strong>{' · '}{t('manager.baseline')} {pct(base)}
            </p>
          </div>
        ))}
      </div>
      <p className="xs mt-2 text-muted">
        {t('manager.baselineRule')} «{b.baseline?.rule || t('manager.baselineRuleText')}»
        {b.model?.roc_auc != null ? ` · ROC AUC ${lang === 'bn' ? toBnDigits(b.model.roc_auc.toFixed(2)) : b.model.roc_auc.toFixed(2)}` : ''}
      </p>
      {b.honest_summary && lang === 'en' ? <p className="xs mt-1 text-body">{b.honest_summary}</p> : null}
    </Card>
  );
}

export function RiskRadar() {
  const repo = useRepo();
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const list = useRiskList();
  const centres = useCentres();
  const disasterIds = useDisasterCentreIds();

  const [centreFilter, setCentreFilter] = useState('all');
  const [bandFilter, setBandFilter] = useState('all');
  const [disasterOnly, setDisasterOnly] = useState(false);

  const centreNumber = (id) => {
    const num = centres.find((c) => c.id === id)?.numberBn || id;
    return bn ? num : toAsciiDigits(num);
  };

  const filtered = list.filter((r) => {
    if (centreFilter !== 'all' && r.borrower.centreId !== centreFilter) return false;
    if (bandFilter !== 'all' && r.band !== bandFilter) return false;
    if (disasterOnly && !disasterIds.includes(r.borrower.centreId)) return false;
    return true;
  });

  const bands = [
    ['all', t('manager.all')],
    ['support', t('manager.support')],
    ['watch', t('manager.watch')],
    ['regular', t('manager.regular')],
  ];

  return (
    <div>
      <PageHeader title={t('manager.riskTitle')} sub={t('manager.riskNote')} tag={<SampleTag />} />

      {repo.live ? <LiveBenchmark meta={repo.riskMeta()} lang={lang} t={t} /> : null}
      {/* Benchmark strip — hardcoded EXAMPLES, never presented as real results (plan 7.2 step 2). */}
      {repo.live ? null : <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="xs text-muted">{t('manager.benchmarkNote')}</p>
          <Badge tone="outline">{t('common.example')}</Badge>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-md bg-control p-3">
            <p className="xs text-muted">precision@10</p>
            <p className="sm mt-1 text-ink">
              {t('manager.model')} <strong>{t('manager.benchP10Model')}</strong>
              {' · '}{t('manager.baseline')} {t('manager.benchP10Baseline')}{' '}
              <Badge tone="outline">{t('common.example')}</Badge>
            </p>
          </div>
          <div className="rounded-md bg-control p-3">
            <p className="xs text-muted">{t('manager.leadTime')}</p>
            <p className="sm mt-1 text-ink">
              {t('manager.model')} <strong>{t('manager.benchLeadModel')}</strong>
              {' · '}{t('manager.baseline')} {t('manager.benchLeadBaseline')}{' '}
              <Badge tone="outline">{t('common.example')}</Badge>
            </p>
          </div>
        </div>
        <p className="xs mt-2 text-muted">
          {t('manager.baselineRule')} «{t('manager.baselineRuleText')}»
        </p>
      </Card>}

      {/* Filters: centre, band, disaster area. */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select
          value={centreFilter}
          onChange={(e) => setCentreFilter(e.target.value)}
          aria-label={t('common.centre')}
          style={{ width: 'auto', minWidth: 180 }}
        >
          <option value="all">{t('manager.allCentres')}</option>
          {centres.map((c) => (
            <option key={c.id} value={c.id}>{bn ? c.nameBn : c.nameEn}</option>
          ))}
        </Select>
        {bands.map(([id, label]) => (
          <Chip key={id} active={bandFilter === id} onClick={() => setBandFilter(id)}>{label}</Chip>
        ))}
        <Chip active={disasterOnly} onClick={() => setDisasterOnly((v) => !v)}>
          {t('manager.disasterArea')}
        </Chip>
      </div>

      <div className="mt-3 space-y-3">
        {filtered.length === 0 ? (
          <EmptyState
            title={t('manager.noRowsMatch')}
            body={t('manager.changeFilters')}
          />
        ) : (
          filtered.map((row) => (
            <RiskRow key={row.borrowerId} row={row} lang={lang} t={t} centreNumber={centreNumber(row.borrower.centreId)} />
          ))
        )}
      </div>
    </div>
  );
}
