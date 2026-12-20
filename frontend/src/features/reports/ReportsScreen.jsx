import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { PageHeader } from '@/components/Display';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Select, Field } from '@/components/Fields';
import { Alert } from '@/components/Alert';
import { SampleTag } from '@/components/Labels';
import { useRepo, useRev, useLang } from '@/data/hooks';
import { CSV_COLUMNS } from '@/domain/csv';
import { formatNumber } from '@/lib/bn';

const MONTHS = ['2026-09', '2026-10', '2026-11', '2026-12'];

export function ReportsScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const rev = useRev();
  const [month, setMonth] = useState('2026-12');
  const [lastCount, setLastCount] = useState(null);
  const rows = useMemo(() => repo.csvRows(month), [repo, month, rev]);

  const download = () => {
    // live mode downloads the server's CSV (async); the demo builds it in the browser
    Promise.resolve(repo.exportCsv(month)).then(setLastCount);
  };

  return (
    <div>
      <PageHeader
        title={t('manager.reportsTitle')}
        sub={t('manager.reportsSub')}
        tag={<SampleTag />}
        actions={<Button onClick={download}><Download size={16} /> {t('manager.download')}</Button>}
      />
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-4">
          <Field label={t('manager.month')}>
            <Select value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 'auto' }}>
              {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Field>
          <p className="sm text-body">{t('manager.exportCount', { count: formatNumber(rows.length, lang) })}</p>
        </div>
        <Alert tone="info" className="mt-4">
          {t('manager.csvFile')} <code>takarkhobor_sirajganj_{month}_sample.csv</code> · UTF-8 BOM · CRLF · {t('manager.csvNumbers')} ·{' '}
          {t('manager.csvEveryRow')} <code>is_sample = true</code> · {t('manager.csvProtection')} (<code>= + - @</code> {t('manager.csvPrefixHint')}
        </Alert>
        {lastCount != null ? <p className="sm mt-3 text-success-strong">{t('manager.downloadCount', { count: formatNumber(lastCount, lang) })}</p> : null}
        <div className="mt-4">
          <p className="xs mb-1 text-muted">{t('manager.columns')}</p>
          <p className="xs break-words text-body">{CSV_COLUMNS.join(', ')}</p>
        </div>
      </Card>
    </div>
  );
}
