import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Drawer } from '@/components/Overlays';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Badge';
import { Toggle } from '@/components/Controls';
import { Alert } from '@/components/Alert';
import { useDirectorOpen, useScript, useNetwork, useEntryTimings } from '@/data/hooks';
import { useStore } from '@/store';
import repo from '@/data/repo';
import { toBnDigits } from '@/lib/bn';

const SCRIPT_STEPS = [
  ['entries', '৪টি এন্ট্রি অফলাইনে রেকর্ড'],
  ['synced', 'সিঙ্ক সম্পন্ন'],
  ['conflict', 'দ্বন্দ্ব তৈরি (সালমা)'],
  ['voiceTranscribed', 'ভয়েস ক্লিপ ট্রান্সক্রাইব'],
  ['voiceConfirmed', 'ভয়েস এন্ট্রি নিশ্চিত'],
  ['conflictResolved', 'দ্বন্দ্ব নিষ্পত্তি'],
  ['corrected', 'ফাতেমা ৩০ → ৩০০ সংশোধন'],
  ['flood', 'বন্যা সতর্কতা চালু'],
  ['pauses', 'কিস্তি বিরতি অনুমোদন'],
  ['reminders', 'পরের দিনের রিমাইন্ডার'],
  ['planApproved', 'ভিজিট প্ল্যান অনুমোদন'],
  ['brief', 'সাপ্তাহিক সারাংশ তৈরি'],
];

export function DirectorDrawer() {
  const { t } = useTranslation();
  const open = useDirectorOpen();
  const setOpen = useStore((s) => s.setDirectorOpen);
  const [params] = useSearchParams();
  const script = useScript();
  const net = useNetwork();
  const timings = useEntryTimings();
  const pushToast = useStore((s) => s.pushToast);

  useEffect(() => {
    if (params.get('director') === '1') setOpen(true);
  }, [params, setOpen]);

  // Optional cross-window presence (BroadcastChannel is browser-local, not network).
  useEffect(() => {
    if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return undefined;
    const ch = new BroadcastChannel('takarkhobor-demo');
    let peers = 1;
    ch.onmessage = (e) => {
      if (e.data === 'hello') { peers += 1; useStore.getState().setWindowsConnected(peers); ch.postMessage('here'); }
      if (e.data === 'here') { peers += 1; useStore.getState().setWindowsConnected(peers); }
    };
    ch.postMessage('hello');
    return () => ch.close();
  }, []);

  const avg = timings.length ? (timings.reduce((a, b) => a + b, 0) / timings.length / 1000).toFixed(1) : '—';
  const d = repo.director;

  return (
    <Drawer open={open} onClose={() => setOpen(false)} title={t('director.title')}>
      <div className="space-y-6">
        <Alert tone="info">Hidden presenter panel. Judges never see this unless opened (?director=1 or 3s logo hold).</Alert>

        <section>
          <h4 className="h6 mb-2">{t('director.network')}</h4>
          <div className="flex flex-wrap gap-2">
            {['auto', 'online', 'offline', 'flaky'].map((m) => (
              <Chip key={m} active={net.mode === m} onClick={() => d.setMode(m)}>{t(`director.${m}`)}</Chip>
            ))}
          </div>
          <div className="mt-3">
            <Toggle checked={net.coldStart} onChange={(v) => d.setColdStart(v)} label={t('director.asleep')} description="পরের রিকোয়েস্ট ৬ সেকেন্ড নেবে" />
          </div>
        </section>

        <section>
          <h4 className="h6 mb-2">{t('director.clock')}</h4>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => d.resetClockOnly()}>{t('director.resetClock')}</Button>
            <Button size="sm" variant="secondary" onClick={() => d.jumpEvening()}>{t('director.evening')}</Button>
            <Button size="sm" variant="secondary" onClick={() => d.jumpNextMorning()}>{t('director.nextMorning')}</Button>
          </div>
        </section>

        <section>
          <h4 className="h6 mb-2">{t('director.secondOfficer')}</h4>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => d.shaplaSyncPath2()}>{t('director.shaplaSync')}</Button>
            <Button size="sm" variant="secondary" onClick={() => d.revealNightBurst()}>{t('director.nightBurst')}</Button>
          </div>
        </section>

        <section>
          <h4 className="h6 mb-2">{t('director.disaster')}</h4>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="warning" onClick={() => d.triggerFlood()}>{t('director.flood')}</Button>
            <Button size="sm" variant="secondary" onClick={() => d.endFlood()}>{t('director.floodOff')}</Button>
          </div>
        </section>

        <section>
          <h4 className="h6 mb-2">{t('director.messages')}</h4>
          <Button size="sm" variant="secondary" onClick={() => d.createReminders()}>{t('director.reminders')}</Button>
        </section>

        <section>
          <h4 className="h6 mb-2">{t('director.speed')}</h4>
          <div className="flex gap-2">
            <Chip active={net.speed === 'normal'} onClick={() => d.setSpeed('normal')}>{t('director.normal')}</Chip>
            <Chip active={net.speed === 'fast'} onClick={() => d.setSpeed('fast')}>{t('director.fast')}</Chip>
          </div>
        </section>

        <section>
          <h4 className="h6 mb-2">{t('director.script')}</h4>
          <ul className="space-y-1">
            {SCRIPT_STEPS.map(([key, label]) => (
              <li key={key} className="sm flex items-center gap-2">
                <span className={`inline-block h-3 w-3 rounded-xs ${script[key] ? 'bg-success-strong' : 'border border-hairline bg-card'}`} />
                <span className={script[key] ? 'text-success-strong' : 'text-muted'}>{label}</span>
              </li>
            ))}
          </ul>
          <p className="xs mt-2 text-muted">{t('director.avgTime', { sec: toBnDigits(avg) })}</p>
          <p className="xs mt-1 text-muted">{t('director.windows', { count: toBnDigits(useStore.getState().ui.windowsConnected) })}</p>
        </section>

        <section className="hairline-t pt-4">
          <Button variant="danger" block onClick={() => { d.reset(); pushToast({ kind: 'success', textBn: 'রিসেট সম্পন্ন' }); }}>{t('director.reset')}</Button>
        </section>
      </div>
    </Drawer>
  );
}
