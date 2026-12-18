'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { ERROR_CODES, PREFS_KEY, DEFAULT_URL } = require('../src/shared/constants.js');
const {
  DEFAULT_PREFS,
  validatePrefPatch,
  sanitizeStoredPrefs,
  migrateLegacyPrefs,
  loadPrefs,
  savePrefPatch
} = require('../src/shared/storage.js');
const { validatePreviewUrl } = require('../src/shared/url-guard.js');

function createMockStorage(initial = {}) {
  const store = { ...initial };
  return {
    store,
    async get(keys) {
      if (Array.isArray(keys)) {
        const out = {};
        for (const k of keys) {
          if (Object.prototype.hasOwnProperty.call(store, k)) out[k] = store[k];
        }
        return out;
      }
      if (typeof keys === 'string') {
        return Object.prototype.hasOwnProperty.call(store, keys) ? { [keys]: store[keys] } : {};
      }
      return { ...store };
    },
    async set(obj) {
      Object.assign(store, obj);
    }
  };
}

test('AC-03: validatePrefPatch ketat menolak key asing dan tipe/enum salah', () => {
  const ok = validatePrefPatch({ theme: 'light', landscape: true, touchMode: false });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.data, { theme: 'light', landscape: true, touchMode: false });

  assert.equal(validatePrefPatch({ scaleMode: '1.0' }).code, ERROR_CODES.INVALID_PREF);
  const foreign = validatePrefPatch({ theme: 'dark', isAdmin: true });
  assert.equal(foreign.ok, false);
  assert.equal(foreign.code, ERROR_CODES.INVALID_PREF);

  const badEnum = validatePrefPatch({ device: 'nokia3310' });
  assert.equal(badEnum.ok, false);
  assert.equal(badEnum.code, ERROR_CODES.INVALID_PREF);

  const badType = validatePrefPatch({ landscape: 'true' });
  assert.equal(badType.ok, false);
  assert.equal(badType.code, ERROR_CODES.INVALID_PREF);

  const nonObject = validatePrefPatch(null);
  assert.equal(nonObject.ok, false);
  assert.equal(nonObject.code, ERROR_CODES.INVALID_PREF);
});

test('AC-03: sanitizeStoredPrefs dan migrateLegacyPrefs resilien terhadap nilai korup', () => {
  const migrated = migrateLegacyPrefs({
    mv_theme: 'light',
    mv_device: 'galaxys24',
    mv_scale_mode: '1.0',
    mv_landscape: 'true',
    mv_touch_mode: 'false'
  });
  assert.deepEqual(migrated, {
    schemaVersion: 2,
    theme: 'light',
    device: 'galaxys24',
    landscape: true,
    touchMode: false
  });

  const corrupt = sanitizeStoredPrefs({
    schemaVersion: 99,
    theme: 'neon',
    device: 123,
    scaleMode: '2.5',
    landscape: 'yes',
    touchMode: null,
    isAdmin: true
  });
  assert.deepEqual(corrupt, DEFAULT_PREFS);
});

test('AC-03: loadPrefs migrasi otomatis v1->v2 dan biarkan key lama read-only', async () => {
  const area = createMockStorage({
    mv_theme: 'light',
    mv_device: 'iphonese',
    mv_scale_mode: '1.0',
    mv_landscape: 'true',
    mv_touch_mode: 'false'
  });

  const prefs = await loadPrefs(area);
  assert.equal(prefs.schemaVersion, 2);
  assert.equal(prefs.theme, 'light');
  assert.equal(prefs.device, 'iphonese');
  assert.equal(prefs.landscape, true);
  assert.equal(prefs.touchMode, false);
  assert.deepEqual(area.store[PREFS_KEY], prefs);
  assert.equal(area.store.mv_theme, 'light');

  const rejected = await savePrefPatch({ isAdmin: true }, area);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.code, ERROR_CODES.INVALID_PREF);
  assert.equal(area.store[PREFS_KEY].isAdmin, undefined);
});

test('AC-04: url-guard hanya izinkan http/https/file dan tolak skema berbahaya', () => {
  assert.deepEqual(validatePreviewUrl(''), { ok: true, url: DEFAULT_URL, defaulted: true });
  assert.deepEqual(validatePreviewUrl(null), { ok: true, url: DEFAULT_URL, defaulted: true });
  assert.deepEqual(validatePreviewUrl('about:blank'), { ok: true, url: DEFAULT_URL, defaulted: true });

  const okHttps = validatePreviewUrl('  https://example.com/app?x=1  ');
  assert.equal(okHttps.ok, true);
  assert.equal(okHttps.url, 'https://example.com/app?x=1');

  const okFile = validatePreviewUrl('file:///tmp/index.html');
  assert.equal(okFile.ok, true);

  for (const bad of [
    'javascript:alert(1)',
    '  JAVASCRIPT:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'chrome://settings',
    'edge://flags',
    'blob:https://example.com/123',
    'example.com',
    'http://[invalid'
  ]) {
    const res = validatePreviewUrl(bad);
    assert.equal(res.ok, false, `Expected reject for ${bad}`);
    assert.equal(res.code, ERROR_CODES.INVALID_URL);
    assert.equal(res.fallbackUrl, DEFAULT_URL);
  }
});

test('Regression Bug-07: concurrent savePrefPatch tidak kehilangan update (serialized write queue)', async () => {
  const store = {};
  const slowArea = {
    async get(k) {
      await new Promise((r) => setTimeout(r, 10));
      if (Array.isArray(k)) return {};
      return k in store ? { [k]: store[k] } : {};
    },
    async set(obj) {
      await new Promise((r) => setTimeout(r, 10));
      Object.assign(store, obj);
    }
  };
  await Promise.all([
    savePrefPatch({ landscape: true }, slowArea),
    savePrefPatch({ theme: 'light' }, slowArea),
    savePrefPatch({ touchMode: false }, slowArea)
  ]);
  const finalPrefs = await loadPrefs(slowArea);
  assert.equal(finalPrefs.landscape, true);
  assert.equal(finalPrefs.theme, 'light');
  assert.equal(finalPrefs.touchMode, false);
});
