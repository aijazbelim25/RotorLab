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
    };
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

  return { init, enter, acquire, refresh, dialog, syncGroups };
})();
