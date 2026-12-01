'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const assert = require('node:assert/strict'),
  test = require('node:test');
const ROOT = path.join(__dirname, '..');

test('the rebuild reads little-endian float32 bytes without normalizing or fabricating samples', () => {
  const p = path.join(ROOT, 'scripts', 'features.js');
  assert.ok(fs.existsSync(p), 'missing feature rebuild');
  const { decode, makeRow } = require(p);
  const bits = Buffer.alloc(4096 * 4);
  for (let i = 0; i < 4096; i++) bits.writeFloatLE(i % 2 ? -2 : 2, 4 * i);
  const record = {
    id: 'test',
    bearing: 1,
    stage: 0,
    family: 'Healthy',
    rate: 8192,
    sampleCount: 4096,
    data: bits.toString('base64'),
  };
  const xs = decode(record);
  assert.equal(xs.length, 4096);
  assert.equal(xs[1], -2);
  const f = makeRow(record);
  assert.equal(f.id, 'test');
  assert.equal(f.bearing, 1);
  assert.equal(f.features.length, 7);
  assert.ok(Math.abs(f.features[0] - Math.log10(2)) < 1e-12);
  assert.throws(() => decode({ ...record, sampleCount: 5 }), /length/i);
});
