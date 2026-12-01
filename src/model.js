'use strict';
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RotorModel = factory();
})(globalThis, function () {
  const tieLabel = 'baseline'; // an exactly zero margin has no evidence in favor of flag
  const featureNames = Object.freeze([
    'log10(RMS)',
    'log10(crest factor)',
    'log10(Pearson kurtosis)',
    '0–1 kHz AC power fraction',
    '1–4 kHz AC power fraction',
    '4–10 kHz AC power fraction',
    '10 kHz–Nyquist AC power fraction',
  ]);
  const ALL = featureNames.map((_, i) => i);

  function validateVector(features) {
    if (
      !(Array.isArray(features) || ArrayBuffer.isView(features)) ||
      features.length !== ALL.length ||
      !ALL.every((i) => Number.isFinite(features[i]))
    ) {
      throw new TypeError('Features must contain seven finite numbers');
    }
  }

  function fit(rows, dimensions = ALL) {
    if (
      !Array.isArray(dimensions) ||
      dimensions.length === 0 ||
      new Set(dimensions).size !== dimensions.length ||
      ![...dimensions].every(
        (i) => Number.isInteger(i) && i >= 0 && i < ALL.length,
      )
    ) {
      throw new RangeError(
        'Dimensions must be distinct feature indices from 0 to 6',
      );
    }
    const classes = new Set();
    if (!Array.isArray(rows))
      throw new TypeError('Expected an array of training rows');
    for (const row of rows) {
      if (![0, 1, 2].includes(row?.stage))
        throw new RangeError('Stage must be 0, 1 or 2');
      validateVector(row.features);
      classes.add(row.stage === 0 ? 'baseline' : 'flag');
    }
    if (classes.size !== 2)
      throw new RangeError('Training rows must contain both classes');
    const means = [],
      stds = [],
      centroids = { baseline: [], flag: [] };
    for (const dim of dimensions) {
      // Welford's update: identical readings (including repeated decimals) give exactly zero variance.
      let n = 0,
        mean = 0,
        m2 = 0;
      const classMean = { baseline: 0, flag: 0 },
        count = { baseline: 0, flag: 0 };
      for (const { stage, features } of rows) {
        const x = features[dim],
          label = stage === 0 ? 'baseline' : 'flag';
        const delta = x - mean;
        mean += delta / ++n;
        m2 += delta * (x - mean);
        classMean[label] += (x - classMean[label]) / ++count[label];
      }
      const std = Math.sqrt(m2 / n); // population, not sample, standard deviation
      means.push(mean);
      stds.push(std);
      for (const label of ['baseline', 'flag']) {
        centroids[label].push(std === 0 ? 0 : (classMean[label] - mean) / std);
      }
    }
    return { dimensions: [...dimensions], means, stds, centroids };
  }

  function predict(model, features) {
    validateVector(features);
    const contributions = model.dimensions.map((dim, i) => {
      if (model.stds[i] === 0) return 0;
      const z = (features[dim] - model.means[i]) / model.stds[i];
      const b = model.centroids.baseline[i],
        f = model.centroids.flag[i];
      // Factored form of (z - b)^2 - (z - f)^2; a positive term favors flag.
      return (f - b) * (z - b + (z - f));
    });
    const margin = contributions.reduce((a, b) => a + b, 0);
    return { label: margin > 0 ? 'flag' : tieLabel, contributions, margin };
  }

  return { fit, predict, featureNames, tieLabel };
});
