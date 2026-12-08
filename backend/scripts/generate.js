#!/usr/bin/env node
/**
 * Write the deterministic synthetic dataset to data/generated/ (blueprint 5.x) so it can be inspected.
 * The seed and the trainer call the generator directly; these files are for review only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { BACKEND_ROOT } from '../src/config/env.js';
import { generateDataset, RANDOM_SEED } from '../src/seed/generator.js';
import { dhakaDate } from '../src/lib/dates.js';

const anchor = process.env.DEMO_TODAY || dhakaDate(new Date());
const ds = generateDataset({ anchor });
const dir = path.join(BACKEND_ROOT, 'data', 'generated');
fs.mkdirSync(dir, { recursive: true });
for (const [k, v] of Object.entries(ds)) fs.writeFileSync(path.join(dir, `${k}.json`), `${JSON.stringify(v, null, 1)}\n`);
console.log(`Dataset (seed ${RANDOM_SEED}, anchor ${anchor}) → data/generated/`, ds.meta.counts);
