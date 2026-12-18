// Tab-scoped Declarative Net Request session rule manager with orphan sweep
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('../shared/constants.js') : null);

  const RULE_BASE = constants ? constants.DNR_RULE_ID_BASE : 10000;
  const STRIP_HEADERS = constants
    ? constants.DNR_STRIP_HEADERS
    : ['x-frame-options', 'frame-options', 'content-security-policy'];
  const SESSION_KEY = constants ? constants.SESSION_TABS_KEY : 'mv_active_tabs';
  const ERR_DNR = constants ? constants.ERROR_CODES.DNR_SYNC_FAILED : 'ERR_DNR_SYNC_FAILED';

  /**
   * @param {unknown} tabId
   */
  function ruleIdForTab(tabId) {
    if (typeof tabId !== 'number' || !Number.isInteger(tabId) || tabId <= 0) return null;
    return RULE_BASE + tabId;
  }

  /**
   * @param {number} tabId
   */
  function buildTabRule(tabId) {
    const id = ruleIdForTab(tabId);
    if (!id) return null;
    return {
      id,
      priority: 1,
      action: {
        type: 'modifyHeaders',
        responseHeaders: STRIP_HEADERS.map((header) => ({ header, operation: 'remove' }))
      },
      condition: {
        tabIds: [tabId],
        resourceTypes: ['sub_frame']
      }
    };
  }

  function resolveApi(deps) {
    return deps || (typeof chrome !== 'undefined' ? chrome : null);
  }

  async function readActiveTabs(api) {
    try {
      const store = api && api.storage && api.storage.session;
      if (!store) return {};
      const res = await store.get(SESSION_KEY);
      return (res && res[SESSION_KEY] && typeof res[SESSION_KEY] === 'object') ? { ...res[SESSION_KEY] } : {};
    } catch (err) {
      console.warn('[Mobile View] session read failed:', err && err.message ? err.message : err);
      return {};
    }
  }

  async function writeActiveTabs(api, map) {
    try {
      const store = api && api.storage && api.storage.session;
      if (store) await store.set({ [SESSION_KEY]: map });
    } catch (err) {
      console.warn('[Mobile View] session write failed:', err && err.message ? err.message : err);
    }
  }

  function hasStandaloneActive(map) {
    return Object.values(map || {}).some((entry) => entry && entry.mode === 'standalone');
  }

  /**
   * @param {number} tabId
   * @param {'overlay' | 'standalone'} mode
   * @param {object} [deps]
   */
  async function enableTabDnr(tabId, mode, deps) {
    const api = resolveApi(deps);
    const rule = buildTabRule(tabId);
    if (!rule || !api || !api.declarativeNetRequest) {
      return { ok: false, code: ERR_DNR, message: 'Invalid tabId or DNR API unavailable' };
    }
    try {
      await api.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [rule.id],
        addRules: [rule]
      });
      const map = await readActiveTabs(api);
      map[String(tabId)] = { ruleId: rule.id, mode: mode || 'overlay', openedAt: Date.now() };
      await writeActiveTabs(api, map);
      return { ok: true, data: { ruleId: rule.id, tabId, hasStandalone: hasStandaloneActive(map) } };
    } catch (err) {
      return {
        ok: false,
        code: ERR_DNR,
        message: err && err.message ? err.message : 'Failed to update DNR session rules'
      };
    }
  }

  /**
   * @param {number} tabId
   * @param {object} [deps]
   */
  async function disableTabDnr(tabId, deps) {
    const api = resolveApi(deps);
    const ruleId = ruleIdForTab(tabId);
    if (!ruleId || !api || !api.declarativeNetRequest) {
      return { ok: false, code: ERR_DNR, message: 'Invalid tabId or DNR API unavailable' };
    }
    try {
      await api.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] });
      const map = await readActiveTabs(api);
      delete map[String(tabId)];
      await writeActiveTabs(api, map);
      return { ok: true, data: { ruleId, tabId, hasStandalone: hasStandaloneActive(map) } };
    } catch (err) {
      return {
        ok: false,
        code: ERR_DNR,
        message: err && err.message ? err.message : 'Failed to remove DNR session rule'
      };
    }
  }

  /**
   * Remove orphaned session rules belonging to tabs that are no longer open.
   * @param {object} [deps]
   */
  async function sweepOrphanDnrRules(deps) {
    const api = resolveApi(deps);
    if (!api || !api.declarativeNetRequest || !api.tabs) {
      return { ok: false, code: ERR_DNR, message: 'DNR or tabs API unavailable' };
    }
    try {
      const [rules, openTabs] = await Promise.all([
        api.declarativeNetRequest.getSessionRules(),
        api.tabs.query({})
      ]);
      const openIds = new Set((openTabs || []).map((t) => t.id));
      const removeRuleIds = [];
      const removedTabIds = [];
      for (const r of rules || []) {
        const tIds = (r.condition && r.condition.tabIds) || [];
        const isOrphan = tIds.length > 0 && tIds.every((id) => !openIds.has(id));
        if (isOrphan) {
          removeRuleIds.push(r.id);
          removedTabIds.push(...tIds);
        }
      }
      if (removeRuleIds.length > 0) {
        await api.declarativeNetRequest.updateSessionRules({ removeRuleIds });
      }
      const map = await readActiveTabs(api);
      let changed = false;
      for (const k of Object.keys(map)) {
        if (!openIds.has(Number(k))) {
          delete map[k];
          changed = true;
        }
      }
      if (changed) await writeActiveTabs(api, map);
      return {
        ok: true,
        data: { removedRuleIds: removeRuleIds, removedTabIds, hasStandalone: hasStandaloneActive(map) }
      };
    } catch (err) {
      return {
        ok: false,
        code: ERR_DNR,
        message: err && err.message ? err.message : 'Orphan sweep failed'
      };
    }
  }

  const api = Object.freeze({
    ruleIdForTab,
    buildTabRule,
    readActiveTabs,
    hasStandaloneActive,
    enableTabDnr,
    disableTabDnr,
    sweepOrphanDnrRules
  });

  MV.dnrManager = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
