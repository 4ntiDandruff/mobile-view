// Isolated subframe touch emulator strictly scoped to __mv_studio_viewport__
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('../shared/constants.js') : null);

  const FRAME_NAME = constants ? constants.VIEWPORT_FRAME_NAME : '__mv_studio_viewport__';
  const ACTION_TOUCH = constants ? constants.ACTIONS.TOUCH_STATE : 'MV_TOUCH_STATE';
  const BRIDGE_EVENT = constants ? constants.TOUCH_TOGGLE_EVENT : '__mv_touch_toggle__';
  const STYLE_ID = 'mv-touch-cursor-style';
  const DRAG_THRESHOLD = 4;
  const FRICTION = 0.92;
  const MIN_VELOCITY = 0.25;
  const CLICK_SUPPRESS_MS = 350;

  const CURSOR_IDLE = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
    '<circle cx="12" cy="12" r="9" fill="#252A38" fill-opacity="0.52" stroke="#F5F5F7" stroke-width="2"/>' +
    '<circle cx="12" cy="12" r="3" fill="#F5F5F7"/></svg>'
  );
  const CURSOR_ACTIVE = 'data:image/svg+xml,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">' +
    '<circle cx="12" cy="12" r="10" fill="#181B24" fill-opacity="0.72" stroke="#FFFFFF" stroke-width="2"/>' +
    '<circle cx="12" cy="12" r="4" fill="#FFFFFF"/></svg>'
  );

  function isEligibleViewportFrame(win) {
    if (!win || win === win.top) return false;
    try {
      return win.name === FRAME_NAME;
    } catch (_) {
      return false;
    }
  }

  function exceedsDragThreshold(dx, dy) {
    return Math.hypot(dx, dy) > DRAG_THRESHOLD;
  }

  function decayVelocity(vx, vy) {
    const nextX = Number((vx * FRICTION).toFixed(4));
    const nextY = Number((vy * FRICTION).toFixed(4));
    const active = Math.abs(nextX) >= MIN_VELOCITY || Math.abs(nextY) >= MIN_VELOCITY;
    return { vx: nextX, vy: nextY, active };
  }

  function installSubframeEngine(win, doc) {
    if (!isEligibleViewportFrame(win) || win.__mv_subframe_wired) return null;
    win.__mv_subframe_wired = true;

    let enabled = false;
    let isDown = false;
    let hasDragged = false;
    let suppressClickUntil = 0;
    let startX = 0, startY = 0, lastX = 0, lastY = 0, lastTime = 0;
    let velX = 0, velY = 0;
    let momentumId = null;
    let scrollTarget = null;
    let initialTarget = null;
    let touchId = 1;

    function cancelMomentum() {
      if (momentumId) {
        win.cancelAnimationFrame(momentumId);
        momentumId = null;
      }
    }

    function applyStyle(active) {
      const existing = doc.getElementById(STYLE_ID);
      if (!active) {
        if (existing) existing.remove();
        return;
      }
      if (existing) return;
      const style = doc.createElement('style');
      style.id = STYLE_ID;
      style.textContent = [
        `*, html, body { cursor: url("${CURSOR_IDLE}") 12 12, auto; user-select: none; -webkit-user-select: none; }`,
        `*:active, html:active, body:active { cursor: url("${CURSOR_ACTIVE}") 12 12, auto; }`,
        'input, textarea, select, [contenteditable="true"] { user-select: text; -webkit-user-select: text; cursor: text; }',
        '.mv-subframe-ripple { position: fixed; pointer-events: none; width: 28px; height: 28px; border-radius: 50%; background: rgba(37, 42, 56, 0.35); transform: translate(-50%, -50%) scale(0.6); opacity: 0.9; z-index: 2147483647; transition: transform 280ms ease-out, opacity 280ms ease-out; }',
        '.mv-subframe-ripple.mv-expand { transform: translate(-50%, -50%) scale(1.6); opacity: 0; }'
      ].join('\n');
      (doc.head || doc.documentElement).appendChild(style);
    }

    function setEnabled(nextEnabled) {
      enabled = Boolean(nextEnabled);
      if (!enabled) {
        isDown = false;
        hasDragged = false;
        suppressClickUntil = 0;
        cancelMomentum();
      }
      applyStyle(enabled);
      try {
        win.dispatchEvent(new CustomEvent(BRIDGE_EVENT, { detail: { enabled } }));
      } catch (_) {}
    }

    function dispatchTouch(type, ev, targetOverride) {
      if (typeof Touch === 'undefined' || typeof TouchEvent === 'undefined') return;
      try {
        const target = targetOverride || ev.target || doc.body;
        if (!target) return;
        const touch = new Touch({
          identifier: touchId,
          target,
          clientX: ev.clientX,
          clientY: ev.clientY,
          screenX: ev.screenX || ev.clientX,
          screenY: ev.screenY || ev.clientY,
          pageX: ev.pageX !== undefined ? ev.pageX : ev.clientX + win.scrollX,
          pageY: ev.pageY !== undefined ? ev.pageY : ev.clientY + win.scrollY,
          radiusX: 12,
          radiusY: 12,
          rotationAngle: 0,
          force: type === 'touchend' ? 0 : 1
        });
        const list = type === 'touchend' ? [] : [touch];
        target.dispatchEvent(new TouchEvent(type, {
          bubbles: true, cancelable: true, composed: true, view: win,
          touches: list, targetTouches: list, changedTouches: [touch]
        }));
      } catch (_) {}
    }

    function isScrollable(el, isY) {
      if (!el || el.nodeType !== 1) return false;
      try {
        const ov = isY ? win.getComputedStyle(el).overflowY : win.getComputedStyle(el).overflowX;
        if (ov === 'auto' || ov === 'scroll' || ov === 'overlay') {
          return isY ? el.scrollHeight > el.clientHeight : el.scrollWidth > el.clientWidth;
        }
      } catch (_) {}
      return false;
    }

    function resolveScrollTarget(el, dx, dy) {
      let cur = el && el.nodeType === 1 ? el : (el && el.parentElement) || null;
      const preferY = Math.abs(dy) >= Math.abs(dx);
      while (cur && cur !== doc.body && cur !== doc.documentElement) {
        if (isScrollable(cur, preferY)) return cur;
        cur = cur.parentElement || (cur.getRootNode && cur.getRootNode().host) || null;
      }
      return win;
    }

    function scrollByDelta(target, dx, dy) {
      if (!target) return;
      if (target === win) {
        win.scrollBy({ left: dx, top: dy, behavior: 'instant' });
      } else {
        target.scrollLeft += dx;
        target.scrollTop += dy;
      }
    }

    function spawnRipple(x, y) {
      try {
        const rip = doc.createElement('div');
        rip.className = 'mv-subframe-ripple';
        rip.style.left = `${x}px`;
        rip.style.top = `${y}px`;
        const host = doc.body || doc.documentElement;
        if (!host) return;
        host.appendChild(rip);
        win.requestAnimationFrame(() => rip.classList.add('mv-expand'));
        win.setTimeout(() => rip.remove(), 320);
      } catch (_) {}
    }

    // Time-bounded click suppression prevents stale { once: true } listener from eating later taps
    win.addEventListener('click', (ev) => {
      if (suppressClickUntil > 0 && performance.now() <= suppressClickUntil) {
        suppressClickUntil = 0;
        ev.stopPropagation();
        ev.preventDefault();
      } else {
        suppressClickUntil = 0;
      }
    }, { capture: true });

    const onPointerRelease = (e) => {
      if (!enabled || !isDown) return;
      isDown = false;
      dispatchTouch('touchend', e, initialTarget || e.target);
      initialTarget = null;
      if (!hasDragged) return;

      suppressClickUntil = performance.now() + CLICK_SUPPRESS_MS;
      const target = scrollTarget;
      let vx = velX * 16;
      let vy = velY * 16;
      const step = () => {
        const next = decayVelocity(vx, vy);
        if (!next.active) { cancelMomentum(); return; }
        scrollByDelta(target, vx, vy);
        vx = next.vx;
        vy = next.vy;
        momentumId = win.requestAnimationFrame(step);
      };
      if (Math.abs(vx) > 1.2 || Math.abs(vy) > 1.2) {
        cancelMomentum();
        momentumId = win.requestAnimationFrame(step);
      }
    };

    win.addEventListener('pointerdown', (e) => {
      if (!enabled || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = String((e.target && e.target.tagName) || '').toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) return;
      cancelMomentum();
      isDown = true;
      hasDragged = false;
      suppressClickUntil = 0;
      touchId += 1;
      initialTarget = e.target;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      lastTime = performance.now();
      velX = 0;
      velY = 0;
      scrollTarget = null;
      dispatchTouch('touchstart', e, initialTarget);
      spawnRipple(e.clientX, e.clientY);
    }, { capture: true, passive: true });

    win.addEventListener('pointermove', (e) => {
      if (!enabled || !isDown) return;
      if (typeof e.buttons === 'number' && e.buttons === 0) {
        onPointerRelease(e);
        return;
      }
      dispatchTouch('touchmove', e, initialTarget || e.target);
      const dxTotal = e.clientX - startX;
      const dyTotal = e.clientY - startY;
      if (!hasDragged) {
        if (!exceedsDragThreshold(dxTotal, dyTotal)) return;
        hasDragged = true;
        scrollTarget = resolveScrollTarget(e.target, dxTotal, dyTotal);
      }
      const now = performance.now();
      const stepDx = -(e.clientX - lastX);
      const stepDy = -(e.clientY - lastY);
      const dt = Math.max(1, now - lastTime);
      velX = stepDx / dt;
      velY = stepDy / dt;
      lastX = e.clientX;
      lastY = e.clientY;
      lastTime = now;
      scrollByDelta(scrollTarget, stepDx, stepDy);
    }, { capture: true, passive: true });

    win.addEventListener('pointerup', onPointerRelease, { capture: true });
    win.addEventListener('pointercancel', onPointerRelease, { capture: true });
    win.addEventListener('blur', () => { isDown = false; hasDragged = false; initialTarget = null; });

    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (!msg || msg.action !== ACTION_TOUCH) return false;
        setEnabled(msg.enabled);
        sendResponse({ ok: true, data: { enabled } });
        return true;
      });
    }

    return Object.freeze({ setEnabled, isEnabled: () => enabled });
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    MV.subframeEngine = installSubframeEngine(window, document);
  }

  const api = Object.freeze({
    DRAG_THRESHOLD, FRICTION, isEligibleViewportFrame, exceedsDragThreshold, decayVelocity, installSubframeEngine
  });

  MV.touchSubframe = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
