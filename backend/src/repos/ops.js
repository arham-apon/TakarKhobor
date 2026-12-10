/**
 * Repository: operational tables — messages, Entry Guard flags, conflicts, cash, risk, plans,
 * briefs, disasters, Kisti Sahayak proposals, liquidity inputs, AI log.
 */

/* ---------- simulated messages ---------- */
export async function insertMessage(q, m) {
  return q.maybe(
    `INSERT INTO simulated_messages (borrower_id, branch_id, channel, direction, template_code, body_bn, spoken_script_bn, related_entry_id, target_due_date, from_msisdn, to_msisdn, label, is_sample, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,COALESCE($12,'সিমুলেটেড — আসল SMS পাঠানো হয়নি'),$13,COALESCE($14, now()))
     ON CONFLICT DO NOTHING RETURNING *`,
    [m.borrower_id ?? null, m.branch_id ?? null, m.channel, m.direction ?? 'outbound', m.template_code, m.body_bn, m.spoken_script_bn ?? null, m.related_entry_id ?? null, m.target_due_date ?? null, m.from_msisdn ?? null, m.to_msisdn ?? null, m.label ?? null, m.is_sample ?? true, m.created_at ?? null],
  );
}
export const getMessage = (q, id) => q.maybe('SELECT m.*, b.full_name_bn, b.centre_id FROM simulated_messages m LEFT JOIN borrowers b ON b.id = m.borrower_id WHERE m.id = $1', [id]);
export const setMessageAudio = (q, id, dataUri, provider) => q.query('UPDATE simulated_messages SET audio_data_uri = $2, audio_provider = $3 WHERE id = $1 AND audio_data_uri IS NULL', [id, dataUri, provider]);
export function listMessages(q, { branchId, borrowerId, centreId, channel, limit = 50, before = null }) {
  const params = [branchId];
  const where = ['m.branch_id = $1'];
  if (borrowerId) {
    params.push(borrowerId);
    where.push(`m.borrower_id = $${params.length}`);
  }
  if (centreId) {
    params.push(centreId);
    where.push(`b.centre_id = $${params.length}`);
  }
  if (channel) {
    params.push(channel);
    where.push(`m.channel = $${params.length}`);
  }
  if (before) {
    params.push(before);
    where.push(`m.created_at < $${params.length}`);
  }
  params.push(limit);
  return q.many(
    `SELECT m.id, m.borrower_id, b.full_name_bn, b.full_name_en, b.centre_id, m.channel, m.direction, m.template_code, m.body_bn, m.related_entry_id, m.target_due_date,
            m.from_msisdn, m.to_msisdn, m.label, (m.audio_data_uri IS NOT NULL) AS has_audio, m.audio_provider, m.created_at
       FROM simulated_messages m LEFT JOIN borrowers b ON b.id = m.borrower_id
      WHERE ${where.join(' AND ')} ORDER BY m.created_at DESC, m.id LIMIT $${params.length}`,
    params,
  );
}
export const receiptCountForEntry = async (q, entryId) => (await q.one('SELECT count(*)::int AS n FROM simulated_messages WHERE related_entry_id = $1', [entryId])).n;

/* ---------- Entry Guard flags ---------- */
export const insertFlag = (q, f) =>
  q.maybe(
    `INSERT INTO entry_guard_flags (ledger_entry_id, layer, rule_code, score, reason_bn, reason_en, is_sample, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,COALESCE($8, now())) ON CONFLICT (ledger_entry_id, rule_code) DO NOTHING RETURNING *`,
    [f.ledger_entry_id, f.layer, f.rule_code, f.score ?? null, f.reason_bn, f.reason_en, f.is_sample ?? true, f.created_at ?? null],
  );
export const getFlag = (q, id) => q.maybe('SELECT * FROM entry_guard_flags WHERE id = $1', [id]);
export function listFlags(q, { branchId, status = 'open', limit = 200 }) {
  return q.many(
    `SELECT f.*, e.loan_id, e.borrower_id, e.centre_id, e.officer_id, e.week_no, e.entry_type, e.amount_bdt, e.collection_date, e.recorded_at_device, e.source, e.note,
            b.full_name_bn, b.full_name_en, b.member_no, c.code AS centre_code, c.name_bn AS centre_name_bn, u.full_name_bn AS officer_name_bn, u.full_name_en AS officer_name_en,
            l.weekly_instalment_bdt
       FROM entry_guard_flags f
       JOIN ledger_entries e ON e.id = f.ledger_entry_id
       JOIN borrowers b ON b.id = e.borrower_id JOIN centres c ON c.id = e.centre_id JOIN users u ON u.id = e.officer_id JOIN loans l ON l.id = e.loan_id
      WHERE c.branch_id = $1 AND ($2::text IS NULL OR f.status::text = $2)
      ORDER BY f.created_at DESC, f.id LIMIT $3`,
    [branchId, status, limit],
  );
}
export const reviewFlag = (q, id, { status, note, reviewedBy, correctionEntryId }) =>
  q.maybe(
    `UPDATE entry_guard_flags SET status = $2, review_note = $3, reviewed_by = $4, reviewed_at = now(), correction_entry_id = $5
      WHERE id = $1 AND status = 'open' RETURNING *`,
    [id, status, note ?? null, reviewedBy, correctionEntryId ?? null],
  );
export const openFlagsForLoanSince = async (q, loanId, sinceDate) =>
  (
    await q.one(
      `SELECT count(*)::int AS n FROM entry_guard_flags f JOIN ledger_entries e ON e.id = f.ledger_entry_id
        WHERE e.loan_id = $1 AND f.status = 'open' AND e.collection_date >= $2`,
      [loanId, sinceDate],
    )
  ).n;
export const openFlagsByLoan = (q, branchId, sinceDate) =>
  q.many(
    `SELECT e.loan_id, count(*)::int AS n FROM entry_guard_flags f JOIN ledger_entries e ON e.id = f.ledger_entry_id JOIN centres c ON c.id = e.centre_id
      WHERE c.branch_id = $1 AND f.status = 'open' AND e.collection_date >= $2 GROUP BY e.loan_id`,
    [branchId, sinceDate],
  );
export const flagsForEntries = (q, entryIds) =>
  q.many('SELECT ledger_entry_id, rule_code, layer, status FROM entry_guard_flags WHERE ledger_entry_id = ANY($1::uuid[])', [entryIds]);

/* ---------- conflicts ---------- */
export const conflictByIncomingTx = (q, clientTxId) => q.maybe('SELECT * FROM sync_conflicts WHERE incoming_client_tx_id = $1', [clientTxId]);
export const insertConflict = (q, c) =>
  q.maybe(
    `INSERT INTO sync_conflicts (loan_id, week_no, committed_entry_id, incoming_payload, incoming_client_tx_id, incoming_officer_id, amounts_differ, reason_code, is_sample, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,COALESCE($10, now())) ON CONFLICT (incoming_client_tx_id) DO NOTHING RETURNING *`,
    [c.loan_id, c.week_no, c.committed_entry_id, JSON.stringify(c.incoming_payload), c.incoming_client_tx_id, c.incoming_officer_id, c.amounts_differ, c.reason_code, c.is_sample ?? true, c.created_at ?? null],
  );
export const getConflictForUpdate = (q, id) => q.maybe('SELECT * FROM sync_conflicts WHERE id = $1 FOR UPDATE', [id]);
export const getConflict = (q, id) => q.maybe('SELECT * FROM sync_conflicts WHERE id = $1', [id]);
export function listConflicts(q, { branchId, status = 'open' }) {
  return q.many(
    `SELECT sc.*, row_to_json(ce.*) AS committed, b.full_name_bn, b.full_name_en, b.member_no, b.guardian_name_bn, c.code AS centre_code, c.name_bn AS centre_name_bn,
            c.assigned_officer_id, l.weekly_instalment_bdt,
            cu.full_name_bn AS committed_officer_bn, cu.full_name_en AS committed_officer_en, iu.full_name_bn AS incoming_officer_bn, iu.full_name_en AS incoming_officer_en
       FROM sync_conflicts sc
       JOIN ledger_entries ce ON ce.id = sc.committed_entry_id
       JOIN loans l ON l.id = sc.loan_id JOIN borrowers b ON b.id = l.borrower_id JOIN centres c ON c.id = b.centre_id
       JOIN users cu ON cu.id = ce.officer_id JOIN users iu ON iu.id = sc.incoming_officer_id
      WHERE c.branch_id = $1 AND ($2::text IS NULL OR sc.status::text = $2)
      ORDER BY sc.created_at, sc.id`,
    [branchId, status],
  );
}
export const resolveConflict = (q, id, { resolution, note, resolvedBy, resultingEntryId }) =>
  q.maybe(
    `UPDATE sync_conflicts SET status = 'resolved', resolution = $2, resolution_note = $3, resolved_by = $4, resolved_at = now(), resulting_entry_id = $5
      WHERE id = $1 AND status = 'open' RETURNING *`,
    [id, resolution, note ?? null, resolvedBy, resultingEntryId ?? null],
  );
export const conflictsForOfficer = (q, officerId, sinceDays = 30) =>
  q.many(
    `SELECT id, incoming_client_tx_id, status, resolution, resulting_entry_id, committed_entry_id, created_at, resolved_at FROM sync_conflicts
      WHERE incoming_officer_id = $1 AND created_at > now() - ($2 || ' days')::interval`,
    [officerId, String(sinceDays)],
  );

/* ---------- cash ---------- */
export const cashByClientTx = (q, id) => q.maybe('SELECT * FROM cash_reconciliations WHERE client_tx_id = $1', [id]);
export const insertCash = (q, c) =>
  q.maybe(
    `INSERT INTO cash_reconciliations (client_tx_id, officer_id, collection_date, denomination_counts, coins_and_small_bdt, counted_bdt, client_expected_bdt, server_expected_bdt, variance_bdt, status, note, is_sample, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,COALESCE($13, now())) ON CONFLICT (client_tx_id) DO NOTHING RETURNING *`,
    [c.client_tx_id, c.officer_id, c.collection_date, JSON.stringify(c.denomination_counts), c.coins_and_small_bdt, c.counted_bdt, c.client_expected_bdt, c.server_expected_bdt, c.variance_bdt, c.status, c.note ?? null, c.is_sample ?? true, c.created_at ?? null],
  );
export const officerDayCash = async (q, officerId, date) =>
  (await q.maybe('SELECT cash_collected_bdt FROM v_officer_day_cash WHERE officer_id = $1 AND collection_date = $2', [officerId, date]))?.cash_collected_bdt ?? 0;
/** Latest Cash Match per officer-day with a gap (variance ≠ 0 or phone/server expected differ). */
export const openCashGaps = (q, branchId) =>
  q.many(
    `SELECT * FROM (
       SELECT DISTINCT ON (cr.officer_id, cr.collection_date) cr.*, u.full_name_bn AS officer_name_bn, u.full_name_en AS officer_name_en
         FROM cash_reconciliations cr JOIN users u ON u.id = cr.officer_id
        WHERE u.branch_id = $1
        ORDER BY cr.officer_id, cr.collection_date, cr.created_at DESC
     ) latest
     WHERE variance_bdt <> 0 OR client_expected_bdt <> server_expected_bdt
     ORDER BY collection_date DESC`,
    [branchId],
  );

/* ---------- risk ---------- */
export const upsertRiskScore = (q, r) =>
  q.query(
    `INSERT INTO risk_scores (loan_id, borrower_id, as_of_date, probability, band, features, contributions, reasons_bn, reasons_en, disaster_adjusted, model_version, computed_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11, now())
     ON CONFLICT (loan_id, as_of_date, model_version) DO UPDATE SET probability = EXCLUDED.probability, band = EXCLUDED.band, features = EXCLUDED.features,
       contributions = EXCLUDED.contributions, reasons_bn = EXCLUDED.reasons_bn, reasons_en = EXCLUDED.reasons_en, disaster_adjusted = EXCLUDED.disaster_adjusted, computed_at = now()`,
    [r.loan_id, r.borrower_id, r.as_of_date, r.probability, r.band, JSON.stringify(r.features), JSON.stringify(r.contributions), r.reasons_bn, r.reasons_en, r.disaster_adjusted, r.model_version],
  );

/* ---------- visit plans ---------- */
export const planByThread = (q, threadId) => q.maybe('SELECT * FROM visit_plans WHERE thread_id = $1', [threadId]);
export const plansForOfficerDay = (q, officerId, date) => q.many('SELECT * FROM visit_plans WHERE officer_id = $1 AND plan_date = $2 ORDER BY created_at DESC', [officerId, date]);
export const latestApprovedPlanBefore = (q, officerId, date) =>
  q.maybe(`SELECT * FROM visit_plans WHERE officer_id = $1 AND plan_date < $2 AND status = 'approved' ORDER BY plan_date DESC LIMIT 1`, [officerId, date]);
export const insertPlan = (q, p) =>
  q.one(
    `INSERT INTO visit_plans (officer_id, plan_date, thread_id, status, draft_plan, generator, errors) VALUES ($1,$2,$3,'awaiting_review',$4,$5,$6)
     ON CONFLICT (thread_id) DO UPDATE SET draft_plan = EXCLUDED.draft_plan, generator = EXCLUDED.generator, errors = EXCLUDED.errors RETURNING *`,
    [p.officer_id, p.plan_date, p.thread_id, JSON.stringify(p.draft_plan), p.generator, JSON.stringify(p.errors ?? [])],
  );
export const decidePlan = (q, threadId, { status, finalPlan, edits }) =>
  q.maybe(
    `UPDATE visit_plans SET status = $2, final_plan = $3, officer_edits = $4, decided_at = now() WHERE thread_id = $1 AND status = 'awaiting_review' RETURNING *`,
    [threadId, status, finalPlan ? JSON.stringify(finalPlan) : null, edits ? JSON.stringify(edits) : null],
  );

/* ---------- briefs ---------- */
export const insertBrief = (q, b) =>
  q.one(
    `INSERT INTO weekly_briefs (branch_id, week_start, kpi_json, text_bn, sentences, generator, verifier_result, is_sample) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [b.branch_id, b.week_start, JSON.stringify(b.kpi_json), b.text_bn, JSON.stringify(b.sentences), b.generator, JSON.stringify(b.verifier_result), b.is_sample ?? true],
  );
export const latestBrief = (q, branchId) => q.maybe('SELECT * FROM weekly_briefs WHERE branch_id = $1 ORDER BY created_at DESC LIMIT 1', [branchId]);

/* ---------- disasters ---------- */
export const disastersOfBranch = (q, branchId, { activeOnly = false } = {}) =>
  q.many(
    `SELECT d.*, c.code AS centre_code, c.name_bn AS centre_name_bn, c.name_en AS centre_name_en FROM disaster_events d JOIN centres c ON c.id = d.centre_id
      WHERE c.branch_id = $1 ${activeOnly ? 'AND d.active' : ''} ORDER BY d.created_at DESC`,
    [branchId],
  );
export const activeDisasterForCentre = (q, centreId) => q.maybe('SELECT * FROM disaster_events WHERE centre_id = $1 AND active', [centreId]);
export const getDisaster = (q, id) => q.maybe('SELECT d.*, c.branch_id FROM disaster_events d JOIN centres c ON c.id = d.centre_id WHERE d.id = $1', [id]);
export const insertDisaster = (q, d) =>
  q.one(
    `INSERT INTO disaster_events (id, centre_id, kind, source, starts_on, ends_on, active, note_bn, station, level_cm, created_by, is_sample)
     VALUES (COALESCE($1, gen_random_uuid()),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
    [d.id ?? null, d.centre_id, d.kind, d.source, d.starts_on, d.ends_on ?? null, d.active ?? true, d.note_bn ?? null, d.station ?? null, d.level_cm ?? null, d.created_by ?? null, d.is_sample ?? true],
  );
export const endDisaster = (q, id, endsOn) => q.maybe('UPDATE disaster_events SET active = false, ends_on = GREATEST($2::date, starts_on) WHERE id = $1 AND active RETURNING *', [id, endsOn]);

/* ---------- Kisti Sahayak ---------- */
export const insertProposal = (q, p) =>
  q.maybe(
    `INSERT INTO replan_proposals (loan_id, borrower_id, branch_id, as_of_date, replan_class, shock_probability, reasons_bn, reasons_en, proposed_type, proposed_weeks, recovery_option,
                                   alternatives, cash_cost_by_week, priority_score, provision_estimate, status, model_version, is_sample)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     ON CONFLICT (loan_id) WHERE status IN ('proposed','queued_over_budget','field_verified') DO NOTHING RETURNING *`,
    [p.loan_id, p.borrower_id, p.branch_id, p.as_of_date, p.replan_class, p.shock_probability, p.reasons_bn, p.reasons_en, p.proposed_type, p.proposed_weeks, p.recovery_option ?? null,
      JSON.stringify(p.alternatives ?? []), JSON.stringify(p.cash_cost_by_week ?? {}), p.priority_score, JSON.stringify(p.provision_estimate ?? {}), p.status, p.model_version, p.is_sample ?? true],
  );
export const getProposal = (q, id, forUpdate = false) => q.maybe(`SELECT * FROM replan_proposals WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`, [id]);
export const openProposalsOfBranch = (q, branchId) =>
  q.many(`SELECT * FROM replan_proposals WHERE branch_id = $1 AND status IN ('proposed','queued_over_budget','field_verified') ORDER BY priority_score DESC, created_at`, [branchId]);
export function listProposals(q, { branchId, status }) {
  return q.many(
    `SELECT p.*, b.full_name_bn, b.full_name_en, b.member_no, b.message_pref, b.phone_type, c.id AS centre_id, c.code AS centre_code, c.name_bn AS centre_name_bn, c.name_en AS centre_name_en
       FROM replan_proposals p JOIN borrowers b ON b.id = p.borrower_id JOIN centres c ON c.id = b.centre_id
      WHERE p.branch_id = $1 AND ($2::text IS NULL OR p.status::text = $2)
      ORDER BY CASE WHEN p.status IN ('proposed','queued_over_budget','field_verified') THEN 0 ELSE 1 END, p.priority_score DESC, p.created_at DESC`,
    [branchId, status ?? null],
  );
}
export const expireOldProposals = (q, branchId, beforeDate) =>
  q.many(`UPDATE replan_proposals SET status = 'expired' WHERE branch_id = $1 AND status IN ('proposed','queued_over_budget','field_verified') AND as_of_date < $2 RETURNING id`, [branchId, beforeDate]);
export const verifyProposal = (q, id, { reason, note, by }) =>
  q.maybe(
    `UPDATE replan_proposals SET status = 'field_verified', field_reason = $2, field_note = $3, verified_by = $4, verified_at = now()
      WHERE id = $1 AND status IN ('proposed','queued_over_budget') RETURNING *`,
    [id, reason, note ?? null, by],
  );
export const decideProposal = (q, id, { status, by, note, type, weeks, recovery }) =>
  q.maybe(
    `UPDATE replan_proposals SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4, proposed_type = COALESCE($5, proposed_type), proposed_weeks = COALESCE($6, proposed_weeks),
            recovery_option = COALESCE($7, recovery_option)
      WHERE id = $1 AND status IN ('proposed','queued_over_budget','field_verified') RETURNING *`,
    [id, status, by, note ?? null, type ?? null, weeks ?? null, recovery ?? null],
  );
export const latestLiquidity = (q, branchId) => q.maybe('SELECT * FROM branch_liquidity_inputs WHERE branch_id = $1 ORDER BY as_of_date DESC, created_at DESC LIMIT 1', [branchId]);
export const insertLiquidity = (q, l) =>
  q.one('INSERT INTO branch_liquidity_inputs (branch_id, as_of_date, bank_reserve_bdt, entered_by) VALUES ($1,$2,$3,$4) RETURNING *', [l.branch_id, l.as_of_date, l.bank_reserve_bdt, l.entered_by]);

/* ---------- AI log ---------- */
export const aiUsageSince = (q, hours = 24) =>
  q.many(
    `SELECT feature, provider, model, outcome, count(*)::int AS calls, round(avg(latency_ms))::int AS avg_latency_ms,
            COALESCE(sum(input_tokens),0)::int AS input_tokens, COALESCE(sum(output_tokens),0)::int AS output_tokens, bool_and(all_sample) AS all_sample
       FROM ai_call_log WHERE created_at > now() - ($1 || ' hours')::interval
      GROUP BY feature, provider, model, outcome ORDER BY feature, model, outcome`,
    [String(hours)],
  );
