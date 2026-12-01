'use strict';
// A per-pixel min/max trace preserves narrow impacts that stride-based decimation erases.
globalThis.RotorPlot = (function () {
  const mono = '11px "IBM Plex Mono",Consolas,monospace';
  const compact = (n) =>
    Math.abs(n) >= 1000
      ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k'
      : Number(n.toPrecision(3)).toString();
  const states = new WeakMap();
  const bound = new WeakSet();
  function draw(canvas, live, ref, mode, zoom) {
    const W = Math.round(canvas.clientWidth),
      H = Math.round(canvas.clientHeight);
    if (!W || !H) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.font = mono;
    const left = 44,
      right = 12,
      top = 23,
      bottom = 27,
      w = Math.max(1, W - left - right),
      h = Math.max(1, H - top - bottom);
    const spec = mode === 'freq',
      a = live.result,
      rate = live.record.rate;
    const count = spec
      ? zoom
        ? Math.min(a.psd.length, Math.max(5, Math.ceil(a.psd.length / 8)))
        : a.psd.length
      : zoom
        ? Math.max(16, Math.floor(live.samples.length / 8))
        : live.samples.length;
    const endX = spec ? (count - 1) * a.binHz : ((count - 1) * 1000) / rate;
    const series = [
      ...(ref ? [{ v: ref, col: '#7ca99a', lw: 1 }] : []),
      { v: live, col: '#f5b871', lw: 1.35 },
    ];
    const val = (v, i) =>
      spec
        ? 10 * Math.log10(Math.max(v.result.psd[i], 1e-24))
        : v.samples[i] - v.result.mean;
    let lo = Infinity,
      hi = -Infinity;
    for (const { v } of series)
      for (let i = 0; i < count; i++) {
        const y = val(v, i);
        if (y < lo) lo = y;
        if (y > hi) hi = y;
      }
    if (spec) {
      hi = Math.ceil(hi / 10) * 10;
      lo = Math.max(hi - 75, Math.floor(lo / 10) * 10);
      if (hi === lo) lo = hi - 10;
    } else {
      const max = Math.max(Math.abs(hi), Math.abs(lo));
      const lim = (max || 1) * 1.05;
      lo = -lim;
      hi = lim;
    }
    const ypx = (v) => top + h - ((v - lo) / (hi - lo)) * h;
    c.fillStyle = '#8898a8';
    c.textAlign = 'left';
    c.fillText(
      spec ? 'PSD · dB re 1 (m/s²)²/Hz' : 'AC acceleration · m/s²',
      0,
      12,
    );
    const xMarks = W < 440 ? 4 : 6;
    for (let i = 0; i <= xMarks; i++) {
      const x = left + (w * i) / xMarks;
      c.strokeStyle = '#26303a';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, top);
      c.lineTo(x, top + h);
      c.stroke();
      c.fillStyle = '#8898a8';
      c.textAlign = i === 0 ? 'left' : i === xMarks ? 'right' : 'center';
      c.fillText(
        compact((endX * i) / xMarks) +
          (i === xMarks ? (spec ? ' Hz' : ' ms') : ''),
        x,
        H - 8,
      );
    }
    for (let i = 0; i <= 4; i++) {
      const valY = lo + ((hi - lo) * i) / 4,
        y = ypx(valY);
      c.strokeStyle = !spec && i === 2 ? '#43505e' : '#26303a';
      c.beginPath();
      c.moveTo(left, y);
      c.lineTo(left + w, y);
      c.stroke();
      c.fillStyle = '#8898a8';
      c.textAlign = 'right';
      c.fillText(compact(valY), left - 6, y + 3);
    }
    c.save();
    c.beginPath();
    c.rect(left, top, w, h);
    c.clip();
    for (const { v, col, lw } of series) {
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.beginPath();
      let started = false;
      if (count <= w) {
        for (let i = 0; i < count; i++) {
          const x = left + (i * w) / (count - 1),
            y = ypx(val(v, i));
          if (i) c.lineTo(x, y);
          else c.moveTo(x, y);
        }
      } else
        for (let col = 0; col < w; col++) {
          const from = Math.floor((col * count) / w),
            to = Math.floor(((col + 1) * count) / w);
          let min = Infinity,
            max = -Infinity,
            l = from,
            u = from;
          for (let i = from; i < to; i++) {
            const q = val(v, i);
            if (q < min) {
              min = q;
              l = i;
            }
            if (q > max) {
              max = q;
              u = i;
            }
          }
          const x = left + col,
            first = ypx(l < u ? min : max),
            last = ypx(l < u ? max : min);
          if (started) c.lineTo(x, first);
          else {
            c.moveTo(x, first);
            started = true;
          }
          c.lineTo(x, last);
        }
      c.stroke();
    }
    c.restore();
    states.set(canvas, {
      W,
      H,
      dpr,
      left,
      top,
      w,
      h,
      lo,
      hi,
      count,
      endX,
      spec,
      live,
      ref,
      val,
      ypx,
      index: Math.floor(count / 2),
    });
    clearProbe(canvas);
    bindProbe(canvas);
  }
  // Probe values are original samples/bins, never the pixel-envelope approximation.
  function clearProbe(canvas) {
    const state = states.get(canvas);
    const tooltip = document.getElementById('plot-tooltip');
    const overlay = document.getElementById('plot-cursor');
    if (tooltip) tooltip.hidden = true;
    if (overlay) overlay.hidden = true;
    if (state) state.probing = false;
  }
  function showProbe(canvas, index, keyboard = false) {
    const s = states.get(canvas);
    if (!s) return;
    const tooltip = document.getElementById('plot-tooltip');
    const overlay = document.getElementById('plot-cursor');
    if (!tooltip || !overlay) return;
    const { W, H, dpr, left, top, w, h, count, spec, live, ref, val, ypx } = s;
    index = Math.max(0, Math.min(count - 1, index));
    s.index = index;
    s.probing = true;
    const x = left + (index * w) / (count - 1);
    const value = val(live, index);
    const axis = spec
      ? index * live.result.binHz
      : (index * 1000) / live.record.rate;
    const format = (n, digits = 3) =>
      n.toLocaleString('en-US', { maximumFractionDigits: digits });
    const unit = spec ? 'dB' : 'm/s²';
    const heading = format(axis, spec ? 2 : 3) + (spec ? ' Hz' : ' ms');
    document.getElementById('probe-x').textContent = heading;
    document.getElementById('probe-y').textContent = format(value) + ' ' + unit;
    const reference = document.getElementById('probe-ref');
    reference.hidden = !ref;
    reference.textContent = ref
      ? 'Ref ' + format(val(ref, index)) + ' ' + unit
      : '';
    tooltip.dataset.sampleIndex = String(index);
    tooltip.dataset.value = String(value);
    tooltip.dataset.x = String(axis);
    tooltip.dataset.domain = spec ? 'freq' : 'time';
    tooltip.hidden = false;
    overlay.hidden = false;
    overlay.width = Math.round(W * dpr);
    overlay.height = Math.round(H * dpr);
    const c = overlay.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.strokeStyle = '#91a1b4';
    c.lineWidth = 1;
    c.setLineDash([3, 4]);
    c.beginPath();
    c.moveTo(x, top);
    c.lineTo(x, top + h);
    c.stroke();
    c.setLineDash([]);
    const dot = (v, col) => {
      const y = Math.max(top, Math.min(top + h, ypx(v)));
      c.beginPath();
      c.arc(x, y, 3.5, 0, Math.PI * 2);
      c.fillStyle = col;
      c.fill();
      c.strokeStyle = '#10151b';
      c.lineWidth = 2;
      c.stroke();
    };
    if (ref) dot(val(ref, index), '#7ca99a');
    dot(value, '#f5b871');
    const tw = tooltip.offsetWidth,
      th = tooltip.offsetHeight;
    const tx = x + 18 + tw < W ? x + 18 : Math.max(0, x - tw - 18);
    const ty = Math.max(20, Math.min(H - th - 24, ypx(value) - th - 16));
    tooltip.style.transform = 'translate(' + tx + 'px,' + ty + 'px)';
    if (keyboard)
      document.getElementById('probe-readout').textContent =
        heading +
        ', selected ' +
        format(value) +
        ' ' +
        unit +
        (ref ? ', reference ' + format(val(ref, index)) + ' ' + unit : '');
  }
  function bindProbe(canvas) {
    if (bound.has(canvas)) return;
    bound.add(canvas);
    let frame = 0,
      latestX = 0;
    const cancel = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    };
    canvas.addEventListener('pointermove', (event) => {
      latestX = event.clientX;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const s = states.get(canvas);
        if (!s) return;
        const x = latestX - canvas.getBoundingClientRect().left;
        if (x < s.left || x > s.left + s.w) {
          clearProbe(canvas);
          return;
        }
        showProbe(canvas, Math.round(((x - s.left) * (s.count - 1)) / s.w));
      });
    });
    canvas.addEventListener('pointerdown', (event) => {
      cancel();
      const s = states.get(canvas);
      if (!s) return;
      const x = event.clientX - canvas.getBoundingClientRect().left;
      if (x < s.left || x > s.left + s.w) {
        clearProbe(canvas);
        return;
      }
      canvas.focus({ preventScroll: true });
      showProbe(
        canvas,
        Math.round(((x - s.left) * (s.count - 1)) / s.w),
        event.pointerType === 'touch',
      );
    });
    canvas.addEventListener('pointerleave', (event) => {
      cancel();
      // Touch release emits pointerleave; retain its inspected sample until
      // another tap, a scroll cancellation, a new signal or loss of focus.
      if (event.pointerType !== 'touch') clearProbe(canvas);
    });
    canvas.addEventListener('pointercancel', () => {
      cancel();
      clearProbe(canvas);
    });
    canvas.addEventListener('blur', () => {
      cancel();
      clearProbe(canvas);
    });
    canvas.addEventListener('keydown', (event) => {
      const s = states.get(canvas);
      if (!s) return;
      if (event.key === 'Escape') {
        cancel();
        clearProbe(canvas);
        return;
      }
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
        return;
      event.preventDefault();
      const step = event.shiftKey ? Math.max(1, Math.round(s.count / 50)) : 1;
      const i =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? s.count - 1
            : s.index + (event.key === 'ArrowRight' ? step : -step);
      showProbe(canvas, i, true);
    });
  }
  return { draw, clearProbe };
})();
