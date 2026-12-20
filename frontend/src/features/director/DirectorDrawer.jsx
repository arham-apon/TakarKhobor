import { useEffect, useState } from 'react';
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

// [script flag, dictionary key] — labels resolve through t() so they follow the language toggle.
const SCRIPT_STEPS = [
  ['entries', 'director.stepEntries'],
  ['synced', 'director.stepSynced'],
  ['conflict', 'director.stepConflict'],
  ['voiceTranscribed', 'director.stepVoiceTranscribed'],
  ['voiceConfirmed', 'director.stepVoiceConfirmed'],
  ['conflictResolved', 'director.stepConflictResolved'],
  ['corrected', 'director.stepCorrected'],
  ['flood', 'director.stepFlood'],
  ['pauses', 'director.stepPauses'],
  ['reminders', 'director.stepReminders'],
  ['planApproved', 'director.stepPlanApproved'],
  ['brief', 'director.stepBrief'],
];

export function DirectorDrawer() {
  const { t, i18n } = useTranslation();
  const open = useDirectorOpen();
  const setOpen = useStore((s) => s.setDirectorOpen);
  const [params] = useSearchParams();
  const script = useScript();
  const net = useNetwork();
  const timings = useEntryTimings();
  const pushToast = useStore((s) => s.pushToast);
  const ceiling = useStore((s) => s.serverSide.replanCeilingPct);
  const [genStep, setGenStep] = useState(-1);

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
  const windows = useStore.getState().ui.windowsConnected;
  const bnDigits = i18n.language === 'bn';
  const d = repo.director;

  return (
    <Drawer open={open} onClose={() => setOpen(false)} title={t('director.title')}>
      <div className="space-y-6">
        <Alert tone="info">{t('director.hiddenPanel')}</Alert>
        {repo.live ? <Alert tone="warning">{t('live.directorLive')}</Alert> : null}

        <section>
          <h4 className="h6 mb-2">{t('director.network')}</h4>
          <div className="flex flex-wrap gap-2">
            {['auto', 'online', 'offline', 'flaky'].map((m) => (
              <Chip key={m} active={net.mode === m} onClick={() => d.setMode(m)}>{t(`director.${m}`)}</Chip>
            ))}
          </div>
          <div className="mt-3">
            <Toggle checked={net.coldStart} onChange={(v) => d.setColdStart(v)} label={t('director.asleep')} description={t('director.coldStartDesc')} />
          </div>
        </section>

        {repo.live ? null : <section>
          <h4 className="h6 mb-2">{t('director.clock')}</h4>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => d.resetClockOnly()}>{t('director.resetClock')}</Button>
            <Button size="sm" variant="secondary" onClick={() => d.jumpEvening()}>{t('director.evening')}</Button>
            <Button size="sm" variant="secondary" onClick={() => d.jumpNextMorning()}>{t('director.nextMorning')}</Button>
          </div>
        </section>}

        {repo.live ? null : <section>
          <h4 className="h6 mb-2">{t('director.secondOfficer')}</h4>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => d.shaplaSyncPath2()}>{t('director.shaplaSync')}</Button>
            <Button size="sm" variant="secondary" onClick={() => d.revealNightBurst()}>{t('director.nightBurst')}</Button>
          </div>
        </section>}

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
                <span className={script[key] ? 'text-success-strong' : 'text-muted'}>{t(label)}</span>
              </li>
            ))}
          </ul>
          <p className="xs mt-2 text-muted">{t('director.avgTime', { sec: bnDigits ? toBnDigits(avg) : avg })}</p>
          <p className="xs mt-1 text-muted">{t('director.windows', { count: bnDigits ? toBnDigits(windows) : windows })}</p>
        </section>

        <section>
          <h4 className="h6 mb-2">{t('replan.title')}</h4>
          <Button size="sm" variant="secondary" disabled={genStep >= 0} onClick={async () => {
            for (let i = 0; i < 4; i += 1) { setGenStep(i); await new Promise((r) => setTimeout(r, 500)); }
            repo.generateProposals();
            setGenStep(-1);
          }}>{t('replan.generate')}</Button>
          {genStep >= 0 ? <p className="xs mt-2 text-brand-strong">{[t('replan.stepGather'), t('replan.stepClassify'), t('replan.stepRules'), t('replan.stepBudget')][genStep]}…</p> : null}
          <div className="mt-3">
            <label className="xs block text-muted">{t('replan.ceiling')}: {ceiling}</label>
            <input type="range" min="1" max="20" value={ceiling} disabled={repo.live} onChange={(e) => useStore.getState().setReplanCeiling(Number(e.target.value))} className="w-full accent-[#8e5e1f]" />
          </div>
        </section>

        <section className="hairline-t pt-4">
          {repo.live ? (
            <Button variant="secondary" block onClick={async () => { await d.reset(); pushToast({ kind: 'success', textBn: t('live.refreshed') }); }}>{t('live.reload')}</Button>
          ) : (
            <Button variant="danger" block onClick={() => { d.reset(); pushToast({ kind: 'success', textBn: t('director.resetDone') }); }}>{t('director.reset')}</Button>
          )}
        </section>
      </div>
    </Drawer>
  );
}
