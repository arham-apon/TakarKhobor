import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageHeader } from '@/components/Display';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { SampleTag, DemoLabel } from '@/components/Labels';
import { generatorLabel } from '@/data/live/labels';
import { useBrief, useRepo, useLang } from '@/data/hooks';
import { toAsciiDigits, formatNumber } from '@/lib/bn';

// Generation steps; labels live in the manager dictionary.
const STEPS = ['briefStepNumbers', 'briefStepWrite', 'briefStepVerify'];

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
  const lang = useLang();
  const repo = useRepo();
  const brief = useBrief();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(-1);
  const [check, setCheck] = useState(null);

  const generate = async () => {
    setBusy(true);
    setCheck(null);
    const job = repo.generateBrief();
    for (let i = 0; i < STEPS.length; i += 1) {
      setStep(i);
      await new Promise((r) => setTimeout(r, 650));
    }
    await job;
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
        sub={t('manager.briefSub')}
        tag={<SampleTag />}
        actions={<Button onClick={generate} disabled={busy}>{busy ? t('manager.generating') : t('manager.generateBrief')}</Button>}
      />
      {busy ? (
        <Card className="mb-4 p-4">
          <ol className="sm flex flex-wrap gap-4">
            {STEPS.map((s, i) => (
              <li key={s} className={i <= step ? 'font-medium text-brand-strong' : 'text-muted'}>
                {i + 1}. {t(`manager.${s}`)} {i < step ? '✓' : i === step ? '…' : ''}
              </li>
            ))}
          </ol>
        </Card>
      ) : null}
      {brief ? (
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {brief.verified ? <Badge tone="success">{t('manager.verifiedBadge')}</Badge> : <Badge tone="danger">{t('manager.verifyFailed')}</Badge>}
            <DemoLabel text={repo.live ? generatorLabel(t, brief?.generator) : t('manager.briefLabel')} />
            {repo.live && brief.badgeBn && !brief.wrong ? <Badge tone="neutral">{t('live.briefServerBadge', { badge: brief.badgeBn })}</Badge> : null}
          </div>
          <MarkedText text={brief.textBn} wrong={check?.wrong || []} />
          {check && !check.ok ? (
            <Alert tone="danger" className="mt-3">
              {t('manager.wrongNumbers', { numbers: check.wrong.map((w) => formatNumber(Number(w), lang)).join(', ') })}
            </Alert>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={showWrong}>{t('manager.wrongDraft')}</Button>
            {brief.wrong ? <Button size="sm" onClick={repo.live ? () => { repo.restoreBrief(); setCheck(null); } : generate}>{t('manager.backToVerified')}</Button> : null}
          </div>
        </Card>
      ) : (
        <Card className="p-6 text-center">
          <p className="sm text-muted">{t('manager.briefEmpty')}</p>
        </Card>
      )}
    </div>
  );
}
