/**
 * The single AI router (blueprint 6.3). Every AI call goes through here:
 *  - model chain (Gemini models in order), per-model circuit breaker, one retry for network/5xx,
 *  - concurrency gate (AI_MAX_CONCURRENCY for text, the same for STT/TTS),
 *  - sample-data rule: data is sent only when every record is sample data (or ALLOW_AI_FOR_REAL_DATA),
 *  - every attempt is written to ai_call_log,
 *  - output is re-validated with Zod (the model's promise to follow a schema is not trusted),
 *  - a typed failure lets each feature fall back to its deterministic path.
 */
import { z } from 'zod';

class Semaphore {
  constructor(n) {
    this.n = n;
    this.active = 0;
    this.waiting = [];
  }
  async run(fn) {
    if (this.active >= this.n) await new Promise((r) => this.waiting.push(r));
    this.active += 1;
    try {
      return await fn();
    } finally {
      this.active -= 1;
      this.waiting.shift()?.();
    }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Gemini's schema subset: drop $schema and the ±2^53 bounds zod adds to .int(). */
export function cleanSchema(node) {
  if (Array.isArray(node)) return node.map(cleanSchema);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (k === '$schema') continue;
    if ((k === 'maximum' || k === 'minimum') && Math.abs(v) >= Number.MAX_SAFE_INTEGER) continue;
    out[k] = cleanSchema(v);
  }
  return out;
}

export class AiFailure extends Error {
  constructor(reason, attempts) {
    super(`AI unavailable: ${reason}`);
    this.reason = reason;
    this.attempts = attempts;
  }
}

export function createRouter({ db, cfg, client, logger, now = () => Date.now() }) {
  const gates = { text: new Semaphore(cfg.AI_MAX_CONCURRENCY), stt: new Semaphore(cfg.AI_MAX_CONCURRENCY), tts: new Semaphore(cfg.AI_MAX_CONCURRENCY) };
  const breakers = new Map(); // model -> { coolingUntil, consecutiveErrors, last }

  const breaker = (model) => {
    if (!breakers.has(model)) breakers.set(model, { coolingUntil: 0, consecutiveErrors: 0, last: null });
    return breakers.get(model);
  };

  async function log(row) {
    try {
      await db.query(
        `INSERT INTO ai_call_log (feature, provider, model, latency_ms, input_tokens, output_tokens, outcome, error_detail, all_sample)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [row.feature, row.provider, row.model, row.latency_ms, row.input_tokens ?? null, row.output_tokens ?? null, row.outcome, row.error_detail ?? null, row.all_sample],
      );
    } catch (err) {
      logger?.warn({ err: err.message }, 'ai_call_log insert failed');
    }
  }

  function onFailure(model, kind) {
    const b = breaker(model);
    b.consecutiveErrors += 1;
    b.last = kind;
    if (kind === 'rate_limited' || kind === 'unavailable' || b.consecutiveErrors >= 3) b.coolingUntil = now() + 60_000;
  }
  function onSuccess(model) {
    const b = breaker(model);
    b.consecutiveErrors = 0;
    b.coolingUntil = 0;
    b.last = 'ok';
  }

  /**
   * Generic chain runner. `attempt(model)` performs one call and returns { value, usage }.
   * `validate(value)` returns the validated value or throws (→ invalid_output, next model).
   */
  async function runChain({ feature, models, allSample, gate, attempt, validate = (v) => v, budgetMs = 25000 }) {
    const attempts = [];
    if (!cfg.aiEnabled || !client) {
      attempts.push({ model: '-', outcome: 'unavailable' });
      throw new AiFailure(cfg.AI_DISABLED ? 'ai_disabled' : 'no_api_key', attempts);
    }
    if (!allSample && !cfg.ALLOW_AI_FOR_REAL_DATA) {
      await log({ feature, provider: 'gemini', model: models[0] ?? '-', latency_ms: 0, outcome: 'skipped_real_data', all_sample: false });
      throw new AiFailure('real_data_not_allowed', [{ model: '-', outcome: 'skipped_real_data' }]);
    }
    const started = now();
    for (const model of models) {
      if (now() - started > budgetMs) break;
      if (breaker(model).coolingUntil > now()) {
        attempts.push({ model, outcome: 'cooling' });
        continue;
      }
      for (let tryNo = 0; tryNo < 2; tryNo += 1) {
        const t0 = now();
        try {
          const out = await gates[gate].run(() => attempt(model));
          let value;
          try {
            value = validate(out.value);
          } catch (verr) {
            const detail = verr instanceof z.ZodError ? verr.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ').slice(0, 300) : String(verr.message).slice(0, 300);
            await log({ feature, provider: 'gemini', model, latency_ms: now() - t0, ...out.usage, outcome: 'invalid_output', error_detail: detail, all_sample: allSample });
            attempts.push({ model, outcome: 'invalid_output' });
            break; // never retry the same prompt on the same model after a validation failure
          }
          onSuccess(model);
          await log({ feature, provider: 'gemini', model, latency_ms: now() - t0, ...out.usage, outcome: 'ok', all_sample: allSample });
          attempts.push({ model, outcome: 'ok' });
          return { value, model, provider: 'gemini', attempts, usage: out.usage };
        } catch (err) {
          const kind = err.kind ?? 'error';
          await log({ feature, provider: 'gemini', model, latency_ms: now() - t0, outcome: kind === 'invalid_output' ? 'invalid_output' : kind, error_detail: String(err.message).slice(0, 300), all_sample: allSample });
          attempts.push({ model, outcome: kind });
          onFailure(model, kind);
          const retryable = kind === 'error' && (err.status === null || err.status >= 500);
          if (retryable && tryNo === 0) {
            await sleep(300 + Math.floor(Math.random() * 500));
            continue;
          }
          break;
        }
      }
    }
    throw new AiFailure('all_models_failed', attempts);
  }

  return {
    /** Structured JSON call validated against a Zod schema. */
    async json({ feature, schema, system, user, allSample, timeoutMs = 12000 }) {
      const jsonSchema = cleanSchema(z.toJSONSchema(schema, { target: 'draft-7' }));
      return runChain({
        feature,
        models: cfg.GEMINI_TEXT_MODELS,
        allSample,
        gate: 'text',
        budgetMs: Math.min(25000, timeoutMs * 2.5),
        attempt: async (model) => {
          const r = await client.generateJson({ model, system, user, jsonSchema, timeoutMs });
          return { value: r.json, usage: r.usage };
        },
        validate: (v) => schema.parse(v),
      });
    },

    async transcribe({ feature = 'voice_transcribe', audio, mimeType, prompt, allSample, timeoutMs = 12000 }) {
      return runChain({
        feature,
        models: cfg.GEMINI_STT_MODELS,
        allSample,
        gate: 'stt',
        attempt: async (model) => {
          const r = await client.transcribe({ model, audio, mimeType, prompt, timeoutMs });
          return { value: r.text, usage: r.usage };
        },
        validate: (t) => z.string().min(1).max(600).parse(t),
      });
    },

    async speak({ feature = 'voice_tts', text, allSample, timeoutMs = 15000 }) {
      return runChain({
        feature,
        models: cfg.GEMINI_TTS_MODELS,
        allSample,
        gate: 'tts',
        attempt: async (model) => {
          const r = await client.speak({ model, text, voice: cfg.GEMINI_TTS_VOICE, timeoutMs });
          return { value: r, usage: r.usage };
        },
      });
    },

    circuitStates() {
      const out = {};
      for (const m of [...cfg.GEMINI_TEXT_MODELS, ...cfg.GEMINI_STT_MODELS, ...cfg.GEMINI_TTS_MODELS]) {
        const b = breaker(m);
        out[m] = { state: b.coolingUntil > now() ? 'cooling' : 'closed', last: b.last, cooling_seconds: Math.max(0, Math.round((b.coolingUntil - now()) / 1000)) };
      }
      return out;
    },
    enabled: () => Boolean(cfg.aiEnabled && client),
  };
}
