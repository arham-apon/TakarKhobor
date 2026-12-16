/**
 * L2-regularised logistic regression with standardisation (blueprint 11.2), small enough to train
 * in-process. Explanation arithmetic: contribution_i = weight_i × z_i; logit = intercept + Σ contributions.
 */
export const sigmoid = (x) => 1 / (1 + Math.exp(-x));

export function fitScaler(X) {
  const d = X[0].length;
  const mean = new Array(d).fill(0);
  const std = new Array(d).fill(0);
  for (const row of X) row.forEach((v, j) => (mean[j] += v / X.length));
  for (const row of X) row.forEach((v, j) => (std[j] += (v - mean[j]) ** 2 / X.length));
  return { mean, std: std.map((s) => Math.sqrt(s) || 1) };
}

export const standardize = (row, scaler) => row.map((v, j) => (v - scaler.mean[j]) / scaler.std[j]);

/**
 * Full-batch gradient descent (Adam) on the weighted log-loss + λ‖w‖²/2.
 * classWeight 'balanced' weights each class by n / (2 · n_class).
 */
export function fitLogistic(Z, y, { lambda = 0.1, epochs = 1500, lr = 0.05, classWeight = 'balanced' } = {}) {
  const n = Z.length;
  const d = Z[0].length;
  const pos = y.reduce((a, b) => a + b, 0);
  const wPos = classWeight === 'balanced' && pos > 0 ? n / (2 * pos) : 1;
  const wNeg = classWeight === 'balanced' && pos < n ? n / (2 * (n - pos)) : 1;
  let w = new Array(d).fill(0);
  let b = Math.log((pos + 1) / (n - pos + 1));
  const m = new Array(d + 1).fill(0);
  const v = new Array(d + 1).fill(0);
  const beta1 = 0.9;
  const beta2 = 0.999;
  const totalWeight = y.reduce((s, yi) => s + (yi ? wPos : wNeg), 0);
  for (let t = 1; t <= epochs; t += 1) {
    const g = new Array(d + 1).fill(0);
    for (let i = 0; i < n; i += 1) {
      let z = b;
      for (let j = 0; j < d; j += 1) z += w[j] * Z[i][j];
      const err = (sigmoid(z) - y[i]) * (y[i] ? wPos : wNeg);
      for (let j = 0; j < d; j += 1) g[j] += err * Z[i][j];
      g[d] += err;
    }
    for (let j = 0; j < d; j += 1) g[j] = g[j] / totalWeight + lambda * w[j] / n * 10;
    g[d] /= totalWeight;
    for (let j = 0; j <= d; j += 1) {
      m[j] = beta1 * m[j] + (1 - beta1) * g[j];
      v[j] = beta2 * v[j] + (1 - beta2) * g[j] * g[j];
      const mh = m[j] / (1 - beta1 ** t);
      const vh = v[j] / (1 - beta2 ** t);
      const step = (lr * mh) / (Math.sqrt(vh) + 1e-8);
      if (j < d) w[j] -= step;
      else b -= step;
    }
  }
  w = w.map((x) => Math.round(x * 1e6) / 1e6);
  return { weights: w, intercept: Math.round(b * 1e6) / 1e6 };
}

/** Score one raw feature vector with an exported model ({features:[{mean,std,weight}], intercept}). */
export function scoreLogistic(model, raw) {
  const contributions = model.features.map((f, j) => {
    const x = f.cap != null ? Math.min(raw[j], f.cap) : raw[j];
    const z = f.std ? (x - f.mean) / f.std : 0;
    return f.weight * z;
  });
  const logit = model.intercept + contributions.reduce((a, b) => a + b, 0);
  return { probability: sigmoid(logit), logit, contributions };
}

export function logLoss(p, y) {
  const e = 1e-12;
  return -(y * Math.log(p + e) + (1 - y) * Math.log(1 - p + e));
}

/** Area under the ROC curve (rank statistic). */
export function rocAuc(scores, labels) {
  const pairs = scores.map((s, i) => [s, labels[i]]).sort((a, b) => a[0] - b[0]);
  let rankSum = 0;
  let pos = 0;
  pairs.forEach(([, l], i) => {
    if (l) {
      rankSum += i + 1;
      pos += 1;
    }
  });
  const neg = pairs.length - pos;
  if (!pos || !neg) return null;
  return (rankSum - (pos * (pos + 1)) / 2) / (pos * neg);
}
