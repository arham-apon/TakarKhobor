import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mic } from 'lucide-react';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Chip, Badge } from '@/components/Badge';
import { Alert } from '@/components/Alert';
import { Tabs } from '@/components/Controls';
import { Textarea } from '@/components/Fields';
import { useRepo, useVoiceQueue, useEffectiveNetwork, useLang } from '@/data/hooks';
import { useStore } from '@/store';
import { formatNumber } from '@/lib/bn';
import { VoiceConfirmation } from '@/features/voice/VoiceConfirmation';

/**
 * Voice + typed entry simulation (plan 5.2). NO microphone and NO speech APIs:
 * the recording is a timed animation and the transcript is the next scripted
 * utterance. Offline clips wait as pending_transcription; online, the sync
 * simulator transcribes them into needs_confirmation.
 */
export function VoiceEntry({ centreId }) {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const net = useEffectiveNetwork();
  const voiceQueue = useVoiceQueue();
  const pushToast = useStore((s) => s.pushToast);
  const utterances = repo.voiceUtterances();

  const [cursor, setCursor] = useState(0);
  const [mode, setMode] = useState('voice');
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [phase, setPhase] = useState('idle');
  const [text, setText] = useState('');
  const [onlySamples, setOnlySamples] = useState(false);
  const timers = useRef([]);
  const tick = useRef(null);
  const sourceByClip = useRef({});

  useEffect(() => () => {
    timers.current.forEach(clearTimeout);
    if (tick.current) clearInterval(tick.current);
  }, []);

  const offline = net.effective === 'offline';
  const next = utterances[cursor % utterances.length];
  const pending = voiceQueue.filter((v) => v.state === 'pending_transcription');
  const ready = voiceQueue.find((v) => v.state === 'needs_confirmation');

  const startClip = (u, source) => {
    const clip = repo.addVoiceClip(u);
    sourceByClip.current[clip.id] = source;
    if (offline) {
      pushToast({ kind: 'info', textBn: t('officer.pendingTranscription') });
      return;
    }
    setPhase('listening');
    timers.current.push(setTimeout(() => setPhase('understanding'), 600));
    timers.current.push(setTimeout(() => setPhase('idle'), 1500));
  };

  const startHold = (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setRecording(true);
    setSeconds(0);
    if (tick.current) clearInterval(tick.current);
    tick.current = setInterval(() => setSeconds((s) => s + 1), 1000);
  };

  const endHold = () => {
    if (!recording) return;
    setRecording(false);
    if (tick.current) clearInterval(tick.current);
    const u = repo.nextUtterance();
    setCursor((c) => c + 1);
    startClip(u, 'voice');
  };

  const cancelHold = () => {
    setRecording(false);
    if (tick.current) clearInterval(tick.current);
  };

  const submitText = () => {
    const q = text.trim().replace(/\s+/g, ' ');
    const u = utterances.find((x) => x.spoken === q || x.transcript === q);
    if (!u) {
      setOnlySamples(true);
      return;
    }
    setOnlySamples(false);
    setText('');
    startClip(u, 'text');
  };

  const statusLine = recording
    ? `${t('officer.say')}… ${formatNumber(seconds, lang)}`
    : phase === 'listening'
      ? t('officer.listening')
      : phase === 'understanding'
        ? t('officer.understanding')
        : t('officer.say');

  return (
    <Card className="p-4">
      <Tabs
        pill
        className="mb-3"
        tabs={[{ id: 'voice', label: t('officer.say') }, { id: 'text', label: t('officer.write') }]}
        active={mode}
        onChange={setMode}
      />
      {mode === 'voice' ? (
        <div className="flex items-center gap-4">
          <button
            type="button"
            className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-brand text-ink"
            style={{ border: '2px solid var(--color-brand-medium)' }}
            onPointerDown={startHold}
            onPointerUp={endHold}
            onPointerCancel={cancelHold}
            aria-label={t('officer.say')}
          >
            {recording ? <span className="absolute inset-0 animate-ping rounded-full bg-brand opacity-60" aria-hidden="true" /> : null}
            <Mic size={24} className="relative" />
          </button>
          <div className="min-w-0">
            <p className="sm font-medium text-ink" aria-live="polite">{statusLine}</p>
            <p className="xs mt-0.5 text-muted">{t('officer.sayPrompt')} {next.spoken}</p>
            {pending.length ? (
              <Badge tone="neutral" className="mt-1">
                {t('officer.pendingTranscription')} · {formatNumber(pending.length, lang)}
              </Badge>
            ) : null}
          </div>
        </div>
      ) : (
        <div>
          <Textarea
            value={text}
            onChange={(e) => { setText(e.target.value); setOnlySamples(false); }}
            placeholder={t('officer.typeSample')}
            aria-label={t('officer.write')}
          />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {utterances.map((u) => (
              <Chip key={u.id} active={text === u.spoken} onClick={() => { setText(u.spoken); setOnlySamples(false); }}>
                {u.spoken}
              </Chip>
            ))}
          </div>
          {onlySamples ? <Alert tone="warning" className="mt-2">{t('officer.onlySamples')}</Alert> : null}
          <Button size="sm" className="mt-3" disabled={!text.trim()} onClick={submitText}>
            {t('officer.submit')}
          </Button>
        </div>
      )}
      {ready ? (
        <VoiceConfirmation
          key={ready.id}
          clip={ready}
          centreId={centreId}
          source={sourceByClip.current[ready.id] || 'voice'}
        />
      ) : null}
    </Card>
  );
}