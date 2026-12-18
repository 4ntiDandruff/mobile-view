// Mobile View v2.0 Manifest V3 Service Worker
if (typeof importScripts === 'function' && !(globalThis.__MV__ && globalThis.__MV__.dnrManager)) {
  importScripts('../shared/constants.js', '../shared/devices.js', '../shared/storage.js', '../shared/url-guard.js', 'dnr-manager.js', 'reload-client.js');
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
    'src/shared/constants.js', 'src/shared/devices.js', 'src/shared/storage.js',
    'src/studio/icons.js', 'src/studio/template.js', 'src/studio/controller.js', 'src/content/overlay.js'
  ]);
  const TOUCH_ISOLATED_FILES = Object.freeze([
    'src/shared/constants.js', 'src/shared/inspect-format.js', 'src/touch/subframe.js', 'src/inspect/picker.js'
  ]);
  const TOUCH_MAIN_FILES = Object.freeze(['src/touch/main-world-shim.js']);
  const STANDALONE_SCRIPT_IDS = Object.freeze(['mv-standalone-touch-main', 'mv-standalone-touch-iso']);

  function createBackgroundController(depsOverride) {
    const api = depsOverride || (typeof chrome !== 'undefined' ? chrome : null);
    const inFlightToggles = new Set();
    let standaloneScriptQueue = Promise.resolve();
    let cachedCss = null;

    async function loadCssText() {
      if (cachedCss !== null) return cachedCss;
      if (api && typeof api.fetchCss === 'function') {
        cachedCss = await api.fetchCss();
        return cachedCss;
      }
      const res = await fetch(api.runtime.getURL('src/studio/studio.css'));
      if (!res.ok) throw new Error(`Failed to load studio.css (${res.status})`);
      cachedCss = await res.text();
      return cachedCss;
    }

    function getVersion() {
      try { return (api.runtime.getManifest && api.runtime.getManifest().version) || '2.0.0'; } catch (_) { return '2.0.0'; }
    }

    function setStandaloneSubframeScripts(active) {
      const sc = api && api.scripting;
      if (!sc || typeof sc.registerContentScripts !== 'function' || typeof sc.unregisterContentScripts !== 'function') return Promise.resolve();
      const task = async () => {
        try {
          await sc.unregisterContentScripts({ ids: Array.from(STANDALONE_SCRIPT_IDS) }).catch(() => {});
          if (!active) return;
          const base = { matches: ['http://*/*', 'https://*/*', 'file://*/*'], allFrames: true, runAt: 'document_end', persistAcrossSessions: false };
          await sc.registerContentScripts([
            { ...base, id: STANDALONE_SCRIPT_IDS[0], js: Array.from(TOUCH_MAIN_FILES), world: 'MAIN' },
            { ...base, id: STANDALONE_SCRIPT_IDS[1], js: Array.from(TOUCH_ISOLATED_FILES), world: 'ISOLATED' }
          ]);
        } catch (err) {
          console.warn('[Mobile View] standalone script sync:', err && err.message ? err.message : err);
        }
      };
      standaloneScriptQueue = standaloneScriptQueue.catch(() => {}).then(task);
      return standaloneScriptQueue;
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
      if (!urlGuard.isOverlayEligibleUrl(tabUrl)) return openStandaloneFallback(tabUrl);
      if (inFlightToggles.has(tabId)) return { ok: true, data: { busy: true } };

      inFlightToggles.add(tabId);
      try {
        let cssText;
        try { cssText = await loadCssText(); } catch (cssErr) {
          return { ok: false, code: constants.ERROR_CODES.DNR_SYNC_FAILED, message: cssErr.message };
        }
        const [prefs, activeMap] = await Promise.all([
          storageMod.loadPrefs(api.storage && api.storage.local),
          dnr.readActiveTabs(api)
        ]);
        const payload = { action: constants.ACTIONS.TOGGLE_OVERLAY, cssText, prefs, version: getVersion() };
        if (!activeMap[String(tabId)]) {
          const dnrRes = await dnr.enableTabDnr(tabId, 'overlay', api);
          if (!dnrRes.ok) return dnrRes;
        }
        try {
          const reply = await api.tabs.sendMessage(tabId, payload, { frameId: 0 });
          if (reply && reply.ok && reply.data && reply.data.mounted === false) await dnr.disableTabDnr(tabId, api);
          else if (reply && reply.ok && reply.data && reply.data.mounted === true) await dnr.enableTabDnr(tabId, 'overlay', api);
          return reply;
        } catch (_) {
          try {
            await api.scripting.executeScript({ target: { tabId, frameIds: [0] }, files: Array.from(OVERLAY_SCRIPT_FILES) });
            const reply = await api.tabs.sendMessage(tabId, payload, { frameId: 0 });
            if (reply && reply.ok && reply.data && reply.data.mounted === false) await dnr.disableTabDnr(tabId, api);
            return reply;
          } catch (_injectErr) {
            await dnr.disableTabDnr(tabId, api);
            return openStandaloneFallback(tabUrl);
          }
        }
      } finally {
        inFlightToggles.delete(tabId);
      }
    }

    async function queryActiveTabResilient() {
      let tabs = await api.tabs.query({ active: true, currentWindow: true });
      if (!tabs || !tabs[0]) tabs = await api.tabs.query({ active: true, lastFocusedWindow: true });
      if (!tabs || !tabs[0]) tabs = await api.tabs.query({ active: true });
      return (tabs && tabs[0]) || null;
    }

    async function syncSubframeTouch(tabId, opts, senderUrl) {
      const cfg = typeof opts === 'object' && opts !== null ? opts : { touchMode: opts };
      const inspectEnabled = Boolean(cfg.inspectMode);
      const enabled = Boolean(cfg.touchMode) && !inspectEnabled;
      const isExtTop = typeof senderUrl === 'string' && senderUrl.startsWith('chrome-extension://');
      if (!isExtTop) {
        try { await api.scripting.executeScript({ target: { tabId, allFrames: true }, world: 'MAIN', files: Array.from(TOUCH_MAIN_FILES) }); } catch (e) { console.warn('[Mobile View] MAIN inject:', e.message || e); }
        try { await api.scripting.executeScript({ target: { tabId, allFrames: true }, world: 'ISOLATED', files: Array.from(TOUCH_ISOLATED_FILES) }); } catch (e) { console.warn('[Mobile View] ISOLATED inject:', e.message || e); }
      }
      try { await api.tabs.sendMessage(tabId, { action: constants.ACTIONS.TOUCH_STATE, enabled }); } catch (_) {}
      try {
        await api.tabs.sendMessage(tabId, {
          action: constants.ACTIONS.INSPECT_STATE,
          enabled: inspectEnabled,
          deviceName: cfg.deviceName || 'Mobile',
          screenW: Number(cfg.screenW) || 0,
          screenH: Number(cfg.screenH) || 0
        });
      } catch (_) {}
      return { ok: true, data: { tabId, enabled, inspectEnabled } };
    }

    async function cleanupTabState(tabId) {
      const res = await dnr.disableTabDnr(tabId, api);
      if (res.ok && res.data && !res.data.hasStandalone) await setStandaloneSubframeScripts(false);
      return res;
    }

    async function handleMessage(message, sender) {
      if (!message || typeof message !== 'object' || typeof message.action !== 'string') {
        return { ok: false, code: constants.ERROR_CODES.UNKNOWN_ACTION, message: 'Malformed IPC message' };
      }
      const tabId = sender && sender.tab && typeof sender.tab.id === 'number' ? sender.tab.id : null;
      const senderUrl = (sender && (sender.url || (sender.tab && sender.tab.url))) || '';

      switch (message.action) {
        case constants.ACTIONS.REGISTER_STANDALONE: {
          if (!tabId) return { ok: false, code: constants.ERROR_CODES.UNSUPPORTED_TAB, message: 'No sender tab' };
          const dnrRes = await dnr.enableTabDnr(tabId, 'standalone', api);
          if (!dnrRes.ok) return dnrRes;
          await setStandaloneSubframeScripts(true);
          try {
            const [cssText, prefs] = await Promise.all([loadCssText(), storageMod.loadPrefs(api.storage && api.storage.local)]);
            return { ok: true, data: { cssText, prefs, version: getVersion(), ruleId: dnrRes.data.ruleId } };
          } catch (err) {
            await cleanupTabState(tabId);
            return { ok: false, code: constants.ERROR_CODES.DNR_SYNC_FAILED, message: err.message };
          }
        }
        case constants.ACTIONS.OVERLAY_CLOSED:
          return tabId ? cleanupTabState(tabId) : { ok: true, data: { cleaned: false } };
        case constants.ACTIONS.SYNC_SUBFRAME:
          if (!tabId) return { ok: false, code: constants.ERROR_CODES.UNSUPPORTED_TAB, message: 'No sender tab' };
          return syncSubframeTouch(tabId, message, senderUrl);
        case constants.ACTIONS.INSPECT_CAPTURED:
          if (!tabId) return { ok: false, code: constants.ERROR_CODES.UNSUPPORTED_TAB, message: 'No sender tab' };
          try {
            await api.tabs.sendMessage(tabId, message, { frameId: 0 });
            return { ok: true, data: { relayed: true } };
          } catch (err) {
            return { ok: false, code: constants.ERROR_CODES.UNSUPPORTED_TAB, message: err && err.message ? err.message : 'Inspect relay failed' };
          }
        default:
          return { ok: false, code: constants.ERROR_CODES.UNKNOWN_ACTION, message: `Unknown IPC action: ${message.action}` };
      }
    }

    async function handleTabUpdated(tabId, changeInfo, tab) {
      if (!changeInfo || (typeof changeInfo.url !== 'string' && changeInfo.discarded !== true)) return { ok: true, data: { ignored: true } };
      const activeMap = await dnr.readActiveTabs(api);
      const entry = activeMap[String(tabId)];
      if (!entry) return { ok: true, data: { ignored: true } };
      if (changeInfo.discarded === true) return cleanupTabState(tabId);
      if (entry.mode === 'standalone') {
        const nextUrl = changeInfo.url || (tab && tab.url) || '';
        const previewPrefix = api.runtime.getURL('src/pages/preview.html');
        if (!nextUrl.startsWith(previewPrefix)) return cleanupTabState(tabId);
      }
      return { ok: true, data: { kept: true } };
    }

    async function sweepOrphans() {
      const res = await dnr.sweepOrphanDnrRules(api);
      if (res.ok && res.data && !res.data.hasStandalone) await setStandaloneSubframeScripts(false);
      return res;
    }

    return Object.freeze({ toggleTabMobileView, queryActiveTabResilient, syncSubframeTouch, handleMessage, handleTabRemoved: cleanupTabState, handleTabUpdated, sweepOrphans });
  }

  function wireRuntimeListeners() {
    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.onMessage) return;
    const bg = createBackgroundController(chrome);
    const logErr = (ctx) => (err) => console.error(`[Mobile View] ${ctx}:`, err);

    chrome.action.onClicked.addListener((tab) => { bg.toggleTabMobileView(tab).catch(logErr('action')); });
    chrome.commands.onCommand.addListener((command) => {
      if (command !== 'open-mobile-view') return;
      bg.queryActiveTabResilient().then((tab) => (tab ? bg.toggleTabMobileView(tab) : null)).catch(logErr('command'));
    });
    chrome.runtime.onInstalled.addListener(() => {
      bg.sweepOrphans().catch(logErr('onInstalled'));
      if (chrome.contextMenus) {
        chrome.contextMenus.removeAll(() => {
          chrome.contextMenus.create({ id: constants.CONTEXT_MENU_ID, title: 'Toggle Mobile View (Alt+M)', contexts: ['page'] });
        });
      }
    });
    chrome.runtime.onStartup.addListener(() => { bg.sweepOrphans().catch(logErr('onStartup')); });
    if (chrome.contextMenus && chrome.contextMenus.onClicked) {
      chrome.contextMenus.onClicked.addListener((info, tab) => {
        if (info.menuItemId === constants.CONTEXT_MENU_ID && tab) bg.toggleTabMobileView(tab).catch(logErr('contextMenu'));
      });
    }
    chrome.tabs.onRemoved.addListener((tabId) => { bg.handleTabRemoved(tabId).catch(logErr('onRemoved')); });
    if (chrome.tabs.onUpdated) {
      chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => { bg.handleTabUpdated(tabId, changeInfo, tab).catch(logErr('onUpdated')); });
    }
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      bg.handleMessage(message, sender)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, code: constants.ERROR_CODES.UNKNOWN_ACTION, message: err && err.message ? err.message : 'Internal worker error' }));
      return true;
    });
    reloadMod.startDevWatcherClient(chrome);
  }

  if (typeof module === 'undefined') wireRuntimeListeners();
  const api = Object.freeze({ OVERLAY_SCRIPT_FILES, STANDALONE_SCRIPT_IDS, createBackgroundController });
  MV.serviceWorker = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
