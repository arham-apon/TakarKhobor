import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudRain } from 'lucide-react';
import { PageHeader } from '@/components/Display';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Badge } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { Toggle, Checkbox } from '@/components/Controls';
import { SampleTag } from '@/components/Labels';
import { useCentres, useDisasterEvents, useDisasterCentreIds, usePauses, useRiskList, useBorrowers, useRepo, useLang } from '@/data/hooks';
import { formatDateTime, formatNumber, toAsciiDigits } from '@/lib/bn';

export function DisasterScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const bn = lang === 'bn';
  const repo = useRepo();
  const centres = useCentres();
  const events = useDisasterEvents();
  const active = useDisasterCentreIds();
  const pauses = usePauses();
  const risk = useRiskList();
  const [selected, setSelected] = useState([]);

  const activeEvent = (centreId) => events.find((d) => d.centreId === centreId && !d.endedAt);
  const disasterBorrowers = useBorrowers(active[0] || null);
  const bandOf = (id) => risk.find((r) => r.borrowerId === id)?.band || 'regular';

  const toggle = (centreId, on) => {
    if (centreId === 'c-02') {
      if (on) repo.director.triggerFlood();
      else repo.director.endFlood(centreId);
    }
  };

  const approve = () => {
    repo.director.approvePauses(selected);
    setSelected([]);
  };

  return (
    <div>
      <PageHeader
        title={t('manager.disasterTitle')}
        sub={t('manager.disasterSub')}
        tag={<SampleTag />}
        actions={
          <>
            <Button variant="warning" onClick={() => repo.director.triggerFlood()}>
              <CloudRain size={16} /> {t('manager.floodWarning')}
            </Button>
            <Button variant="secondary" onClick={() => repo.director.endFlood()}>{t('manager.disasterOff')}</Button>
          </>
        }
      />
      <Alert tone="warning" className="mb-4">{t('manager.simulatedWarning')} — {t('manager.feedAlertBody')}</Alert>

      <div className="grid gap-4 sm:grid-cols-2">
        {centres.map((c) => {
          const ev = activeEvent(c.id);
          const isFeedTarget = c.id === 'c-02';
          return (
            <Card key={c.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="h6">{t('common.centre')} {bn ? c.numberBn : toAsciiDigits(c.numberBn)} · {bn ? c.nameBn : c.nameEn}</p>
                  <p className="xs text-muted">{c.floodProne ? t('manager.floodProneArea') : t('manager.normalArea')}</p>
                </div>
                {ev ? <Badge tone="danger">{t('manager.disasterOn')}</Badge> : <Badge tone="neutral">{t('manager.normal')}</Badge>}
              </div>
              <div className="mt-3">
                <Toggle
                  checked={Boolean(ev)}
                  onChange={(on) => toggle(c.id, on)}
                  disabled={!isFeedTarget}
                  label={t('manager.disasterMode')}
                  description={isFeedTarget ? t('manager.feedMappedHere') : t('manager.feedMappedOnly02')}
                />
              </div>
              {ev ? <p className="xs mt-2 text-warning-strong">{bn ? ev.feedTextBn : t('manager.feedJamuna')} · {formatDateTime(ev.startedAt, lang)}</p> : null}
            </Card>
          );
        })}
      </div>

      {active.length ? (
        <Card className="mt-4 p-4">
          <h3 className="h5 mb-2">{t('manager.pauses')}</h3>
          <p className="sm mb-3 text-muted">{t('manager.pauseProposal')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {disasterBorrowers.map((b) => {
              const weeks = bandOf(b.id) === 'support' ? 4 : 2;
              const already = pauses.some((p) => p.borrowerId === b.id);
              return (
                <div key={b.id} className="flex items-center justify-between gap-2 rounded-md bg-control px-3 py-2">
                  <Checkbox
                    checked={selected.includes(b.id)}
                    disabled={already}
                    onChange={(on) => setSelected((s) => (on ? [...s, b.id] : s.filter((x) => x !== b.id)))}
                    label={`${bn ? b.nameBn : b.nameEn} (${formatNumber(weeks, lang)} ${t('manager.weeksUnit')})`}
                  />
                  {already ? <Badge tone="teal">{t('common.approved')}</Badge> : null}
                </div>
              );
            })}
          </div>
          <Button className="mt-3" disabled={!selected.length} onClick={approve}>{t('manager.approvePause')}</Button>
        </Card>
      ) : null}

      {pauses.length ? (
        <Card className="mt-4 p-4">
          <h3 className="h5 mb-2">{t('manager.approvedPauses')}</h3>
          <ul className="sm space-y-1 text-body">
            {pauses.map((p) => {
              const pb = repo.borrower(p.borrowerId);
              const pname = pb ? (bn ? pb.nameBn : pb.nameEn) : p.borrowerId;
              return (
                <li key={p.id}>
                  {pname} — {formatNumber(p.weeksCount, lang)} {t('manager.weeksUnit')} ({t('manager.pauseWeeks', { list: p.weeks.map((w) => formatNumber(w, lang)).join(', ') })}) · {formatDateTime(p.approvedAt, lang)}
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
