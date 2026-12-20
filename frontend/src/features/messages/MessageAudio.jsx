import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Volume2 } from 'lucide-react';
import { useRepo } from '@/data/hooks';
import { Button } from '@/components/Button';
import { AudioPlayer } from '@/components/Media';

/**
 * Voice message playback. Demo: the bundled sample tone. Live: the server makes the
 * Bangla voice with Gemini TTS on first request (cached after that).
 */
export function MessageAudio({ message, fallback = null }) {
  const { t } = useTranslation();
  const repo = useRepo();
  const [state, setState] = useState({ src: message.audio || null, busy: false, failed: false });

  if (state.src) return <div className="mt-3"><AudioPlayer src={state.src} label={t('borrower.audioLabel')} /></div>;
  if (!repo.live || message.channel !== 'voice') return fallback;

  const load = async () => {
    setState({ src: null, busy: true, failed: false });
    try {
      const out = await repo.messageAudio(message.id);
      setState({ src: out.audio_data_uri || null, busy: false, failed: !out.audio_data_uri });
    } catch {
      setState({ src: null, busy: false, failed: true });
    }
  };

  return (
    <div className="mt-3">
      <Button size="sm" variant="secondary" disabled={state.busy} onClick={load}>
        <Volume2 size={16} /> {state.busy ? t('live.audioLoading') : t('live.audioLoad')}
      </Button>
      {state.failed ? <p className="xs mt-1 text-warning-strong">{t('live.audioUnavailable')}</p> : null}
    </div>
  );
}
