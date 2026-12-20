/**
 * API catalogue (blueprint 6.1 step 4). Routes only: URL, role, contract → service.
 * Routes never touch the database directly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { BACKEND_ROOT } from '../config/env.js';
import { clock } from '../lib/clock.js';
import { errors } from '../lib/errors.js';
import { authenticate, handle, limiter, managerOrCron, requireRole, send, validate, zDate, zMonth, zUuid } from './middleware.js';
import * as office from '../services/officeService.js';
import * as sync from '../services/syncService.js';
import * as corrections from '../services/correctionService.js';
import * as voice from '../services/voiceService.js';
import * as messages from '../services/messageService.js';
import * as disasters from '../services/disasterService.js';
import * as replan from '../services/replanService.js';
import * as reports from '../services/reportService.js';
import * as briefs from '../services/briefService.js';
import * as plans from '../services/visitPlanService.js';
import { computeRisk, radarRow } from '../services/riskService.js';
import { listConflicts, listFlags, listMessages, openProposalsOfBranch, listProposals, insertLiquidity, disastersOfBranch } from '../repos/ops.js';
import { typoSuggestion } from '../services/correctionService.js';
import { resetDemo } from '../seed/load.js';

const readEval = (name) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(BACKEND_ROOT, 'ml', 'reports', name), 'utf8'));
  } catch {
    return null;
  }
};

export function buildRoutes(app) {
  const { cfg } = app;
  const r = Router();
  const auth = authenticate(cfg);
  const officer = [auth, requireRole('officer')];
  const manager = [auth, requireRole('manager')];
  const staff = [auth, requireRole('officer', 'manager')];
  const ip = (req) => ipKeyGenerator(req.ip ?? '0.0.0.0');
  const perHour = (limit, key = ip) => limiter({ windowMs: 60 * 60 * 1000, limit, key });
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

  /* ---------- health ---------- */
  r.get('/health', (_req, res) => send(res, { status: 'ok', time: clock.now().toISOString(), business_date: clock.today() }, { sample: false }));
  r.get(
    '/health/ready',
    handle(async (_req, res) => {
      await app.db.one('SELECT 1 AS ok');
      const ready = app.readiness();
      res.status(200).json({ data: { status: ready.degraded ? 'degraded' : 'ready', ...ready }, sample: false, meta: {} });
    }),
  );

  /* ---------- auth (6.2) ---------- */
  r.post(
    '/auth/login',
    limiter({ windowMs: 10 * 60 * 1000, limit: 5, key: (req) => `${ip(req)}|${String(req.body?.login_id ?? '').toLowerCase()}` }),
    validate(office.LoginBody),
    handle(async (req, res) => send(res, await office.login(app, req.body), { sample: false })),
  );

  /* ---------- officer offline pack & sync (7.2–7.4) ---------- */
  r.get('/bootstrap/officer', ...officer, handle(async (req, res) => send(res, await office.officerBootstrap(app, req.user, { full: req.query.full === '1' }))));
  r.get('/bootstrap/manager', ...manager, handle(async (req, res) => send(res, await office.managerBootstrap(app, req.user))));
  r.post('/sync/collections', ...officer, validate(sync.SyncBatch), handle(async (req, res) => send(res, await sync.syncBatch(app, req.user, req.body))));

  /* ---------- voice (9.2–9.3) ---------- */
  r.post(
    '/voice/transcribe',
    ...officer,
    perHour(120, (req) => req.user.id),
    upload.single('audio'),
    handle(async (req, res) => {
      const centreId = zUuid.safeParse(req.body?.centre_id);
      if (!centreId.success) throw errors.validation([{ field: 'centre_id', message: 'centre_id (uuid) is required' }]);
      if (!req.file) throw errors.validation([{ field: 'audio', message: 'audio file is required' }]);
      const mime = req.file.mimetype || 'audio/webm';
      if (!/^audio\//.test(mime) && mime !== 'application/octet-stream') throw errors.validation([{ field: 'audio', message: `unsupported type ${mime}` }]);
      send(res, await voice.transcribe(app, req.user, { centreId: centreId.data, audio: req.file.buffer, mimeType: mime === 'application/octet-stream' ? 'audio/webm' : mime.split(';')[0] }));
    }),
  );
  r.post('/voice/parse', ...officer, perHour(300, (req) => req.user.id), validate(voice.ParseBody), handle(async (req, res) => send(res, await voice.parseText(app, req.user, req.body))));
  r.post('/voice/recheck', ...officer, validate(voice.RecheckBody), handle(async (req, res) => send(res, await voice.recheck(app, req.user, req.body))));

  /* ---------- Cash Match (8.3) ---------- */
  r.post('/cash-reconciliations', ...officer, validate(office.CashBody), handle(async (req, res) => send(res, await office.saveCash(app, req.user, req.body), { status: 201 })));

  /* ---------- visit plans (13.x) ---------- */
  r.get('/visit-plans/today', ...officer, handle(async (req, res) => send(res, await plans.todayPlan(app, req.user))));
  r.post('/visit-plans/generate', ...officer, validate(plans.GenerateBody), handle(async (req, res) => send(res, await plans.generatePlan(app, req.user, req.body), { status: 201 })));
  r.post(
    '/visit-plans/:threadId/resume',
    ...officer,
    validate(plans.ResumeBody),
    handle(async (req, res) => send(res, await plans.resumePlan(app, req.user, decodeURIComponent(req.params.threadId), req.body))),
  );

  /* ---------- passbook (10.1) — public, never exposes phone, risk or flags ---------- */
  r.get(
    '/passbook/:token',
    perHour(60),
    handle(async (req, res) => send(res, await messages.passbookByToken(app, req.params.token))),
  );
  r.post(
    '/passbook/lookup',
    perHour(10),
    validate(z.object({ passbook_code: z.string().min(3).max(12), verifier: z.string().min(1).max(12) }).strict()),
    handle(async (req, res) => send(res, await messages.lookupPassbook(app, req.body))),
  );

  /* ---------- messages (10.3–10.5) ---------- */
  r.get(
    '/messages/simulated',
    ...staff,
    validate(z.object({ borrower_id: zUuid.optional(), centre_id: zUuid.optional(), channel: z.enum(['sms', 'voice', 'sms_inbound']).optional(), limit: z.coerce.number().int().min(1).max(200).default(50), before: z.string().datetime().optional() }).strict(), 'query'),
    handle(async (req, res) => {
      const rows = await listMessages(app.db, { branchId: req.user.branch_id, borrowerId: req.query.borrower_id, centreId: req.query.centre_id, channel: req.query.channel, limit: req.query.limit, before: req.query.before });
      const visible = req.user.role === 'officer' ? rows.filter((m) => !m.centre_id || req.user.centre_ids.includes(m.centre_id)) : rows;
      send(res, visible.map(({ from_msisdn, to_msisdn, ...m }) => ({ ...m, to_last4: to_msisdn ? to_msisdn.slice(-4) : null, from_last4: from_msisdn ? from_msisdn.slice(-4) : null })));
    }),
  );
  r.get('/messages/:id/audio', ...staff, validate(z.object({ id: zUuid }), 'params'), handle(async (req, res) => send(res, await messages.messageAudio(app, req.user, req.params.id))));
  r.post(
    '/reminders/dispatch-due',
    managerOrCron(cfg),
    validate(z.object({ branch_id: zUuid.optional(), target_date: zDate.optional() }).strict()),
    handle(async (req, res) => {
      const branchId = req.user.role === 'cron' ? req.body.branch_id : req.user.branch_id;
      if (!branchId) throw errors.validation([{ field: 'branch_id', message: 'branch_id is required for cron calls' }]);
      send(res, await messages.dispatchDueReminders(app, branchId, req.body.target_date ? { tomorrow: req.body.target_date } : undefined));
    }),
  );
  r.post(
    '/sms/inbound-sim',
    perHour(10, (req) => `${ip(req)}|${req.body?.from_msisdn ?? ''}`),
    validate(z.object({ from_msisdn: z.string().regex(/^\+?8801[3-9]\d{8}$/, 'expected +8801XXXXXXXXX').transform((s) => (s.startsWith('+') ? s : `+${s}`)), body: z.string().min(1).max(160) }).strict()),
    handle(async (req, res) => send(res, await messages.inboundSms(app, req.body))),
  );
  // Staff-only simulator: send an SMS "from" a borrower's registered phone without exposing the number.
  r.post(
    '/sms/inbound-sim/as-borrower',
    auth,
    validate(z.object({ borrower_id: z.string().uuid(), body: z.string().min(1).max(160) }).strict()),
    handle(async (req, res) => send(res, await messages.inboundSmsAsBorrower(app, req.user, req.body))),
  );

  /* ---------- loans & ledger (4.x) ---------- */
  r.post('/loans', ...manager, validate(office.LoanBody), handle(async (req, res) => send(res, await office.createLoan(app, req.user, req.body), { status: 201 })));
  r.post('/ledger/corrections', ...manager, validate(corrections.CorrectionBody), handle(async (req, res) => send(res, await corrections.correctEntry(app, req.user, req.body), { status: 201 })));

  /* ---------- risk & review queue (11.4, 12.1) ---------- */
  r.get(
    '/risk/radar',
    ...manager,
    validate(z.object({ band: z.enum(['support', 'watch', 'regular']).optional(), centre_id: zUuid.optional(), limit: z.coerce.number().int().min(1).max(500).default(200) }).strict(), 'query'),
    handle(async (req, res) => {
      const today = clock.today();
      const risk = await app.db.tx((q) => computeRisk(q, app, req.user.branch_id, today));
      const open = new Map((await openProposalsOfBranch(app.db, req.user.branch_id)).map((p) => [p.loan_id, { id: p.id, status: p.status, proposed_type: p.proposed_type }]));
      let rows = risk.rows.map((x) => radarRow(x, open));
      if (req.query.band) rows = rows.filter((x) => x.band === req.query.band);
      if (req.query.centre_id) rows = rows.filter((x) => x.centre.id === req.query.centre_id);
      const evalReport = readEval('risk_eval.json');
      send(res, rows.slice(0, req.query.limit), {
        meta: {
          as_of: today,
          model: risk.available ? { version: risk.model.version, trained_at: risk.model.trained_at } : null,
          model_available: risk.available,
          counts: { support: risk.rows.filter((x) => x.band === 'support').length, watch: risk.rows.filter((x) => x.band === 'watch').length, total: risk.rows.length },
          benchmark: evalReport ? { honest_summary: evalReport.honest_summary, model: evalReport.model, baseline: evalReport.baseline, lead_time: evalReport.lead_time } : null,
        },
      });
    }),
  );
  r.get(
    '/entry-guard/flags',
    ...manager,
    validate(z.object({ status: z.enum(['open', 'dismissed', 'corrected']).default('open') }).strict(), 'query'),
    handle(async (req, res) => {
      const rows = await listFlags(app.db, { branchId: req.user.branch_id, status: req.query.status });
      send(res, rows.map((f) => ({ ...f, suggestion: typoSuggestion(f) })), { meta: { guard_model: app.models.status.guard } });
    }),
  );
  r.post(
    '/entry-guard/flags/:id/review',
    ...manager,
    validate(z.object({ id: zUuid }), 'params'),
    validate(corrections.ReviewBody),
    handle(async (req, res) => send(res, await corrections.reviewFlagById(app, req.user, req.params.id, req.body))),
  );
  r.get(
    '/conflicts',
    ...manager,
    validate(z.object({ status: z.enum(['open', 'resolved']).default('open') }).strict(), 'query'),
    handle(async (req, res) => send(res, await listConflicts(app.db, { branchId: req.user.branch_id, status: req.query.status }))),
  );
  r.post(
    '/conflicts/:id/resolve',
    ...manager,
    validate(z.object({ id: zUuid }), 'params'),
    validate(corrections.ResolveBody),
    handle(async (req, res) => send(res, await corrections.resolveConflictById(app, req.user, req.params.id, req.body))),
  );

  /* ---------- dashboard, CSV, brief (12.2, 12.3, 14.1) ---------- */
  r.get('/dashboard/summary', ...manager, handle(async (req, res) => send(res, await reports.dashboardSummary(app, req.user))));
  r.get(
    '/reports/monthly.csv',
    ...manager,
    validate(z.object({ month: zMonth }).strict(), 'query'),
    handle(async (req, res) => {
      const gen = reports.monthlyCsv(app, req.user, req.query.month);
      const first = await gen.next(); // throws validation errors before headers are sent
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${await reports.csvFilename(app, req.user, req.query.month)}"`);
      res.write(first.value);
      for await (const chunk of gen) res.write(chunk);
      res.end();
    }),
  );
  r.post('/briefs/weekly/generate', ...manager, handle(async (req, res) => send(res, await briefs.generateBrief(app, req.user), { status: 201 })));
  r.get('/briefs/latest', ...manager, handle(async (req, res) => send(res, await briefs.getLatestBrief(app, req.user))));

  /* ---------- Disaster Mode (14.2–14.3) ---------- */
  r.get('/disasters', ...staff, handle(async (req, res) => send(res, await disastersOfBranch(app.db, req.user.branch_id), { meta: { stations: disasters.STATION_MAP.stations } })));
  r.post('/disasters', ...manager, validate(disasters.CreateDisasterBody), handle(async (req, res) => send(res, await disasters.createDisasters(app, req.user, req.body), { status: 201 })));
  r.post('/disasters/:id/end', ...manager, validate(z.object({ id: zUuid }), 'params'), handle(async (req, res) => send(res, await disasters.endDisasterById(app, req.user, req.params.id))));
  r.post('/disasters/simulate-feed', ...manager, validate(disasters.FeedBody), handle(async (req, res) => send(res, await disasters.simulateFeed(app, req.user, req.body))));
  r.get('/disasters/pause-suggestions', ...manager, handle(async (req, res) => send(res, await disasters.pauseSuggestions(app, req.user))));
  r.post('/schedule-amendments/disaster-hold', ...manager, validate(disasters.HoldBody), handle(async (req, res) => send(res, await disasters.approveHolds(app, req.user, req.body), { status: 201 })));
  r.post(
    '/schedule-amendments/:id/revoke',
    ...manager,
    validate(z.object({ id: zUuid }), 'params'),
    validate(z.object({ reason: z.string().max(200).optional() }).strict()),
    handle(async (req, res) => send(res, await replan.revokeAmendment(app, req.user, req.params.id, req.body.reason), { status: 201 })),
  );

  /* ---------- Kisti Sahayak (14.4–14.6) ---------- */
  r.get(
    '/replan/proposals',
    ...staff,
    validate(z.object({ status: z.enum(['proposed', 'queued_over_budget', 'field_verified', 'approved', 'rejected', 'expired']).optional() }).strict(), 'query'),
    handle(async (req, res) => {
      let rows = await listProposals(app.db, { branchId: req.user.branch_id, status: req.query.status });
      if (req.user.role === 'officer') rows = rows.filter((p) => req.user.centre_ids.includes(p.centre_id));
      send(res, rows, { meta: { replan_model: app.models.status.replan, eval: readEval('replan_eval.json')?.honest_summary ?? null } });
    }),
  );
  r.post(
    '/replan/proposals/generate',
    managerOrCron(cfg),
    validate(z.object({ branch_id: zUuid.optional() }).strict()),
    handle(async (req, res) => {
      const branchId = req.user.role === 'cron' ? req.body.branch_id : req.user.branch_id;
      if (!branchId) throw errors.validation([{ field: 'branch_id', message: 'branch_id is required for cron calls' }]);
      send(res, await replan.generateProposals(app, branchId), { status: 201 });
    }),
  );
  r.post('/replan/proposals/:id/verify', ...officer, validate(z.object({ id: zUuid }), 'params'), validate(replan.VerifyBody), handle(async (req, res) => send(res, await replan.verify(app, req.user, req.params.id, req.body))));
  r.post('/replan/proposals/:id/decide', ...manager, validate(z.object({ id: zUuid }), 'params'), validate(replan.DecideBody), handle(async (req, res) => send(res, await replan.decide(app, req.user, req.params.id, req.body))));
  r.get(
    '/replan/budget',
    ...manager,
    handle(async (req, res) => {
      const b = await app.db.tx((q) => replan.computeBudget(q, app, req.user.branch_id, clock.today()));
      const { portfolio, ...view } = b;
      send(res, view);
    }),
  );
  r.post(
    '/replan/liquidity',
    ...manager,
    validate(replan.LiquidityBody),
    handle(async (req, res) => send(res, await insertLiquidity(app.db, { branch_id: req.user.branch_id, as_of_date: req.body.as_of_date ?? clock.today(), bank_reserve_bdt: req.body.bank_reserve_bdt, entered_by: req.user.id }), { status: 201 })),
  );

  /* ---------- admin & meta ---------- */
  r.post(
    '/admin/demo-reset',
    ...manager,
    limiter({ windowMs: 10 * 60 * 1000, limit: 3, key: ip }),
    validate(z.object({ reset_secret: z.string().min(8).max(200) }).strict()),
    handle(async (req, res) => {
      if (!cfg.DEMO_RESET_SECRET || req.body.reset_secret !== cfg.DEMO_RESET_SECRET) throw errors.forbidden('Wrong reset secret.', 'রিসেট কোড ভুল।');
      send(res, await resetDemo(app), { sample: true });
    }),
  );
  r.get('/meta/ai-usage', ...manager, handle(async (_req, res) => send(res, await office.aiUsage(app), { sample: false })));

  return r;
}
