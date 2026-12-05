import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { PageHeader } from '@/components/Display';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Select, Field } from '@/components/Fields';
import { Alert } from '@/components/Alert';
import { SampleTag } from '@/components/Labels';
import { useRepo, useRev } from '@/data/hooks';
import { CSV_COLUMNS } from '@/domain/csv';
import { toBnDigits } from '@/lib/bn';

const MONTHS = ['2026-09', '2026-10', '2026-11', '2026-12'];

export function ReportsScreen() {
  const { t } = useTranslation();
  const repo = useRepo();
  const rev = useRev();
  const [month, setMonth] = useState('2026-12');
  const [lastCount, setLastCount] = useState(null);
  const rows = useMemo(() => repo.csvRows(month), [repo, month, rev]);

  const download = () => {
    const n = repo.exportCsv(month);
    setLastCount(n);
  };

  return (
    <div>
      <PageHeader
        title={t('manager.reportsTitle')}
        sub="সার্ভার ভিউ থেকে ব্রাউজারেই CSV তৈরি হয় — কোনো সার্ভার নেই।"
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
          <p className="sm text-body">এই মাসে {toBnDigits(rows.length)}টি এন্ট্রি রপ্তানি হবে।</p>
        </div>
        <Alert tone="info" className="mt-4">
          ফাইল: <code>takarkhobor_sirajganj_{month}_sample.csv</code> · UTF-8 BOM · CRLF · সংখ্যা ASCII (Excel-এ যোগ করা যায়) ·
          প্রতিটি সারিতে <code>is_sample = true</code> · ফর্মুলা-ইনজেকশন থেকে রক্ষা (<code>= + - @</code> শুরু হলে আগে ' যুক্ত)।
        </Alert>
        {lastCount != null ? <p className="sm mt-3 text-success-strong">{toBnDigits(lastCount)}টি সারি ডাউনলোড হয়েছে।</p> : null}
        <div className="mt-4">
          <p className="xs mb-1 text-muted">কলাম:</p>
          <p className="xs break-words text-body">{CSV_COLUMNS.join(', ')}</p>
        </div>
      </Card>
    </div>
  );
}
