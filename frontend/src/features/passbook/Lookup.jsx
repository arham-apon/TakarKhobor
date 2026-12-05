import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useRepo } from '@/data/hooks';
import { toAsciiDigits } from '@/lib/bn';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Fields';
import { Alert } from '@/components/Alert';
import { SampleTag } from '@/components/Labels';

/**
 * Short-code passbook lookup (plan 6.1 step 4). Real matching is attempted first,
 * but for the demo ANY code + number (even "abc / abc") opens the demo passbook.
 */
export function Lookup() {
  const { t } = useTranslation();
  const repo = useRepo();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [last4, setLast4] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const b = repo.lookup(toAsciiDigits(code).trim(), toAsciiDigits(last4).trim());
    if (b) navigate(`/p/${b.passbookToken}`);
  };

  return (
    <div className="body-lg mx-auto max-w-md space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h3">{t('borrower.lookupTitle')}</h1>
        <SampleTag />
      </div>

      <Alert tone="info">
        {t('borrower.lookupDemoHint1')} <strong>abc / abc</strong>{t('borrower.lookupDemoHint2')}
      </Alert>

      <Card className="p-5">
        <form onSubmit={submit} className="space-y-3">
          <Field label={t('borrower.passbookCode')} hint={t('borrower.lookupCodeHint')}>
            <Input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={t('borrower.lookupCodePlaceholder')}
              autoComplete="off"
            />
          </Field>
          <Field label={t('borrower.lookupLast4')} hint={t('borrower.lookupLast4Hint')}>
            <Input
              value={last4}
              onChange={(e) => setLast4(e.target.value)}
              placeholder={t('borrower.lookupLast4Placeholder')}
              autoComplete="off"
            />
          </Field>
          <Button type="submit" block>{t('borrower.lookupOpen')}</Button>
        </form>
      </Card>

      <p className="sm text-muted">{t('borrower.lookupPrivacy')}</p>
    </div>
  );
}
