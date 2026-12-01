'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { parseCSV } = require('../src/importer.js');

function rows(count, makeRow = () => '0') {
  return Array.from({ length: count }, (_, i) => makeRow(i)).join('\n');
}

function classicScriptAPI() {
  const browser = vm.createContext({});
  vm.runInContext(
    fs.readFileSync(require.resolve('../src/importer.js'), 'utf8'),
    browser,
  );
  return browser.RotorImport;
}

test('headerless accel keeps the first and last samples and the supplied rate', () => {
  const { samples, rate } = parseCSV(
    rows(256, (i) => i - 128),
    42000,
  );
  assert.deepEqual(
    samples,
    Float64Array.from({ length: 256 }, (_, i) => i - 128),
  );
  assert.equal(rate, 42000);
});

test('standalone classic script exposes the same parser as RotorImport', () => {
  const importer = classicScriptAPI();
  const { samples, rate } = importer.parseCSV(rows(256), 8000);
  assert.equal(
    Object.prototype.toString.call(samples),
    '[object Float64Array]',
  );
  assert.equal(samples.length, 256);
  assert.equal(rate, 8000);
});

test('recognizes accel header with BOM, blank lines, CRLF and field whitespace', () => {
  const text =
    '\uFEFF \r\n accel \r\n' +
    rows(256, () => ' \t-2.5E+1 ').replaceAll('\n', '\r\n\r\n') +
    '\r\n  \t';
  assert.deepEqual(parseCSV(text, 1).samples, new Float64Array(256).fill(-25));
});

test('validates the one-column Hz input without JavaScript coercion surprises', () => {
  const csv = rows(256);
  for (const value of [
    undefined,
    null,
    '',
    '  ',
    false,
    true,
    [1200],
    '0x10',
    '1kHz',
    NaN,
    Infinity,
    0,
    -1,
    0.999,
    192000.01,
  ]) {
    assert.throws(
      () => parseCSV(csv, value),
      /rate.*1.*192000.*Hz/i,
      String(value),
    );
  }
  for (const [value, expected] of [
    [1, 1],
    [' 1.25e3 ', 1250],
    [192000, 192000],
  ]) {
    assert.equal(parseCSV(csv, value).rate, expected);
  }
});

test('accepts signed decimals and exponents; rejects nondecimal or nonfinite samples with their line number', () => {
  const literals = ['+.5', '-.25E+2', '2.', '004', '1e-3', '-0'];
  const expected = [0.5, -25, 2, 4, 0.001, -0];
  const valid = parseCSV(
    rows(256, (i) => literals[i % literals.length]),
    1000,
  ).samples;
  assert.deepEqual(
    valid,
    Float64Array.from({ length: 256 }, (_, i) => expected[i % expected.length]),
  );
  for (const token of [
    'NaN',
    'Infinity',
    '-Infinity',
    '1e309',
    '0x10',
    '0b10',
    '0o10',
    '12x',
    '1 2',
    '.',
    '--1',
    '1e',
    '1_000',
  ]) {
    const invalid =
      '\uFEFFaccel\r\n\r\n' + rows(256, (i) => (i === 9 ? token : '0'));
    assert.throws(
      () => parseCSV(invalid, 1000),
      /line 12.*accel.*finite decimal/i,
      token,
    );
  }
});

test('reports the expected header and seconds rather than treating an unknown first row as metadata', () => {
  for (const header of [
    'velocity',
    'time_ms,accel',
    'time_us,accel',
    'time_s,velocity',
    'accel,time_s',
    'time_s;accel',
  ]) {
    assert.throws(
      () => parseCSV(header + '\n' + rows(256), 1000),
      /line 1.*header.*time_s,accel.*seconds/i,
      header,
    );
  }
  assert.throws(
    () => parseCSV('0x10\n' + rows(256), 1000),
    /line 1.*finite decimal/i,
  );
});

test('infers Hz from timestamp span with or without a header and ignores an unrelated supplied rate', () => {
  const values = rows(256, (i) => `${(i - 16) / 2048}, ${i / 2}`);
  for (const header of ['', '\uFEFF time_s , accel \r\n']) {
    const { samples, rate } = parseCSV(header + values, 'not needed');
    assert.equal(rate, 2048);
    assert.deepEqual(
      samples,
      Float64Array.from({ length: 256 }, (_, i) => i / 2),
    );
  }
});

test('every record has exactly the declared one or two columns, including the first record', () => {
  for (const text of ['time_s,accel,z\n' + rows(256), '0,1,2\n' + rows(256)]) {
    assert.throws(() => parseCSV(text, 8000), /line 1.*column/i);
  }
  for (const [header, bad] of [
    ['accel', '0,42'],
    ['time_s,accel', '1'],
    ['time_s,accel', '0,1,2'],
  ]) {
    const text =
      header +
      '\n' +
      rows(256, (i) => (i === 4 ? bad : header === 'accel' ? '0' : `${i},0`));
    assert.throws(() => parseCSV(text, 8000), /line 6.*column/i, bad);
  }
});

test('empty timestamp or amplitude fields are errors, never inferred zeros or skipped records', () => {
  for (const [bad, field] of [
    [',2', 'time_s'],
    [' \t,2', 'time_s'],
    ['4, ', 'accel'],
    [',', 'time_s'],
  ]) {
    const text =
      'time_s,accel\n' + rows(256, (i) => (i === 4 ? bad : `${i},2`));
    assert.throws(
      () => parseCSV(text),
      new RegExp(`line 6.*${field}.*blank`, 'i'),
      bad,
    );
  }
});

test('requires finite decimal timestamps that strictly increase, including the final timestamp', () => {
  for (const bad of ['NaN', '1e309', '0x10', 'Infinity']) {
    assert.throws(
      () => parseCSV(rows(256, (i) => `${i === 255 ? bad : i},1`)),
      /line 256.*time_s.*finite decimal/i,
      bad,
    );
  }
  for (const bad of ['254', '-1']) {
    assert.throws(
      () => parseCSV(rows(256, (i) => `${i === 255 ? bad : i},1`)),
      /line 256.*strictly increas/i,
      bad,
    );
  }
});

test('checks every interval against the whole-record mean: rounded 42 kHz passes, gaps and excess jitter fail', () => {
  const rounded = rows(4096, (i) => `${(i / 42000).toFixed(7)},-1`);
  const signal = parseCSV(rounded);
  assert.ok(Math.abs(signal.rate - 42000) < 0.1, `rate ${signal.rate}`);
  assert.deepEqual(signal.samples, new Float64Array(4096).fill(-1));
  for (const offset of [0.025, -0.025, 1]) {
    // Shift the entire tail. Only a single interval is bad; the average barely changes.
    const gap = rows(1000, (i) => `${(i + (i >= 500 ? offset : 0)) / 1000},0`);
    assert.throws(
      () => parseCSV(gap),
      /line 501.*(?:uniform|jitter).*2%/i,
      String(offset),
    );
  }
  const mild = rows(1000, (i) => `${(i + (i === 500 ? 0.019 : 0)) / 1000},0`);
  assert.equal(parseCSV(mild).rate, 1000);
});

test('enforces both sample-count boundaries without truncating oversized records', () => {
  for (const csv of ['', 'accel\r\n', '\r\n \t', rows(255), rows(65537)]) {
    assert.throws(() => parseCSV(csv, 8000), /256.*65536.*samples/i);
  }
  for (const count of [256, 65536]) {
    const { samples } = parseCSV(
      rows(count, (i) => i),
      8000,
    );
    assert.equal(samples.length, count);
    assert.equal(samples.at(-1), count - 1);
  }
  assert.throws(
    () => parseCSV('time_s,accel\n' + rows(255, (i) => `${i},1`)),
    /256.*65536.*samples/i,
  );
});

test('allows flat signals and the exact amplitude bounds, but rejects either overflow sign', () => {
  for (const x of [-1e9, 0, 1e9]) {
    assert.deepEqual(
      parseCSV(
        rows(256, () => x),
        100,
      ).samples,
      new Float64Array(256).fill(x),
    );
  }
  for (const x of [-1000000001, 1000000001]) {
    const csv =
      'time_s,accel\n' + rows(256, (i) => `${i},${i === 255 ? x : 0}`);
    assert.throws(() => parseCSV(csv), /line 257.*accel.*1e9/i);
  }
});

test('inferred Hz obeys the same physical limits; the error names the seconds unit', () => {
  for (const rate of [1, 192000]) {
    const result = parseCSV(rows(256, (i) => `${i / rate},0`));
    assert.ok(Math.abs(result.rate - rate) < 1e-9);
  }
  for (const rate of [0.9, 192001, 1e8]) {
    assert.throws(
      () => parseCSV(rows(256, (i) => `${i / rate},0`)),
      /rate.*1.*192000.*Hz.*seconds/i,
    );
  }
});

test('rejects data larger than 2 MiB of UTF-8 before inspecting the first field', () => {
  const limit = 2 * 1024 * 1024;
  const data = rows(256);
  const exact = data.padEnd(limit, ' ');
  assert.equal(parseCSV(exact, 1000).samples.length, 256);
  assert.throws(() => parseCSV('!' + exact, 1000), /2 MiB/i);
  // Under the JS string-length cap, over the byte cap: BOM + multibyte whitespace.
  const wide = '\uFEFF!' + '\u3000'.repeat(Math.ceil(limit / 3));
  assert.ok(wide.length < limit);
  assert.throws(() => parseCSV(wide, 1000), /2 MiB/i);
});

test('requires decoded text, not objects or binary file contents', () => {
  for (const value of [undefined, null, 123, ['1'], new Uint8Array(256)]) {
    assert.throws(() => parseCSV(value, 1000), /CSV.*text/i);
  }
});

test('endpoint roundoff at a nonzero time origin does not exclude an exact rate boundary', () => {
  for (const [start, hz] of [
    [1.04, 1],
    [1, 192000],
    [12345.67, 192000],
  ]) {
    const { rate } = parseCSV(rows(256, (i) => `${start + i / hz},1`));
    assert.equal(rate, hz);
  }
  assert.throws(
    () => parseCSV(rows(256, (i) => `${1 + i / 192000.0001},1`)),
    /rate.*192000/i,
  );
});

test('classic script enforces the byte boundary without platform encoding helpers', () => {
  const importer = classicScriptAPI();
  const limit = 2 * 1024 * 1024;
  const prefix = '\uFEFF' + rows(256);
  const exact = prefix + ' '.repeat(limit - Buffer.byteLength(prefix, 'utf8'));
  assert.equal(importer.parseCSV(exact, 1000).samples.length, 256);
  assert.throws(() => importer.parseCSV(exact + ' ', 1000), /2 MiB/i);
  assert.throws(
    () => importer.parseCSV('!' + '🚜'.repeat(limit / 4), 1000),
    /2 MiB/i,
  );
});

test('CSV-quoted simple fields are decoded before validation; malformed or empty quotes are errors', () => {
  const csv =
    '"time_s","accel"\n' + rows(256, (i) => `"${i / 1024}", "-2.5e1"`);
  const result = parseCSV(csv);
  assert.equal(result.rate, 1024);
  assert.deepEqual(result.samples, new Float64Array(256).fill(-25));
  for (const bad of ['""', '"12', '12"', '"1""2"', '"1,2"']) {
    assert.throws(
      () =>
        parseCSV('"accel"\n' + rows(256, (i) => (i === 17 ? bad : '1')), 512),
      /line 19/i,
      bad,
    );
  }
});
