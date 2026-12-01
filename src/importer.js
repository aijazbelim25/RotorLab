'use strict';

(function (root) {
  const MAX_BYTES = 2 * 1024 * 1024;
  const MIN_RATE = 1,
    MAX_RATE = 192000;
  const MIN_SAMPLES = 256;
  const MAX_SAMPLES = 65536;
  const COUNT_ERROR = `CSV must contain ${MIN_SAMPLES} to ${MAX_SAMPLES} samples.`;
  const DECIMAL = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

  function requireRate(value, hint = '') {
    const rate =
      typeof value === 'string' && DECIMAL.test(value.trim())
        ? Number(value)
        : value;
    if (!Number.isFinite(rate) || rate < MIN_RATE || rate > MAX_RATE) {
      throw new Error(
        `Sample rate must be a number from ${MIN_RATE} to ${MAX_RATE} Hz.${hint}`,
      );
    }
    return rate;
  }

  function unquote(field) {
    const token = field.trim();
    // These columns only contain numbers or fixed names; embedded commas, quotes
    // and newlines can never be valid values. Remove only paired outer CSV quotes.
    return token.length >= 2 &&
      token[0] === '"' &&
      token[token.length - 1] === '"'
      ? token.slice(1, -1).trim()
      : token;
  }

  function fieldNumber(field, name, row, hint) {
    if (!field) throw new Error(`Line ${row}: ${name} cannot be blank.${hint}`);
    const value = Number(field);
    if (!DECIMAL.test(field) || !Number.isFinite(value)) {
      throw new Error(
        `Line ${row}: ${name} must be a finite decimal number.${hint}`,
      );
    }
    return value;
  }

  function exceedsByteLimit(text) {
    // UTF-8 uses one to three bytes per UTF-16 code unit. Near the cap, count the
    // non-ASCII overhead without allocating an encoded copy of the entire file.
    let bytes = text.length;
    if (bytes > MAX_BYTES) return true;
    if (bytes <= MAX_BYTES / 3) return false;
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      if (cp >= 0x80) bytes += cp < 0x800 ? 1 : 2; // Surrogate pairs already count as two units.
      if (bytes > MAX_BYTES) return true;
    }
    return false;
  }

  /** Parse accel, or time_s,accel (seconds). Return {samples: Float64Array, rate: Hz}.
   * The supplied rate is used only for accel-only records. No resampling or filtering.
   */
  function parseCSV(text, suppliedRate) {
    if (typeof text !== 'string')
      throw new TypeError('CSV input must be text.');
    if (exceedsByteLimit(text))
      throw new Error('CSV is too large. The maximum size is 2 MiB.');
    const data = [];
    let columns = 0;
    let firstTime, lastTime;
    let shortest = Infinity,
      longest = 0,
      shortestRow,
      longestRow;
    const newline = /\r\n?|\n/g;
    let start = 0;
    for (let row = 1; start < text.length; row++) {
      const end = newline.exec(text);
      const line = text.slice(start, end ? end.index : text.length).trim();
      start = end ? newline.lastIndex : text.length;
      if (!line) continue; // A blank record is not the same as an empty field.
      const fields = line.split(',', 3).map(unquote);
      const headerHint =
        columns === 0
          ? ' Optional headers: "accel" or "time_s,accel" (time in seconds).'
          : '';
      if (fields.length > 2 || (columns !== 0 && fields.length !== columns)) {
        const expected =
          columns === 0
            ? '1 or 2 columns'
            : `${columns} column${columns === 1 ? '' : 's'}`;
        throw new Error(
          `Line ${row}: expected ${expected} in this CSV record.${headerHint}`,
        );
      }
      if (columns === 0) {
        columns = fields.length;
        if (columns === 1 && fields[0] === 'accel') continue;
        if (columns === 2 && fields[0] === 'time_s' && fields[1] === 'accel')
          continue;
      }
      if (data.length === MAX_SAMPLES)
        throw new Error(`Line ${row}: too many samples. ${COUNT_ERROR}`);
      if (columns === 2) {
        const time = fieldNumber(
          fields[0],
          'time_s (seconds)',
          row,
          headerHint,
        );
        if (data.length === 0) firstTime = time;
        else {
          const interval = time - lastTime;
          if (interval <= 0)
            throw new Error(
              `Line ${row}: timestamps must be strictly increasing.`,
            );
          if (interval < shortest) {
            shortest = interval;
            shortestRow = row;
          }
          if (interval > longest) {
            longest = interval;
            longestRow = row;
          }
        }
        lastTime = time;
      }
      const accel = fieldNumber(fields[columns - 1], 'accel', row, headerHint);
      if (Math.abs(accel) > 1e9)
        throw new Error(`Line ${row}: accel must be between -1e9 and 1e9.`);
      data.push(accel);
    }
    if (data.length < MIN_SAMPLES)
      throw new Error(`${COUNT_ERROR} Found ${data.length}.`);
    let rate;
    if (columns === 2) {
      const span = lastTime - firstTime;
      const meanInterval = span / (data.length - 1);
      // Extremes suffice: every interval must lie within 2% of the span-derived mean.
      // This allows rounded timestamps without overlooking a single dropped sample.
      const shortIsWorse = meanInterval - shortest > longest - meanInterval;
      const worst = shortIsWorse ? shortest : longest;
      if (Math.abs(worst / meanInterval - 1) > 0.02 + 1e-12) {
        const row = shortIsWorse ? shortestRow : longestRow;
        throw new Error(
          `Line ${row}: timestamps are not uniform; each interval must be within 2% of the mean.`,
        );
      }
      rate = 1 / meanInterval;
      if (rate < MIN_RATE || rate > MAX_RATE) {
        // Subtracting large time origins can put a true endpoint rate just outside its limit.
        // Snap only when the span difference is within the timestamps' binary64 precision.
        const limit = rate < MIN_RATE ? MIN_RATE : MAX_RATE;
        const resolution =
          Number.EPSILON * Math.max(Math.abs(firstTime), Math.abs(lastTime));
        if (Math.abs(span - (data.length - 1) / limit) <= resolution)
          rate = limit;
      }
      rate = requireRate(rate, ' Check that timestamps are in seconds.');
    } else {
      rate = requireRate(suppliedRate);
    }
    return { samples: Float64Array.from(data), rate };
  }

  const api = { parseCSV };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RotorImport = api;
})(globalThis);
