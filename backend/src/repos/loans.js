/** Repository: loans, schedules, amendments and ledger rows (reads + append-only inserts). */

const groupBy = (rows, key) => {
  const m = new Map();
  for (const r of rows) {
    if (!m.has(r[key])) m.set(r[key], []);
    m.get(r[key]).push(r);
  }
  return m;
};

/** Load everything needed to compute loan state for a set of loans (one query per table). */
export async function loadLoanBundles(q, { branchId = null, loanIds = null, centreIds = null, status = 'active' } = {}) {
  const where = [];
  const params = [];
  if (status) {
    params.push(status);
    where.push(`l.status = $${params.length}`);
  }
  if (branchId) {
    params.push(branchId);
    where.push(`c.branch_id = $${params.length}`);
  }
  if (loanIds) {
    params.push(loanIds);
    where.push(`l.id = ANY($${params.length}::uuid[])`);
  }
  if (centreIds) {
    params.push(centreIds);
    where.push(`c.id = ANY($${params.length}::uuid[])`);
  }
  const loans = await q.many(
    `SELECT l.*, row_to_json(b.*) AS borrower, row_to_json(c.*) AS centre
       FROM loans l JOIN borrowers b ON b.id = l.borrower_id JOIN centres c ON c.id = b.centre_id
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY c.code, b.member_no`,
    params,
  );
  if (!loans.length) return [];
  const ids = loans.map((l) => l.id);
  const [schedule, amendments, entries] = await Promise.all([
    q.many('SELECT loan_id, week_no, due_date, amount_due_bdt FROM repayment_schedule WHERE loan_id = ANY($1::uuid[]) ORDER BY loan_id, week_no', [ids]),
    q.many('SELECT * FROM schedule_amendments WHERE loan_id = ANY($1::uuid[]) ORDER BY approved_at, id', [ids]),
    q.many(
      `SELECT id, client_tx_id, loan_id, borrower_id, centre_id, officer_id, week_no, entry_type, amount_bdt, offset_of_type, parent_entry_id,
              stated_remaining_bdt, source, recorded_at_device, received_at_server, collection_date, device_id, note
         FROM ledger_entries WHERE loan_id = ANY($1::uuid[]) ORDER BY received_at_server, id`,
      [ids],
    ),
  ]);
  const s = groupBy(schedule, 'loan_id');
  const a = groupBy(amendments, 'loan_id');
  const e = groupBy(entries, 'loan_id');
  return loans.map(({ borrower, centre, ...loan }) => ({
    loan,
    borrower,
    centre,
    schedule: s.get(loan.id) ?? [],
    amendments: a.get(loan.id) ?? [],
    entries: e.get(loan.id) ?? [],
  }));
}

export async function loadLoanBundle(q, loanId) {
  const [b] = await loadLoanBundles(q, { loanIds: [loanId], status: null });
  return b ?? null;
}

export const activeLoanOfBorrower = (q, borrowerId) => q.maybe(`SELECT * FROM loans WHERE borrower_id = $1 AND status = 'active'`, [borrowerId]);
export const getLoan = (q, id) => q.maybe('SELECT * FROM loans WHERE id = $1', [id]);

/** Row lock on the (loan, week) schedule row: two syncs for the same borrower-week take turns (7.4 step 4). */
export const lockScheduleRow = (q, loanId, weekNo) => q.maybe('SELECT id FROM repayment_schedule WHERE loan_id = $1 AND week_no = $2 FOR UPDATE', [loanId, weekNo]);

export async function insertLoan(q, loan, schedule) {
  const row = await q.one(
    `INSERT INTO loans (id, borrower_id, product_code, principal_bdt, service_charge_rate, total_payable_bdt, weekly_instalment_bdt, final_instalment_bdt, duration_weeks, disbursed_on, first_due_date, status, is_sample)
     VALUES (COALESCE($1, gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'active',$12) RETURNING *`,
    [loan.id ?? null, loan.borrower_id, loan.product_code, loan.principal_bdt, loan.service_charge_rate, loan.total_payable_bdt, loan.weekly_instalment_bdt, loan.final_instalment_bdt, loan.duration_weeks, loan.disbursed_on, loan.first_due_date, loan.is_sample ?? true],
  );
  for (const s of schedule) {
    await q.query('INSERT INTO repayment_schedule (loan_id, week_no, due_date, amount_due_bdt) VALUES ($1,$2,$3,$4)', [row.id, s.week_no, s.due_date, s.amount_due_bdt]);
  }
  return row;
}

export const insertLoanProduct = (q, p) =>
  q.query(
    `INSERT INTO loan_products (code, name_bn, default_service_charge_rate, allowed_durations_weeks, min_grace_days, min_principal, max_principal, principal_step)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (code) DO NOTHING`,
    [p.code, p.name_bn, p.rate, p.durations, p.minGraceDays, p.minPrincipal, p.maxPrincipal, p.principalStep],
  );

/* ---------- ledger ---------- */

export const entryByClientTx = (q, clientTxId) => q.maybe('SELECT * FROM ledger_entries WHERE client_tx_id = $1', [clientTxId]);
export const getEntry = (q, id) => q.maybe('SELECT * FROM ledger_entries WHERE id = $1', [id]);
export const entriesOfLoan = (q, loanId) => q.many('SELECT * FROM ledger_entries WHERE loan_id = $1 ORDER BY received_at_server, id', [loanId]);
export const isReversed = async (q, entryId) => Boolean(await q.maybe(`SELECT 1 FROM ledger_entries WHERE parent_entry_id = $1 AND entry_type = 'correction_offset'`, [entryId]));

/** Append a ledger row (idempotent on client_tx_id). Returns { row, inserted }. */
export async function insertEntry(q, e) {
  const row = await q.maybe(
    `INSERT INTO ledger_entries (id, client_tx_id, loan_id, borrower_id, centre_id, officer_id, week_no, entry_type, amount_bdt, offset_of_type, parent_entry_id,
                                 stated_remaining_bdt, source, recorded_at_device, received_at_server, collection_date, device_id, note, is_sample)
     VALUES (COALESCE($1, gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,COALESCE($15, now()),$16,$17,$18,$19)
     ON CONFLICT (client_tx_id) DO NOTHING RETURNING *`,
    [
      e.id ?? null,
      e.client_tx_id,
      e.loan_id,
      e.borrower_id,
      e.centre_id,
      e.officer_id,
      e.week_no,
      e.entry_type,
      e.amount_bdt,
      e.offset_of_type ?? null,
      e.parent_entry_id ?? null,
      e.stated_remaining_bdt ?? null,
      e.source,
      e.recorded_at_device,
      e.received_at_server ?? null,
      e.collection_date,
      e.device_id ?? 'server',
      e.note ?? null,
      e.is_sample ?? true,
    ],
  );
  if (row) return { row, inserted: true };
  return { row: await entryByClientTx(q, e.client_tx_id), inserted: false };
}

/** Non-reversed payment/missed entries for (loan, week) by an officer other than `officerId` (7.4 step 5). */
export const otherOfficerEntriesForWeek = (q, loanId, weekNo, officerId) =>
  q.many(
    `SELECT e.* FROM ledger_entries e
      WHERE e.loan_id = $1 AND e.week_no = $2 AND e.officer_id <> $3
        AND e.entry_type IN ('instalment_payment','short_payment','missed_marker')
        AND NOT EXISTS (SELECT 1 FROM ledger_entries c WHERE c.parent_entry_id = e.id AND c.entry_type = 'correction_offset')
      ORDER BY e.received_at_server LIMIT 1`,
    [loanId, weekNo, officerId],
  );

export const insertAmendment = (q, a) =>
  q.one(
    `INSERT INTO schedule_amendments (loan_id, type, from_week_no, weeks, reduced_amount_bdt, recovery_option, revokes_amendment_id, proposal_id, disaster_event_id, reason, approved_by, approved_at, is_sample)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12, now()),$13) RETURNING *`,
    [a.loan_id, a.type, a.from_week_no, a.weeks, a.reduced_amount_bdt ?? null, a.recovery_option ?? null, a.revokes_amendment_id ?? null, a.proposal_id ?? null, a.disaster_event_id ?? null, a.reason, a.approved_by, a.approved_at ?? null, a.is_sample ?? true],
  );
export const getAmendment = (q, id) => q.maybe('SELECT * FROM schedule_amendments WHERE id = $1', [id]);
export const amendmentsOfLoan = (q, loanId) => q.many('SELECT * FROM schedule_amendments WHERE loan_id = $1 ORDER BY approved_at, id', [loanId]);
