#!/usr/bin/env node
/**
 * Train the Risk Radar, Entry Guard drift thresholds and the Kisti Sahayak classifier on the
 * deterministic synthetic dataset, evaluate them honestly against rule baselines, and export
 * JSON artifacts + golden cases into models/ (loaded and self-tested by the server at startup).
 */
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_ROOT } from '../src/config/env.js';
import { generateDataset, RANDOM_SEED } from '../src/seed/generator.js';
import { trainAll } from '../src/ml/trainer.js';
import { dhakaDate } from '../src/lib/dates.js';

const anchor = process.env.DEMO_TODAY || dhakaDate(new Date());
console.log(`Generating dataset (seed ${RANDOM_SEED}, anchor ${anchor})…`);
const ds = generateDataset({ anchor });
console.log('Training…');
const t0 = Date.now();
const { risk, replan, guard } = trainAll(ds);
const trainedAt = new Date().toISOString();
const provenance = { trained_at: trainedAt, generator: { seed: RANDOM_SEED, anchor, script: 'src/seed/generator.js' }, trainer: 'src/ml/trainer.js', synthetic: true };

const modelsDir = path.join(BACKEND_ROOT, 'models');
const reportsDir = path.join(BACKEND_ROOT, 'ml', 'reports');
fs.mkdirSync(modelsDir, { recursive: true });
fs.mkdirSync(reportsDir, { recursive: true });
const write = (dir, name, obj) => fs.writeFileSync(path.join(dir, name), `${JSON.stringify(obj, null, 2)}\n`);

write(modelsDir, 'risk_model_v1.json', { ...provenance, ...risk.model });
write(modelsDir, 'entry_guard_v1.json', { ...provenance, ...guard.model });
write(modelsDir, 'replan_classifier_v1.json', { ...provenance, ...replan.model });
write(modelsDir, 'golden_cases.json', { ...provenance, risk: risk.golden, replan: replan.golden, guard: guard.golden });
write(reportsDir, 'risk_eval.json', risk.evaluation);
write(reportsDir, 'entry_guard_eval.json', guard.evaluation);
write(reportsDir, 'replan_eval.json', replan.evaluation);

console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
console.log('Risk Radar:', JSON.stringify({ model: risk.evaluation.model, baseline: risk.evaluation.baseline, lead: risk.evaluation.lead_time_weeks, sign: risk.evaluation.sign_check }, null, 0));
console.log('Entry Guard rules only:', JSON.stringify({ p: guard.evaluation.rules_only.precision, r: guard.evaluation.rules_only.recall }), 'rules+model:', JSON.stringify({ p: guard.evaluation.rules_plus_model.precision, r: guard.evaluation.rules_plus_model.recall }));
console.log('Kisti Sahayak:', JSON.stringify({ model: replan.evaluation.model_shock_class, baseline: replan.evaluation.baseline_shock_class }));
