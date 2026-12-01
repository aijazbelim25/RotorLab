'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const model = require('../src/model.js');
const script = path.join(__dirname, '../scripts/benchmark.js');
const bench = fs.existsSync(script) ? require(script) : {};

// Deliberately synthetic unit-test rows: the first coordinate identifies the bearing,
// while the second identifies the stage. No data is read from or written to the project dataset.
function fixtures(bearings) {
  return bearings.flatMap((bearing) =>
    [0, 1, 2].map((stage) => ({
      id: `unit-${bearing}-${stage}`,
      family: 'Unit test',
      bearing,
      stage,
      features: [bearing, stage === 0 ? -1 : 1, 0, 0, 0, 0, 0],
    })),
  );
}

test('every prediction comes from a model fit without any stage of its bearing', () => {
  assert.equal(
    typeof bench.crossValidate,
    'function',
    'missing grouped cross-validation',
  );
  const source = fixtures([7, 11, 19]);
  const output = bench.crossValidate(source);
  assert.equal(output.schema, 1);
  assert.deepEqual(Object.keys(output.folds).sort(), ['11', '19', '7']);
  assert.deepEqual(
    output.rows.map((r) => r.id),
    source.map((r) => r.id),
  );
  for (const row of output.rows) {
    const { bearing, stage, features } = source.find((r) => r.id === row.id);
    const expectedFit = model.fit(source.filter((r) => r.bearing !== bearing));
    assert.deepEqual(output.folds[bearing], expectedFit);
    const p = model.predict(expectedFit, features);
    assert.deepEqual(
      [row.bearing, row.stage, row.actual, row.predicted, row.margin],
      [bearing, stage, stage === 0 ? 'baseline' : 'flag', p.label, p.margin],
    );
  }
  const changed = source.map((r) =>
    r.bearing === 7 ? { ...r, features: r.features.map((x) => x + 999) } : r,
  );
  assert.deepEqual(bench.crossValidate(changed).folds['7'], output.folds['7']);
});

test('full and RMS-only metrics compare the exact same held-out recordings', () => {
  const source = fixtures([1, 2, 3]).map((r) => ({
    ...r,
    features: [0, ...r.features.slice(1)],
  }));
  const result = bench.crossValidate(source);
  function check(m, tp, fp, tn, fn, sensitivity, specificity) {
    assert.ok(m, 'missing held-out metrics');
    assert.deepEqual([m.tp, m.fp, m.tn, m.fn], [tp, fp, tn, fn]);
    assert.equal(m.tp + m.fn, 6);
    assert.equal(m.tn + m.fp, 3);
    assert.equal(m.sensitivity, sensitivity);
    assert.equal(m.specificity, specificity);
    assert.equal(m.balancedAccuracy, (sensitivity + specificity) / 2);
  }
  check(result.metrics, 6, 0, 3, 0, 1, 1);
  check(result.baseline, 0, 0, 3, 6, 0, 1);
  for (const r of result.rows) {
    const held = source.find((s) => s.id === r.id);
    const rms = model.fit(
      source.filter((s) => s.bearing !== held.bearing),
      [0],
    );
    assert.equal(r.baselinePredicted, model.predict(rms, held.features).label);
  }
});

test('report declares the feature order, exact tie label and class totals', () => {
  const result = bench.crossValidate(fixtures([2, 9]));
  assert.deepEqual(result.featureNames, [
    'log10(RMS)',
    'log10(crest factor)',
    'log10(Pearson kurtosis)',
    '0–1 kHz AC power fraction',
    '1–4 kHz AC power fraction',
    '4–10 kHz AC power fraction',
    '10 kHz–Nyquist AC power fraction',
  ]);
  assert.equal(result.tieLabel, 'baseline');
  for (const scores of [result.metrics, result.baseline]) {
    assert.equal(scores.total, 6);
    assert.equal(scores.tp + scores.fn, 4);
    assert.equal(scores.tn + scores.fp, 2);
  }
});

test('ambiguous bearing identities or incomplete stage sets are rejected, not scored', () => {
  const valid = fixtures([7, 11, 19]);
  assert.throws(() => bench.crossValidate(valid.slice(1)), /stages/i);
  assert.throws(
    () => bench.crossValidate([...valid, { ...valid[0], id: 'new-id' }]),
    /duplicate.*stage/i,
  );
  assert.throws(
    () => bench.crossValidate([...valid, { ...valid[0], stage: 2 }]),
    /duplicate.*id/i,
  );
  assert.throws(
    () =>
      bench.crossValidate(
        valid.map((r, i) => (i === 0 ? { ...r, bearing: '7' } : r)),
      ),
    /bearing/i,
  );
  assert.throws(
    () => bench.crossValidate(fixtures([7])),
    /at least two bearings/i,
  );
});

test('CLI writes only a complete benchmark beside its input and preserves output on input errors', (t) => {
  const { spawnSync } = require('node:child_process');
  const temp = fs.mkdtempSync(
    path.join(require('node:os').tmpdir(), 'rotorlab-bench-test-'),
  );
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  for (const dir of ['src', 'scripts', 'data'])
    fs.mkdirSync(path.join(temp, dir));
  const cli = path.join(temp, 'scripts', 'benchmark.js');
  fs.copyFileSync(script, cli);
  fs.copyFileSync(
    require.resolve('../src/model.js'),
    path.join(temp, 'src', 'model.js'),
  );
  const input = path.join(temp, 'data', 'features.json');
  const output = path.join(temp, 'data', 'benchmark.json');
  const run = () =>
    spawnSync(process.execPath, [cli], {
      cwd: path.join(temp, 'src'),
      encoding: 'utf8',
    });
  const missing = run();
  assert.equal(
    missing.status,
    1,
    'missing features.json must fail without writing',
  );
  assert.match(missing.stderr, /features\.json/);
  assert.ok(!fs.existsSync(output));

  const source = fixtures(Array.from({ length: 20 }, (_, i) => i + 1));
  fs.writeFileSync(input, JSON.stringify(source));
  const ok = run();
  assert.equal(ok.status, 0, ok.stderr);
  const written = fs.readFileSync(output, 'utf8');
  assert.deepEqual(
    JSON.parse(written),
    JSON.parse(JSON.stringify(bench.crossValidate(source))),
  );
  assert.deepEqual(fs.readdirSync(path.dirname(output)).sort(), [
    'benchmark.json',
    'features.json',
  ]);
  fs.writeFileSync(input, JSON.stringify(source.slice(3))); // valid groups, wrong measurement count
  assert.equal(run().status, 1);
  assert.equal(fs.readFileSync(output, 'utf8'), written);
  fs.unlinkSync(input);
  assert.equal(run().status, 1);
  assert.equal(fs.readFileSync(output, 'utf8'), written);
});
