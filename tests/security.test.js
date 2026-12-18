'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { ACTIONS, ERROR_CODES, DNR_RULE_ID_BASE, SESSION_TABS_KEY } = require('../src/shared/constants.js');
const {
  ruleIdForTab,
  buildTabRule,
  enableTabDnr,
  disableTabDnr,
  sweepOrphanDnrRules
} = require('../src/background/dnr-manager.js');
const { isDevUnpacked } = require('../src/background/reload-client.js');
const { createBackgroundController } = require('../src/background/service-worker.js');

function createMockChrome(options = {}) {
  const sessionRules = new Map();
  const sessionStore = {};
  const localStore = {};
  const openedTabs = [];
  const injectedCalls = [];
  const sentMessages = [];
  const activeTabList = options.openTabs || [{ id: 42, url: 'https://example.com' }];
  let mountedTabs = new Set();

  return {
    sessionRules,
    sessionStore,
    localStore,
    openedTabs,
    injectedCalls,
    sentMessages,
    runtime: {
      getManifest: () => ({ version: '2.0.0', ...(options.manifestExtra || {}) }),
      getURL: (p) => `chrome-extension://test-id/${p}`
    },
    storage: {
      local: {
        async get(k) {
          if (Array.isArray(k)) {
            const out = {};
            for (const key of k) if (key in localStore) out[key] = localStore[key];
            return out;
          }
          return typeof k === 'string' && k in localStore ? { [k]: localStore[k] } : {};
        },
        async set(obj) { Object.assign(localStore, obj); }
      },
      session: {
        async get(k) {
          return typeof k === 'string' && k in sessionStore ? { [k]: sessionStore[k] } : {};
        },
        async set(obj) { Object.assign(sessionStore, obj); }
      }
    },
    declarativeNetRequest: {
      async updateSessionRules({ removeRuleIds = [], addRules = [] }) {
        if (options.failDnr) throw new Error('DNR quota failure');
        for (const id of removeRuleIds) sessionRules.delete(id);
        for (const r of addRules) sessionRules.set(r.id, r);
      },
      async getSessionRules() {
        return Array.from(sessionRules.values());
      }
    },
    scripting: {
      async executeScript(details) {
        if (options.failExecuteScript) throw new Error('Cannot access contents of url');
        injectedCalls.push(details);
      }
    },
    tabs: {
      async query() { return activeTabList; },
      async create(spec) {
        const created = { id: 900 + openedTabs.length, ...spec };
        openedTabs.push(created);
        return created;
      },
      async sendMessage(tabId, msg, opts) {
        sentMessages.push({ tabId, msg, opts });
        if (msg.action === ACTIONS.TOGGLE_OVERLAY) {
          const alreadyInjected = injectedCalls.some((c) => c.target.tabId === tabId);
          if (!alreadyInjected) {
            throw new Error('Could not establish connection. Receiving end does not exist.');
          }
          if (mountedTabs.has(tabId)) {
            mountedTabs.delete(tabId);
            return { ok: true, data: { mounted: false } };
          }
          mountedTabs.add(tabId);
          return { ok: true, data: { mounted: true } };
        }
        return { ok: true, data: {} };
      }
    },
    fetchCss: async () => ':host { display: block; }'
  };
}

test('AC-05: DNR lifecycle memasang dan membersihkan rule deterministik per tabId', async () => {
  const mock = createMockChrome();
  assert.equal(ruleIdForTab(42), DNR_RULE_ID_BASE + 42);
  assert.equal(ruleIdForTab(0), null);

  const rule = buildTabRule(42);
  assert.equal(rule.id, DNR_RULE_ID_BASE + 42);
  assert.deepEqual(rule.condition.tabIds, [42]);
  assert.deepEqual(rule.condition.resourceTypes, ['sub_frame']);
  assert.deepEqual(
    rule.action.responseHeaders.map((h) => h.header),
    ['x-frame-options', 'frame-options', 'content-security-policy']
  );

  const en = await enableTabDnr(42, 'overlay', mock);
  assert.equal(en.ok, true);
  assert.equal(mock.sessionRules.size, 1);
  assert.ok(mock.sessionStore[SESSION_TABS_KEY]['42']);

  const dis = await disableTabDnr(42, mock);
  assert.equal(dis.ok, true);
  assert.equal(mock.sessionRules.size, 0);
  assert.equal(mock.sessionStore[SESSION_TABS_KEY]['42'], undefined);
});

test('AC-05: sweepOrphanDnrRules membersihkan rule yatim dan kegagalan DNR mengembalikan ERR_DNR_SYNC_FAILED', async () => {
  const mock = createMockChrome({ openTabs: [{ id: 42, url: 'https://example.com' }] });
  await enableTabDnr(42, 'overlay', mock);
  await enableTabDnr(99, 'standalone', mock);
  assert.equal(mock.sessionRules.size, 2);

  const sweep = await sweepOrphanDnrRules(mock);
  assert.equal(sweep.ok, true);
  assert.deepEqual(sweep.data.removedTabIds, [99]);
  assert.equal(mock.sessionRules.size, 1);
  assert.ok(mock.sessionRules.has(DNR_RULE_ID_BASE + 42));

  const failMock = createMockChrome({ failDnr: true });
  const failed = await enableTabDnr(42, 'overlay', failMock);
  assert.equal(failed.ok, false);
  assert.equal(failed.code, ERROR_CODES.DNR_SYNC_FAILED);
});

test('AC-05 & AC-09: toggle overlay pasang/lepas DNR dan fallback standalone untuk tab terproteksi', async () => {
  const mock = createMockChrome();
  const bg = createBackgroundController(mock);

  const openRes = await bg.toggleTabMobileView({ id: 42, url: 'https://example.com' });
  assert.equal(openRes.ok, true);
  assert.equal(openRes.data.mounted, true);
  assert.equal(mock.sessionRules.size, 1);

  const closeRes = await bg.toggleTabMobileView({ id: 42, url: 'https://example.com' });
  assert.equal(closeRes.ok, true);
  assert.equal(closeRes.data.mounted, false);
  assert.equal(mock.sessionRules.size, 0);

  const restricted = await bg.toggleTabMobileView({ id: 77, url: 'chrome://settings' });
  assert.equal(restricted.ok, false);
  assert.equal(restricted.code, ERROR_CODES.UNSUPPORTED_TAB);
  assert.equal(mock.openedTabs.length, 1);
  assert.ok(mock.openedTabs[0].url.includes('src/pages/preview.html?url='));
});

test('AC-05 & AC-09: IPC MV_REGISTER_STANDALONE, MV_SYNC_SUBFRAME, MV_OVERLAY_CLOSED, dan UNKNOWN_ACTION', async () => {
  const mock = createMockChrome();
  const bg = createBackgroundController(mock);

  const reg = await bg.handleMessage({ action: ACTIONS.REGISTER_STANDALONE }, { tab: { id: 88 } });
  assert.equal(reg.ok, true);
  assert.equal(reg.data.ruleId, DNR_RULE_ID_BASE + 88);
  assert.equal(reg.data.version, '2.0.0');
  assert.equal(mock.sessionRules.size, 1);

  const sync = await bg.handleMessage({ action: ACTIONS.SYNC_SUBFRAME, touchMode: false }, { tab: { id: 88 } });
  assert.equal(sync.ok, true);
  assert.ok(mock.injectedCalls.some((c) => c.world === 'MAIN' && c.files.includes('src/touch/main-world-shim.js')));
  assert.ok(mock.sentMessages.some((m) => m.msg.action === ACTIONS.TOUCH_STATE && m.msg.enabled === false));

  const closed = await bg.handleMessage({ action: ACTIONS.OVERLAY_CLOSED }, { tab: { id: 88 } });
  assert.equal(closed.ok, true);
  assert.equal(mock.sessionRules.size, 0);

  const unknown = await bg.handleMessage({ action: 'DO_EVIL' }, { tab: { id: 88 } });
  assert.equal(unknown.ok, false);
  assert.equal(unknown.code, ERROR_CODES.UNKNOWN_ACTION);
});

test('Dev watcher client hanya aktif di mode unpacked (tanpa update_url)', () => {
  assert.equal(isDevUnpacked({ version: '2.0.0' }), true);
  assert.equal(isDevUnpacked({ version: '2.0.0', update_url: 'https://clients2.google.com/service/update2/crx' }), false);
});

test('Regression Bug-01 & Bug-06: standalone register/unregister dynamic touch scripts & in-flight toggle guard', async () => {
  const regScripts = new Map();
  const mock = createMockChrome();
  mock.scripting.registerContentScripts = async (list) => {
    for (const s of list) regScripts.set(s.id, s);
  };
  mock.scripting.unregisterContentScripts = async ({ ids }) => {
    for (const id of ids) regScripts.delete(id);
  };
  const bg = createBackgroundController(mock);

  const reg = await bg.handleMessage(
    { action: ACTIONS.REGISTER_STANDALONE },
    { tab: { id: 70, url: 'chrome-extension://test-id/src/pages/preview.html' } }
  );
  assert.equal(reg.ok, true);
  assert.equal(regScripts.size, 2);

  // SYNC_SUBFRAME from chrome-extension:// must skip executeScript and go directly to sendMessage
  const injectCountBefore = mock.injectedCalls.length;
  await bg.handleMessage(
    { action: ACTIONS.SYNC_SUBFRAME, touchMode: true },
    { tab: { id: 70, url: 'chrome-extension://test-id/src/pages/preview.html' } }
  );
  assert.equal(mock.injectedCalls.length, injectCountBefore);

  // Closing last standalone tab unregisters dynamic scripts
  await bg.handleTabRemoved(70);
  assert.equal(regScripts.size, 0);

  // Concurrent double-toggle is serialized/guarded (second call gets busy: true)
  const slowMock = createMockChrome();
  slowMock.scripting.executeScript = async () => { await new Promise((r) => setTimeout(r, 30)); };
  const slowBg = createBackgroundController(slowMock);
  const [first, second] = await Promise.all([
    slowBg.toggleTabMobileView({ id: 55, url: 'https://example.com' }),
    slowBg.toggleTabMobileView({ id: 55, url: 'https://example.com' })
  ]);
  assert.equal(second.ok, true);
  assert.equal(second.data.busy, true);
  assert.ok(first);
});

test('Audit Regression: concurrent disableTabDnr terurut, handleTabUpdated bersihkan standalone, dan INSPECT_CAPTURED tidak silent-ok saat gagal', async () => {
  const mock = createMockChrome();
  const realGet = mock.storage.session.get;
  mock.storage.session.get = async (k) => {
    await new Promise((r) => setTimeout(r, 15));
    return realGet(k);
  };
  const bg = createBackgroundController(mock);

  await enableTabDnr(81, 'standalone', mock);
  await enableTabDnr(82, 'standalone', mock);
  const [r1, r2] = await Promise.all([disableTabDnr(81, mock), disableTabDnr(82, mock)]);
  assert.equal(r1.ok, true);
  assert.equal(r2.ok, true);
  assert.equal(r2.data.hasStandalone, false);
  const remaining = await mock.storage.session.get('mv_active_tabs');
  assert.deepEqual(remaining.mv_active_tabs, {});

  // Standalone tab navigating away from preview.html cleans DNR & dynamic scripts
  await bg.handleMessage({ action: ACTIONS.REGISTER_STANDALONE }, { tab: { id: 91 } });
  const keepRes = await bg.handleTabUpdated(91, { url: `${mock.runtime.getURL('src/pages/preview.html')}?url=https://a.com` }, {});
  assert.equal(keepRes.data.kept, true);
  const cleanRes = await bg.handleTabUpdated(91, { url: 'https://example.com/' }, {});
  assert.equal(cleanRes.ok, true);
  assert.equal(cleanRes.data.hasStandalone, false);

  // INSPECT_CAPTURED relay failure returns ok: false (no silent swallow)
  mock.tabs.sendMessage = async () => { throw new Error('Receiving end does not exist'); };
  const failRelay = await bg.handleMessage({ action: ACTIONS.INSPECT_CAPTURED, text: 'x' }, { tab: { id: 91 } });
  assert.equal(failRelay.ok, false);
});
