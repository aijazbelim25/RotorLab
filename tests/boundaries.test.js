'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { analyze } = require('../src/signal.js');
test('bad rates and incomplete/unsafe sequences fail before any FFT', () => {
  const x = Array(512).fill(2);
  for (const rate of [0, NaN, Infinity, -100, 200000])
    assert.throws(() => analyze(x, rate), /rate/i);
  for (const seq of [[], [2], Array(255).fill(1), Array(65537).fill(1)])
    assert.throws(() => analyze(seq, 12000), /sample/i);
  for (const v of [NaN, Infinity, 1e20, '1']) {
    const bad = x.slice();
    bad[7] = v;
    assert.throws(() => analyze(bad, 12000), /sample/i);
  }
});
test('constant decimal input has no AC energy or invented dominant frequency', () => {
  const r = analyze(Array(300).fill(9.81), 12000);
  assert.equal(r.flat, true);
  assert.equal(r.rms, 0);
  assert.equal(r.peakHz, null);
  assert.equal(
    r.psd.reduce((s, x) => s + x),
    0,
  );
});
