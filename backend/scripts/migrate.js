#!/usr/bin/env node
/** Apply pending SQL migrations to the configured database (PGlite dir or DATABASE_URL). */
import { config } from '../src/config/env.js';
import { createDb, migrate } from '../src/db/index.js';

const cfg = config();
const db = await createDb({ url: cfg.DATABASE_URL, dir: cfg.PGLITE_DIR });
const applied = await migrate(db);
console.log(applied.length ? `Applied: ${applied.join(', ')}` : 'Database is up to date.');
await db.close();
