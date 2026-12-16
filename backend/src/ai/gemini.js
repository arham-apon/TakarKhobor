/**
 * Thin Google Gemini client (Google AI Studio key, `@google/genai`).
 * Three capabilities: structured JSON text, speech-to-text, text-to-speech (PCM → MP3 in memory).
 * The API key is sent as a header by the SDK; it never appears in URLs or logs.
 */
import { GoogleGenAI } from '@google/genai';
import { pcmToMp3DataUri, toPcm } from './audio.js';

export class GeminiCallError extends Error {
  constructor(kind, message, status = null) {
    super(message);
    this.kind = kind; // rate_limited | unavailable | timeout | error | invalid_output
    this.status = status;
  }
}

function classify(err) {
  if (err instanceof GeminiCallError) return err;
  const status = err?.status ?? err?.code ?? null;
  const msg = String(err?.message ?? err).slice(0, 300);
  if (err?.name === 'AbortError' || /aborted|timeout/i.test(msg)) return new GeminiCallError('timeout', msg, status);
  if (status === 429 || /RESOURCE_EXHAUSTED|quota/i.test(msg)) return new GeminiCallError('rate_limited', msg, 429);
  if (status === 503 || status === 502 || status === 504 || /UNAVAILABLE|overloaded|high demand/i.test(msg)) return new GeminiCallError('unavailable', msg, status ?? 503);
  if (status === 404) return new GeminiCallError('unavailable', msg, 404);
  return new GeminiCallError('error', msg, status);
}

async function withTimeout(ms, fn) {
  const controller = new AbortController();
  let timer;
  try {
    return await Promise.race([
      fn(controller.signal),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new GeminiCallError('timeout', `timed out after ${ms} ms`));
        }, ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function createGeminiClient({ apiKey }) {
  // v1beta carries speechConfig (TTS) and the -latest aliases; v1 rejects both
  const ai = new GoogleGenAI({ apiKey, apiVersion: 'v1beta' });
  const usage = (res) => ({ input_tokens: res?.usageMetadata?.promptTokenCount ?? null, output_tokens: res?.usageMetadata?.candidatesTokenCount ?? null });

  return {
    provider: 'gemini',

    /** Structured JSON generation. Returns { json, raw, usage }. */
    async generateJson({ model, system, user, jsonSchema, timeoutMs = 12000, temperature = 0.2 }) {
      try {
        const res = await withTimeout(timeoutMs, (signal) =>
          ai.models.generateContent({
            model,
            contents: [{ role: 'user', parts: [{ text: user }] }],
            config: {
              systemInstruction: system,
              temperature,
              responseMimeType: 'application/json',
              responseJsonSchema: jsonSchema,
              abortSignal: signal,
            },
          }),
        );
        const raw = res.text ?? '';
        let json;
        try {
          json = JSON.parse(raw);
        } catch {
          throw new GeminiCallError('invalid_output', 'model did not return JSON');
        }
        return { json, raw, usage: usage(res) };
      } catch (err) {
        throw classify(err);
      }
    },

    /** Bangla speech-to-text. `prompt` carries the centre's first names to steer spelling (9.2 step 2). */
    async transcribe({ model, audio, mimeType, prompt, timeoutMs = 12000 }) {
      try {
        const res = await withTimeout(timeoutMs, (signal) =>
          ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [{ inlineData: { mimeType, data: Buffer.from(audio).toString('base64') } }, { text: prompt }],
              },
            ],
            config: { temperature: 0, abortSignal: signal },
          }),
        );
        // transcription models put the text in an audioTranscription part instead of a text part
        const parts = res.candidates?.[0]?.content?.parts ?? [];
        const text = parts.map((p) => p.text ?? p.audioTranscription?.text ?? p.transcription?.text ?? '').join(' ').trim();
        if (!text) throw new GeminiCallError('invalid_output', 'empty transcript');
        // the officer speaks Bangla (or Banglish): a transcript in another script is a model error
        if (!/[\u0980-\u09FF]|[A-Za-z]/.test(text) || /[\u0900-\u0963\u0966-\u097F]/.test(text)) throw new GeminiCallError('invalid_output', 'transcript not in Bangla script');
        return { text, usage: usage(res) };
      } catch (err) {
        throw classify(err);
      }
    },

    /** Bangla TTS → { dataUri, mime, bytes }. Gemini returns 24 kHz 16-bit mono PCM; we encode MP3 in memory. */
    async speak({ model, text, voice = 'Kore', timeoutMs = 15000 }) {
      try {
        const res = await withTimeout(timeoutMs, (signal) =>
          ai.models.generateContent({
            model,
            contents: [{ role: 'user', parts: [{ text: `Read this Bangla message aloud in a calm, warm, clear voice:\n${text}` }] }],
            config: {
              responseModalities: ['AUDIO'],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
              abortSignal: signal,
            },
          }),
        );
        const part = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data);
        if (!part) throw new GeminiCallError('invalid_output', 'no audio in response');
        const { pcm, rate } = toPcm(Buffer.from(part.inlineData.data, 'base64'), part.inlineData.mimeType ?? 'audio/L16;rate=24000');
        return { ...pcmToMp3DataUri(pcm, rate), usage: usage(res) };
      } catch (err) {
        throw classify(err);
      }
    },
  };
}
