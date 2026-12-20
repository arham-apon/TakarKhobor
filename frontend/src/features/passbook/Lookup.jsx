import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useRepo, useLang } from '@/data/hooks';
import { errorText } from '@/data/live/api';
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
  const lang = useLang();
  const [code, setCode] = useState('');
  const [last4, setLast4] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const b = await repo.lookup(toAsciiDigits(code).trim(), toAsciiDigits(last4).trim());
      if (b) navigate(`/p/${b.passbookToken}`);
    } catch (err) {
      setError(err.status === 404 || err.status === 400 || err.status === 422 ? t('live.lookupWrong') : errorText(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="body-lg mx-auto max-w-md space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h3">{t('borrower.lookupTitle')}</h1>
        <SampleTag />
      </div>

      {repo.live ? null : (
        <Alert tone="info">
          {t('borrower.lookupDemoHint1')} <strong>abc / abc</strong>{t('borrower.lookupDemoHint2')}
        </Alert>
      )}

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
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" block disabled={busy}>{t('borrower.lookupOpen')}</Button>
        </form>
      </Card>

      <p className="sm text-muted">{t('borrower.lookupPrivacy')}</p>
    </div>
  );
}
