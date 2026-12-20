import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, TODAY } from './helpers.js';

let t;
let boot;
beforeAll(async () => {
  t = await createTestApp();
  boot = (await t.api('get', '/bootstrap/officer', { as: 'fo-sirajganj-1' })).body.data;
});
afterAll(() => t?.close());

const loanDueToday = () => {
  // Rina's centres meet on Monday; pick any active loan and pay next week's instalment as an advance-safe amount
  const loan = boot.loans.find((l) => l.state.remaining_bdt > l.weekly_instalment_bdt * 2);
  return loan;
};
const entryFor = (loan, extra = {}) => ({
  client_tx_id: crypto.randomUUID(),
  loan_id: loan.id,
  borrower_id: loan.borrower_id,
  week_no: loan.state.next_due.week_no,
  entry_type: 'instalment_payment',
  amount_bdt: loan.weekly_instalment_bdt,
  source: 'tap',
  recorded_at_device: `${TODAY}T04:10:00.000Z`,
  ...extra,
});

describe('health & auth', () => {
  it('health and readiness report models and checkpointer', async () => {
    expect((await t.api('get', '/health')).status).toBe(200);
    const ready = await t.api('get', '/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.models.risk.available).toBe(true);
    expect(ready.body.data.models.guard.available).toBe(true);
    expect(ready.body.data.models.replan.available).toBe(true);
    expect(ready.body.data.checkpointer).toBe(true);
  });

  it('rejects a wrong PIN with the error envelope', async () => {
    const res = await t.api('post', '/auth/login', { body: { login_id: 'fo-sirajganj-1', pin: '999999' } });
    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({ code: 'UNAUTHORIZED' });
    expect(res.body.error.message_bn).toBeTruthy();
    expect(res.body.error.request_id).toMatch(/^r-/);
  });

  it('enforces roles', async () => {
    expect((await t.api('get', '/risk/radar', { as: 'fo-sirajganj-1' })).status).toBe(403);
    expect((await t.api('get', '/bootstrap/officer', { as: 'bm-sirajganj' })).status).toBe(403);
    expect((await t.api('get', '/dashboard/summary')).status).toBe(401);
  });

  it('rejects unknown fields (strict contracts)', async () => {
    const res = await t.api('post', '/auth/login', { body: { login_id: 'fo-sirajganj-1', pin: '123456', admin: true } });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.details[0].code).toBe('unrecognized_keys');
  });
});

describe('offline sync', () => {
  it('bootstrap pack carries only the officer’s centres and no full phone numbers', async () => {
    expect(boot.centres.every((c) => c.assigned_officer_id === boot.centres[0].assigned_officer_id)).toBe(true);
    expect(JSON.stringify(boot.borrowers)).not.toMatch(/\+8801\d{9}/);
    expect(boot.loans.length).toBe(boot.borrowers.length);
  });

  it('accepts an entry once and replays it idempotently with one receipt', async () => {
    const loan = loanDueToday();
    const e = entryFor(loan);
    const first = await t.api('post', '/sync/collections', { as: 'fo-sirajganj-1', body: { device_id: 'phone-rina-01', entries: [e] } });
    expect(first.status).toBe(200);
    expect(first.body.data.results[0].result).toBe('accepted');
    const again = await t.api('post', '/sync/collections', { as: 'fo-sirajganj-1', body: { device_id: 'phone-rina-01', entries: [e] } });
    expect(again.body.data.results[0].result).toBe('duplicate_replay');
    const rows = await t.db.many('SELECT id FROM ledger_entries WHERE client_tx_id = $1', [e.client_tx_id]);
    expect(rows).toHaveLength(1);
    const receipts = await t.db.many('SELECT id FROM simulated_messages WHERE related_entry_id = $1', [rows[0].id]);
    expect(receipts).toHaveLength(1);
  });

  it('rejects an entry for another officer’s branch loan', async () => {
    const other = await t.db.one(`SELECT l.id, l.borrower_id FROM loans l JOIN borrowers b ON b.id = l.borrower_id JOIN centres c ON c.id = b.centre_id JOIN branches br ON br.id = c.branch_id WHERE br.ref = 'br-sunamganj' LIMIT 1`);
    const e = entryFor({ id: other.id, borrower_id: other.borrower_id, weekly_instalment_bdt: 500, state: { next_due: { week_no: 5 } } });
    const res = await t.api('post', '/sync/collections', { as: 'fo-sirajganj-1', body: { device_id: 'phone-rina-01', entries: [e] } });
    expect(res.body.data.results[0]).toMatchObject({ result: 'rejected', error_code: 'OTHER_BRANCH' });
  });

  it('holds a second officer’s entry for the same loan-week as a conflict', async () => {
    const shapla = (await t.api('get', '/bootstrap/officer', { as: 'fo-sirajganj-2' })).body.data;
    const loan = shapla.loans.find((l) => l.state.remaining_bdt > l.weekly_instalment_bdt * 2);
    const week = loan.state.next_due.week_no;
    const a = await t.api('post', '/sync/collections', { as: 'fo-sirajganj-2', body: { device_id: 'phone-shapla-01', entries: [entryFor(loan, { week_no: week })] } });
    expect(a.body.data.results[0].result).toBe('accepted');
    const b = await t.api('post', '/sync/collections', { as: 'fo-sirajganj-1', body: { device_id: 'phone-rina-01', entries: [entryFor(loan, { week_no: week, amount_bdt: loan.weekly_instalment_bdt - 100, entry_type: 'short_payment' })] } });
    expect(b.body.data.results[0].result).toBe('conflict');
  });
});

describe('append-only ledger, corrections and conflicts', () => {
  it('blocks UPDATE and DELETE on ledger_entries at the database level', async () => {
    const id = (await t.db.one('SELECT id FROM ledger_entries LIMIT 1')).id;
    await expect(t.db.query('UPDATE ledger_entries SET amount_bdt = 1 WHERE id = $1', [id])).rejects.toThrow(/append-only/);
    await expect(t.db.query('DELETE FROM ledger_entries WHERE id = $1', [id])).rejects.toThrow(/append-only/);
  });

  it('reverses an entry with a correction and refuses a second reversal', async () => {
    const entry = await t.db.one(`SELECT e.id FROM ledger_entries e JOIN centres c ON c.id = e.centre_id WHERE c.ref = 'c-01' AND e.entry_type = 'instalment_payment' ORDER BY e.received_at_server DESC LIMIT 1`);
    const res = await t.api('post', '/ledger/corrections', { as: 'bm-sirajganj', body: { entry_id: entry.id, reason: 'ভুল পরিমাণ', replacement: { amount_bdt: 300 } } });
    expect(res.status).toBe(201);
    expect(res.body.data.offset.amount_bdt).toBeLessThan(0);
    expect(res.body.data.replacement.amount_bdt).toBe(300);
    const again = await t.api('post', '/ledger/corrections', { as: 'bm-sirajganj', body: { entry_id: entry.id, reason: 'আবার' } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_REVERSED');
  });

  it('lists the 3 seeded open conflicts and resolves one exactly once', async () => {
    const list = await t.api('get', '/conflicts', { as: 'bm-sirajganj' });
    expect(list.body.data.length).toBeGreaterThanOrEqual(3);
    const id = list.body.data[0].id;
    const ok = await t.api('post', `/conflicts/${id}/resolve`, { as: 'bm-sirajganj', body: { resolution: 'keep_committed' } });
    expect(ok.status).toBe(200);
    const twice = await t.api('post', `/conflicts/${id}/resolve`, { as: 'bm-sirajganj', body: { resolution: 'keep_committed' } });
    expect(twice.status).toBe(409);
  });

  it('requires a note for accept_incoming', async () => {
    const list = await t.api('get', '/conflicts', { as: 'bm-sirajganj' });
    const res = await t.api('post', `/conflicts/${list.body.data[0].id}/resolve`, { as: 'bm-sirajganj', body: { resolution: 'accept_incoming' } });
    expect(res.status).toBe(400);
  });
});

describe('manager views', () => {
  it('dashboard KPIs and Entry Guard flags are available', async () => {
    const dash = await t.api('get', '/dashboard/summary', { as: 'bm-sirajganj' });
    expect(dash.status).toBe(200);
    expect(dash.body.data.kpis.active_loans).toBeGreaterThan(100);
    expect(dash.body.data.trend_8_weeks).toHaveLength(8);
    const flags = await t.api('get', '/entry-guard/flags', { as: 'bm-sunamganj' });
    expect(flags.body.data.length).toBeGreaterThan(0);
    expect(flags.body.data.some((f) => f.layer === 'rules')).toBe(true);
    expect(flags.body.data.some((f) => f.layer === 'model')).toBe(true);
  });

  it('streams the monthly CSV with BOM, CRLF and a sample filename', async () => {
    const res = await t.api('get', '/reports/monthly.csv', { as: 'bm-sirajganj', query: { month: '2026-12' } }).buffer(true).parse((r, cb) => {
      const chunks = [];
      r.on('data', (c) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('takarkhobor_sirajganj_2026-12_sample.csv');
    const buf = res.body;
    expect([...buf.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const text = buf.toString('utf8').slice(1);
    expect(text.split('\r\n')[0]).toMatch(/^branch,centre_code,/);
    expect(text.split('\r\n').length).toBeGreaterThan(100);
  });

  it('rejects a future month', async () => {
    const res = await t.api('get', '/reports/monthly.csv', { as: 'bm-sirajganj', query: { month: '2027-03' } });
    expect(res.status).toBe(400);
  });

  it('risk radar returns ranked rows with reasons and a benchmark', async () => {
    const res = await t.api('get', '/risk/radar', { as: 'bm-sunamganj', query: { limit: 5 } });
    expect(res.status).toBe(200);
    expect(res.body.data[0].probability).toBeGreaterThanOrEqual(res.body.data[1].probability);
    expect(res.body.data[0].reasons_bn.length).toBeGreaterThan(0);
    expect(res.body.meta.benchmark.honest_summary).toBeTruthy();
  });

  it('template brief passes its own verifier when AI is off', async () => {
    const res = await t.api('post', '/briefs/weekly/generate', { as: 'bm-sirajganj' });
    expect(res.status).toBe(201);
    expect(res.body.data.generator).toBe('template');
    expect(res.body.data.verifier, JSON.stringify({ v: res.body.data.verifier, s: res.body.data.sentences })).toMatchObject({ pass: true });
  });
});

describe('borrower-facing (public)', () => {
  it('passbook by token never exposes phone, risk or flags', async () => {
    const b = await t.db.one(`SELECT passbook_token FROM borrowers WHERE phone_msisdn IS NOT NULL LIMIT 1`);
    const res = await t.api('get', `/passbook/${b.passbook_token}`);
    expect(res.status).toBe(200);
    const s = JSON.stringify(res.body);
    expect(s).not.toMatch(/\+8801/);
    expect(s).not.toMatch(/probability|risk|flag/i);
  });

  it('passbook by short code alone is not found', async () => {
    expect((await t.api('get', '/passbook/TK4821')).status).toBe(404);
  });

  it('inbound SMS only answers the registered number', async () => {
    const b = await t.db.one(`SELECT passbook_code, phone_msisdn FROM borrowers WHERE phone_msisdn IS NOT NULL LIMIT 1`);
    const code = b.passbook_code.slice(2);
    const ok = await t.api('post', '/sms/inbound-sim', { body: { from_msisdn: b.phone_msisdn, body: `TK ${code}` } });
    expect(ok.body.data.template_code).toBe('BALANCE_REPLY');
    const wrong = await t.api('post', '/sms/inbound-sim', { body: { from_msisdn: '+8801999999999', body: `TK ${code}` } });
    expect(wrong.body.data.template_code).toBe('BALANCE_WRONG_NUMBER');
    expect(wrong.body.data.reply_bn).not.toContain(b.passbook_code);
  });
});

describe('cash match', () => {
  it('compares the count against the server ledger', async () => {
    const res = await t.api('post', '/cash-reconciliations', { as: 'fo-sirajganj-1', body: { client_tx_id: crypto.randomUUID(), collection_date: TODAY, denomination_counts: { 500: 1 }, coins_and_small_bdt: 0, client_expected_bdt: 500 } });
    expect(res.status).toBe(201);
    expect(['matched', 'short', 'over']).toContain(res.body.data.status);
    expect(res.body.data.variance_bdt).toBe(500 - res.body.data.server_expected_bdt);
  });
});

describe('cron-protected jobs', () => {
  it('reminder dispatch works with the cron secret and is idempotent', async () => {
    const branch = await t.db.one(`SELECT id FROM branches WHERE ref = 'br-sunamganj'`);
    const send = () => t.api('post', '/reminders/dispatch-due', { body: { branch_id: branch.id } }).set('x-cron-secret', 'test-cron-secret-1');
    const a = await send();
    expect(a.status).toBe(200);
    const b = await send();
    expect(b.body.data.sms + b.body.data.voice).toBe(0);
  });

  it('rejects a wrong cron secret', async () => {
    const res = await t.api('post', '/reminders/dispatch-due', { body: {} }).set('x-cron-secret', 'nope');
    expect(res.status).toBe(401);
  });
});

describe('disaster holds', () => {
  it('after a hold adds tail weeks, budget and dashboard still compute', async () => {
    const centre = await t.db.one(`SELECT id FROM centres WHERE ref = 'c-02'`);
    const created = await t.api('post', '/disasters', { as: 'bm-sirajganj', body: { centre_ids: [centre.id], kind: 'flood' } });
    expect(created.status).toBe(201);
    const loan = await t.db.one(`SELECT l.id FROM loans l JOIN borrowers b ON b.id = l.borrower_id WHERE b.centre_id = $1 AND l.status = 'active' LIMIT 1`, [centre.id]);
    const hold = await t.api('post', '/schedule-amendments/disaster-hold', { as: 'bm-sirajganj', body: { holds: [{ loan_id: loan.id, weeks: 2 }] } });
    expect(hold.status).toBe(201);
    expect((await t.api('get', '/replan/budget', { as: 'bm-sirajganj' })).status).toBe(200);
    expect((await t.api('get', '/dashboard/summary', { as: 'bm-sirajganj' })).status).toBe(200);
  });
});
