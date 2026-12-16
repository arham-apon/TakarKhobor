/**
 * Test harness: an in-memory PGlite database seeded with the full synthetic demo data,
 * the real Express app, and (by default) no AI client so every AI feature takes its
 * deterministic fallback. Tests can pass a fake Gemini client to exercise the AI paths.
 */
import request from 'supertest';
import { loadConfig } from '../src/config/env.js';
import { clock } from '../src/lib/clock.js';
import { createDb, migrate } from '../src/db/index.js';
import { createContext } from '../src/context.js';
import { createApp } from '../src/app.js';
import { loadModels } from '../src/ml/models.js';
import { seedDatabase, DEMO_PIN } from '../src/seed/load.js';
import { PostgresCheckpointer } from '../src/ai/checkpointer.js';

export const TODAY = '2026-12-22';
const silent = { info() {}, warn() {}, error() {}, debug() {}, child() { return silent; } };

export async function createTestApp({ aiClient = null, overrides = {} } = {}) {
  clock.setDhaka(TODAY, '10:15');
  const cfg = loadConfig({ NODE_ENV: 'test', LOG_LEVEL: 'silent', PGLITE_DIR: 'memory://', AI_DISABLED: aiClient === null, DEMO_RESET_SECRET: 'test-reset-secret-1', CRON_SECRET: 'test-cron-secret-1', ...overrides });
  const db = await createDb({ dir: 'memory://' });
  await migrate(db);
  await PostgresCheckpointer.setup(db);
  const seed = await seedDatabase(db, cfg, { models: loadModels(cfg, null), logger: null });
  const app = await createContext(cfg, { db, logger: silent, aiClient });
  const http = createApp(app);
  const tokens = {};
  const login = async (loginId) => {
    if (!tokens[loginId]) {
      const res = await request(http).post('/api/auth/login').send({ login_id: loginId, pin: DEMO_PIN });
      if (res.status !== 200) throw new Error(`login ${loginId} failed: ${res.status} ${JSON.stringify(res.body)}`);
      tokens[loginId] = res.body.data.token;
    }
    return tokens[loginId];
  };
  for (const id of ['fo-sirajganj-1', 'fo-sirajganj-2', 'bm-sirajganj', 'fo-sunamganj-1', 'fo-sunamganj-2', 'fo-sunamganj-3', 'bm-sunamganj']) await login(id);
  /** Returns the supertest request itself (so callers can chain .set(), .buffer() …). */
  const api = (method, path, { as, body, query } = {}) => {
    let req = request(http)[method](`/api${path}`);
    if (as) req = req.set('authorization', `Bearer ${tokens[as]}`);
    if (query) req = req.query(query);
    return body ? req.send(body) : req;
  };
  return { app, http, cfg, db, seed, login, api, close: () => db.close() };
}

/** A scripted stand-in for the Gemini client (same interface as src/ai/gemini.js). */
export function fakeGemini(handlers = {}) {
  const calls = [];
  return {
    calls,
    provider: 'gemini',
    async generateJson(args) {
      calls.push({ kind: 'json', ...args });
      const json = await (handlers.json ?? (() => ({})))(args);
      return { json, raw: JSON.stringify(json), usage: { input_tokens: 10, output_tokens: 10 } };
    },
    async transcribe(args) {
      calls.push({ kind: 'stt', ...args });
      return { text: (handlers.transcribe ?? (() => 'রহিমা খাতুন চারশো পঁচানব্বই দিয়েছে'))(args), usage: {} };
    },
    async speak(args) {
      calls.push({ kind: 'tts', ...args });
      return { dataUri: 'data:audio/mpeg;base64,AAAA', mime: 'audio/mpeg', bytes: 3, seconds: 1, usage: {} };
    },
  };
}
