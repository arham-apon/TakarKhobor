/**
 * Startup (blueprint 6.4 / 11.4): config → clock pin → DB + migrations → models (golden self-test)
 * → Entry Guard runtime → AI router → checkpointer → HTTP. Shuts down cleanly on SIGINT/SIGTERM.
 */
import { config } from './config/env.js';
import { clock } from './lib/clock.js';
import { createContext, createLogger } from './context.js';
import { createApp } from './app.js';

const cfg = config();
const logger = createLogger(cfg);
if (cfg.DEMO_TODAY) clock.pinToday(cfg.DEMO_TODAY);
if (cfg.jwtSecretIsDevDefault) logger.warn('JWT_SECRET not set — using a development-only secret');

const app = await createContext(cfg, { logger });
const borrowers = await app.db.maybe('SELECT count(*)::int AS n FROM borrowers');
if (!borrowers?.n) logger.warn('database is empty — run `npm run seed` (or `npm run setup`) first');

const http = createApp(app).listen(cfg.PORT, () => {
  logger.info(
    {
      port: cfg.PORT,
      business_date: clock.today(),
      db: cfg.DATABASE_URL ? 'postgres' : 'pglite',
      ai: app.ai.enabled() ? 'gemini' : 'disabled',
      models: Object.fromEntries(Object.entries(app.models.status).map(([k, v]) => [k, v.available ? v.version : 'unavailable'])),
      borrowers: borrowers?.n ?? 0,
    },
    'TakarKhobor API ready',
  );
});

let closing = false;
async function shutdown(signal) {
  if (closing) return;
  closing = true;
  logger.info({ signal }, 'shutting down');
  http.close();
  try {
    await app.db.close?.();
  } catch (err) {
    logger.warn({ err: err.message }, 'db close failed');
  }
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
