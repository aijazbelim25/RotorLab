'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { fit, predict, featureNames, tieLabel } = require('../src/model.js');

function score(rows, predictionKey) {
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0;
  for (const row of rows) {
    if (row.actual === 'flag') {
      if (row[predictionKey] === 'flag') tp++;
      else fn++;
    } else {
      if (row[predictionKey] === 'flag') fp++;
      else tn++;
    }
  }
  const sensitivity = tp / (tp + fn),
    specificity = tn / (tn + fp);
  return {
    balancedAccuracy: (sensitivity + specificity) / 2,
    sensitivity,
    specificity,
    tp,
    fp,
    tn,
    fn,
    total: tp + fp + tn + fn,
  };
}

function bearingGroups(rows) {
  if (!Array.isArray(rows))
    throw new TypeError('Expected an array of feature rows');
  const groups = new Map(),
    ids = new Set();
  for (const row of rows) {
    if (!row || !Number.isSafeInteger(row.bearing))
      throw new TypeError('Expected a numeric integer bearing');
    const { bearing, stage, id } = row;
    if (typeof id !== 'string' || !id.trim())
      throw new TypeError('Expected a recording ID');
    if (ids.has(id)) throw new RangeError(`Duplicate recording ID: ${id}`);
    ids.add(id);
    if (![0, 1, 2].includes(stage))
      throw new RangeError(`Invalid stage for ${id}`);
    if (!groups.has(bearing)) groups.set(bearing, new Set());
    const stages = groups.get(bearing);
    if (stages.has(stage))
      throw new RangeError(`Duplicate stage ${stage} for bearing ${bearing}`);
    stages.add(stage);
  }
  if (groups.size < 2)
    throw new RangeError(
      'At least two bearings are needed for held-out evaluation',
    );
  for (const [bearing, stages] of groups) {
    if (stages.size !== 3)
      throw new RangeError(`Bearing ${bearing} must include stages 0, 1 and 2`);
  }
  return groups.keys();
}

function crossValidate(rows) {
  const folds = {},
    rmsFolds = {};
  for (const bearing of bearingGroups(rows)) {
    const train = rows.filter((row) => row.bearing !== bearing);
    folds[bearing] = fit(train);
    rmsFolds[bearing] = fit(train, [0]);
  }
  const heldOut = rows.map(({ id, bearing, stage, features }) => {
    const { label, margin, contributions } = predict(folds[bearing], features);
    const rms = predict(rmsFolds[bearing], features);
    return {
      id,
      bearing,
      stage,
      actual: stage === 0 ? 'baseline' : 'flag',
      predicted: label,
      margin,
      contributions,
      baselinePredicted: rms.label,
      baselineMargin: rms.margin,
    };
  });
  return {
    schema: 1,
    featureNames,
    tieLabel,
    rows: heldOut,
    folds,
    metrics: score(heldOut, 'predicted'),
    baseline: score(heldOut, 'baselinePredicted'),
  };
}

module.exports = { crossValidate };

if (require.main === module) {
  const data = path.join(__dirname, '..', 'data');
  try {
    const rows = JSON.parse(
      fs.readFileSync(path.join(data, 'features.json'), 'utf8'),
    );
    const report = crossValidate(rows);
    // Fixed Ottawa cohort: one baseline and two flag measurements per held-out bearing.
    if (
      Object.keys(report.folds).length !== 20 ||
      [report.metrics, report.baseline].some(
        (m) => m.total !== 60 || m.tp + m.fn !== 40 || m.tn + m.fp !== 20,
      )
    ) {
      throw new RangeError(
        'Expected 60 recordings from 20 bearings: 20 baseline, 40 flag',
      );
    }
    fs.writeFileSync(
      path.join(data, 'benchmark.json'),
      JSON.stringify(report, null, 2) + '\n',
    );
    console.log(
      'Wrote data/benchmark.json: 60 held-out predictions across 20 bearings.',
    );
  } catch (error) {
    console.error(`Benchmark failed: ${error.message}`);
    process.exitCode = 1;
  }
}
