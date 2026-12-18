// MAIN-world touch feature detection shim strictly scoped to __mv_studio_viewport__
(function (win) {
  'use strict';

  if (!win || win === win.top) return;
  try {
    if (win.name !== '__mv_studio_viewport__') return;
  } catch (_) {
    return;
  }
  if (win.__mv_main_touch_shim) return;
  win.__mv_main_touch_shim = true;

  const hadOwnTouchStart = Object.prototype.hasOwnProperty.call(win, 'ontouchstart');
  const origTouchPointsDesc = Object.getOwnPropertyDescriptor(Navigator.prototype, 'maxTouchPoints') ||
    Object.getOwnPropertyDescriptor(win.navigator, 'maxTouchPoints');
  const origTouchPoints = Number(win.navigator && win.navigator.maxTouchPoints) || 0;
  let touchEnabled = false;

  function applyTouchCapabilities(enabled) {
    touchEnabled = Boolean(enabled);
    try {
      Object.defineProperty(win.navigator, 'maxTouchPoints', {
        get: () => (touchEnabled ? 5 : origTouchPoints),
        configurable: true
      });
    } catch (_) {
      if (!touchEnabled && origTouchPointsDesc) {
        try { Object.defineProperty(win.navigator, 'maxTouchPoints', origTouchPointsDesc); } catch (_e) {}
      }
    }

    try {
      if (touchEnabled) {
        if (!('ontouchstart' in win)) win.ontouchstart = null;
        if (!('ontouchmove' in win)) win.ontouchmove = null;
        if (!('ontouchend' in win)) win.ontouchend = null;
        if (!('ontouchcancel' in win)) win.ontouchcancel = null;
      } else if (!hadOwnTouchStart) {
        delete win.ontouchstart;
        delete win.ontouchmove;
        delete win.ontouchend;
        delete win.ontouchcancel;
      }
    } catch (_) {}
  }

  win.addEventListener('__mv_touch_toggle__', (ev) => {
    const enabled = Boolean(ev && ev.detail && ev.detail.enabled);
    applyTouchCapabilities(enabled);
  });
})(window);
