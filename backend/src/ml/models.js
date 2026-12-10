/**
 * Startup model loader (blueprint 11.4 step 4): read JSON artifacts, validate with Zod (a malformed
 * file is never half-loaded), then run the golden cases through the serving feature code. Any drift
 * beyond 1e-6 (features) or 1e-4 (probabilities) → degraded mode: model layers report unavailable,
 * the rules layer and every core flow keep working.
 */
import fs from 'node:fs';
import { z } from 'zod';
import { buildTimeline, riskFeatures, replanFeatures, RISK_FEATURES, REPLAN_FEATURES } from './features.js';
import { scoreRisk } from './risk.js';
import { classifyShock } from './replan.js';
import { zScores } from './guard.js';

const featureSpec = z.object({
  name: z.string(),
  mean: z.number().finite(),
  std: z.number().finite().positive(),
  weight: z.number().finite(),
  expected_sign: z.number(),
  cap: z.number().nullable(),
  reason_eligible: z.boolean(),
  reason_key: z.string().optional(),
});

const riskSchema = z.object({
  version: z.literal('risk_v1'),
  trained_at: z.string(),
  intercept: z.number().finite(),
  features: z.array(featureSpec).length(RISK_FEATURES.length),
  bands: z.object({ support: z.number().min(0).max(1), watch: z.number().min(0).max(1) }),
  evaluation: z.record(z.string(), z.unknown()),
});
const replanSchema = z.object({
  version: z.literal('replan_v1'),
  trained_at: z.string(),
  intercept: z.number().finite(),
  features: z.array(featureSpec).length(REPLAN_FEATURES.length),
  thresholds: z.object({ shock: z.number(), uncertain: z.number() }),
  evaluation: z.record(z.string(), z.unknown()),
});
const stat = z.object({ mean: z.number().finite(), std: z.number().finite().positive(), n: z.number() });
const guardSchema = z.object({
  version: z.literal('entry_guard_v1'),
  trained_at: z.string(),
  signals: z.object({ M1_BURST: z.object({ window_min: z.number() }), M2_ODD_HOURS: z.object({ window: z.number() }), M3_AMOUNT_DRIFT: z.object({ window: z.number() }) }),
  global_prior_baseline: z.object({ m1: stat, m2: stat, m3: stat }),
  prior_min_std: z.object({ m1: z.number(), m2: z.number(), m3: z.number() }),
  shrinkage_k: z.number().positive(),
  baseline_weeks: z.number().int().positive(),
  thresholds: z.object({ M1_BURST: z.number(), M2_ODD_HOURS: z.number(), M3_AMOUNT_DRIFT: z.number(), combined: z.number(), m3_cooldown: z.number() }),
  evaluation: z.record(z.string(), z.unknown()),
});

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const close = (a, b, tol) => (a === null && b === null) || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= tol);

function goldenRisk(model, cases) {
  const problems = [];
  for (const [i, c] of cases.entries()) {
    const tl = buildTimeline({ loan: c.loan, schedule: c.schedule, entries: c.entries });
    const f = riskFeatures(tl, c.as_of, c.ctx);
    for (const n of RISK_FEATURES) if (!close(f[n], c.expected_features[n], 1e-6)) problems.push(`risk case ${i}: ${n} ${f[n]} ≠ ${c.expected_features[n]}`);
    const p = scoreRisk(model, f).probability;
    if (!close(p, c.expected_probability, 1e-4)) problems.push(`risk case ${i}: probability ${p} ≠ ${c.expected_probability}`);
  }
  return problems;
}

function goldenReplan(model, cases) {
  const problems = [];
  for (const [i, c] of cases.entries()) {
    const tl = buildTimeline({ loan: c.loan, schedule: c.schedule, entries: c.entries });
    const f = replanFeatures(tl, c.as_of, c.ctx);
    for (const n of REPLAN_FEATURES) if (!close(f[n], c.expected_features[n], 1e-6)) problems.push(`replan case ${i}: ${n} ${f[n]} ≠ ${c.expected_features[n]}`);
    const p = classifyShock(model, f).shock_probability;
    if (!close(p, c.expected_probability, 1e-4)) problems.push(`replan case ${i}: probability ${p} ≠ ${c.expected_probability}`);
  }
  return problems;
}

function goldenGuard(cases) {
  const problems = [];
  for (const [i, c] of cases.entries()) {
    const z = zScores(c.signals, c.baseline);
    for (const k of ['z1', 'z2', 'z3']) if (!close(Math.round(z[k] * 1e4) / 1e4, c.expected_z[k], 1e-4)) problems.push(`guard case ${i}: ${k} ${z[k]} ≠ ${c.expected_z[k]}`);
  }
  return problems;
}

/**
 * Returns { risk, guard, replan, status: { risk, guard, replan } } where each status is
 * { available, version?, error? }. Never throws.
 */
export function loadModels(cfg, logger) {
  const out = { risk: null, guard: null, replan: null, status: {} };
  let golden = null;
  try {
    golden = readJson(cfg.GOLDEN_CASES_PATH);
  } catch (err) {
    logger?.error({ err: err.message }, 'golden cases missing — models will run in degraded mode');
  }
  const load = (key, file, schema, test) => {
    try {
      const raw = readJson(file);
      const model = schema.parse(raw);
      if (!golden) throw new Error('golden cases file unavailable');
      const problems = test(model);
      if (problems.length) throw new Error(`golden self-test failed: ${problems.slice(0, 3).join('; ')}${problems.length > 3 ? ` (+${problems.length - 3} more)` : ''}`);
      out[key] = model;
      out.status[key] = { available: true, version: model.version, trained_at: model.trained_at, golden_cases: (golden[key] ?? []).length };
      logger?.info({ model: model.version, golden: (golden[key] ?? []).length }, 'model loaded; golden self-test passed');
    } catch (err) {
      const msg = err instanceof z.ZodError ? `invalid file: ${err.issues.slice(0, 3).map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}` : err.message;
      out.status[key] = { available: false, error: msg };
      logger?.error({ model: key, error: msg }, 'model unavailable — degraded mode');
    }
  };
  load('risk', cfg.RISK_MODEL_PATH, riskSchema, (m) => goldenRisk(m, golden.risk ?? []));
  load('replan', cfg.REPLAN_MODEL_PATH, replanSchema, (m) => goldenReplan(m, golden.replan ?? []));
  load('guard', cfg.GUARD_MODEL_PATH, guardSchema, () => goldenGuard(golden.guard ?? []));
  out.degraded = !out.risk || !out.guard || !out.replan;
  return out;
}
