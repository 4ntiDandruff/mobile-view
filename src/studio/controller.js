// Shared UI state controller for overlay and standalone studio modes
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const devicesMod = MV.devices || (typeof require === 'function' ? require('../shared/devices.js') : null);
  const storageMod = MV.storage || (typeof require === 'function' ? require('../shared/storage.js') : null);
  const templateMod = MV.template || null;
  const iconsMod = MV.icons || null;

  /**
   * Pure keyboard shortcut evaluator (AC-08).
   * @param {{ key?: string, ctrlKey?: boolean, metaKey?: boolean, altKey?: boolean, target?: { tagName?: string, isContentEditable?: boolean } }} ev
   * @param {boolean} isModalOpen
   */
  function evaluateShortcutEvent(ev, isModalOpen) {
    if (!ev || typeof ev.key !== 'string') return null;
    if (ev.key === 'Escape') {
      return isModalOpen ? 'close_modal' : 'close_studio';
    }
    const target = ev.target || {};
    const tag = String(target.tagName || '').toUpperCase();
    if (tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable) return null;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return null;

    const k = ev.key.toLowerCase();
    if (k === 'r') return 'rotate';
    if (k === 's') return 'touch';
    if (k === 't') return 'theme';
    if (k === ',' || k === '<') return 'settings';
    return null;
  }

  /**
   * Mount complete studio inside a ShadowRoot.
   * @param {{ shadowRoot: ShadowRoot, targetUrl: string, initialPrefs?: object, version?: string, onClose?: () => void, onSyncSubframe?: (touchMode: boolean) => void }} opts
   */
  function mountStudio(opts) {
    const sr = opts.shadowRoot;
    sr.appendChild(templateMod.cloneStudioFragment());

    const state = {
      ...(storageMod ? storageMod.sanitizeStoredPrefs(opts.initialPrefs) : {
        theme: 'dark', device: 'iphone15pro', scaleMode: 'fit', landscape: false, touchMode: true
      }),
      currentUrl: opts.targetUrl || 'https://google.com',
      version: opts.version || '2.0.0'
    };

    const $ = (sel) => sr.querySelector(sel);
    const $$ = (sel) => sr.querySelectorAll(sel);

    const overlayEl = $('#mv-studio-overlay');
    const canvasEl = $('#mv-canvas');
    const frameEl = $('#mv-phone-frame');
    const hwEl = $('#mv-hw-buttons');
    const screenEl = $('#mv-screen-container');
    const scaleEl = $('#mv-scale-wrapper');
    const iframeEl = $('#mv-viewport-iframe');
    const dimHud = $('#mv-dim-hud');
    const rotBtn = $('#mv-rot-btn');
    const touchBtn = $('#mv-touch-btn');
    const fitBtn = $('#mv-fit-btn');
    const z100Btn = $('#mv-z100-btn');
    const themeIconWrap = $('#mv-theme-icon');
    const dialogEl = $('#mv-settings-dialog');
    const aboutVersionEl = $('#mv-about-version');

    if (aboutVersionEl) {
      aboutVersionEl.textContent = `Mobile View Studio v${state.version}`;
    }

    function persistPatch(patch) {
      Object.assign(state, patch);
      if (storageMod) storageMod.savePrefPatch(patch);
      render();
      if (Object.prototype.hasOwnProperty.call(patch, 'touchMode') && typeof opts.onSyncSubframe === 'function') {
        opts.onSyncSubframe(state.touchMode);
      }
    }

    function renderHardwareButtons(deviceKey, isLandscape) {
      hwEl.textContent = '';
      const specs = devicesMod.getHardwareButtons(deviceKey, isLandscape);
      for (const spec of specs) {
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

      const scale = state.scaleMode === 'fit'
        ? devicesMod.calculateFitScale(geo.frameW, geo.frameH, window.innerWidth, window.innerHeight)
        : 1.0;
      scaleEl.style.transform = `scale(${scale})`;
      if (canvasEl) canvasEl.classList.toggle('mv-mode-fit', state.scaleMode === 'fit');
      dimHud.textContent = `${geo.screenW} x ${geo.screenH} px`;

      renderHardwareButtons(state.device, state.landscape);

      $$('.mv-dev-chip, .mv-opt-dev').forEach((btn) => {
        btn.classList.toggle('mv-active', btn.dataset.dev === state.device);
      });
      $$('.mv-opt-theme').forEach((btn) => {
        btn.classList.toggle('mv-active', btn.dataset.val === state.theme);
      });
      $$('.mv-opt-scale').forEach((btn) => {
        btn.classList.toggle('mv-active', btn.dataset.val === state.scaleMode);
      });
      $$('.mv-opt-orient').forEach((btn) => {
        btn.classList.toggle('mv-active', (btn.dataset.val === 'landscape') === state.landscape);
      });
      $$('.mv-opt-touch').forEach((btn) => {
        btn.classList.toggle('mv-active', (btn.dataset.val === 'true') === state.touchMode);
      });

      rotBtn.classList.toggle('mv-btn-active', state.landscape);
      touchBtn.classList.toggle('mv-btn-active', state.touchMode);
      fitBtn.classList.toggle('mv-active', state.scaleMode === 'fit');
      z100Btn.classList.toggle('mv-active', state.scaleMode === '1.0');
      if (themeIconWrap && iconsMod) {
        themeIconWrap.innerHTML = state.theme === 'light' ? iconsMod.ICONS.moon : iconsMod.ICONS.sun;
      }
    }

    function openDialog() {
      if (!dialogEl.open) dialogEl.showModal();
    }

    function closeDialog() {
      if (dialogEl.open) dialogEl.close();
    }

    function switchTab(tab) {
      const isPrefs = tab === 'prefs';
      const tabPrefs = $('#mv-tab-prefs');
      const tabAbout = $('#mv-tab-about');
      tabPrefs.classList.toggle('mv-active', isPrefs);
      tabAbout.classList.toggle('mv-active', !isPrefs);
      tabPrefs.setAttribute('aria-selected', String(isPrefs));
      tabAbout.setAttribute('aria-selected', String(!isPrefs));
      $('#mv-panel-prefs').classList.toggle('mv-hidden', !isPrefs);
      $('#mv-panel-about').classList.toggle('mv-hidden', isPrefs);
    }

    // Light-dismiss fallback when HTMLDialogElement.closedBy is unsupported
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      dialogEl.addEventListener('click', (event) => {
        if (event.target !== dialogEl) return;
        const r = dialogEl.getBoundingClientRect();
        const inside = event.clientY >= r.top && event.clientY <= r.bottom &&
          event.clientX >= r.left && event.clientX <= r.right;
        if (!inside) closeDialog();
      });
    }

    $$('.mv-dev-chip, .mv-opt-dev').forEach((btn) => {
      btn.addEventListener('click', () => persistPatch({ device: btn.dataset.dev }));
    });
    $$('.mv-opt-theme').forEach((btn) => {
      btn.addEventListener('click', () => persistPatch({ theme: btn.dataset.val }));
    });
    $$('.mv-opt-scale').forEach((btn) => {
      btn.addEventListener('click', () => persistPatch({ scaleMode: btn.dataset.val }));
    });
    $$('.mv-opt-orient').forEach((btn) => {
      btn.addEventListener('click', () => persistPatch({ landscape: btn.dataset.val === 'landscape' }));
    });
    $$('.mv-opt-touch').forEach((btn) => {
      btn.addEventListener('click', () => persistPatch({ touchMode: btn.dataset.val === 'true' }));
    });

    rotBtn.addEventListener('click', () => persistPatch({ landscape: !state.landscape }));
    touchBtn.addEventListener('click', () => persistPatch({ touchMode: !state.touchMode }));
    fitBtn.addEventListener('click', () => persistPatch({ scaleMode: 'fit' }));
    z100Btn.addEventListener('click', () => persistPatch({ scaleMode: '1.0' }));
    $('#mv-theme-btn').addEventListener('click', () => {
      persistPatch({ theme: state.theme === 'light' ? 'dark' : 'light' });
    });
    $('#mv-reload-btn').addEventListener('click', () => {
      try {
        if (iframeEl.contentWindow && iframeEl.contentWindow.location.href === state.currentUrl) {
          iframeEl.contentWindow.location.reload();
          return;
        }
      } catch (_) {}
      if (state.currentUrl.includes('#')) {
        iframeEl.src = 'about:blank';
        requestAnimationFrame(() => { iframeEl.src = state.currentUrl; });
      } else {
        iframeEl.src = state.currentUrl;
      }
    });
    $('#mv-settings-btn').addEventListener('click', openDialog);
    $('#mv-dialog-close').addEventListener('click', closeDialog);
    $('#mv-tab-prefs').addEventListener('click', () => switchTab('prefs'));
    $('#mv-tab-about').addEventListener('click', () => switchTab('about'));
    $('#mv-close-btn').addEventListener('click', () => {
      if (typeof opts.onClose === 'function') opts.onClose();
    });

    iframeEl.addEventListener('load', () => {
      if (typeof opts.onSyncSubframe === 'function') opts.onSyncSubframe(state.touchMode);
    });

    const onKeyDown = (e) => {
      const cmd = evaluateShortcutEvent(e, dialogEl.open);
      if (!cmd) return;
      if (cmd === 'close_modal') { e.preventDefault(); closeDialog(); return; }
      if (cmd === 'close_studio') { e.preventDefault(); if (typeof opts.onClose === 'function') opts.onClose(); return; }
      if (cmd === 'rotate') persistPatch({ landscape: !state.landscape });
      if (cmd === 'touch') persistPatch({ touchMode: !state.touchMode });
      if (cmd === 'theme') persistPatch({ theme: state.theme === 'light' ? 'dark' : 'light' });
      if (cmd === 'settings') (dialogEl.open ? closeDialog() : openDialog());
    };

    let rafId = null;
    const onResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (state.scaleMode === 'fit') render();
      });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    render();
    iframeEl.src = state.currentUrl;
    if (overlayEl && typeof overlayEl.focus === 'function') {
      try { overlayEl.focus({ preventScroll: true }); } catch (_) {}
    }

    return Object.freeze({
      getState: () => ({ ...state }),
      openModal: (tab) => { if (tab) switchTab(tab); openDialog(); },
      destroy: () => {
        if (rafId) cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('resize', onResize);
      }
    });
  }

  const api = Object.freeze({
    evaluateShortcutEvent,
    mountStudio
  });

  MV.controller = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
