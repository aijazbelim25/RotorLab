'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const file = path.join(__dirname, '../src/signal.js');
const dsp = fs.existsSync(file) ? require(file) : {};

test('detrended RMS ignores sensor bias and recovers a known sine amplitude', () => {
  assert.equal(typeof dsp.analyze, 'function', 'missing signal analyzer');
  const signal = Array.from(
    { length: 4096 },
    (_, i) => 17 + 2 * Math.sin((2 * Math.PI * 128 * i) / 4096),
  );
  const r = dsp.analyze(signal, 4096);
  assert.ok(Math.abs(r.rms - Math.SQRT2) < 1e-9, `RMS ${r.rms}`);
});

const tone = (n, rate, hz, amplitude = 1) =>
  Array.from(
    { length: n },
    (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / rate),
  );
test('Welch PSD finds a known tone and integrates to its mean-square energy', () => {
  const r = dsp.analyze(tone(16384, 8192, 512, 2), 8192);
  assert.ok(r.psd instanceof Float64Array, 'missing single-sided PSD');
  assert.equal(r.fftSize, 4096);
  assert.equal(r.frames, 7);
  assert.equal(r.binHz, 2);
  assert.equal(r.peakHz, 512);
  assert.ok(Math.abs(r.psd.reduce((s, p) => s + p, 0) * r.binHz - 2) < 1e-8);
});

test('the seven model inputs describe tone shape and correctly allocate integrated spectral energy', () => {
  for (const [j, hz] of [512, 2048, 8192, 16384].entries()) {
    const r = dsp.analyze(tone(16384, 65536, hz, 2), 65536);
    assert.ok(Array.isArray(r.features), 'missing feature vector');
    assert.equal(r.features.length, 7);
    assert.ok(Math.abs(r.crest - Math.SQRT2) < 1e-9);
    // At precisely Fs/4, the sampled squared sine alternates 0/1.
    const expected = hz === 16384 ? 2 : 1.5;
    assert.ok(Math.abs(r.kurtosis - expected) < 1e-8);
    assert.ok(Math.abs(r.features[0] - Math.log10(Math.SQRT2)) < 1e-9);
    assert.ok(Math.abs(r.features[1] - Math.log10(r.crest)) < 1e-9);
    assert.ok(Math.abs(r.features[2] - Math.log10(r.kurtosis)) < 1e-9);
    assert.ok(r.features[3 + j] > 0.99999);
    assert.ok(
      Math.abs(r.features.slice(3).reduce((a, b) => a + b) - 1) < 1e-12,
    );
  }
});
