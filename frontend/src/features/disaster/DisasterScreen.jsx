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
import { useCentres, useDisasterEvents, useDisasterCentreIds, usePauses, useRiskList, useBorrowers, useRepo } from '@/data/hooks';
import { formatDateTime, toBnDigits } from '@/lib/bn';

export function DisasterScreen() {
  const { t } = useTranslation();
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
        sub="সতর্কতা চালু হলে ব্যানার, ঝুঁকি, প্ল্যান ও রিমাইন্ডারের টোন বদলে যায়।"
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
      <Alert tone="warning" className="mb-4">{t('manager.simulatedWarning')} — সিমুলেটেড ফিড: যমুনা — সিরাজগঞ্জ, বিপদসীমার ৪৫ সেমি উপরে → কেন্দ্র ০২।</Alert>

      <div className="grid gap-4 sm:grid-cols-2">
        {centres.map((c) => {
          const ev = activeEvent(c.id);
          const isFeedTarget = c.id === 'c-02';
          return (
            <Card key={c.id} className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="h6">কেন্দ্র {c.numberBn} · {c.nameBn}</p>
                  <p className="xs text-muted">{c.floodProne ? 'বন্যাপ্রবণ চর এলাকা' : 'সাধারণ এলাকা'}</p>
                </div>
                {ev ? <Badge tone="danger">দুর্যোগ চালু</Badge> : <Badge tone="neutral">স্বাভাবিক</Badge>}
              </div>
              <div className="mt-3">
                <Toggle
                  checked={Boolean(ev)}
                  onChange={(on) => toggle(c.id, on)}
                  disabled={!isFeedTarget}
                  label="দুর্যোগ মোড"
                  description={isFeedTarget ? 'সিমুলেটেড ফিড এই কেন্দ্রে ম্যাপ করা' : 'সিমুলেটেড ফিড শুধু কেন্দ্র ০২-এ ম্যাপ করা'}
                />
              </div>
              {ev ? <p className="xs mt-2 text-warning-strong">{ev.feedTextBn} · {formatDateTime(ev.startedAt)}</p> : null}
            </Card>
          );
        })}
      </div>

      {active.length ? (
        <Card className="mt-4 p-4">
          <h3 className="h5 mb-2">{t('manager.pauses')}</h3>
          <p className="sm mb-3 text-muted">দুর্যোগ কেন্দ্রের সদস্যদের কিস্তি বিরতি প্রস্তাব: ২ সপ্তাহ; সহায়তা ব্যান্ডে ৪ সপ্তাহ।</p>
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
                    label={`${b.nameBn} (${toBnDigits(weeks)} সপ্তাহ)`}
                  />
                  {already ? <Badge tone="teal">অনুমোদিত</Badge> : null}
                </div>
              );
            })}
          </div>
          <Button className="mt-3" disabled={!selected.length} onClick={approve}>{t('manager.approvePause')}</Button>
        </Card>
      ) : null}

      {pauses.length ? (
        <Card className="mt-4 p-4">
          <h3 className="h5 mb-2">অনুমোদিত বিরতি</h3>
          <ul className="sm space-y-1 text-body">
            {pauses.map((p) => (
              <li key={p.id}>
                {repo.borrower(p.borrowerId)?.nameBn} — {toBnDigits(p.weeksCount)} সপ্তাহ (সপ্তাহ {p.weeks.map((w) => toBnDigits(w)).join(', ')}) · {formatDateTime(p.approvedAt)}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
