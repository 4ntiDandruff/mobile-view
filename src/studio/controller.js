// Shared UI state controller for overlay and standalone studio modes (always-fit + AI inspect)
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const devicesMod = MV.devices || (typeof require === 'function' ? require('../shared/devices.js') : null);
  const storageMod = MV.storage || (typeof require === 'function' ? require('../shared/storage.js') : null);
  const templateMod = MV.template || null;
  const iconsMod = MV.icons || null;

  function evaluateShortcutEvent(ev, isModalOpen, isInspectOpen = false) {
    if (!ev || typeof ev.key !== 'string') return null;
    if (ev.key === 'Escape') {
      if (isModalOpen) return 'close_modal';
      return isInspectOpen ? 'close_inspect' : 'close_studio';
    }
    const target = ev.target || {};
    const tag = String(target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return null;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;

    const k = ev.key.toLowerCase();
    if (k === ',' || k === '<') return 'settings';
    if (isModalOpen) return null;
    if (k === 'r') return 'rotate';
    if (k === 's') return 'touch';
    if (k === 'i') return 'inspect';
    if (k === 't') return 'theme';
    return null;
  }

  async function copyFallbackTop(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;';
      (document.body || document.documentElement).appendChild(ta);
      ta.focus({ preventScroll: true });
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch (_) {
      return false;
    }
  }

  function mountStudio(opts) {
    const sr = opts.shadowRoot;
    sr.appendChild(templateMod.cloneStudioFragment());

    const state = {
      ...(storageMod ? storageMod.sanitizeStoredPrefs(opts.initialPrefs) : {
        theme: 'dark', device: 'iphone15pro', landscape: false, touchMode: true
      }),
      inspectMode: false,
      currentUrl: opts.targetUrl || 'https://google.com',
      version: opts.version || '2.0.0'
    };

    const $ = (sel) => sr.querySelector(sel);
    const $$ = (sel) => sr.querySelectorAll(sel);

    const overlayEl = $('#mv-studio-overlay');
    const frameEl = $('#mv-phone-frame');
    const hwEl = $('#mv-hw-buttons');
    const screenEl = $('#mv-screen-container');
    const scaleEl = $('#mv-scale-wrapper');
    const iframeEl = $('#mv-viewport-iframe');
    const dimSizeEl = $('#mv-dim-size');
    const dimScaleEl = $('#mv-dim-scale');
    const rotBtn = $('#mv-rot-btn');
    const touchBtn = $('#mv-touch-btn');
    const inspectBtn = $('#mv-inspect-btn');
    const reloadBtn = $('#mv-reload-btn');
    const themeIconWrap = $('#mv-theme-icon');
    const dialogEl = $('#mv-settings-dialog');
    const aboutVersionEl = $('#mv-about-version');
    const toastEl = $('#mv-toast');
    let toastTimer = null;
    let spinTimer = null;
    let reloadRafId = null;

    if (aboutVersionEl) aboutVersionEl.textContent = `Mobile View Studio v${state.version}`;

    function showToast(msg) {
      if (!toastEl) return;
      toastEl.textContent = msg;
      toastEl.classList.remove('mv-hidden');
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => toastEl.classList.add('mv-hidden'), 2200);
    }

    function syncSubframeNow() {
      if (typeof opts.onSyncSubframe !== 'function') return;
      const geo = devicesMod.computeViewportGeometry(state.device, state.landscape);
      opts.onSyncSubframe({
        touchMode: state.touchMode,
        inspectMode: state.inspectMode,
        deviceName: geo.device.name,
        screenW: geo.screenW,
        screenH: geo.screenH
      });
    }

    function persistPatch(patch) {
      Object.assign(state, patch);
      if (storageMod) storageMod.savePrefPatch(patch);
      render();
      if ('touchMode' in patch || 'device' in patch || 'landscape' in patch) syncSubframeNow();
    }

    function setInspectMode(next) {
      state.inspectMode = Boolean(next);
      render();
      syncSubframeNow();
    }

    function renderHardwareButtons(deviceKey, isLandscape) {
      hwEl.textContent = '';
      for (const spec of devicesMod.getHardwareButtons(deviceKey, isLandscape)) {
        const div = document.createElement('div');
        div.className = 'mv-btn-hw';
        if (spec.top !== undefined) div.style.top = `${spec.top}px`;
        if (spec.bottom !== undefined) div.style.bottom = `${spec.bottom}px`;
        if (spec.left !== undefined) div.style.left = `${spec.left}px`;
        if (spec.right !== undefined) div.style.right = `${spec.right}px`;
        div.style.width = `${spec.width}px`;
        div.style.height = `${spec.height}px`;
        hwEl.appendChild(div);
      }
    }

    function render() {
      overlayEl.classList.toggle('mv-theme-light', state.theme === 'light');
      overlayEl.classList.toggle('mv-theme-dark', state.theme !== 'light');

      const geo = devicesMod.computeViewportGeometry(state.device, state.landscape);
      frameEl.style.width = `${geo.frameW}px`;
      frameEl.style.height = `${geo.frameH}px`;
      frameEl.style.borderRadius = `${geo.outerRadius}px`;
      frameEl.style.padding = `${geo.bezel}px`;

      screenEl.style.width = `${geo.screenW}px`;
      screenEl.style.height = `${geo.screenH}px`;
      screenEl.style.borderRadius = `${geo.innerRadius}px`;

      const scale = devicesMod.calculateFitScale(geo.frameW, geo.frameH, window.innerWidth, window.innerHeight);
      scaleEl.style.transform = `translate(-50%, -50%) scale(${scale})`;
      if (dimSizeEl) dimSizeEl.textContent = `${geo.screenW} \u00d7 ${geo.screenH}`;
      if (dimScaleEl) dimScaleEl.textContent = scale >= 0.999 ? '1:1' : `${Math.round(scale * 100)}%`;

      renderHardwareButtons(state.device, state.landscape);

      $$('.mv-dev-chip, .mv-opt-dev').forEach((btn) => {
        const isCur = btn.dataset.dev === state.device;
        btn.classList.toggle('mv-active', isCur);
        btn.setAttribute('aria-current', isCur ? 'true' : 'false');
      });
      $$('.mv-opt-theme').forEach((btn) => btn.classList.toggle('mv-active', btn.dataset.val === state.theme));
      $$('.mv-opt-orient').forEach((btn) => btn.classList.toggle('mv-active', (btn.dataset.val === 'landscape') === state.landscape));
      $$('.mv-opt-touch').forEach((btn) => btn.classList.toggle('mv-active', (btn.dataset.val === 'true') === state.touchMode));

      rotBtn.classList.toggle('mv-btn-active', state.landscape);
      rotBtn.setAttribute('aria-pressed', String(state.landscape));
      const touchEffective = state.touchMode && !state.inspectMode;
      touchBtn.classList.toggle('mv-btn-active', touchEffective);
      touchBtn.setAttribute('aria-pressed', String(touchEffective));
      inspectBtn.classList.toggle('mv-btn-active', state.inspectMode);
      inspectBtn.setAttribute('aria-pressed', String(state.inspectMode));
      if (themeIconWrap && iconsMod) {
        themeIconWrap.innerHTML = state.theme === 'light' ? iconsMod.ICONS.moon : iconsMod.ICONS.sun;
      }
    }

    const openDialog = () => { if (!dialogEl.open) dialogEl.showModal(); };
    const closeDialog = () => { if (dialogEl.open) dialogEl.close(); };

    function switchTab(tab) {
      const isPrefs = tab === 'prefs';
      $('#mv-tab-prefs').classList.toggle('mv-active', isPrefs);
      $('#mv-tab-about').classList.toggle('mv-active', !isPrefs);
      $('#mv-tab-prefs').setAttribute('aria-selected', String(isPrefs));
      $('#mv-tab-about').setAttribute('aria-selected', String(!isPrefs));
      $('#mv-panel-prefs').classList.toggle('mv-hidden', !isPrefs);
      $('#mv-panel-about').classList.toggle('mv-hidden', isPrefs);
    }

    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      dialogEl.addEventListener('click', (event) => {
        if (event.target !== dialogEl) return;
        const r = dialogEl.getBoundingClientRect();
        if (event.clientY < r.top || event.clientY > r.bottom || event.clientX < r.left || event.clientX > r.right) closeDialog();
      });
    }

    $$('.mv-dev-chip, .mv-opt-dev').forEach((b) => b.addEventListener('click', () => persistPatch({ device: b.dataset.dev })));
    $$('.mv-opt-theme').forEach((b) => b.addEventListener('click', () => persistPatch({ theme: b.dataset.val })));
    $$('.mv-opt-orient').forEach((b) => b.addEventListener('click', () => persistPatch({ landscape: b.dataset.val === 'landscape' })));
    $$('.mv-opt-touch').forEach((b) => b.addEventListener('click', () => persistPatch({ touchMode: b.dataset.val === 'true' })));

    rotBtn.addEventListener('click', () => persistPatch({ landscape: !state.landscape }));
    const toggleTouchFromUi = () => {
      const nextTouch = state.inspectMode ? true : !state.touchMode;
      state.inspectMode = false;
      persistPatch({ touchMode: nextTouch });
    };
    touchBtn.addEventListener('click', toggleTouchFromUi);
    inspectBtn.addEventListener('click', () => setInspectMode(!state.inspectMode));
    $('#mv-theme-btn').addEventListener('click', () => persistPatch({ theme: state.theme === 'light' ? 'dark' : 'light' }));
    reloadBtn.addEventListener('click', () => {
      reloadBtn.classList.remove('mv-spinning');
      void reloadBtn.offsetWidth;
      reloadBtn.classList.add('mv-spinning');
      if (spinTimer) clearTimeout(spinTimer);
      spinTimer = setTimeout(() => reloadBtn.classList.remove('mv-spinning'), 440);
      try {
        const curHref = iframeEl.contentWindow && iframeEl.contentWindow.location.href;
        if (curHref && curHref !== 'about:blank') {
          iframeEl.contentWindow.location.reload();
          return;
        }
      } catch (_) {}
      if (state.currentUrl.includes('#')) {
        if (reloadRafId) cancelAnimationFrame(reloadRafId);
        iframeEl.src = 'about:blank';
        reloadRafId = requestAnimationFrame(() => { reloadRafId = null; iframeEl.src = state.currentUrl; });
      } else {
        iframeEl.src = state.currentUrl;
      }
    });
    $('#mv-settings-btn').addEventListener('click', openDialog);
    $('#mv-dialog-close').addEventListener('click', closeDialog);
    $('#mv-tab-prefs').addEventListener('click', () => switchTab('prefs'));
    $('#mv-tab-about').addEventListener('click', () => switchTab('about'));
    $('#mv-close-btn').addEventListener('click', () => { if (typeof opts.onClose === 'function') opts.onClose(); });
    iframeEl.addEventListener('load', syncSubframeNow);

    const onKeyDown = (e) => {
      const cmd = evaluateShortcutEvent(e, dialogEl.open, state.inspectMode);
      if (!cmd) return;
      if (cmd === 'close_modal') { e.preventDefault(); closeDialog(); return; }
      if (cmd === 'close_inspect') { e.preventDefault(); setInspectMode(false); return; }
      if (cmd === 'close_studio') { e.preventDefault(); if (typeof opts.onClose === 'function') opts.onClose(); return; }
      if (cmd === 'rotate') persistPatch({ landscape: !state.landscape });
      if (cmd === 'touch') toggleTouchFromUi();
      if (cmd === 'inspect') setInspectMode(!state.inspectMode);
      if (cmd === 'theme') persistPatch({ theme: state.theme === 'light' ? 'dark' : 'light' });
      if (cmd === 'settings') (dialogEl.open ? closeDialog() : openDialog());
    };

    let rafId = null;
    const onResize = () => { if (rafId) cancelAnimationFrame(rafId); rafId = requestAnimationFrame(render); };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    async function handleInspectCaptured(msg) {
      if (!msg) return;
      if (msg.cancelled) { setInspectMode(false); return; }
      const ok = msg.copied ? true : await copyFallbackTop(msg.text || '');
      showToast(ok ? `Tersalin: ${msg.label || 'elemen'}` : 'Gagal menyalin ke clipboard');
      if (!msg.keepOpen) setInspectMode(false);
    }

    render();
    iframeEl.src = state.currentUrl;
    if (overlayEl && typeof overlayEl.focus === 'function') {
      try { overlayEl.focus({ preventScroll: true }); } catch (_) {}
    }

    return Object.freeze({
      getState: () => ({ ...state }),
      openModal: (tab) => { if (tab) switchTab(tab); openDialog(); },
      handleInspectCaptured,
      destroy: () => {
        if (rafId) cancelAnimationFrame(rafId);
        if (reloadRafId) cancelAnimationFrame(reloadRafId);
        if (spinTimer) clearTimeout(spinTimer);
        if (toastTimer) clearTimeout(toastTimer);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('resize', onResize);
      }
    });
  }

  const api = Object.freeze({ evaluateShortcutEvent, mountStudio });
  MV.controller = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
