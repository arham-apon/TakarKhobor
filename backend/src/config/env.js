/**
 * Environment loading and validation (blueprint 2.4).
 * The server refuses to start with a clear message when a value is malformed.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
export const BACKEND_ROOT = path.resolve(here, '..', '..');

dotenv.config({ path: path.join(BACKEND_ROOT, '.env'), quiet: true });

/** Read a variable case-insensitively (the local .env uses `Gemini_Api_Key`). */
function readVar(name) {
  if (process.env[name] !== undefined) return process.env[name];
  const key = Object.keys(process.env).find((k) => k.trim().toUpperCase() === name);
  return key ? process.env[key] : undefined;
}

const csv = (fallback) =>
  z
    .string()
    .default(fallback)
    .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));

const bool = (fallback) =>
  z
    .union([z.boolean(), z.string()])
    .default(fallback)
    .transform((v) => (typeof v === 'boolean' ? v : ['1', 'true', 'yes', 'on'].includes(v.toLowerCase())));

const num = (fallback) => z.coerce.number().default(fallback);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  APP_TIMEZONE: z.literal('Asia/Dhaka').default('Asia/Dhaka'),
  DATABASE_URL: z.string().optional(),
  PGLITE_DIR: z.string().default(path.join(BACKEND_ROOT, '.data', 'pglite')),
  JWT_SECRET: z.string().min(16).optional(),
  JWT_TTL_HOURS: num(12),
  CORS_ALLOWED_ORIGINS: csv('http://localhost:5173,http://127.0.0.1:5173,https://takarkhobor.vercel.app'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_TEXT_MODELS: csv('gemini-3.1-flash-lite,gemini-flash-latest,gemini-3.5-flash'),
  GEMINI_STT_MODELS: csv('gemini-3.1-flash-lite,gemini-flash-latest,gemini-3.5-transcribe'),
  GEMINI_TTS_MODELS: csv('gemini-3.8-flash-lite-tts,gemini-2.5-flash-preview-tts'),
  GEMINI_TTS_VOICE: z.string().default('Kore'),
  AI_DISABLED: bool(false),
  ALLOW_AI_FOR_REAL_DATA: bool(false),
  AI_MAX_CONCURRENCY: num(2),
  PASSBOOK_CODE_PREFIX: z.string().regex(/^[A-Z]{1,4}$/).default('TK'),
  CASH_VARIANCE_TOLERANCE_BDT: num(0),
  REPLAN_WEEKLY_CEILING_PCT: num(10),
  REPLAN_MAX_VOUCHERS_PER_CYCLE: num(2),
  MRA_SERVICE_CHARGE_CAP_PCT: num(24),
  MRA_MIN_GRACE_DAYS: num(15),
  MRA_LIQUIDITY_RESERVE_PCT: num(10),
  LLP_RATES: csv('1,5,25,75,100').transform((a) => a.map(Number)),
  CRON_SECRET: z.string().optional(),
  DEMO_RESET_SECRET: z.string().optional(),
  DEMO_TODAY: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  RISK_MODEL_PATH: z.string().default(path.join(BACKEND_ROOT, 'models', 'risk_model_v1.json')),
  GUARD_MODEL_PATH: z.string().default(path.join(BACKEND_ROOT, 'models', 'entry_guard_v1.json')),
  REPLAN_MODEL_PATH: z.string().default(path.join(BACKEND_ROOT, 'models', 'replan_classifier_v1.json')),
  GOLDEN_CASES_PATH: z.string().default(path.join(BACKEND_ROOT, 'models', 'golden_cases.json')),
});

export function loadConfig(overrides = {}) {
  const raw = {};
  for (const key of Object.keys(schema.shape)) {
    const v = readVar(key);
    if (v !== undefined && v !== '') raw[key] = v.trim();
  }
  Object.assign(raw, overrides);
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  const cfg = parsed.data;
  if (!cfg.JWT_SECRET) {
    if (cfg.NODE_ENV === 'production') throw new Error('Invalid environment configuration:\n  - JWT_SECRET: required in production');
    cfg.JWT_SECRET = crypto.createHash('sha256').update(`takarkhobor-dev-${BACKEND_ROOT}`).digest('hex');
    cfg.jwtSecretIsDevDefault = true;
  }
  if (cfg.LLP_RATES.length !== 5 || cfg.LLP_RATES.some((n) => !Number.isFinite(n))) {
    throw new Error('Invalid environment configuration:\n  - LLP_RATES: expected 5 comma-separated percentages');
  }
  cfg.aiEnabled = !cfg.AI_DISABLED && Boolean(cfg.GEMINI_API_KEY);
  return Object.freeze(cfg);
}

let current;
export function config() {
  if (!current) current = loadConfig();
  return current;
}
export function setConfig(cfg) {
  current = cfg;
}
