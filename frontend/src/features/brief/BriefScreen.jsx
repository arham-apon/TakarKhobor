import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/Display';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { SampleTag, DemoLabel } from '@/components/Labels';
import { useBrief, useRepo } from '@/data/hooks';
import { toAsciiDigits } from '@/lib/bn';

const STEPS = ['সংখ্যা হিসাব', 'লেখা', 'সংখ্যা যাচাই'];

function MarkedText({ text, wrong }) {
  const parts = String(text).split(/([\d০-৯][\d০-৯,]*)/g);
  return (
    <p className="body-lg whitespace-pre-wrap text-ink">
      {parts.map((p, i) => {
        const ascii = toAsciiDigits(p).replace(/,/g, '');
        const isWrong = wrong.includes(ascii);
        return isWrong
          ? <mark key={i} className="rounded-xs bg-danger-soft px-1 text-danger-strong">{p}</mark>
          : <span key={i}>{p}</span>;
      })}
    </p>
  );
}

export function BriefScreen() {
  const { t } = useTranslation();
  const repo = useRepo();
  const brief = useBrief();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(-1);
  const [check, setCheck] = useState(null);

  const generate = async () => {
    setBusy(true);
    setCheck(null);
    for (let i = 0; i < STEPS.length; i += 1) {
      setStep(i);
      await new Promise((r) => setTimeout(r, 650));
    }
    await repo.generateBrief();
    setStep(-1);
    setBusy(false);
  };

  const showWrong = () => {
    repo.showWrongDraft();
    setCheck(repo.verifyBrief());
  };

  return (
    <div>
      <PageHeader
        title={t('manager.briefTitle')}
        sub="সংখ্যাগুলো লাইভ KPI থেকে বসে — তাই ড্যাশবোর্ডের সাথে সবসময় মিলে।"
        tag={<SampleTag />}
        actions={<Button onClick={generate} disabled={busy}>{busy ? 'তৈরি হচ্ছে…' : t('manager.generateBrief')}</Button>}
      />
      {busy ? (
        <Card className="mb-4 p-4">
          <ol className="sm flex flex-wrap gap-4">
            {STEPS.map((s, i) => (
              <li key={s} className={i <= step ? 'font-medium text-brand-strong' : 'text-muted'}>
                {i + 1}. {s} {i < step ? '✓' : i === step ? '…' : ''}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}
      {brief ? (
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {brief.verified ? <Badge tone="success">{t('manager.verifiedBadge')}</Badge> : <Badge tone="danger">যাচাই ব্যর্থ</Badge>}
            <DemoLabel text={t('manager.briefLabel')} />
          </div>
          <MarkedText text={brief.textBn} wrong={check?.wrong || []} />
          {check && !check.ok ? (
            <Alert tone="danger" className="mt-3">
              ভুল সংখ্যা চিহ্নিত: {check.wrong.join(', ')} — টেমপ্লেট সংস্করণে ফিরুন।
            </Alert>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={showWrong}>{t('manager.wrongDraft')}</Button>
            {brief.wrong ? <Button size="sm" onClick={generate}>যাচাইকৃত সংস্করণে ফিরুন</Button> : null}
          </div>
        </Card>
      ) : (
        <Card className="p-6 text-center">
          <p className="sm text-muted">এখনও কোনো সারাংশ তৈরি হয়নি। উপরের বোতাম চাপুন।</p>
        </Card>
      )}
    </div>
  );
}
