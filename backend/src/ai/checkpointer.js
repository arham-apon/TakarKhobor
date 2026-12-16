/**
 * PostgreSQL-backed LangGraph checkpointer (blueprint 13.1).
 * It reuses MemorySaver's well-tested logic for reading and ordering checkpoints, and persists each
 * thread's serialized checkpoints + pending writes to the `lg_checkpoint_threads` table after every
 * change. Threads are hydrated lazily from the database, so a paused plan survives server restarts.
 * (The official @langchain/langgraph-checkpoint-postgres package needs a node-postgres pool; this works
 * on both PGlite and Neon through the same database adapter.)
 */
import { MemorySaver } from '@langchain/langgraph';

const B64 = '__b64';
const replacer = (_k, v) => (v instanceof Uint8Array ? { [B64]: Buffer.from(v).toString('base64') } : v);
const reviver = (_k, v) => (v && typeof v === 'object' && typeof v[B64] === 'string' ? new Uint8Array(Buffer.from(v[B64], 'base64')) : v);

export class PostgresCheckpointer extends MemorySaver {
  constructor(db) {
    super();
    this.db = db;
    this.loaded = new Set();
    this.locks = new Map();
  }

  static async setup(db) {
    await db.exec(`CREATE TABLE IF NOT EXISTS lg_checkpoint_threads (
      thread_id text PRIMARY KEY,
      storage text NOT NULL,
      writes text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    return new PostgresCheckpointer(db);
  }

  async hydrate(threadId) {
    if (!threadId || this.loaded.has(threadId)) return;
    const row = await this.db.maybe('SELECT storage, writes FROM lg_checkpoint_threads WHERE thread_id = $1', [threadId]);
    if (row) {
      this.storage[threadId] = Object.assign(Object.create(null), JSON.parse(row.storage, reviver));
      for (const [k, v] of Object.entries(JSON.parse(row.writes, reviver))) this.writes[k] = Object.assign(Object.create(null), v);
    }
    this.loaded.add(threadId);
  }

  async persist(threadId) {
    const prev = this.locks.get(threadId) ?? Promise.resolve();
    const next = prev.then(async () => {
      const writes = {};
      for (const [k, v] of Object.entries(this.writes)) if (JSON.parse(k)[0] === threadId) writes[k] = v;
      await this.db.query(
        `INSERT INTO lg_checkpoint_threads (thread_id, storage, writes, updated_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (thread_id) DO UPDATE SET storage = EXCLUDED.storage, writes = EXCLUDED.writes, updated_at = now()`,
        [threadId, JSON.stringify(this.storage[threadId] ?? {}, replacer), JSON.stringify(writes, replacer)],
      );
    });
    this.locks.set(threadId, next.catch(() => {}));
    return next;
  }

  async getTuple(config) {
    await this.hydrate(config.configurable?.thread_id);
    return super.getTuple(config);
  }

  async *list(config, options) {
    await this.hydrate(config.configurable?.thread_id);
    yield* super.list(config, options);
  }

  async put(config, checkpoint, metadata) {
    const threadId = config.configurable?.thread_id;
    await this.hydrate(threadId);
    const out = await super.put(config, checkpoint, metadata);
    await this.persist(threadId);
    return out;
  }

  async putWrites(config, writes, taskId, taskPath) {
    const threadId = config.configurable?.thread_id;
    await this.hydrate(threadId);
    await super.putWrites(config, writes, taskId, taskPath);
    await this.persist(threadId);
  }

  async deleteThread(threadId) {
    await super.deleteThread(threadId);
    this.loaded.delete(threadId);
    await this.db.query('DELETE FROM lg_checkpoint_threads WHERE thread_id = $1', [threadId]);
  }

  /** Retention (13.1 step 4): drop threads not touched for `days` days. */
  async cleanup(days = 14) {
    const rows = await this.db.many(`DELETE FROM lg_checkpoint_threads WHERE updated_at < now() - ($1 || ' days')::interval RETURNING thread_id`, [String(days)]);
    for (const r of rows) {
      delete this.storage[r.thread_id];
      this.loaded.delete(r.thread_id);
    }
    return rows.length;
  }

  /** Forget the in-memory copy (used by tests to prove restart-safety). */
  forgetMemory() {
    for (const k of Object.keys(this.storage)) delete this.storage[k];
    for (const k of Object.keys(this.writes)) delete this.writes[k];
    this.loaded.clear();
  }
}
