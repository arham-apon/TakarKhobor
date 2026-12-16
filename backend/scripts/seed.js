#!/usr/bin/env node
/** Recreate the database and load the synthetic demo branches (all data is labelled sample). */
import pino from 'pino';
import { config } from '../src/config/env.js';
import { clock } from '../src/lib/clock.js';
import { createDb, dropAll, migrate } from '../src/db/index.js';
import { loadModels } from '../src/ml/models.js';
import { seedDatabase, DEMO_PIN } from '../src/seed/load.js';
import { PostgresCheckpointer } from '../src/ai/checkpointer.js';

const cfg = config();
if (cfg.DEMO_TODAY) clock.pinToday(cfg.DEMO_TODAY);
const logger = pino({ level: 'info', transport: { target: 'pino-pretty', options: { colorize: true, ignore: 'pid,hostname' } } });
const db = await createDb({ url: cfg.DATABASE_URL, dir: cfg.PGLITE_DIR });
await dropAll(db);
await migrate(db);
await PostgresCheckpointer.setup(db);
const models = loadModels(cfg, logger);
const out = await seedDatabase(db, cfg, { models, logger });
console.log(JSON.stringify(out, null, 2));
console.log(`\nDemo logins (PIN ${DEMO_PIN}): fo-sirajganj-1, fo-sirajganj-2, bm-sirajganj, fo-sunamganj-1..3, bm-sunamganj`);
await db.close();
