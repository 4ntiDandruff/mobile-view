// Thin standalone Shadow DOM adapter for internal/protected tab fallback
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants;
  const storageMod = MV.storage;
  const urlGuard = MV.urlGuard;
  const controllerMod = MV.controller;

  function applyShadowCss(shadowRoot, cssText) {
    if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in shadowRoot) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(cssText || '');
      shadowRoot.adoptedStyleSheets = [sheet];
      return;
    }
    const styleEl = document.createElement('style');
    styleEl.textContent = cssText || '';
    shadowRoot.appendChild(styleEl);
  }

  async function loadBootstrapContext() {
    const hasExt = typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function';
    if (hasExt) {
      try {
        const res = await chrome.runtime.sendMessage({ action: constants.ACTIONS.REGISTER_STANDALONE });
        if (res && res.ok && res.data) return res.data;
      } catch (_) {}
    }
    const cssRes = await fetch('../studio/studio.css');
    const cssText = cssRes.ok ? await cssRes.text() : '';
    const prefs = await storageMod.loadPrefs();
    return { cssText, prefs, version: '2.0.0' };
  }

  async function initStandalone() {
    const mountPoint = document.getElementById('mv-root');
    if (!mountPoint) return;

    const params = new URLSearchParams(window.location.search);
    const urlCheck = urlGuard.validatePreviewUrl(params.get('url'));
    const targetUrl = urlCheck.ok ? urlCheck.url : urlCheck.fallbackUrl;

    const ctx = await loadBootstrapContext();
    const initialPrefs = storageMod.sanitizeStoredPrefs({
      ...ctx.prefs,
      ...(params.get('theme') ? { theme: params.get('theme') } : {}),
      ...(params.get('device') ? { device: params.get('device') } : {})
    });

    const shadowRoot = mountPoint.attachShadow({ mode: 'open' });
    applyShadowCss(shadowRoot, ctx.cssText);

    const hasExt = typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.sendMessage === 'function';

    let tornDown = false;
    const teardownStandalone = () => {
      if (tornDown) return;
      tornDown = true;
      instance.destroy();
      if (hasExt) chrome.runtime.sendMessage({ action: constants.ACTIONS.OVERLAY_CLOSED }).catch(() => {});
    };

    const instance = controllerMod.mountStudio({
      shadowRoot,
      targetUrl,
      initialPrefs,
      version: ctx.version || '2.0.0',
      onClose: () => {
        teardownStandalone();
        if (window.history.length > 1) {
          window.history.back();
        } else {
          window.close();
        }
      },
      onSyncSubframe: (syncPayload) => {
        if (hasExt) {
          chrome.runtime.sendMessage({
            action: constants.ACTIONS.SYNC_SUBFRAME,
            ...syncPayload
          }).catch(() => {});
        }
      }
    });

    if (hasExt && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (!message || message.action !== constants.ACTIONS.INSPECT_CAPTURED) return false;
        instance.handleInspectCaptured(message);
        sendResponse({ ok: true });
        return true;
      });
    }

    window.addEventListener('pagehide', teardownStandalone);

    const modalParam = params.get('modal');
    if (modalParam === 'prefs' || modalParam === 'about') {
      instance.openModal(modalParam);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStandalone);
  } else {
    initStandalone();
  }
})(globalThis);
