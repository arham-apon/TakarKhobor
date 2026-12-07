-- Derived read-only views (blueprint 4.3). Balances are never stored: they are computed from the ledger.
-- Effective-schedule allocation (amendments + oldest-first) lives in the single ledger engine
-- (src/domain/ledger.js); these views give the plain sums that the engine is cross-checked against.

-- Every ledger row with whether it has been reversed, and corrections attributed to their parent's day/officer.
CREATE VIEW v_ledger_effective AS
SELECT
  e.*,
  EXISTS (SELECT 1 FROM ledger_entries c WHERE c.parent_entry_id = e.id AND c.entry_type = 'correction_offset') AS reversed,
  COALESCE(e.offset_of_type, e.entry_type) AS money_type,
  COALESCE(p.collection_date, e.collection_date) AS attributed_date,
  COALESCE(p.officer_id, e.officer_id) AS attributed_officer_id
FROM ledger_entries e
LEFT JOIN ledger_entries p ON p.id = e.parent_entry_id;

-- Per loan: paid to date, savings balance, last payment date (today's view).
CREATE VIEW v_loan_totals AS
SELECT
  l.id AS loan_id,
  l.borrower_id,
  l.total_payable_bdt,
  COALESCE(SUM(v.amount_bdt) FILTER (WHERE v.money_type IN ('instalment_payment', 'short_payment')), 0)::int AS paid_to_date_bdt,
  COALESCE(SUM(v.amount_bdt) FILTER (WHERE v.money_type = 'savings_deposit'), 0)::int AS savings_balance_bdt,
  MAX(v.collection_date) FILTER (WHERE v.entry_type IN ('instalment_payment', 'short_payment') AND NOT v.reversed) AS last_payment_date,
  l.total_payable_bdt - COALESCE(SUM(v.amount_bdt) FILTER (WHERE v.money_type IN ('instalment_payment', 'short_payment')), 0)::int AS remaining_bdt
FROM loans l
LEFT JOIN v_ledger_effective v ON v.loan_id = l.id
GROUP BY l.id;

-- Officer × collection date: cash that should be in the officer's bag (payments + savings, after corrections).
CREATE VIEW v_officer_day_cash AS
SELECT
  attributed_officer_id AS officer_id,
  attributed_date AS collection_date,
  SUM(amount_bdt)::int AS cash_collected_bdt,
  COUNT(*) FILTER (WHERE entry_type <> 'correction_offset')::int AS entry_count
FROM v_ledger_effective
WHERE money_type IN ('instalment_payment', 'short_payment', 'savings_deposit')
GROUP BY attributed_officer_id, attributed_date;

-- Centre × collection date: collected Taka and counts by outcome.
CREATE VIEW v_centre_day_collection AS
SELECT
  centre_id,
  attributed_date AS collection_date,
  COALESCE(SUM(amount_bdt) FILTER (WHERE money_type IN ('instalment_payment', 'short_payment')), 0)::int AS collected_bdt,
  COUNT(*) FILTER (WHERE entry_type = 'instalment_payment' AND NOT reversed)::int AS count_paid,
  COUNT(*) FILTER (WHERE entry_type = 'short_payment' AND NOT reversed)::int AS count_partial,
  COUNT(*) FILTER (WHERE entry_type = 'missed_marker' AND NOT reversed)::int AS count_missed
FROM v_ledger_effective
GROUP BY centre_id, attributed_date;
