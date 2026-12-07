-- Tamper-proof history (blueprint 4.2). Payment rows and schedule amendments can never be
-- updated, deleted or truncated — by the app, by a bug, or by the database owner.
-- Mistakes are fixed by adding a correction_offset row (or a revocation amendment).

CREATE FUNCTION tk_block_ledger_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ledger_entries is append-only; add a correction_offset instead' USING ERRCODE = 'raise_exception';
END $$;

CREATE FUNCTION tk_block_amendment_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'schedule_amendments is append-only; add a revocation instead' USING ERRCODE = 'raise_exception';
END $$;

CREATE TRIGGER ledger_no_update_delete BEFORE UPDATE OR DELETE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION tk_block_ledger_change();
CREATE TRIGGER ledger_no_truncate BEFORE TRUNCATE ON ledger_entries
  FOR EACH STATEMENT EXECUTE FUNCTION tk_block_ledger_change();

CREATE TRIGGER amendments_no_update_delete BEFORE UPDATE OR DELETE ON schedule_amendments
  FOR EACH ROW EXECUTE FUNCTION tk_block_amendment_change();
CREATE TRIGGER amendments_no_truncate BEFORE TRUNCATE ON schedule_amendments
  FOR EACH STATEMENT EXECUTE FUNCTION tk_block_amendment_change();

-- The original schedule is also history: amendments change it, edits never do.
CREATE FUNCTION tk_block_schedule_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'repayment_schedule is append-only; add a schedule amendment instead' USING ERRCODE = 'raise_exception';
END $$;
CREATE TRIGGER schedule_no_update_delete BEFORE UPDATE OR DELETE ON repayment_schedule
  FOR EACH ROW EXECUTE FUNCTION tk_block_schedule_change();
CREATE TRIGGER schedule_no_truncate BEFORE TRUNCATE ON repayment_schedule
  FOR EACH STATEMENT EXECUTE FUNCTION tk_block_schedule_change();
