/**
 * HTTP plumbing (blueprint 6.1 step 2): request ID → logging → helmet → CORS → body limits →
 * rate limits → auth → role → contract validation → handler → error envelope.
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { AppError, errors, fromDbError } from '../lib/errors.js';

export function requestId() {
  return (req, res, next) => {
    const incoming = req.get('x-request-id');
    req.id = incoming && /^[\w-]{6,64}$/.test(incoming) ? incoming : `r-${crypto.randomUUID().slice(0, 12)}`;
    res.set('x-request-id', req.id);
    next();
  };
}

/** Success envelope { data, sample, meta }. */
export function send(res, data, { sample = true, meta = {}, status = 200 } = {}) {
  res.status(status).json({ data, sample, meta });
}

/** Wrap an async handler so rejections reach the error handler (Express 5 does this too; kept explicit). */
export const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const formatIssues = (issues) => issues.map((i) => ({ field: i.path.join('.') || '(root)', message: i.message, code: i.code }));

/** Validate req[where] with a Zod schema; unknown fields are rejected when the schema is strict. */
export function validate(schema, where = 'body') {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req[where] ?? {});
    if (!parsed.success) {
      const issues = formatIssues(parsed.error.issues);
      return next(errors.validation(issues, `Invalid ${where}: ${issues.map((i) => i.field).join(', ')}`));
    }
    if (where === 'query') Object.defineProperty(req, 'query', { value: parsed.data, writable: true, configurable: true });
    else req[where] = parsed.data;
    return next();
  };
}

export function signToken(cfg, user, centreIds) {
  return jwt.sign(
    { sub: user.id, role: user.role, branch_id: user.branch_id, centre_ids: user.role === 'officer' ? centreIds : undefined, name_bn: user.full_name_bn },
    cfg.JWT_SECRET,
    { expiresIn: `${cfg.JWT_TTL_HOURS}h`, issuer: 'takarkhobor' },
  );
}

export function authenticate(cfg) {
  return (req, _res, next) => {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return next(errors.unauthorized());
    try {
      const p = jwt.verify(token, cfg.JWT_SECRET, { issuer: 'takarkhobor' });
      req.user = { id: p.sub, role: p.role, branch_id: p.branch_id, centre_ids: p.centre_ids ?? [], name_bn: p.name_bn };
      return next();
    } catch (err) {
      return next(
        err.name === 'TokenExpiredError'
          ? new AppError('UNAUTHORIZED', 401, 'Session expired. Please log in again.', 'আবার লগইন করুন — আপনার এন্ট্রি ফোনে নিরাপদ আছে')
          : errors.unauthorized(),
      );
    }
  };
}

export function requireRole(...roles) {
  return (req, _res, next) => (req.user && roles.includes(req.user.role) ? next() : next(errors.forbidden()));
}

/** Manager OR a valid cron secret header (for scheduled jobs). */
export function managerOrCron(cfg) {
  const auth = authenticate(cfg);
  return (req, res, next) => {
    const secret = req.get('x-cron-secret');
    if (secret && cfg.CRON_SECRET && crypto.timingSafeEqual(Buffer.from(secret.padEnd(64)), Buffer.from(cfg.CRON_SECRET.padEnd(64)))) {
      req.user = { id: null, role: 'cron', branch_id: req.body?.branch_id ?? null, centre_ids: [] };
      return next();
    }
    return auth(req, res, (err) => (err ? next(err) : requireRole('manager')(req, res, next)));
  };
}

export function limiter({ windowMs, limit, key }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    keyGenerator: key,
    handler: (_req, _res, next) => next(errors.rateLimited()),
  });
}

export function notFoundHandler() {
  return (req, _res, next) => next(errors.notFound(`Route ${req.method} ${req.path}`));
}

export function errorHandler(logger) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, _next) => {
    let appErr = err instanceof AppError ? err : fromDbError(err);
    if (!appErr && err?.type === 'entity.too.large') appErr = new AppError('PAYLOAD_TOO_LARGE', 413, 'The request body is too large.', 'অনুরোধটি অনেক বড়।');
    if (!appErr && err?.type === 'entity.parse.failed') appErr = errors.validation([{ field: '(body)', message: 'Malformed JSON' }], 'Malformed JSON body.');
    if (!appErr && err instanceof z.ZodError) appErr = errors.validation(formatIssues(err.issues));
    if (!appErr && err?.name === 'MulterError') appErr = errors.validation([{ field: err.field ?? 'audio', message: err.message }], err.message);
    if (!appErr) {
      (req.log ?? logger).error({ err, request_id: req.id }, 'unhandled error');
      appErr = errors.internal();
    } else if (appErr.status >= 500) {
      (req.log ?? logger).warn({ code: appErr.code, request_id: req.id, detail: err.message }, 'server-side error');
    }
    res.status(appErr.status).json({
      error: { code: appErr.code, message_en: appErr.messageEn, message_bn: appErr.messageBn, details: appErr.details ?? null, request_id: req.id },
    });
  };
}

/** Shared Zod helpers. */
export const zUuid = z.string().uuid();
export const zDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');
export const zMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'expected YYYY-MM');
