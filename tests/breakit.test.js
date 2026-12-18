'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { ACTIONS, ERROR_CODES, DEFAULT_URL } = require('../src/shared/constants.js');
const { calculateFitScale, computeViewportGeometry } = require('../src/shared/devices.js');
const { validatePrefPatch, savePrefPatch, loadPrefs } = require('../src/shared/storage.js');
const { validatePreviewUrl, isOverlayEligibleUrl } = require('../src/shared/url-guard.js');
const { createBackgroundController } = require('../src/background/service-worker.js');
const { createWatcherServer } = require('../dev-watcher.js');

test('Break-It: payload IPC rusak & prototype keys tidak crash dan kembalikan ERR_UNKNOWN_ACTION', async () => {
  const bg = createBackgroundController({
    runtime: { getManifest: () => ({ version: '2.0.0' }), getURL: (p) => `chrome-extension://id/${p}` },
    storage: { local: { get: async () => ({}), set: async () => {} }, session: { get: async () => ({}), set: async () => {} } },
    declarativeNetRequest: { updateSessionRules: async () => {}, getSessionRules: async () => [] },
    scripting: { executeScript: async () => {} },
    tabs: { query: async () => [], create: async () => ({ id: 1 }), sendMessage: async () => ({ ok: true }) },
    fetchCss: async () => ''
  });

  for (const payload of [null, undefined, 42, 'MV_TOGGLE_OVERLAY', [], {}, { action: '__proto__' }, { action: 'toString' }]) {
    const res = await bg.handleMessage(payload, { tab: { id: 10 } });
    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.UNKNOWN_ACTION);
  }
});

test('Break-It: field asing, prototype pollution, dan kegagalan storage pada preferensi', async () => {
  const protoPayload = JSON.parse('{"theme":"dark","__proto__":{"polluted":true}}');
  const resProto = validatePrefPatch(protoPayload);
  assert.equal(resProto.ok, false);
  assert.equal(resProto.code, ERROR_CODES.INVALID_PREF);
  assert.equal(({}).polluted, undefined);

  assert.equal(validatePrefPatch({}).ok, false);
  assert.equal(validatePrefPatch([]).ok, false);
  assert.equal(validatePrefPatch({ theme: 'dark', isAdmin: true }).code, ERROR_CODES.INVALID_PREF);

  const brokenArea = {
    async get() { return {}; },
    async set() { throw new Error('Quota exceeded'); }
  };
  const writeFail = await savePrefPatch({ theme: 'light' }, brokenArea);
  assert.equal(writeFail.ok, false);
  assert.equal(writeFail.code, ERROR_CODES.INVALID_PREF);

  const partialLegacy = {
    store: { mv_theme: 'light', mv_device: 'BROKEN', mv_landscape: 'not-bool' },
    async get(k) {
      if (Array.isArray(k)) return { ...this.store };
      return k in this.store ? { [k]: this.store[k] } : {};
    },
    async set(obj) { Object.assign(this.store, obj); }
  };
  const migrated = await loadPrefs(partialLegacy);
  assert.equal(migrated.theme, 'light');
  assert.equal(migrated.device, 'iphone15pro');
  assert.equal(migrated.landscape, false);
  assert.equal(migrated.touchMode, true);
});

test('Break-It: URL berbahaya, obfuscation, dan non-string input ditolak ERR_INVALID_URL', () => {
  const attacks = [
    '\u0000javascript:alert(1)',
    'java\tscript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'chrome-extension://abcdef/src/pages/preview.html',
    'x'.repeat(8192),
    { toString: () => 'https://example.com' },
    12345
  ];
  for (const input of attacks) {
    const res = validatePreviewUrl(input);
    assert.equal(res.ok, false);
    assert.equal(res.code, ERROR_CODES.INVALID_URL);
    assert.equal(res.fallbackUrl, DEFAULT_URL);
  }
  assert.equal(isOverlayEligibleUrl('https://chromewebstore.google.com/detail/xyz'), false);
  assert.equal(isOverlayEligibleUrl('chrome://extensions'), false);
  assert.equal(isOverlayEligibleUrl('javascript:alert(1)'), false);
});

test('Break-It: dimensi batas 0, negatif, NaN, dan overflow tidak pernah menghasilkan NaN/Infinity', () => {
  for (const args of [
    [0, 0, 0, 0],
    [-400, -800, -100, -100],
    [1e9, 1e9, 1e9, 1e9],
    [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, 1280, 720],
    [NaN, NaN, Infinity, -Infinity]
  ]) {
    const s = calculateFitScale(...args);
    assert.equal(Number.isFinite(s), true);
    assert.ok(s >= 0.15 && s <= 1.0, `Scale out of bounds: ${s}`);
  }
  const geo = computeViewportGeometry('__proto__', 'truthy');
  assert.equal(geo.device.key, 'iphone15pro');
});

test('Break-It: idempotency toggle berulang & rollback DNR saat executeScript gagal', async () => {
  const rules = new Map();
  const session = {};
  let injected = false;
  let mounted = false;
  let failInject = false;
  const opened = [];

  const mock = {
    runtime: { getManifest: () => ({ version: '2.0.0' }), getURL: (p) => `chrome-extension://id/${p}` },
    storage: {
      local: { get: async () => ({}), set: async () => {} },
      session: {
        get: async (k) => (k in session ? { [k]: session[k] } : {}),
        set: async (o) => Object.assign(session, o)
      }
    },
    declarativeNetRequest: {
      updateSessionRules: async ({ removeRuleIds = [], addRules = [] }) => {
        for (const id of removeRuleIds) rules.delete(id);
        for (const r of addRules) rules.set(r.id, r);
      },
      getSessionRules: async () => Array.from(rules.values())
    },
    scripting: {
      executeScript: async () => {
        if (failInject) throw new Error('File access denied');
        injected = true;
      }
    },
    tabs: {
      query: async () => [],
      create: async (spec) => { opened.push(spec); return { id: 500 }; },
      sendMessage: async (_id, msg) => {
        if (msg.action === ACTIONS.TOGGLE_OVERLAY) {
          if (!injected) throw new Error('No receiver');
          mounted = !mounted;
          return { ok: true, data: { mounted } };
        }
        return { ok: true };
      }
    },
    fetchCss: async () => ':host{}'
  };

  const bg = createBackgroundController(mock);
  const tab = { id: 15, url: 'https://example.com' };

  for (let i = 0; i < 3; i++) {
    const on = await bg.toggleTabMobileView(tab);
    assert.equal(on.data.mounted, true);
    assert.equal(rules.size, 1);
    const off = await bg.toggleTabMobileView(tab);
    assert.equal(off.data.mounted, false);
    assert.equal(rules.size, 0);
  }

  injected = false;
  failInject = true;
  const denied = await bg.toggleTabMobileView({ id: 20, url: 'file:///tmp/test.html' });
  assert.equal(denied.ok, false);
  assert.equal(denied.code, ERROR_CODES.UNSUPPORTED_TAB);
  assert.equal(rules.size, 0, 'DNR rule must roll back when executeScript fails');
  assert.equal(opened.length, 1);
});

test('Break-It: dev-watcher tolak path traversal, file sensitif, dan metode ilegal tanpa bocor stacktrace', async () => {
  const watcher = createWatcherServer({ attachFsWatch: false });
  await new Promise((r) => watcher.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${watcher.server.address().port}`;
  try {
    for (const badPath of ['/.git/HEAD', '/.env', '/../../../etc/passwd', '/manifest.json']) {
      const r = await fetch(`${base}${badPath}`);
      assert.equal(r.status, 404);
      const body = await r.text();
      assert.ok(!body.includes('/home/') && !body.includes('Error:'));
    }
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const r = await fetch(`${base}/ping`, { method });
      assert.equal(r.status, 405);
    }
  } finally {
    await watcher.close();
  }
});
