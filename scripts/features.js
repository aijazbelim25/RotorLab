'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { analyze } = require('../src/signal.js');
const root = path.join(__dirname, '..');
function decode(record) {
  const b = Buffer.from(record.data, 'base64');
  if (b.length !== record.sampleCount * 4)
    throw new Error('Recording byte length does not match metadata');
  return Float32Array.from({ length: record.sampleCount }, (_, i) =>
    b.readFloatLE(i * 4),
  );
}
function makeRow(record) {
  const { id, bearing, stage, family } = record;
  return {
    id,
    bearing,
    stage,
    family,
    features: analyze(decode(record), record.rate).features,
  };
}
if (require.main === module) {
  const rows = JSON.parse(
    fs.readFileSync(path.join(root, 'data/library.json'), 'utf8'),
  ).records.map(makeRow);
  fs.writeFileSync(
    path.join(root, 'data/features.json'),
    JSON.stringify(rows, null, 2) + '\n',
  );
  console.log(
    `Computed ${rows.length} feature vectors from original accelerometer excerpts.`,
  );
}
module.exports = { decode, makeRow };
