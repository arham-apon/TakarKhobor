import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/Display';
import { SampleTag, DemoLabel } from '@/components/Labels';
import { Card } from '@/components/Card';
import { useLang } from '@/data/hooks';
import { formatNumber } from '@/lib/bn';

// Feature names are product names (kept as-is); kind/method cells resolve
// through t('landing.<key>') so the whole table follows the header language.
const ROWS = [
  { n: 1, name: 'One-tap collection', kind: 'kindReal', method: 'method1' },
  { n: 2, name: 'Voice & text entry', kind: 'kindScriptedAiChecks', method: 'method2' },
  { n: 3, name: 'Offline + sync lights', kind: 'kindSimNetwork', method: 'method3' },
  { n: 4, name: 'Smart Visit Plan', kind: 'kindScriptedAiEdit', method: 'method4' },
  { n: 5, name: 'Cash Match', kind: 'kindReal', method: 'method5' },
  { n: 6, name: 'Savings deposit', kind: 'kindReal', method: 'method6' },
  { n: 7, name: 'Passbook', kind: 'kindReal', method: 'method7' },
  { n: 8, name: 'Print slip', kind: 'kindReal', method: 'method8' },
  { n: 9, name: 'Receipt SMS', kind: 'kindRealTemplateSimDelivery', method: 'method9' },
  { n: 10, name: 'Reminders + voice', kind: 'kindRealTemplateAudio', method: 'method10' },
  { n: 11, name: 'Balance check SMS', kind: 'kindReal', method: 'method11' },
  { n: 12, name: 'Risk Radar', kind: 'kindScriptedMl', method: 'method12' },
  { n: 13, name: 'Entry Guard', kind: 'kindRulesScriptedFlags', method: 'method13' },
  { n: 14, name: 'Conflict review', kind: 'kindScriptedEvents', method: 'method14' },
  { n: 15, name: 'Dashboard + CSV', kind: 'kindReal', method: 'method15' },
  { n: 16, name: 'Weekly brief', kind: 'kindScriptedText', method: 'method16' },
  { n: 17, name: 'Disaster Mode', kind: 'kindScriptedFeed', method: 'method17' },
  { n: 18, name: 'Tamper-proof record', kind: 'kindReal', method: 'method18' },
  { n: 19, name: 'Loan schedule', kind: 'kindReal', method: 'method19' },
  { n: 20, name: 'Sample-data labels', kind: 'kindReal', method: 'method20' },
];

export function About() {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Link to="/" className="btn btn-ghost btn-sm mb-4"><ArrowLeft size={16} /> {t('landing.home')}</Link>
      <PageHeader title={t('landing.aboutTitle')} sub={t('landing.aboutSub')} tag={<SampleTag />} />
      <Card className="overflow-x-auto p-0">
        <table className="tbl">
          <thead>
            <tr><th>#</th><th>{t('landing.colFeature')}</th><th>{t('landing.colInMockup')}</th><th>{t('landing.colMethod')}</th></tr>
          </thead>
          <tbody>
            {ROWS.map(({ n, name, kind, method }) => (
              <tr key={n}>
                <td>{formatNumber(n, lang)}</td>
                <td className="font-medium text-ink">{name}</td>
                <td>{t(`landing.${kind}`)}</td>
                <td className="text-muted">{t(`landing.${method}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Card className="p-5">
          <h3 className="h5">{t('landing.rulesTitle')}</h3>
          <ul className="sm mt-3 list-disc space-y-2 pl-5 text-body">
            <li>{t('landing.rule1')}</li>
            <li>{t('landing.rule2')}</li>
            <li>{t('landing.rule3')}</li>
            <li>{t('landing.rule4')}</li>
          </ul>
        </Card>
        <Card className="p-5">
          <h3 className="h5">{t('landing.labelsTitle')}</h3>
          <div className="mt-3 flex flex-wrap gap-2">
            <SampleTag />
            <DemoLabel text={t('landing.demoTranscript')} />
            <DemoLabel text={t('landing.demoPlan')} />
            <DemoLabel text={t('landing.demoBrief')} />
            <span className="badge badge-warning">{t('landing.exampleBadge')}</span>
            <span className="badge badge-neutral">{t('landing.simulatedSmsBadge')}</span>
          </div>
          <p className="xs mt-3 text-muted">{t('landing.clockNote')}</p>
        </Card>
      </div>
    </div>
  );
}
