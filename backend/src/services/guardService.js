/**
 * Builds the in-memory Entry Guard runtime at startup by replaying the ledger (11.4 step 7),
 * so every later sync check costs microseconds and matches what the seed flagged.
 */
import { replayGuard } from '../ml/guardEngine.js';

export async function primeGuardRuntime(db, model) {
  if (!model) return null;
  const rows = await db.many(
    `SELECT e.id, e.officer_id, e.loan_id, e.borrower_id, e.centre_id, e.entry_type, e.amount_bdt, e.recorded_at_device, e.collection_date, l.weekly_instalment_bdt AS weekly,
            EXISTS (SELECT 1 FROM entry_guard_flags f WHERE f.ledger_entry_id = e.id AND f.layer = 'rules') AS rule_flagged,
            EXISTS (SELECT 1 FROM disaster_events d WHERE d.centre_id = e.centre_id AND e.collection_date >= d.starts_on AND (d.ends_on IS NULL OR e.collection_date <= d.ends_on)) AS in_disaster
       FROM ledger_entries e JOIN loans l ON l.id = e.loan_id
      WHERE e.entry_type <> 'correction_offset'`,
  );
  const exclude = new Set(rows.filter((r) => r.rule_flagged).map((r) => r.id));
  const { runtime } = replayGuard({
    model,
    entries: rows,
    enrich: (e) => ({ weekly: e.weekly, inDisaster: e.in_disaster }),
    exclude,
  });
  return runtime;
}
