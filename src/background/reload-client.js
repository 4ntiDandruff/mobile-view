// Dev-only long-poll hot-reload client (strictly disabled on packaged/store builds)
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('../shared/constants.js') : null);
  const WATCHER_URL = constants ? constants.WATCHER_URL : 'http://127.0.0.1:8897/wait-reload';

  /**
   * Unpacked local dev builds have no update_url in manifest.
   * @param {Record<string, unknown> | null | undefined} manifest
   */
  function isDevUnpacked(manifest) {
    if (!manifest || typeof manifest !== 'object') return false;
    return !Object.prototype.hasOwnProperty.call(manifest, 'update_url');
  }

  /**
   * @param {object} [apiOverride]
   */
  function startDevWatcherClient(apiOverride) {
    const api = apiOverride || (typeof chrome !== 'undefined' ? chrome : null);
    if (!api || !api.runtime || typeof api.runtime.getManifest !== 'function') return false;
    if (!isDevUnpacked(api.runtime.getManifest())) return false;

    let isPolling = false;
    let isReloading = false;
    let retryDelay = 3000;

    function poll() {
      if (isPolling || isReloading || typeof fetch !== 'function') return;
      isPolling = true;

      fetch(WATCHER_URL)
        .then((res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return res.json();
        })
        .then((data) => {
          isPolling = false;
          retryDelay = 3000;
          if (data && data.reload && !isReloading) {
            isReloading = true;
            if (api.tabs && typeof api.tabs.query === 'function') {
              api.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                if (tabs && tabs[0] && tabs[0].id) {
                  try { api.tabs.reload(tabs[0].id); } catch (_) {}
                }
                api.runtime.reload();
              });
            } else {
              api.runtime.reload();
            }
            return;
          }
          setTimeout(poll, 150);
        })
        .catch(() => {
          isPolling = false;
          const wait = retryDelay;
          retryDelay = Math.min(30000, Math.round(retryDelay * 1.5));
          setTimeout(poll, wait);
        });
    }

    poll();
    if (api.tabs && api.tabs.onActivated) {
      api.tabs.onActivated.addListener(() => {
        if (!isPolling && !isReloading) poll();
      });
    }
    return true;
  }

  const api = Object.freeze({
    isDevUnpacked,
    startDevWatcherClient
  });

  MV.reloadClient = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
