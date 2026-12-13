/**
 * In-memory audio helpers (blueprint 10.4 step 4): raw PCM → low-bitrate mono MP3 data URI.
 * Nothing is written to disk. WAV is the fallback if the MP3 encoder fails.
 */
import lamejs from '@breezystack/lamejs';

const MAX_AUDIO_BYTES = 400 * 1024;

/** Linear-interpolation resample of 16-bit mono samples. */
function resample(samples, from, to) {
  if (from === to) return samples;
  const n = Math.floor((samples.length * to) / from);
  const out = new Int16Array(n);
  const step = from / to;
  for (let i = 0; i < n; i += 1) {
    const x = i * step;
    const j = Math.floor(x);
    const f = x - j;
    const a = samples[j] ?? 0;
    const b = samples[j + 1] ?? a;
    out[i] = Math.round(a + (b - a) * f);
  }
  return out;
}

/**
 * PCM → MP3 data URI. lamejs garbles MPEG-2 rates (16/22.05/24 kHz: a speech clip comes out as
 * noise), so the audio is resampled to 48 kHz MPEG-1 first. Verified by round-tripping Gemini
 * TTS output through Gemini speech-to-text.
 */
export function pcmToMp3DataUri(pcm, sampleRate = 24000) {
  const raw = new Int16Array(Math.floor(pcm.length / 2));
  for (let i = 0; i < raw.length; i += 1) raw[i] = pcm.readInt16LE(i * 2);
  const seconds = raw.length / sampleRate;
  try {
    const Encoder = lamejs.Mp3Encoder ?? lamejs.default?.Mp3Encoder;
    const OUT_RATE = 48000;
    const samples = resample(raw, sampleRate, OUT_RATE);
    const enc = new Encoder(1, OUT_RATE, 48);
    const chunks = [];
    const block = 1152;
    for (let i = 0; i < samples.length; i += block) {
      const buf = enc.encodeBuffer(samples.slice(i, i + block));
      if (buf.length) chunks.push(Buffer.from(buf));
    }
    const end = enc.flush();
    if (end.length) chunks.push(Buffer.from(end));
    const mp3 = Buffer.concat(chunks);
    if (mp3.length > MAX_AUDIO_BYTES) throw new Error('audio too large');
    return { dataUri: `data:audio/mpeg;base64,${mp3.toString('base64')}`, mime: 'audio/mpeg', bytes: mp3.length, seconds };
  } catch (err) {
    if (err.message === 'audio too large') throw err;
    const wav = pcmToWav(pcm, sampleRate);
    return { dataUri: `data:audio/wav;base64,${wav.toString('base64')}`, mime: 'audio/wav', bytes: wav.length, seconds };
  }
}

export function pcmToWav(pcm, sampleRate = 24000) {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

/**
 * Normalise what a TTS model returns into { pcm, rate }: some models send raw 16-bit PCM
 * (audio/L16;rate=24000), others a complete WAV file (audio/wav) whose header must not be
 * encoded as samples.
 */
export function toPcm(buf, mime = '') {
  if (buf.length > 44 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE') {
    let rate = 24000;
    let channels = 1;
    let off = 12;
    while (off + 8 <= buf.length) {
      const id = buf.toString('ascii', off, off + 4);
      const size = buf.readUInt32LE(off + 4);
      if (id === 'fmt ') {
        channels = buf.readUInt16LE(off + 10);
        rate = buf.readUInt32LE(off + 12);
      }
      if (id === 'data') {
        let pcm = buf.subarray(off + 8, Math.min(buf.length, off + 8 + size));
        if (channels === 2) {
          const mono = Buffer.alloc(pcm.length / 2);
          for (let i = 0; i < mono.length / 2; i += 1) mono.writeInt16LE((pcm.readInt16LE(i * 4) + pcm.readInt16LE(i * 4 + 2)) >> 1, i * 2);
          pcm = mono;
        }
        return { pcm: Buffer.from(pcm), rate };
      }
      off += 8 + size + (size % 2);
    }
  }
  const rate = Number(/rate=(\d+)/.exec(mime)?.[1] ?? 24000);
  return { pcm: Buffer.from(buf), rate };
}
