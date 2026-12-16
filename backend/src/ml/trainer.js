/**
 * Offline training + honest evaluation (blueprint 11.1–11.4, 14.4, 15.2). Runs on the generated
 * dataset with the SAME feature code the server uses, then exports JSON artifacts + golden cases.
 */
import { addDays } from '../lib/dates.js';
import { createRng } from '../lib/prng.js';
import { buildTimeline, riskFeatures, replanFeatures, centreContext, riskLabel, baselineFlag, RISK_FEATURES, REPLAN_FEATURES, vectorize, behaviourFeatures } from './features.js';
import { fitScaler, standardize, fitLogistic, scoreLogistic, rocAuc, logLoss } from './logistic.js';
import { scoreRisk, bandFor } from './risk.js';
import { classifyShock } from './replan.js';
import { SIGNAL_SPEC, evaluateRules, computeSignals, historyItem, baselineFromSignals, zScores, modelDecision } from './guard.js';
import { buildRuleContext } from './guardContext.js';
import { baselineRows } from './guardEngine.js';

const EXPECTED_SIGN = {
  missed_last4: 1,
  avg_days_late_last4: 1,
  short_ratio_last8: 1,
  pay_slope_last4: -1,
  tenure_months: -1,
  loan_size_rel: 1,
  centre_arrears_rate: 1,
};
// shock-probability direction: + means "points toward temporary shock"
const REPLAN_SIGN = {
  missed_last4: 0,
  avg_days_late_last4: -1,
  short_ratio_last8: -1,
  pay_slope_last4: 1,
  clean_streak_before_slip: 1,
  weeks_since_slip_start: -1,
  peer_relative_shortfall: -1,
  recurring_shortfall_rhythm: -1,
  prior_relief_used: -1,
};

const slimLoan = (l) => ({ id: l.id, principal_bdt: l.principal_bdt, total_payable_bdt: l.total_payable_bdt, weekly_instalment_bdt: l.weekly_instalment_bdt, final_instalment_bdt: l.final_instalment_bdt, duration_weeks: l.duration_weeks, first_due_date: l.first_due_date });
const slimSchedule = (rows) => rows.map((r) => ({ week_no: r.week_no, due_date: r.due_date, amount_due_bdt: r.amount_due_bdt }));
const slimEntries = (rows) => rows.map((e) => ({ id: e.id, week_no: e.week_no, entry_type: e.entry_type, amount_bdt: e.amount_bdt, collection_date: e.collection_date, parent_entry_id: e.parent_entry_id, offset_of_type: e.offset_of_type }));
const r4 = (x) => (x === null || x === undefined ? null : Math.round(x * 1e4) / 1e4);

function bundles(ds) {
  const scheduleByLoan = new Map();
  for (const s of ds.schedules) {
    if (!scheduleByLoan.has(s.loan_id)) scheduleByLoan.set(s.loan_id, []);
    scheduleByLoan.get(s.loan_id).push(s);
  }
  const entriesByLoan = new Map();
  for (const e of ds.entries) {
    if (!entriesByLoan.has(e.loan_id)) entriesByLoan.set(e.loan_id, []);
    entriesByLoan.get(e.loan_id).push(e);
  }
  const borrowerById = new Map(ds.borrowers.map((b) => [b.id, b]));
  const centreById = new Map(ds.centres.map((c) => [c.id, c]));
  return ds.loans.map((loan) => {
    const borrower = borrowerById.get(loan.borrower_id);
    const centre = centreById.get(borrower.centre_id);
    const schedule = scheduleByLoan.get(loan.id);
    const entries = entriesByLoan.get(loan.id) ?? [];
    return { loan, borrower, centre, schedule, entries, timeline: buildTimeline({ loan, schedule, entries }) };
  });
}

/** One observation row per loan per window week (meeting day of that week). */
function riskRows(ds, items) {
  const week1 = ds.meta.window_week1_start;
  const byCentre = new Map();
  for (const it of items) {
    if (!byCentre.has(it.centre.id)) byCentre.set(it.centre.id, []);
    byCentre.get(it.centre.id).push(it);
  }
  const rows = [];
  for (let t = 4; t <= 26; t += 1) {
    for (const [, group] of byCentre) {
      const d = addDays(week1, (t - 1) * 7 + group[0].centre.collection_weekday);
      if (d >= ds.meta.anchor) continue;
      const active = group.filter((g) => g.loan.first_due_date <= d);
      if (active.length === 0) continue;
      const ctxs = centreContext(active.map((g) => g.timeline), d);
      active.forEach((g, i) => {
        if (behaviourFeatures(g.timeline, d).due_weeks < 2) return;
        const f = riskFeatures(g.timeline, d, { ...ctxs[i], memberSince: g.borrower.member_since });
        rows.push({ t, d, item: g, ctx: ctxs[i], features: f, x: vectorize(f, RISK_FEATURES), y: t <= 22 ? riskLabel(g.timeline, d) : null, baseline: baselineFlag(g.timeline, d), branch: g.centre.branch_id });
      });
    }
  }
  return rows;
}

function chooseLambda(rows, folds) {
  const grid = [0.01, 0.1, 1, 5];
  let best = { lambda: 0.1, loss: Infinity };
  for (const lambda of grid) {
    let loss = 0;
    let n = 0;
    for (const [trainWeeks, valWeeks] of folds) {
      const tr = rows.filter((r) => trainWeeks.includes(r.t));
      const va = rows.filter((r) => valWeeks.includes(r.t));
      if (!tr.length || !va.length || !tr.some((r) => r.y) || !va.length) continue;
      const sc = fitScaler(tr.map((r) => r.x));
      const m = fitLogistic(tr.map((r) => standardize(r.x, sc)), tr.map((r) => r.y), { lambda, epochs: 600 });
      for (const r of va) {
        const z = standardize(r.x, sc);
        const logit = m.intercept + z.reduce((s, v, j) => s + v * m.weights[j], 0);
        loss += logLoss(1 / (1 + Math.exp(-logit)), r.y);
        n += 1;
      }
    }
    if (n && loss / n < best.loss) best = { lambda, loss: loss / n };
  }
  return best;
}

function quantile(xs, q) {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))];
}

export function trainRisk(ds, items) {
  const rows = riskRows(ds, items);
  const train = rows.filter((r) => r.t >= 4 && r.t <= 16 && r.y !== null);
  const test = rows.filter((r) => r.t >= 17 && r.t <= 22 && r.y !== null);
  const folds = [
    [[4, 5, 6, 7, 8, 9, 10], [11, 12, 13]],
    [[4, 5, 6, 7, 8, 9, 10, 11, 12, 13], [14, 15, 16]],
  ];
  const { lambda } = chooseLambda(train, folds);
  const scaler = fitScaler(train.map((r) => r.x));
  const fit = fitLogistic(train.map((r) => standardize(r.x, scaler)), train.map((r) => r.y), { lambda });
  const signIssues = [];
  const features = RISK_FEATURES.map((name, j) => {
    const okSign = Math.sign(fit.weights[j]) === EXPECTED_SIGN[name] || fit.weights[j] === 0;
    if (!okSign) signIssues.push({ feature: name, weight: fit.weights[j], expected_sign: EXPECTED_SIGN[name] });
    return {
      name,
      mean: r4(scaler.mean[j]),
      std: r4(scaler.std[j]),
      weight: fit.weights[j],
      expected_sign: EXPECTED_SIGN[name],
      cap: name === 'avg_days_late_last4' ? 14 : name === 'pay_slope_last4' ? 1.5 : null,
      reason_key: name,
      reason_eligible: okSign && fit.weights[j] !== 0,
    };
  });
  const model = { version: 'risk_v1', intercept: fit.intercept, features, bands: { support: 0, watch: 0 } };
  const trainP = train.map((r) => scoreLogistic(model, r.x).probability);
  model.bands.support = r4(quantile(trainP, 0.9));
  model.bands.watch = r4(quantile(trainP, 0.75));

  // ---- evaluation on test weeks 17–22 ----
  const scored = test.map((r) => ({ ...r, p: scoreLogistic(model, r.x).probability }));
  const groups = new Map();
  for (const r of scored) {
    const key = `${r.branch}:${r.t}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const precAt = (sortFn) => {
    const vals = [];
    for (const [, g] of groups) {
      const top = [...g].sort(sortFn).slice(0, 10);
      if (top.length) vals.push(top.filter((r) => r.y === 1).length / top.length);
    }
    return vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
  };
  const precModel = precAt((a, b) => b.p - a.p);
  const precBaseline = precAt((a, b) => b.baseline - a.baseline || b.features._behaviour.missed_last4 - a.features._behaviour.missed_last4);
  const positives = scored.filter((r) => r.y === 1);
  const recallModel = positives.filter((r) => r.p >= model.bands.support).length / (positives.length || 1);
  const recallBaseline = positives.filter((r) => r.baseline === 1).length / (positives.length || 1);
  const flaggedModel = scored.filter((r) => r.p >= model.bands.support);
  const flaggedBase = scored.filter((r) => r.baseline === 1);
  const precisionModel = flaggedModel.filter((r) => r.y === 1).length / (flaggedModel.length || 1);
  const precisionBase = flaggedBase.filter((r) => r.y === 1).length / (flaggedBase.length || 1);

  // lead time: borrowers reaching 3 consecutive missed weeks from week 17 on
  const byLoan = new Map();
  for (const r of rows.filter((x) => x.t >= 12)) {
    if (!byLoan.has(r.item.loan.id)) byLoan.set(r.item.loan.id, []);
    byLoan.get(r.item.loan.id).push(r);
  }
  const leadTimes = (threshold) => {
    const out = [];
    for (const [, rs] of byLoan) {
      rs.sort((a, b) => a.t - b.t);
      const crisis = rs.find((r) => r.t >= 17 && r.features.missed_last4 >= 3);
      if (!crisis) continue;
      const firstModel = rs.find((r) => r.t <= crisis.t && scoreLogistic(model, r.x).probability >= threshold);
      const firstBase = rs.find((r) => r.t <= crisis.t && r.baseline === 1);
      if (!firstModel && !firstBase) continue;
      out.push((firstBase?.t ?? crisis.t) - (firstModel?.t ?? crisis.t));
    }
    return out.sort((a, b) => a - b);
  };
  const leads = leadTimes(model.bands.support);
  const leadsWatch = leadTimes(model.bands.watch);
  const evaluation = {
    test_weeks: '17–22',
    train_rows: train.length,
    test_rows: test.length,
    positive_rate_train: r4(train.filter((r) => r.y).length / train.length),
    positive_rate_test: r4(positives.length / (test.length || 1)),
    lambda,
    model: { precision_at_10: r4(precModel), recall_at_support: r4(recallModel), precision_at_support: r4(precisionModel), roc_auc: r4(rocAuc(scored.map((r) => r.p), scored.map((r) => r.y))) },
    baseline: { rule: 'missed ≥1 of last 2 instalments', precision_at_10: r4(precBaseline), recall: r4(recallBaseline), precision: r4(precisionBase) },
    lead_time_weeks: {
      definition: 'weeks the model flagged before the baseline rule, for borrowers who reached 3 missed of the last 4 in test weeks (positive = model earlier)',
      support_band: { cases: leads.length, median: leads.length ? leads[Math.floor(leads.length / 2)] : null, share_flagged_earlier: r4(leads.filter((x) => x > 0).length / (leads.length || 1)) },
      watch_band: { cases: leadsWatch.length, median: leadsWatch.length ? leadsWatch[Math.floor(leadsWatch.length / 2)] : null, share_flagged_earlier: r4(leadsWatch.filter((x) => x > 0).length / (leadsWatch.length || 1)) },
    },
    honest_summary: [
      precModel >= precBaseline ? 'Model precision@10 beats the baseline rule.' : 'Baseline rule has higher precision@10 than the model on this data.',
      precisionModel >= precisionBase ? 'When the model flags "support", it is right more often than the rule.' : 'The rule is right more often than the model when it flags.',
      recallModel >= recallBaseline ? 'Model recall is at least the rule’s.' : 'The rule catches more of the borrowers who fall behind (higher recall).',
    ].join(' '),
    sign_check: signIssues.length ? signIssues : 'all weights have the expected sign',
    note: 'Trained and tested on synthetic data generated by src/seed/generator.js; indicative only.',
  };
  model.evaluation = evaluation;

  // golden cases
  const grng = createRng(4242);
  const golden = grng
    .shuffle(rows.filter((r) => r.t >= 6))
    .slice(0, 30)
    .map((r) => ({
      as_of: r.d,
      loan: slimLoan(r.item.loan),
      schedule: slimSchedule(r.item.schedule),
      entries: slimEntries(r.item.entries.filter((e) => e.collection_date <= r.d)),
      ctx: { centreMedianPrincipal: r.ctx.centreMedianPrincipal, centreArrearsRate: r.ctx.centreArrearsRate, memberSince: r.item.borrower.member_since },
      expected_features: Object.fromEntries(RISK_FEATURES.map((n) => [n, r.features[n]])),
      expected_probability: scoreRisk(model, r.features).probability,
    }));
  return { model, evaluation, golden, rows };
}

export function trainReplan(ds, items, maxVouchers = 2) {
  const byLoan = new Map(items.map((it) => [it.loan.id, it]));
  const rng = createRng(31);
  const rows = [];
  for (const lab of ds.slip_labels) {
    const it = byLoan.get(lab.loan_id);
    const isShock = lab.true_class === 'temporary_shock';
    const obs = isShock ? addDays(lab.slip_start_date, 7 * (rng.int(0, 1))) : addDays(lab.slip_start_date, 7 * rng.int(4, 7));
    const d = obs >= ds.meta.anchor ? addDays(ds.meta.anchor, -1) : obs;
    const peers = items.filter((x) => x.centre.id === it.centre.id && x.loan.first_due_date <= d);
    const ctxs = centreContext(peers.map((p) => p.timeline), d);
    const ctx = ctxs[peers.indexOf(it)];
    const f = replanFeatures(it.timeline, d, ctx);
    rows.push({ label: lab, d, it, ctx, features: f, x: vectorize(f, REPLAN_FEATURES), y: isShock ? 1 : 0, window_week: lab.window_week });
  }
  const train = rows.filter((r) => r.window_week <= 16);
  const test = rows.filter((r) => r.window_week >= 17);
  const scaler = fitScaler(train.map((r) => r.x));
  const fit = fitLogistic(train.map((r) => standardize(r.x, scaler)), train.map((r) => r.y), { lambda: 0.05, epochs: 2000 });
  const signIssues = [];
  const features = REPLAN_FEATURES.map((name, j) => {
    const exp = REPLAN_SIGN[name];
    const okSign = exp === 0 || Math.sign(fit.weights[j]) === exp || fit.weights[j] === 0;
    if (!okSign) signIssues.push({ feature: name, weight: fit.weights[j], expected_sign: exp });
    return { name, mean: r4(scaler.mean[j]), std: r4(scaler.std[j]), weight: fit.weights[j], expected_sign: exp, cap: null, reason_eligible: okSign && exp !== 0 && Math.abs(fit.weights[j]) > 0.01 };
  });
  const model = { version: 'replan_v1', intercept: fit.intercept, features, thresholds: { shock: 0.7, uncertain: 0.3 } };
  const evalSet = (set, predict) => {
    const tp = set.filter((r) => r.y === 1 && predict(r)).length;
    const fp = set.filter((r) => r.y === 0 && predict(r)).length;
    const fn = set.filter((r) => r.y === 1 && !predict(r)).length;
    const correct = set.filter((r) => (predict(r) ? 1 : 0) === r.y).length;
    return { accuracy: r4(correct / (set.length || 1)), precision: r4(tp / (tp + fp || 1)), recall: r4(tp / (tp + fn || 1)), n: set.length };
  };
  const modelPred = (r) => classifyShock(model, r.features).replan_class === 'temporary_shock';
  const basePred = (r) => r.features.clean_streak_before_slip >= 8;
  const evaluation = {
    train_episodes: train.length,
    test_episodes: test.length,
    model_shock_class: evalSet(test, modelPred),
    baseline_shock_class: { rule: '8+ clean weeks before the slip = shock', ...evalSet(test, basePred) },
    uncertain_share_test: r4(test.filter((r) => classifyShock(model, r.features).replan_class === 'uncertain').length / (test.length || 1)),
    sign_check: signIssues.length ? signIssues : 'all weights have the expected sign',
    note: 'Labels come from the generator’s documented assumptions (temporary shock vs chronic overload), not from real borrowers.',
    max_vouchers_per_cycle: maxVouchers,
  };
  model.evaluation = evaluation;
  const golden = rows.slice(0, 15).map((r) => ({
    as_of: r.d,
    loan: slimLoan(r.it.loan),
    schedule: slimSchedule(r.it.schedule),
    entries: slimEntries(r.it.entries.filter((e) => e.collection_date <= r.d)),
    ctx: { centreShortfallRate: r.ctx.centreShortfallRate },
    expected_features: Object.fromEntries(REPLAN_FEATURES.map((n) => [n, r.features[n]])),
    expected_probability: classifyShock(model, r.features).shock_probability,
  }));
  return { model, evaluation, golden };
}

const MODEL_TYPES = { burst_backfill: 'M1_BURST', late_night_spike: 'M2_ODD_HOURS', gradual_skim: 'M3_AMOUNT_DRIFT' };
const RULE_TYPES = { duplicate_same_officer: 'R1_DUPLICATE_SAME_OFFICER', amount_typo_x10: 'R2_AMOUNT_OUT_OF_BOUNDS', amount_typo_div10: 'R2_AMOUNT_OUT_OF_BOUNDS', off_day_entry: 'R3_OFF_DAY', wrong_officer: 'R4_UNASSIGNED_OFFICER' };

/** Signals for every entry in recorded order, per officer (as the runtime sees them). */
export function guardSignals(ds, items) {
  const loanInfo = new Map(items.map((it) => [it.loan.id, it]));
  const disasterPeriods = ds.disaster_events.map((d) => ({ centre_id: d.centre_id, starts_on: d.starts_on, ends_on: d.ends_on }));
  const inDisaster = (centreId, date) => disasterPeriods.some((p) => p.centre_id === centreId && date >= p.starts_on && (!p.ends_on || date <= p.ends_on));
  const histories = new Map();
  const sorted = [...ds.entries].filter((e) => e.entry_type !== 'correction_offset').sort((a, b) => (a.recorded_at_device < b.recorded_at_device ? -1 : 1));
  const out = [];
  for (const e of sorted) {
    const it = loanInfo.get(e.loan_id);
    const enriched = { ...e, weekly: it.loan.weekly_instalment_bdt, inDisaster: inDisaster(e.centre_id, e.collection_date) };
    const hist = histories.get(e.officer_id) ?? [];
    const sig = computeSignals(hist, enriched, SIGNAL_SPEC);
    hist.push(historyItem(sig, enriched));
    histories.set(e.officer_id, hist);
    out.push({ entry: e, sig, window_week: ds.windowWeekOf(e.collection_date) });
  }
  return out;
}

export function trainGuard(ds, items) {
  const planted = new Map(ds.planted_errors.map((p) => [p.entry_id, p.error_type]));
  const sigs = guardSignals(ds, items);
  const meanStd = (xs) => {
    const m = xs.reduce((a, b) => a + b, 0) / (xs.length || 1);
    return { mean: m, std: Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length || 1)) || 0.05 };
  };
  const clean = sigs.filter((s) => !planted.has(s.entry.id) && s.window_week <= 8);
  const prior = {
    m1: { ...meanStd(clean.map((s) => s.sig.m1)), minStd: 0.5 }, // a burst is many more borrowers per minute, not a slightly busier meeting
    m2: { ...meanStd(clean.map((s) => s.sig.m2)), minStd: 0.02 },
    m3: { ...meanStd(clean.map((s) => s.sig.m3).filter((x) => x !== null)), minStd: 0.01 },
  };
  // Layer-1 rule flags (also used to keep flagged entries out of the baselines, exactly as at runtime)
  const itemsByLoan = new Map(items.map((it) => [it.loan.id, it]));
  const priorByLoan = new Map();
  const ruleFlags = new Map();
  const ordered = [...ds.entries].filter((e) => e.entry_type !== 'correction_offset').sort((a, b) => (a.received_at_server < b.received_at_server ? -1 : 1));
  const disasterFor = (centreId, date) => ds.disaster_events.some((d) => d.centre_id === centreId && date >= d.starts_on && (!d.ends_on || date <= d.ends_on));
  for (const e of ordered) {
    const it = itemsByLoan.get(e.loan_id);
    const prior2 = priorByLoan.get(e.loan_id) ?? [];
    const ctx = buildRuleContext({ entry: e, loan: it.loan, schedule: it.schedule, priorEntries: prior2, centre: it.centre, inDisaster: disasterFor(e.centre_id, e.collection_date), serverNow: e.received_at_server });
    const flags = evaluateRules(e, ctx).map((f) => f.rule_code);
    if (flags.length) ruleFlags.set(e.id, flags);
    prior2.push(e);
    priorByLoan.set(e.loan_id, prior2);
  }

  // per-officer baselines: first 8 weeks of each officer's entries minus rule-flagged ones (same rule as src/ml/guardEngine.js)
  const baselines = {};
  const officers = [...new Set(sigs.map((s) => s.entry.officer_id))];
  const flaggedIds = new Set(ruleFlags.keys());
  for (const o of officers) baselines[o] = baselineFromSignals(baselineRows(sigs.filter((s) => s.entry.officer_id === o), 8, flaggedIds), prior, 60);
  const withZ = sigs.map((s) => ({ ...s, z: zScores(s.sig, baselines[s.entry.officer_id] ?? baselineFromSignals([], prior)) }));

  // threshold search on training weeks 4–16, per signal, maximising F1 for the targeted error type
  const trainSet = withZ.filter((s) => s.window_week >= 4 && s.window_week <= 16);
  const f1For = (set, pred, positive) => {
    const tp = set.filter((s) => pred(s) && positive(s)).length;
    const fp = set.filter((s) => pred(s) && !positive(s)).length;
    const fn = set.filter((s) => !pred(s) && positive(s)).length;
    return tp ? (2 * tp) / (2 * tp + fp + fn) : 0;
  };
  const grid = [1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 8, 10, 12];
  const pick = (zKey, type, extra = () => true) => {
    let best = { th: 3, f1: -1 };
    for (const th of grid) {
      const f1 = f1For(trainSet, (s) => s.z[zKey] >= th && extra(s), (s) => planted.get(s.entry.id) === type);
      if (f1 > best.f1) best = { th, f1 };
    }
    return best;
  };
  const t1 = pick('z1', 'burst_backfill');
  const t2 = pick('z2', 'late_night_spike', (s) => s.sig.odd);
  // M3 is judged per episode (an officer drifting), so pick the threshold that first fires inside the skim window
  let t3 = { th: 3, f1: 0 };
  for (const th of grid) {
    const crossings = trainSet.filter((s) => s.z.z3 >= th);
    const hits = crossings.filter((s) => planted.get(s.entry.id) === 'gradual_skim' || (s.entry.officer_id === ds.planted_errors.find((p) => p.error_type === 'gradual_skim')?.officer_id && s.window_week >= 15 && s.window_week <= 21));
    const precision = crossings.length ? hits.length / crossings.length : 0;
    const f1 = hits.length ? precision : 0;
    if (f1 > t3.f1 || (f1 === t3.f1 && th < t3.th)) t3 = { th, f1 };
  }
  const thresholds = { M1_BURST: t1.th, M2_ODD_HOURS: t2.th, M3_AMOUNT_DRIFT: t3.th, combined: Math.max(t1.th, t2.th) + 1.5, m3_cooldown: 40 };

  const model = {
    version: 'entry_guard_v1',
    kind: 'z-score drift detector with learned thresholds (not a deep model)',
    signals: SIGNAL_SPEC,
    global_prior_baseline: {
      m1: { mean: r4(prior.m1.mean), std: Math.max(prior.m1.minStd, r4(prior.m1.std)), n: 0 },
      m2: { mean: r4(prior.m2.mean), std: Math.max(prior.m2.minStd, r4(prior.m2.std)), n: 0 },
      m3: { mean: r4(prior.m3.mean), std: Math.max(prior.m3.minStd, r4(prior.m3.std)), n: 0 },
    },
    prior_min_std: { m1: prior.m1.minStd, m2: prior.m2.minStd, m3: prior.m3.minStd },
    shrinkage_k: 60,
    baseline_weeks: 8,
    thresholds,
  };

  // ---- evaluation (weeks 17–26): rules only vs rules + model ----
  const modelFlags = new Map();
  const states = new Map();
  for (const s of withZ) {
    const { flag, state } = modelDecision(s.z, s.sig, thresholds, states.get(s.entry.officer_id));
    states.set(s.entry.officer_id, state);
    if (flag) modelFlags.set(s.entry.id, flag.rule_code);
  }
  const evalWeeks = withZ.filter((s) => s.window_week >= 17);
  const report = (useModel) => {
    const flagged = evalWeeks.filter((s) => ruleFlags.has(s.entry.id) || (useModel && modelFlags.has(s.entry.id)));
    const truePos = flagged.filter((s) => planted.has(s.entry.id));
    const positives = evalWeeks.filter((s) => planted.has(s.entry.id));
    const byType = {};
    for (const type of [...Object.keys(RULE_TYPES), ...Object.keys(MODEL_TYPES)]) {
      const pos = positives.filter((s) => planted.get(s.entry.id) === type);
      const caught = pos.filter((s) => ruleFlags.has(s.entry.id) || (useModel && modelFlags.has(s.entry.id)));
      if (pos.length) byType[type] = { planted: pos.length, caught: caught.length, recall: r4(caught.length / pos.length) };
    }
    // skim is an episode: caught if any M3 flag lands on that officer during the skim weeks
    if (useModel) {
      const skimOfficer = ds.planted_errors.find((p) => p.error_type === 'gradual_skim')?.officer_id;
      const episodeCaught = withZ.some((s) => s.entry.officer_id === skimOfficer && s.window_week >= 15 && s.window_week <= 22 && modelFlags.get(s.entry.id) === 'M3_AMOUNT_DRIFT');
      byType.gradual_skim_episode = { caught: episodeCaught };
    }
    const cleanCount = evalWeeks.filter((s) => !planted.has(s.entry.id)).length;
    return {
      flagged: flagged.length,
      precision: r4(truePos.length / (flagged.length || 1)),
      recall: r4(truePos.length / (positives.length || 1)),
      false_flag_rate_on_clean: r4((flagged.length - truePos.length) / (cleanCount || 1)),
      by_type: byType,
    };
  };
  const evaluation = { eval_weeks: '17–26', rules_only: report(false), rules_plus_model: report(true), thresholds_from_training_weeks: '4–16' };
  model.evaluation = evaluation;

  const golden = createRng(77)
    .shuffle(withZ.filter((s) => s.window_week >= 4))
    .slice(0, 30)
    .map((s) => ({ signals: s.sig, baseline: baselines[s.entry.officer_id], expected_z: { z1: r4(s.z.z1), z2: r4(s.z.z2), z3: r4(s.z.z3) } }));
  return { model, evaluation, golden, baselines };
}

export function trainAll(ds) {
  const items = bundles(ds);
  const risk = trainRisk(ds, items);
  const replan = trainReplan(ds, items);
  const guard = trainGuard(ds, items);
  return { risk, replan, guard, items };
}
