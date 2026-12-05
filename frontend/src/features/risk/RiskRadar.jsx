import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { Card } from '@/components/Card';
import { Badge, Chip } from '@/components/Badge';
import { SampleTag } from '@/components/Labels';
import { PageHeader, ProgressBar, EmptyState } from '@/components/Display';
import { Button } from '@/components/Button';
import { Select } from '@/components/Fields';
import { useRiskList, useCentres, useDisasterCentreIds, useLang } from '@/data/hooks';
import { formatMoney, formatDate, formatNumber } from '@/lib/bn';

/** Seven model contributions, plain Bangla labels (plan 7.2 step 5). */
const CONTRIBUTIONS = [
  ['arrears', 'বকেয়া কিস্তি', 'Arrears instalments'],
  ['late', 'দেরিতে জমা', 'Late payments'],
  ['partial', 'আংশিক জমা', 'Partial payments'],
  ['trend', 'জমার প্রবণতা', 'Payment trend'],
  ['tenure', 'সদস্যপদের সময়', 'Membership tenure'],
  ['loanSize', 'ঋণের আকার', 'Loan size'],
  ['centre', 'কেন্দ্রের অবস্থা', 'Centre condition'],
];

const BAND_TONE = { support: 'danger', watch: 'warning', regular: 'success' };
const BAR_TONE = { support: 'danger', watch: 'warning', regular: 'teal' };

function RiskRow({ row, lang, t, centreNumber }) {
  const [open, setOpen] = useState(false);
  const bn = lang === 'bn';
  const b = row.borrower;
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
            {row.disasterAdjusted ? <Badge tone="teal">{bn ? 'দুর্যোগ-সমন্বিত' : 'Disaster-adjusted'}</Badge> : null}
          </div>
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
        {bn ? 'শেষ জমা' : 'Last payment'}:{' '}
        <span className="text-ink">{row.lastPaymentAt ? formatDate(row.lastPaymentAt, lang, { withWeekday: false }) : '—'}</span>
      </p>

      {row.disasterAdjusted ? (
        <p className="xs mt-1 text-teal">{row.noteBn || t('manager.floodNote')}</p>
      ) : null}
      {row.newData ? (
        <p className="xs mt-1"><Badge tone="brand">{t('manager.newDataNote')}</Badge></p>
      ) : null}

      {open ? (
        <div className="mt-3 rounded-md bg-control p-3">
          <p className="xs mb-2 text-muted">{bn ? 'মডেলের হিসাব — প্রতিটি কারণের অবদান' : 'Model arithmetic — each factor’s contribution'}</p>
          <ul className="space-y-2">
            {CONTRIBUTIONS.map(([key, labelBn, labelEn]) => (
              <li key={key} className="flex items-center gap-3">
                <span className="xs w-32 shrink-0 text-body">{bn ? labelBn : labelEn}</span>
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

export function RiskRadar() {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const list = useRiskList();
  const centres = useCentres();
  const disasterIds = useDisasterCentreIds();

  const [centreFilter, setCentreFilter] = useState('all');
  const [bandFilter, setBandFilter] = useState('all');
  const [disasterOnly, setDisasterOnly] = useState(false);

  const centreNumber = (id) => centres.find((c) => c.id === id)?.numberBn || id;

  const filtered = list.filter((r) => {
    if (centreFilter !== 'all' && r.borrower.centreId !== centreFilter) return false;
    if (bandFilter !== 'all' && r.band !== bandFilter) return false;
    if (disasterOnly && !disasterIds.includes(r.borrower.centreId)) return false;
    return true;
  });

  const bands = [
    ['all', bn ? 'সব' : 'All'],
    ['support', t('manager.support')],
    ['watch', t('manager.watch')],
    ['regular', t('manager.regular')],
  ];

  return (
    <div>
      <PageHeader title={t('manager.riskTitle')} sub={t('manager.riskNote')} tag={<SampleTag />} />

      {/* Benchmark strip — hardcoded EXAMPLES, never presented as real results (plan 7.2 step 2). */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="xs text-muted">{t('manager.benchmarkNote')}</p>
          <Badge tone="outline">{t('common.example')}</Badge>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="rounded-md bg-control p-3">
            <p className="xs text-muted">precision@10</p>
            <p className="sm mt-1 text-ink">
              {bn ? 'মডেল' : 'Model'} <strong>{bn ? '০.৭' : '0.7'}</strong>
              {' · '}{bn ? 'বেসলাইন' : 'Baseline'} {bn ? '০.৪' : '0.4'}{' '}
              <Badge tone="outline">{t('common.example')}</Badge>
            </p>
          </div>
          <div className="rounded-md bg-control p-3">
            <p className="xs text-muted">{bn ? 'আগাম সতর্কতা (সপ্তাহ)' : 'Early-warning lead time'}</p>
            <p className="sm mt-1 text-ink">
              {bn ? 'মডেল' : 'Model'} <strong>{bn ? '৩ সপ্তাহ' : '3 weeks'}</strong>
              {' · '}{bn ? 'বেসলাইন' : 'Baseline'} {bn ? '১ সপ্তাহ' : '1 week'}{' '}
              <Badge tone="outline">{t('common.example')}</Badge>
            </p>
          </div>
        </div>
        <p className="xs mt-2 text-muted">
          {bn ? 'বেসলাইন নিয়ম:' : 'Baseline rule:'} «গত ২ কিস্তির ১টি বকেয়া»
        </p>
      </Card>

      {/* Filters: centre, band, disaster area. */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Select
          value={centreFilter}
          onChange={(e) => setCentreFilter(e.target.value)}
          aria-label={t('common.centre')}
          style={{ width: 'auto', minWidth: 180 }}
        >
          <option value="all">{bn ? 'সব কেন্দ্র' : 'All centres'}</option>
          {centres.map((c) => (
            <option key={c.id} value={c.id}>{bn ? c.nameBn : c.nameEn}</option>
          ))}
        </Select>
        {bands.map(([id, label]) => (
          <Chip key={id} active={bandFilter === id} onClick={() => setBandFilter(id)}>{label}</Chip>
        ))}
        <Chip active={disasterOnly} onClick={() => setDisasterOnly((v) => !v)}>
          {bn ? 'দুর্যোগ এলাকা' : 'Disaster area'}
        </Chip>
      </div>

      <div className="mt-3 space-y-3">
        {filtered.length === 0 ? (
          <EmptyState
            title={bn ? 'কোনো সারি মেলেনি' : 'No rows match'}
            body={bn ? 'ফিল্টার বদলে আবার দেখুন।' : 'Change the filters to see more.'}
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
