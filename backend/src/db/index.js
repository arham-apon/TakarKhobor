/**
 * Database adapter. Real PostgreSQL in both modes:
 *  - DATABASE_URL set  → node-postgres pool (Neon, local Postgres, Docker…)
 *  - otherwise         → PGlite (PostgreSQL 17 compiled to WASM), stored in PGLITE_DIR,
 *                        or fully in memory with "memory://" (tests).
 * Every repository receives a "queryable" (`q`) so the same code runs inside or outside a transaction.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const OID = { INT8: 20, NUMERIC: 1700, DATE: 1082 };

function wrap(raw) {
  const q = {
    async query(text, params = []) {
      const res = await raw(text, params);
      return { rows: res.rows, rowCount: res.rowCount ?? res.affectedRows ?? res.rows.length };
    },
    async many(text, params) {
      return (await q.query(text, params)).rows;
    },
    async maybe(text, params) {
      return (await q.query(text, params)).rows[0] ?? null;
    },
    async one(text, params) {
      const row = (await q.query(text, params)).rows[0];
      if (!row) throw new Error(`Expected one row: ${text.slice(0, 80)}`);
      return row;
    },
  };
  return q;
}

async function createPglite(dir) {
  const { PGlite } = await import('@electric-sql/pglite');
  const parsers = { [OID.INT8]: Number, [OID.NUMERIC]: Number, [OID.DATE]: (v) => v };
  let target;
  if (!dir || dir === 'memory://') target = undefined;
  else {
    fs.mkdirSync(dir, { recursive: true });
    target = dir;
  }
  const pg = target ? new PGlite(target, { parsers }) : new PGlite({ parsers });
  await pg.waitReady;
  const base = wrap((t, p) => pg.query(t, p));
  return {
    kind: 'pglite',
    ...base,
    exec: (sql) => pg.exec(sql),
    /** PGlite runs one statement at a time, so transactions are naturally serialised. */
    tx: (fn) => pg.transaction(async (tx) => fn(wrap((t, p) => tx.query(t, p)))),
    close: () => pg.close(),
  };
}

async function createPg(url) {
  const { default: pg } = await import('pg');
  pg.types.setTypeParser(OID.INT8, Number);
  pg.types.setTypeParser(OID.NUMERIC, Number);
  pg.types.setTypeParser(OID.DATE, (v) => v);
  const pool = new pg.Pool({ connectionString: url, max: 5, ssl: /sslmode=require|neon\.tech/.test(url) ? { rejectUnauthorized: false } : undefined });
  const base = wrap((t, p) => pool.query(t, p));
  return {
    kind: 'pg',
    ...base,
    exec: (sql) => pool.query(sql),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const out = await fn(wrap((t, p) => client.query(t, p)));
        await client.query('COMMIT');
        return out;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function createDb({ url, dir } = {}) {
  return url ? createPg(url) : createPglite(dir);
}

/** Apply ordered SQL migrations once each (tracked in schema_migrations). */
export async function migrate(db) {
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const dir = path.join(here, 'migrations');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  const done = new Set((await db.many('SELECT name FROM schema_migrations')).map((r) => r.name));
  const applied = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    await db.exec(sql);
    await db.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    applied.push(file);
  }
  return applied;
}

/** Drop everything (used only by the demo reset and tests — recreates the database, never bypasses triggers). */
export async function dropAll(db) {
  await db.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
}
