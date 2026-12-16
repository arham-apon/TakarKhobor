/**
 * Express app (blueprint 6.1 step 2 middleware order):
 * request ID → logging → helmet → CORS → body limits → (per-route) rate limit → auth → role →
 * contract validation → handler → error envelope.
 */
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { requestId, notFoundHandler, errorHandler } from './http/middleware.js';
import { buildRoutes } from './http/routes.js';
import { errors } from './lib/errors.js';

export function createApp(app) {
  const { cfg, logger } = app;
  const server = express();
  server.disable('x-powered-by');
  server.set('trust proxy', 1);
  server.use(requestId());
  if (cfg.NODE_ENV !== 'test') {
    server.use(
      pinoHttp({
        logger,
        genReqId: (req) => req.id,
        customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
        serializers: { req: (req) => ({ id: req.id, method: req.method, url: req.url }), res: (res) => ({ statusCode: res.statusCode }) },
      }),
    );
  }
  server.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  const allowed = new Set(cfg.CORS_ALLOWED_ORIGINS);
  server.use(
    cors({
      origin: (origin, cb) => (!origin || allowed.has(origin) ? cb(null, true) : cb(errors.forbidden(`Origin ${origin} is not allowed.`, 'এই উৎস থেকে অনুমতি নেই।'))),
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'X-Cron-Secret'],
      exposedHeaders: ['X-Request-Id', 'Content-Disposition', 'RateLimit', 'RateLimit-Policy'],
      maxAge: 600,
    }),
  );
  server.use(express.json({ limit: '256kb' }));
  server.use(express.urlencoded({ extended: false, limit: '32kb' }));
  server.get('/', (_req, res) => res.json({ data: { name: 'TakarKhobor API', docs: '/api/health' }, sample: false, meta: {} }));
  server.use('/api', buildRoutes(app));
  server.use(notFoundHandler());
  server.use(errorHandler(logger));
  return server;
}
