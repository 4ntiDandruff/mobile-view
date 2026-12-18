// Mobile View v2.0 Manifest V3 Service Worker
if (typeof importScripts === 'function' && !(globalThis.__MV__ && globalThis.__MV__.dnrManager)) {
  importScripts(
    '../shared/constants.js',
    '../shared/devices.js',
    '../shared/storage.js',
    '../shared/url-guard.js',
    'dnr-manager.js',
    'reload-client.js'
  );
}

(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('../shared/constants.js') : null);
  const storageMod = MV.storage || (typeof require === 'function' ? require('../shared/storage.js') : null);
  const urlGuard = MV.urlGuard || (typeof require === 'function' ? require('../shared/url-guard.js') : null);
  const dnr = MV.dnrManager || (typeof require === 'function' ? require('./dnr-manager.js') : null);
  const reloadMod = MV.reloadClient || (typeof require === 'function' ? require('./reload-client.js') : null);

  const OVERLAY_SCRIPT_FILES = Object.freeze([
    'src/shared/constants.js',
    'src/shared/devices.js',
    'src/shared/storage.js',
    'src/shared/url-guard.js',
    'src/studio/icons.js',
    'src/studio/template.js',
    'src/studio/controller.js',
    'src/content/overlay.js'
  ]);

  const TOUCH_ISOLATED_FILES = Object.freeze([
    'src/shared/constants.js',
    'src/touch/subframe.js'
  ]);

  const TOUCH_MAIN_FILES = Object.freeze([
    'src/touch/main-world-shim.js'
  ]);

  function createBackgroundController(depsOverride) {
    const api = depsOverride || (typeof chrome !== 'undefined' ? chrome : null);
    let cachedCss = null;

    async function loadCssText() {
      if (cachedCss !== null) return cachedCss;
      if (api && typeof api.fetchCss === 'function') {
        cachedCss = await api.fetchCss();
        return cachedCss;
      }
      const cssUrl = api.runtime.getURL('src/studio/studio.css');
      const res = await fetch(cssUrl);
      if (!res.ok) throw new Error(`Failed to load studio.css (${res.status})`);
      cachedCss = await res.text();
      return cachedCss;
    }

    function getVersion() {
      try {
        return (api.runtime.getManifest && api.runtime.getManifest().version) || '2.0.0';
      } catch (_) {
        return '2.0.0';
      }
    }

    async function openStandaloneFallback(rawUrl) {
      const checked = urlGuard.validatePreviewUrl(rawUrl);
      const targetUrl = checked.ok && checked.url.startsWith('http') ? checked.url : constants.DEFAULT_URL;
      const previewUrl = `${api.runtime.getURL('src/pages/preview.html')}?url=${encodeURIComponent(targetUrl)}`;
      const created = await api.tabs.create({ url: previewUrl });
      return {
        ok: false,
        code: constants.ERROR_CODES.UNSUPPORTED_TAB,
        fallbackTabId: created && created.id ? created.id : null,
        message: 'Opened standalone preview fallback'
      };
    }

    async function toggleTabMobileView(tab) {
      if (!tab || typeof tab.id !== 'number') {
        return { ok: false, code: constants.ERROR_CODES.UNSUPPORTED_TAB, message: 'Missing active tab' };
      }
      const tabId = tab.id;
      const tabUrl = tab.url || '';

      if (!urlGuard.isOverlayEligibleUrl(tabUrl)) {
        return openStandaloneFallback(tabUrl);
      }

      const [cssText, prefs, activeMap] = await Promise.all([
        loadCssText(),
        storageMod.loadPrefs(api.storage && api.storage.local),
        dnr.readActiveTabs(api)
      ]);
      const payload = {
        action: constants.ACTIONS.TOGGLE_OVERLAY,
        cssText,
        prefs,
        version: getVersion()
      };

      const wasActive = Boolean(activeMap[String(tabId)]);
      if (!wasActive) {
        const dnrRes = await dnr.enableTabDnr(tabId, 'overlay', api);
        if (!dnrRes.ok) return dnrRes;
      }

      try {
        const reply = await api.tabs.sendMessage(tabId, payload, { frameId: 0 });
        if (reply && reply.ok && reply.data && reply.data.mounted === false) {
          await dnr.disableTabDnr(tabId, api);
        } else if (reply && reply.ok && reply.data && reply.data.mounted === true) {
          await dnr.enableTabDnr(tabId, 'overlay', api);
        }
        return reply;
      } catch (_) {
        try {
          await api.scripting.executeScript({
            target: { tabId, frameIds: [0] },
            files: Array.from(OVERLAY_SCRIPT_FILES)
          });
          const reply = await api.tabs.sendMessage(tabId, payload, { frameId: 0 });
          if (reply && reply.ok && reply.data && reply.data.mounted === false) {
            await dnr.disableTabDnr(tabId, api);
          }
          return reply;
        } catch (_injectErr) {
          await dnr.disableTabDnr(tabId, api);
          return openStandaloneFallback(tabUrl);
        }
      }
    }

    async function queryActiveTabResilient() {
      let tabs = await api.tabs.query({ active: true, currentWindow: true });
      if (!tabs || !tabs[0]) tabs = await api.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tabs || !tabs[0]) tabs = await api.tabs.query({ active: true });
      return (tabs && tabs[0]) || null;
    }

    async function syncSubframeTouch(tabId, touchMode) {
      const enabled = Boolean(touchMode);
      try {
        await api.scripting.executeScript({
          target: { tabId, allFrames: true },
          world: 'MAIN',
          files: Array.from(TOUCH_MAIN_FILES)
        });
      } catch (_) {}
      try {
        await api.scripting.executeScript({
          target: { tabId, allFrames: true },
          world: 'ISOLATED',
          files: Array.from(TOUCH_ISOLATED_FILES)
        });
      } catch (_) {}
      try {
        await api.tabs.sendMessage(tabId, { action: constants.ACTIONS.TOUCH_STATE, enabled });
      } catch (_) {}
      return { ok: true, data: { tabId, enabled } };
    }

    async function handleMessage(message, sender) {
      if (!message || typeof message !== 'object' || typeof message.action !== 'string') {
        return { ok: false, code: constants.ERROR_CODES.UNKNOWN_ACTION, message: 'Malformed IPC message' };
      }
      const tabId = sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;

      switch (message.action) {
        case constants.ACTIONS.REGISTER_STANDALONE: {
          if (!tabId) {
            return { ok: false, code: constants.ERROR_CODES.UNSUPPORTED_TAB, message: 'No sender tab' };
          }
          const dnrRes = await dnr.enableTabDnr(tabId, 'standalone', api);
          if (!dnrRes.ok) return dnrRes;
          const [cssText, prefs] = await Promise.all([
            loadCssText(),
            storageMod.loadPrefs(api.storage && api.storage.local)
          ]);
          return {
            ok: true,
            data: { cssText, prefs, version: getVersion(), ruleId: dnrRes.data.ruleId }
          };
        }
        case constants.ACTIONS.OVERLAY_CLOSED: {
          if (!tabId) return { ok: true, data: { cleaned: false } };
          return dnr.disableTabDnr(tabId, api);
        }
        case constants.ACTIONS.SYNC_SUBFRAME: {
          if (!tabId) {
            return { ok: false, code: constants.ERROR_CODES.UNSUPPORTED_TAB, message: 'No sender tab' };
          }
          return syncSubframeTouch(tabId, message.touchMode);
        }
        default:
          return {
            ok: false,
            code: constants.ERROR_CODES.UNKNOWN_ACTION,
            message: `Unknown IPC action: ${message.action}`
          };
      }
    }

    async function handleTabRemoved(tabId) {
      return dnr.disableTabDnr(tabId, api);
    }

    return Object.freeze({
      toggleTabMobileView,
      queryActiveTabResilient,
      syncSubframeTouch,
      handleMessage,
      handleTabRemoved,
      sweepOrphans: () => dnr.sweepOrphanDnrRules(api)
    });
  }

  function wireRuntimeListeners() {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) return;
    const bg = createBackgroundController(chrome);

    chrome.action.onClicked.addListener((tab) => {
      bg.toggleTabMobileView(tab);
    });

    chrome.commands.onCommand.addListener(async (command) => {
      if (command !== 'open-mobile-view') return;
      const tab = await bg.queryActiveTabResilient();
      if (tab) await bg.toggleTabMobileView(tab);
    });

    chrome.runtime.onInstalled.addListener(() => {
      bg.sweepOrphans();
      if (chrome.contextMenus) {
        chrome.contextMenus.removeAll(() => {
          chrome.contextMenus.create({
            id: constants.CONTEXT_MENU_ID,
            title: 'Toggle Mobile View (Alt+M)',
            contexts: ['page']
          });
        });
      }
    });

    chrome.runtime.onStartup.addListener(() => {
      bg.sweepOrphans();
    });

    if (chrome.contextMenus && chrome.contextMenus.onClicked) {
      chrome.contextMenus.onClicked.addListener((info, tab) => {
        if (info.menuItemId === constants.CONTEXT_MENU_ID && tab) {
          bg.toggleTabMobileView(tab);
        }
      });
    }

    chrome.tabs.onRemoved.addListener((tabId) => {
      bg.handleTabRemoved(tabId);
    });

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      bg.handleMessage(message, sender)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({
          ok: false,
          code: constants.ERROR_CODES.UNKNOWN_ACTION,
          message: err && err.message ? err.message : 'Internal worker error'
        }));
      return true;
    });

    reloadMod.startDevWatcherClient(chrome);
  }

  if (typeof module === 'undefined') {
    wireRuntimeListeners();
  }

  const api = Object.freeze({
    OVERLAY_SCRIPT_FILES,
    createBackgroundController
  });

  MV.serviceWorker = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
