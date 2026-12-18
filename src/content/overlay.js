// Thin Shadow DOM overlay adapter injected on-demand into frame 0
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  if (MV.overlayWired) return;
  MV.overlayWired = true;

  const constants = MV.constants;
  const controllerMod = MV.controller;
  const HOST_ID = 'mv-studio-host';

  let activeInstance = null;
  let savedOverflowHtml = '';
  let savedOverflowBody = '';
  let previouslyFocused = null;
  let cachedSheet = null;
  let cachedCssText = null;

  function applyShadowCss(shadowRoot, cssText) {
    const nextText = typeof cssText === 'string' ? cssText : '';
    if (typeof CSSStyleSheet !== 'undefined' && 'adoptedStyleSheets' in shadowRoot) {
      if (!cachedSheet) cachedSheet = new CSSStyleSheet();
      if (cachedCssText !== nextText) {
        cachedSheet.replaceSync(nextText);
        cachedCssText = nextText;
      }
      shadowRoot.adoptedStyleSheets = [cachedSheet];
      return;
    }
    const styleEl = document.createElement('style');
    styleEl.textContent = nextText;
    shadowRoot.appendChild(styleEl);
  }

  function unmountOverlay(notifyWorker) {
    if (activeInstance) {
      activeInstance.destroy();
      activeInstance = null;
    }
    const host = document.getElementById(HOST_ID);
    if (host) host.remove();
    document.documentElement.style.overflow = savedOverflowHtml;
    if (document.body) document.body.style.overflow = savedOverflowBody;

    if (previouslyFocused && typeof previouslyFocused.focus === 'function' && previouslyFocused.isConnected) {
      try { previouslyFocused.focus({ preventScroll: true }); } catch (_) {}
    }
    previouslyFocused = null;

    if (notifyWorker && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
      chrome.runtime.sendMessage({ action: constants.ACTIONS.OVERLAY_CLOSED }).catch(() => {});
    }
  }

  function mountOverlay(payload) {
    if (activeInstance) unmountOverlay(false);
    previouslyFocused = document.activeElement;
    if (previouslyFocused && typeof previouslyFocused.blur === 'function') {
      try { previouslyFocused.blur(); } catch (_) {}
    }

    savedOverflowHtml = document.documentElement.style.overflow;
    savedOverflowBody = document.body ? document.body.style.overflow : '';
    document.documentElement.style.overflow = 'hidden';
    if (document.body) document.body.style.overflow = 'hidden';

    const host = document.createElement('div');
    host.id = HOST_ID;
    const shadowRoot = host.attachShadow({ mode: 'open' });
    applyShadowCss(shadowRoot, payload.cssText);
    (document.body || document.documentElement).appendChild(host);

    activeInstance = controllerMod.mountStudio({
      shadowRoot,
      targetUrl: window.location.href,
      initialPrefs: payload.prefs,
      version: payload.version,
      onClose: () => unmountOverlay(true),
      onSyncSubframe: (syncPayload) => {
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({
            action: constants.ACTIONS.SYNC_SUBFRAME,
            ...syncPayload
          }).catch(() => {});
        }
      }
    });
  }

  window.addEventListener('pagehide', () => {
    if (activeInstance) unmountOverlay(true);
  });

  if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (!message) return false;
      if (message.action === constants.ACTIONS.INSPECT_CAPTURED && activeInstance) {
        activeInstance.handleInspectCaptured(message);
        sendResponse({ ok: true });
        return true;
      }
      if (message.action !== constants.ACTIONS.TOGGLE_OVERLAY) return false;
      if (document.getElementById(HOST_ID)) {
        unmountOverlay(false);
        sendResponse({ ok: true, data: { mounted: false } });
      } else {
        mountOverlay(message);
        sendResponse({ ok: true, data: { mounted: true } });
      }
      return true;
    });
  }
})(globalThis);
