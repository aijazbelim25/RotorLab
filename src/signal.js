'use strict';
// Same numerical kernel in Node and the offline, classic-script browser build.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RotorSignal = factory();
})(globalThis, function () {
  // In-place radix-2 Cooley–Tukey FFT. Forward transform, unscaled.
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) [re[i], re[j]] = [re[j], re[i]];
    }
    for (let width = 2; width <= n; width *= 2) {
      const step = (-2 * Math.PI) / width,
        c = Math.cos(step),
        s = Math.sin(step),
        half = width / 2;
      for (let j = 0; j < n; j += width) {
        let wr = 1,
          wi = 0;
        for (let k = j; k < j + half; k++) {
          const b = k + half,
            tr = re[b] * wr - im[b] * wi,
            ti = re[b] * wi + im[b] * wr;
          re[b] = re[k] - tr;
          im[b] = im[k] - ti;
          re[k] += tr;
          im[k] += ti;
          const next = wr * c - wi * s;
          wi = wi * c + wr * s;
          wr = next;
        }
      }
    }
  }
  function welch(samples, rate) {
    const n = 2 ** Math.floor(Math.log2(Math.min(4096, samples.length)));
    const w = Float64Array.from(
      { length: n },
      (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n),
    );
    const norm = rate * w.reduce((sum, x) => sum + x * x, 0);
    const re = new Float64Array(n),
      im = new Float64Array(n),
      psd = new Float64Array(n / 2 + 1);
    let frames = 0;
    for (let start = 0; start + n <= samples.length; start += n / 2) {
      let diffSum = 0;
      const origin = samples[start];
      for (let i = 0; i < n; i++) diffSum += samples[start + i] - origin;
      const delta = diffSum / n;
      for (let i = 0; i < n; i++)
        re[i] = (samples[start + i] - origin - delta) * w[i];
      im.fill(0);
      fft(re, im);
      for (let k = 0; k < psd.length; k++)
        psd[k] +=
          (re[k] * re[k] + im[k] * im[k]) * (k === 0 || k === n / 2 ? 1 : 2);
      frames++;
    }
    let peak = 1;
    for (let i = 0; i < psd.length; i++) {
      psd[i] /= norm * frames;
      if (i > 0 && psd[i] > psd[peak]) peak = i;
    }
    return {
      fftSize: n,
      frames,
      binHz: rate / n,
      psd,
      peakHz: psd[peak] > 0 ? (peak * rate) / n : null,
    };
  }
  function analyze(samples, rate) {
    if (!Number.isFinite(rate) || rate < 1 || rate > 192000)
      throw new RangeError('Sample rate must be 1–192000 Hz');
    if (
      !(Array.isArray(samples) || ArrayBuffer.isView(samples)) ||
      !Number.isInteger(samples.length) ||
      samples.length < 256 ||
      samples.length > 65536
    )
      throw new RangeError('Expected 256–65536 samples');
    for (const x of samples)
      if (!Number.isFinite(x) || Math.abs(x) > 1e9)
        throw new RangeError(
          'Invalid sample: expected finite amplitude no greater than 1e9',
        );
    const origin = samples[0];
    let moment = 0;
    for (const x of samples) moment += x - origin;
    const offset = moment / samples.length;
    let energy = 0,
      fourth = 0,
      max = 0;
    for (const x of samples) {
      const ac = x - origin - offset,
        sq = ac * ac;
      energy += sq;
      fourth += sq * sq;
      max = Math.max(max, Math.abs(ac));
    }
    const variance = energy / samples.length,
      rms = Math.sqrt(variance);
    const crest = rms ? max / rms : 0,
      kurtosis = variance ? fourth / samples.length / (variance * variance) : 0;
    const spectrum = welch(samples, rate),
      bands = [0, 0, 0, 0];
    let total = 0;
    for (let i = 1; i < spectrum.psd.length; i++) {
      const hz = i * spectrum.binHz,
        pow = spectrum.psd[i];
      bands[hz < 1000 ? 0 : hz < 4000 ? 1 : hz < 10000 ? 2 : 3] += pow;
      total += pow;
    }
    const fractions = bands.map((v) => (total ? v / total : 0));
    const log = (v) => Math.log10(Math.max(v, 1e-12));
    return {
      mean: origin + offset,
      rms,
      crest,
      kurtosis,
      flat: rms === 0,
      bands: fractions,
      features: [log(rms), log(crest), log(kurtosis), ...fractions],
      ...spectrum,
    };
  }
  return { analyze };
});
