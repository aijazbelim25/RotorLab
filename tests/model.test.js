'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const modelPath = path.join(__dirname, '../src/model.js');
const model = fs.existsSync(modelPath) ? require(modelPath) : {};

// Arithmetic fixtures only; not recordings or estimates of model performance.
const vector = (rms, crest = 0, kurtosis = 0) => [
  rms,
  crest,
  kurtosis,
  0,
  0,
  0,
  0,
];
const row = (stage, ...values) => ({ stage, features: vector(...values) });
function close(actual, expected) {
  assert.ok(
    Math.abs(actual - expected) < 1e-12,
    `expected ${expected}, got ${actual}`,
  );
}

test('fit uses the population scale and one standardized centroid per class', () => {
  assert.equal(typeof model.fit, 'function', 'missing centroid fit');
  const fitted = model.fit([row(0, 0), row(0, 2), row(1, 4), row(2, 6)]);
  assert.deepEqual(fitted.dimensions, [0, 1, 2, 3, 4, 5, 6]);
  close(fitted.means[0], 3);
  close(fitted.stds[0], Math.sqrt(5));
  close(fitted.centroids.baseline[0], -2 / Math.sqrt(5));
  close(fitted.centroids.flag[0], 2 / Math.sqrt(5));
});

test('prediction decomposes unbounded evidence in selected original-feature order', () => {
  assert.equal(typeof model.predict, 'function', 'missing centroid prediction');
  const fitted = model.fit(
    [row(0, 0, 8, 30), row(0, 2, 6, 30), row(1, 4, 4, 30), row(2, 6, 2, 30)],
    [1, 2, 0],
  );
  const p = model.predict(fitted, vector(5, 6, 900));
  assert.equal(p.label, 'flag');
  assert.equal(p.contributions.length, 3);
  close(p.contributions[0], -1.6); // crest favors baseline
  assert.equal(p.contributions[1], 0); // constant in training even though 900 is unseen
  close(p.contributions[2], 3.2); // log RMS favors flag
  close(p.margin, 1.6);
  assert.equal(
    p.margin,
    p.contributions.reduce((a, b) => a + b, 0),
  );
});

test('classic browser script and Node predict identically from the same JSON fold', () => {
  const vm = require('node:vm');
  const browser = vm.createContext({});
  assert.doesNotThrow(() =>
    vm.runInContext(fs.readFileSync(modelPath, 'utf8'), browser),
  );
  const train = [row(0, -2), row(1, 2), row(2, 2)];
  const snapshot = JSON.parse(JSON.stringify(model.fit(train)));
  assert.equal(
    JSON.stringify(browser.RotorModel.fit(train)),
    JSON.stringify(snapshot),
  );
  const probe = vector(-1);
  assert.equal(
    JSON.stringify(browser.RotorModel.predict(snapshot, probe)),
    JSON.stringify(model.predict(snapshot, probe)),
  );
});

test('ties return the declared baseline label even with twice as many flag rows', () => {
  const train = [row(0, 0), row(1, 2), row(2, 2)];
  const fitted = model.fit(train, [0]);
  assert.equal(model.tieLabel, 'baseline', 'tie rule must be declared');
  const tie = model.predict(fitted, vector(1));
  assert.equal(tie.margin, 0);
  assert.equal(tie.label, model.tieLabel);
  assert.equal(model.predict(fitted, vector(1.01)).label, 'flag');
  assert.equal(model.predict(fitted, vector(0.99)).label, 'baseline');
  const constant = model.fit([row(0, 0.1), row(1, 0.1), row(2, 0.1)]);
  assert.deepEqual(model.predict(constant, vector(99)), {
    label: 'baseline',
    contributions: [0, 0, 0, 0, 0, 0, 0],
    margin: 0,
  });
});

test('invalid vectors, labels, training cohorts and dimensions cannot silently yield a prediction', () => {
  const valid = [row(0, 0), row(2, 1)];
  const fit = model.fit(valid);
  for (const invalid of [
    [1],
    vector(NaN),
    vector(Infinity),
    vector('3'),
    Array(7),
  ]) {
    assert.throws(
      () => model.fit([...valid, { stage: 1, features: invalid }]),
      /seven finite/i,
    );
    assert.throws(() => model.predict(fit, invalid), /seven finite/i);
  }
  assert.throws(() => model.fit([...valid, row(3, 1)]), /stage/i);
  for (const invalid of [[], [row(2, 0)], [row(0, 1)]]) {
    assert.throws(() => model.fit(invalid), /both classes/i);
  }
  for (const invalid of [[], [1, 1], [-1], [7], [0.5], ['0']]) {
    assert.throws(() => model.fit(valid, invalid), /dimensions/i);
  }
});
