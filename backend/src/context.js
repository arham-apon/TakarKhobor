/**
 * Builds the application context shared by every route and service:
 * { db, cfg, models, guard, ai, checkpointer, visitPlanGraph, logger }.
 */
import pino from 'pino';
import { createDb, migrate } from './db/index.js';
import { loadModels } from './ml/models.js';
import { primeGuardRuntime } from './services/guardService.js';
import { createGeminiClient } from './ai/gemini.js';
import { createRouter } from './ai/router.js';
import { PostgresCheckpointer } from './ai/checkpointer.js';
import { buildVisitPlanGraph } from './ai/graphs/visitPlan.js';

export function createLogger(cfg) {
  return pino({
    level: cfg.LOG_LEVEL,
    redact: { paths: ['req.headers.authorization', 'req.headers["x-cron-secret"]', 'req.headers["x-goog-api-key"]', 'req.body.pin', 'req.body.reset_secret', '*.apiKey', '*.GEMINI_API_KEY'], censor: '[redacted]' },
  });
}

export async function createContext(cfg, { db = null, logger = null, aiClient = undefined } = {}) {
  const log = logger ?? createLogger(cfg);
  const database = db ?? (await createDb({ url: cfg.DATABASE_URL, dir: cfg.PGLITE_DIR }));
  await migrate(database);
  const app = { cfg, db: database, logger: log };
  app.models = loadModels(cfg, log);
  app.guard = await primeGuardRuntime(database, app.models.guard).catch((err) => {
    log.error({ err: err.message }, 'Entry Guard runtime could not be primed — model layer off');
    return null;
  });
  const client = aiClient !== undefined ? aiClient : cfg.aiEnabled ? createGeminiClient({ apiKey: cfg.GEMINI_API_KEY, voice: cfg.GEMINI_TTS_VOICE }) : null;
  app.ai = createRouter({ db: database, cfg, client, logger: log });
  app.checkpointer = await PostgresCheckpointer.setup(database);
  app.visitPlanGraph = buildVisitPlanGraph(app, app.checkpointer);
  app.readiness = () => ({
    db: true,
    models: app.models.status,
    degraded: app.models.degraded,
    entry_guard_runtime: Boolean(app.guard),
    checkpointer: Boolean(app.checkpointer),
    ai: { enabled: app.ai.enabled(), circuit: app.ai.circuitStates() },
  });
  /** Re-read everything that depends on table contents (after a demo reset). */
  app.reprime = async () => {
    app.guard = await primeGuardRuntime(database, app.models.guard).catch(() => null);
    app.checkpointer.forgetMemory?.();
  };
  return app;
}
