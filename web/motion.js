'use strict';
// Motion Primitives' shared-background pattern, ported to the existing DOM.
// anime.js is vendored and inlined: the instrument never needs a CDN.
globalThis.RotorMotion = (() => {
  const preference = matchMedia('(prefers-reduced-motion: reduce)');
  const active = new Map();
  const positions = new WeakMap();
  let initialized = false;
  const reduced = () => preference.matches || !globalThis.anime?.animate;

  function animate(element, properties, finish = () => {}) {
    const previous = active.get(element);
    if (previous) {
      previous.animation.cancel();
      active.delete(element);
    }
    if (reduced()) {
      finish();
      return;
    }
    const animation = anime.animate(element, {
      duration: 480,
      ease: 'outQuint',
      ...properties,
      onComplete: () => {
        active.delete(element);
        finish();
      },
    });
    active.set(element, { animation, finish });
  }

  function settle() {
    for (const { animation, finish } of active.values()) {
      animation.cancel();
      finish();
    }
    active.clear();
  }

  function syncGroups(immediate = false) {
    document.querySelectorAll('[data-motion-group]').forEach((group) => {
      const indicator = group.querySelector('.segment-indicator');
      const selected = group.querySelector(
        'button[aria-pressed="true"]:not(:disabled)',
      );
      if (!indicator) return;
      if (!selected || !group.getClientRects().length) {
        indicator.style.visibility = 'hidden';
        return;
      }
      indicator.style.visibility = 'visible';
      const target = {
        left: selected.offsetLeft,
        top: selected.offsetTop,
        width: selected.offsetWidth,
        height: selected.offsetHeight,
      };
      const signature = Object.values(target).join(':');
      const apply = () => {
        for (const [key, value] of Object.entries(target))
          indicator.style[key] = value + 'px';
      };
      if (!group.hasAttribute('data-motion-ready') || immediate || reduced()) {
        const old = active.get(indicator);
        if (old) {
          old.animation.cancel();
          active.delete(indicator);
        }
        apply();
        group.setAttribute('data-motion-ready', '');
      } else if (positions.get(group) !== signature) {
        animate(indicator, { ...target, duration: 200, ease: 'outCubic' }, apply);
      }
      positions.set(group, signature);
    });
  }

  function restore(element) {
    element.style.removeProperty('opacity');
    element.style.removeProperty('transform');
    element.style.removeProperty('filter');
  }

  function enter(view) {
    if (!view || view.hidden) return;
    syncGroups(true);
    view.querySelectorAll('[data-enter]').forEach((element, index) => {
      animate(
        element,
        {
          opacity: [0, 1],
          translateY: [12, 0],
          duration: 650,
          delay: Math.min(index * 55, 240),
        },
        () => restore(element),
      );
    });
  }

  function acquire() {
    const canvas = document.getElementById('plot');
    if (!canvas) return;
    animate(
      canvas,
      {
        clipPath: ['inset(0% 100% 0% 0%)', 'inset(0% 0% 0% 0%)'],
        duration: 540,
        ease: 'outCubic',
      },
      () => canvas.style.removeProperty('clip-path'),
    );
  }

  function refresh() {
    syncGroups();
    document
      .querySelectorAll('.stats dd, #decision, #drivers li')
      .forEach((element, index) => {
        animate(
          element,
          {
            opacity: [0.45, 1],
            translateY: [3, 0],
            duration: 330,
            delay: Math.min(index * 15, 70),
          },
          () => restore(element),
        );
      });
    document.querySelectorAll('#drivers .driver-track rect').forEach((rect, i) => {
      const targetW = rect.getAttribute('width');
      if (!targetW || reduced()) return;
      const x = Number(rect.getAttribute('x') || 0);
      rect.style.transformOrigin = x < 100 ? '100px 2px' : '100px 2px';
      animate(
        rect,
        {
          scaleX: [0, 1],
          duration: 420,
          delay: Math.min(i * 35, 210),
          ease: 'outQuint',
        },
        () => rect.style.removeProperty('transform'),
      );
    });
  }

  let ambientStage = 1;
  let ambientRaf = 0;
  let pointerX = 0.5;
  let pointerY = 0.5;
  const particles = Array.from({ length: 18 }, (_, i) => ({
    x: (i + 0.5) / 18,
    phase: i * 0.7,
    speed: 0.00018 + (i % 5) * 0.00004,
    size: 1.1 + (i % 3) * 0.5,
  }));

  function drawAmbient(now) {
    const canvas = document.getElementById('ambient-wave');
    if (!canvas) return;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    if (!W || !H) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
    }
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    const t = now * 0.001;
    const isHealthy = ambientStage === 0;
    const isFaulty = ambientStage === 2;
    const primary = isHealthy
      ? 'rgba(46, 229, 157, 0.20)'
      : isFaulty
        ? 'rgba(239, 68, 68, 0.20)'
        : 'rgba(229, 169, 82, 0.22)';
    const secondary = isHealthy
      ? 'rgba(46, 229, 157, 0.08)'
      : 'rgba(229, 169, 82, 0.09)';
    const freq = isHealthy ? 1.5 : isFaulty ? 3.4 : 2.3;
    const amp = (isHealthy ? 10 : isFaulty ? 20 : 15) * (0.8 + pointerY * 0.4);
    for (let layer = 0; layer < 3; layer++) {
      c.beginPath();
      const baseY = 72 + layer * 28;
      for (let x = 0; x <= W; x += 10) {
        const u = x / W;
        const dist = Math.abs(u - pointerX);
        const ripple = Math.exp(-dist * 7) * 9 * Math.sin(u * 18 - t * 3);
        const y =
          baseY +
          Math.sin(u * Math.PI * 2 * freq + t * (0.8 + layer * 0.25) + layer) *
            (amp * (1 - layer * 0.22)) +
          (isFaulty ? Math.sin(u * 26 - t * 2.4) * 3.5 : 0) +
          ripple;
        if (x === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.strokeStyle = layer === 0 ? primary : secondary;
      c.lineWidth = layer === 0 ? 1.25 : 0.9;
      c.stroke();
    }
    for (const p of particles) {
      const px = ((p.x + t * p.speed * 180) % 1) * W;
      const py =
        84 + Math.sin(p.phase + t * 1.1 + (px / W) * 4) * (amp * 0.9);
      c.beginPath();
      c.arc(px, py, p.size, 0, Math.PI * 2);
      c.fillStyle = isHealthy
        ? 'rgba(46, 229, 157, 0.35)'
        : 'rgba(229, 169, 82, 0.32)';
      c.fill();
    }
  }

  function startAmbient() {
    if (ambientRaf) cancelAnimationFrame(ambientRaf);
    ambientRaf = 0;
    if (reduced()) {
      drawAmbient(0);
      return;
    }
    const loop = (now) => {
      if (reduced()) {
        document.documentElement.dataset.motion = 'reduced';
        settle();
        drawAmbient(0);
        ambientRaf = 0;
        return;
      }
      drawAmbient(now);
      ambientRaf = requestAnimationFrame(loop);
    };
    ambientRaf = requestAnimationFrame(loop);
  }

  function setState(stage) {
    ambientStage = Number.isInteger(stage) ? stage : 1;
    if (reduced()) drawAmbient(0);
  }

  function dialog(element) {
    animate(
      element,
      { opacity: [0, 1], translateY: [14, 0], duration: 340 },
      () => restore(element),
    );
  }

  function init() {
    if (initialized) return;
    initialized = true;
    const update = () => {
      document.documentElement.dataset.motion = reduced() ? 'reduced' : 'full';
      if (reduced()) settle();
      syncGroups(true);
      startAmbient();
    };
    window.addEventListener(
      'pointermove',
      (e) => {
        pointerX = Math.max(0, Math.min(1, e.clientX / (window.innerWidth || 1)));
        pointerY = Math.max(0, Math.min(1, e.clientY / (window.innerHeight || 1)));
        const card = e.target?.closest?.('.scope, .readout, .identity, .selection, .bench-summary');
        if (card) {
          const r = card.getBoundingClientRect();
          card.style.setProperty('--mx', `${e.clientX - r.left}px`);
          card.style.setProperty('--my', `${e.clientY - r.top}px`);
        }
      },
      { passive: true },
    );
    preference.addEventListener('change', update);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) settle();
    });
    const observer = new MutationObserver(() => syncGroups());
    document.querySelectorAll('[data-motion-group]').forEach((group) => {
      observer.observe(group, {
        attributes: true,
        subtree: true,
        attributeFilter: ['aria-pressed', 'disabled'],
      });
      new ResizeObserver(() => syncGroups(true)).observe(group);
    });
    document.fonts.ready.then(() => syncGroups(true));
    update();
    enter(document.getElementById('work-view'));
    acquire();
  }

  return { init, enter, acquire, refresh, dialog, syncGroups, setState };
})();
