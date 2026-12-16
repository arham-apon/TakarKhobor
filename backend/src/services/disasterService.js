/**
 * Disaster Mode (blueprint 14.2–14.3): manual toggle, simulated flood-warning feed, payment-pause
 * suggestions and manager-approved disaster holds (append-only amendments).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { clock } from '../lib/clock.js';
import { toBnDigits } from '../lib/bn.js';
import { errors } from '../lib/errors.js';
import { centresOfBranch } from '../repos/directory.js';
import { insertAmendment, loadLoanBundle, lockScheduleRow } from '../repos/loans.js';
import { activeDisasterForCentre, disastersOfBranch, endDisaster, getDisaster, insertDisaster } from '../repos/ops.js';
import { computeRisk } from './riskService.js';
import { stateOf } from './portfolio.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const STATION_MAP = JSON.parse(fs.readFileSync(path.join(here, '..', 'config', 'station-map.json'), 'utf8'));

export const CreateDisasterBody = z
  .object({
    centre_ids: z.array(z.string().uuid()).min(1).max(20),
    kind: z.enum(['flood', 'cyclone']).default('flood'),
    starts_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    note_bn: z.string().max(200).optional(),
  })
  .strict();

export const FeedBody = z.object({ station: z.string().min(2).max(80), level_cm: z.number().int().min(-500).max(1000) }).strict();

export async function createDisasters(app, user, body, source = 'manual', extra = {}) {
  const today = clock.today();
  return app.db.tx(async (q) => {
    const centres = new Map((await centresOfBranch(q, user.branch_id)).map((c) => [c.id, c]));
    const created = [];
    const refused = [];
    for (const id of body.centre_ids) {
      const c = centres.get(id);
      if (!c) throw errors.forbidden();
      if (await activeDisasterForCentre(q, id)) {
        refused.push({ centre_id: id, code: 'ALREADY_ACTIVE', message_bn: `${c.name_bn}-এ দুর্যোগ মোড আগেই চালু আছে` });
        continue;
      }
      created.push(await insertDisaster(q, { centre_id: id, kind: body.kind ?? 'flood', source, starts_on: body.starts_on ?? today, note_bn: body.note_bn ?? null, station: extra.station ?? null, level_cm: extra.level_cm ?? null, created_by: user.id, is_sample: c.is_sample }));
    }
    if (!created.length && refused.length) throw errors.conflict('ALREADY_ACTIVE', 'Disaster Mode is already on for these centres.', 'এই কেন্দ্রগুলোতে দুর্যোগ মোড আগেই চালু আছে।', refused);
    if (created.length && app.models?.risk) await computeRisk(q, app, user.branch_id, today);
    return { created, refused };
  });
}

export async function simulateFeed(app, user, { station, level_cm }) {
  const mapping = STATION_MAP.stations.find((s) => s.station === station);
  if (!mapping) throw errors.notFound('Gauge station', 'এই স্টেশনটি তালিকায় নেই।');
  if (level_cm <= 0) return { simulated: true, banner_bn: `সিমুলেটেড সতর্কতা: ${station} বিপদসীমার নিচে — কোনো পরিবর্তন নেই`, created: [], refused: [] };
  const centres = await centresOfBranch(app.db, user.branch_id);
  const ids = centres.filter((c) => mapping.centre_refs.includes(c.ref)).map((c) => c.id);
  if (!ids.length) return { simulated: true, banner_bn: 'এই শাখার কোনো কেন্দ্র এই স্টেশনের সাথে যুক্ত নয়', created: [], refused: [] };
  let res;
  try {
    res = await createDisasters(app, user, { centre_ids: ids, kind: 'flood', note_bn: `সিমুলেটেড বন্যা সতর্কতা: ${station} +${level_cm} সেমি` }, 'simulated_feed', { station, level_cm });
  } catch (err) {
    if (err.code === 'ALREADY_ACTIVE') return { simulated: true, banner_bn: 'সিমুলেটেড সতর্কতা: সংশ্লিষ্ট কেন্দ্রে দুর্যোগ মোড আগেই চালু', created: [], refused: err.details };
    throw err;
  }
  const n = res.created.length;
  return { simulated: true, banner_bn: `সিমুলেটেড সতর্কতা: ${toBnDigits(n)}টি কেন্দ্রে দুর্যোগ মোড চালু`, ...res };
}

export async function endDisasterById(app, user, id) {
  const today = clock.today();
  const d = await getDisaster(app.db, id);
  if (!d || d.branch_id !== user.branch_id) throw errors.notFound('Disaster event');
  const row = await endDisaster(app.db, id, today);
  if (!row) throw errors.conflict('ALREADY_ENDED', 'This disaster event already ended.', 'দুর্যোগ মোড আগেই বন্ধ হয়েছে।');
  if (app.models?.risk) await app.db.tx((q) => computeRisk(q, app, user.branch_id, today));
  return row;
}

/** Suggested pauses: 2 weeks by default, 4 for `support` band borrowers (14.2 step 5). */
export async function pauseSuggestions(app, user) {
  const today = clock.today();
  const events = await disastersOfBranch(app.db, user.branch_id, { activeOnly: true });
  if (!events.length) return { events: [], suggestions: [] };
  const risk = await app.db.tx((q) => computeRisk(q, app, user.branch_id, today, { store: false }));
  const inCentres = new Set(events.map((e) => e.centre_id));
  const suggestions = risk.rows
    .filter((r) => inCentres.has(r.bundle.centre.id))
    .map((r) => {
      const st = r.bundle.state;
      const held = r.bundle.amendments.some((a) => a.type === 'disaster_hold' && !r.bundle.amendments.some((x) => x.revokes_amendment_id === a.id) && st.weeks.some((w) => w.amendment_id === a.id && w.due_date >= today));
      return {
        loan_id: r.bundle.loan.id,
        borrower_id: r.bundle.borrower.id,
        name_bn: r.bundle.borrower.full_name_bn,
        name_en: r.bundle.borrower.full_name_en,
        centre_code: r.bundle.centre.code,
        band: r.band,
        suggested_weeks: r.band === 'support' ? 4 : 2,
        next_due: st.next_due,
        already_on_hold: held,
        disaster_event_id: events.find((e) => e.centre_id === r.bundle.centre.id)?.id,
      };
    });
  return { events, suggestions };
}

export const HoldBody = z
  .object({ holds: z.array(z.object({ loan_id: z.string().uuid(), weeks: z.number().int().min(1).max(4) }).strict()).min(1).max(200), note: z.string().max(200).optional() })
  .strict();

/** Manager approves disaster holds — nothing is paused automatically. */
export async function approveHolds(app, user, body) {
  const today = clock.today();
  return app.db.tx(async (q) => {
    const out = [];
    for (const h of body.holds) {
      const bundle = await loadLoanBundle(q, h.loan_id);
      if (!bundle || bundle.centre.branch_id !== user.branch_id) throw errors.forbidden();
      const event = await activeDisasterForCentre(q, bundle.centre.id);
      if (!event) throw errors.unprocessable('NOT_IN_DISASTER', 'This borrower’s centre is not in Disaster Mode.', 'এই কেন্দ্রে দুর্যোগ মোড চালু নেই।');
      await lockScheduleRow(q, h.loan_id, 1);
      const st = stateOf(bundle, today, app.cfg);
      const first = st.weeks.find((w) => !w.paused && w.due_date >= today && w.allocated < w.amount);
      if (!first) continue;
      const am = await insertAmendment(q, { loan_id: h.loan_id, type: 'disaster_hold', from_week_no: first.week_no, weeks: h.weeks, disaster_event_id: event.id, reason: `দুর্যোগকালীন বিরতি${body.note ? ` — ${body.note}` : ''}`, approved_by: user.id, is_sample: bundle.borrower.is_sample });
      out.push(am);
    }
    if (app.models?.risk) await computeRisk(q, app, user.branch_id, today);
    return { amendments: out };
  });
}
