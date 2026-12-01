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
  const morphs = new WeakMap();
  let sweepEnabled = true;
  let sweepRaf = 0;
  let sweepStart = 0;
  const reducedMotion = () =>
    typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);

  function stopSweep() {
    if (sweepRaf) cancelAnimationFrame(sweepRaf);
    sweepRaf = 0;
    const sweepCanvas = document.getElementById('plot-sweep');
    if (sweepCanvas) {
      const ctx = sweepCanvas.getContext('2d');
      ctx?.clearRect(0, 0, sweepCanvas.width, sweepCanvas.height);
    }
  }

  function startSweep(canvas) {
    stopSweep();
    if (!sweepEnabled || reducedMotion()) return;
    const sweepCanvas = document.getElementById('plot-sweep');
    if (!sweepCanvas) return;
    sweepStart = performance.now();
    const tick = (now) => {
      if (!sweepEnabled || reducedMotion()) {
        stopSweep();
        return;
      }
      const s = states.get(canvas);
      if (!s || !canvas.clientWidth) {
        sweepRaf = requestAnimationFrame(tick);
        return;
      }
      const { W, H, dpr, left, top, w, h, count, live, val, ypx } = s;
      if (sweepCanvas.width !== Math.round(W * dpr) || sweepCanvas.height !== Math.round(H * dpr)) {
        sweepCanvas.width = Math.round(W * dpr);
        sweepCanvas.height = Math.round(H * dpr);
      }
      const c = sweepCanvas.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      const t = ((now - sweepStart) % 4200) / 4200;
      const x = left + t * w;
      const idx = Math.max(0, Math.min(count - 1, Math.round(t * (count - 1))));
      const y = Math.max(top, Math.min(top + h, ypx(val(live, idx))));
      c.save();
      c.beginPath();
      c.rect(left, top, w, h);
      c.clip();
      const trailW = Math.min(96, w * 0.22);
      const grad = c.createLinearGradient(x - trailW, 0, x, 0);
      grad.addColorStop(0, 'rgba(229, 169, 82, 0)');
      grad.addColorStop(1, 'rgba(229, 169, 82, 0.13)');
      c.fillStyle = grad;
      c.fillRect(x - trailW, top, trailW, h);
      c.strokeStyle = 'rgba(229, 169, 82, 0.65)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(x, top);
      c.lineTo(x, top + h);
      c.stroke();
      c.beginPath();
      c.arc(x, y, 5.5, 0, Math.PI * 2);
      c.fillStyle = 'rgba(229, 169, 82, 0.28)';
      c.fill();
      c.beginPath();
      c.arc(x, y, 2.5, 0, Math.PI * 2);
      c.fillStyle = '#E5A952';
      c.fill();
      c.restore();
      sweepRaf = requestAnimationFrame(tick);
    };
    sweepRaf = requestAnimationFrame(tick);
  }

  function setSweep(enabled, canvas) {
    sweepEnabled = Boolean(enabled);
    if (sweepEnabled && canvas) startSweep(canvas);
    else stopSweep();
  }

  function sampleEnvelope(seriesList, count, w, val, ypx) {
    return seriesList.map(({ v, col, glow, lw }) => {
      const pts = [];
      if (count <= w) {
        for (let i = 0; i < count; i++) {
          pts.push([i, ypx(val(v, i))]);
        }
      } else {
        for (let colIdx = 0; colIdx < w; colIdx++) {
          const from = Math.floor((colIdx * count) / w),
            to = Math.floor(((colIdx + 1) * count) / w);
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
          const first = ypx(l < u ? min : max),
            last = ypx(l < u ? max : min);
          pts.push([colIdx, first, last]);
        }
      }
      return { col, glow, lw, pts, dense: count > w };
    });
  }

  function draw(canvas, live, ref, mode, zoom) {
    const W = Math.round(canvas.clientWidth),
      H = Math.round(canvas.clientHeight);
    if (!W || !H) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const c = canvas.getContext('2d');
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
      ...(ref
        ? [
            {
              v: ref,
              col: '#2EE59D',
              glow: 'rgba(46, 229, 157, 0.16)',
              lw: 1.1,
            },
          ]
        : []),
      {
        v: live,
        col: '#E5A952',
        glow: 'rgba(229, 169, 82, 0.22)',
        lw: 1.5,
      },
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
    const targetSeries = sampleEnvelope(series, count, w, val, ypx);

    const prevMorph = morphs.get(canvas);
    if (prevMorph?.raf) cancelAnimationFrame(prevMorph.raf);

    const renderFrame = (progress) => {
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, W, H);
      c.font = mono;
      c.fillStyle = '#A19E97';
      c.textAlign = 'left';
      c.fillText(
        spec ? 'PSD · dB re 1 (m/s²)²/Hz' : 'AC acceleration · m/s²',
        0,
        12,
      );
      const xMarks = W < 440 ? 4 : 6;
      for (let i = 0; i <= xMarks; i++) {
        const x = left + (w * i) / xMarks;
        c.strokeStyle = '#1E1E21';
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(x, top);
        c.lineTo(x, top + h);
        c.stroke();
        // Subtle graticule tick mark at bottom axis
        c.strokeStyle = '#3F3F46';
        c.beginPath();
        c.moveTo(x, top + h);
        c.lineTo(x, top + h + 4);
        c.stroke();
        c.fillStyle = '#71717A';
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
        c.strokeStyle = !spec && i === 2 ? '#3F3F46' : '#1E1E21';
        c.beginPath();
        c.moveTo(left, y);
        c.lineTo(left + w, y);
        c.stroke();
        c.fillStyle = '#71717A';
        c.textAlign = 'right';
        c.fillText(compact(valY), left - 6, y + 3);
      }
      c.save();
      c.beginPath();
      c.rect(left, top, w, h);
      c.clip();
      const prevPrimary = prevMorph?.primary;
      targetSeries.forEach((sObj, sIdx) => {
        const isPrimary = sIdx === targetSeries.length - 1;
        const useMorph =
          isPrimary &&
          progress < 1 &&
          prevPrimary &&
          prevPrimary.dense === sObj.dense &&
          prevPrimary.pts.length === sObj.pts.length;
        const tracePath = () => {
          c.beginPath();
          let started = false;
          if (!sObj.dense) {
            for (let i = 0; i < sObj.pts.length; i++) {
              const x = left + (i * w) / (count - 1);
              const ty = sObj.pts[i][1];
              const y = useMorph
                ? prevPrimary.pts[i][1] + (ty - prevPrimary.pts[i][1]) * progress
                : ty;
              if (i) c.lineTo(x, y);
              else c.moveTo(x, y);
            }
          } else {
            for (let col = 0; col < sObj.pts.length; col++) {
              const x = left + col;
              const tFirst = sObj.pts[col][1];
              const tLast = sObj.pts[col][2];
              const first = useMorph
                ? prevPrimary.pts[col][1] +
                  (tFirst - prevPrimary.pts[col][1]) * progress
                : tFirst;
              const last = useMorph
                ? prevPrimary.pts[col][2] +
                  (tLast - prevPrimary.pts[col][2]) * progress
                : tLast;
              if (started) c.lineTo(x, first);
              else {
                c.moveTo(x, first);
                started = true;
              }
              c.lineTo(x, last);
            }
          }
        };
        // Phosphor bloom pass
        tracePath();
        c.strokeStyle = sObj.glow;
        c.lineWidth = sObj.lw * 3.4;
        c.lineJoin = 'round';
        c.stroke();
        // Crisp core trace
        tracePath();
        c.strokeStyle = sObj.col;
        c.lineWidth = sObj.lw;
        c.stroke();
      });
      c.restore();
    };

    const primaryTarget = targetSeries[targetSeries.length - 1];
    if (
      reducedMotion() ||
      !prevMorph?.primary ||
      prevMorph.primary.dense !== primaryTarget.dense ||
      prevMorph.primary.pts.length !== primaryTarget.pts.length
    ) {
      renderFrame(1);
      morphs.set(canvas, { primary: primaryTarget, raf: 0 });
    } else {
      const start = performance.now();
      const duration = 220;
      const step = (now) => {
        const t = Math.min(1, (now - start) / duration);
        renderFrame(easeOut(t));
        if (t < 1) {
          const raf = requestAnimationFrame(step);
          morphs.set(canvas, { primary: primaryTarget, raf });
        } else {
          morphs.set(canvas, { primary: primaryTarget, raf: 0 });
        }
      };
      renderFrame(0);
      const raf = requestAnimationFrame(step);
      morphs.set(canvas, { primary: primaryTarget, raf });
    }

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
    startSweep(canvas);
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
    const yLive = Math.max(top, Math.min(top + h, ypx(value)));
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
    // Vertical & horizontal hairline reticle
    c.strokeStyle = 'rgba(242, 240, 236, 0.32)';
    c.lineWidth = 1;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.moveTo(x, top);
    c.lineTo(x, top + h);
    c.moveTo(left, yLive);
    c.lineTo(left + w, yLive);
    c.stroke();
    c.setLineDash([]);
    const dot = (v, col, glowCol) => {
      const y = Math.max(top, Math.min(top + h, ypx(v)));
      c.beginPath();
      c.arc(x, y, 6.5, 0, Math.PI * 2);
      c.fillStyle = glowCol;
      c.fill();
      c.beginPath();
      c.arc(x, y, 3.5, 0, Math.PI * 2);
      c.fillStyle = col;
      c.fill();
      c.strokeStyle = '#0A0A0B';
      c.lineWidth = 1.5;
      c.stroke();
    };
    if (ref) dot(val(ref, index), '#2EE59D', 'rgba(46, 229, 157, 0.25)');
    dot(value, '#E5A952', 'rgba(229, 169, 82, 0.30)');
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
  return { draw, clearProbe, setSweep };
})();
