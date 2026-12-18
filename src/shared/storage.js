// Unified chrome.storage.local preference validator, atomic queue & v1->v2 migrator
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('./constants.js') : null);
  const devicesMod = MV.devices || (typeof require === 'function' ? require('./devices.js') : null);

  const VALID_THEMES = new Set(['dark', 'light']);
  const VALID_SCALES = new Set(['fit', '1.0']);
  const VALID_DEVICES = new Set(devicesMod ? devicesMod.DEVICE_ORDER : ['iphone15pro', 'galaxys24', 'iphonese', 'ipadmini']);
  const ALLOWED_PATCH_KEYS = new Set(['theme', 'device', 'scaleMode', 'landscape', 'touchMode']);
  const writeQueues = new WeakMap();
  let fallbackQueue = Promise.resolve();

  const DEFAULT_PREFS = Object.freeze({
    schemaVersion: 2,
    theme: 'dark',
    device: 'iphone15pro',
    scaleMode: 'fit',
    landscape: false,
    touchMode: true
  });

  function errPref(message) {
    return {
      ok: false,
      code: constants ? constants.ERROR_CODES.INVALID_PREF : 'ERR_INVALID_PREF',
      message
    };
  }

  /**
   * Strict validation for incoming user/API writes. Rejects unknown keys or invalid types/enums.
   * @param {unknown} patch
   */
  function validatePrefPatch(patch) {
    if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
      return errPref('Preference patch must be a plain object');
    }
    const keys = Object.keys(patch);
    if (keys.length === 0) {
      return errPref('Preference patch must not be empty');
    }
    const clean = {};
    for (const key of keys) {
      if (!ALLOWED_PATCH_KEYS.has(key)) {
        return errPref(`Unknown preference key: ${key}`);
      }
      const val = patch[key];
      if (key === 'theme' && !VALID_THEMES.has(val)) return errPref('Invalid theme value');
      if (key === 'device' && !VALID_DEVICES.has(val)) return errPref('Invalid device key');
      if (key === 'scaleMode' && !VALID_SCALES.has(val)) return errPref('Invalid scaleMode value');
      if ((key === 'landscape' || key === 'touchMode') && typeof val !== 'boolean') {
        return errPref(`${key} must be boolean`);
      }
      clean[key] = val;
    }
    return { ok: true, data: clean };
  }

  /**
   * Resilient sanitizer for persisted data: corrupt fields fallback safely per field.
   * @param {unknown} raw
   */
  function sanitizeStoredPrefs(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    return {
      schemaVersion: 2,
      theme: VALID_THEMES.has(src.theme) ? src.theme : DEFAULT_PREFS.theme,
      device: VALID_DEVICES.has(src.device) ? src.device : DEFAULT_PREFS.device,
      scaleMode: VALID_SCALES.has(src.scaleMode) ? src.scaleMode : DEFAULT_PREFS.scaleMode,
      landscape: typeof src.landscape === 'boolean' ? src.landscape : DEFAULT_PREFS.landscape,
      touchMode: typeof src.touchMode === 'boolean' ? src.touchMode : DEFAULT_PREFS.touchMode
    };
  }

  function parseLegacyBool(val, fallback) {
    if (typeof val === 'boolean') return val;
    if (val === 'true') return true;
    if (val === 'false') return false;
    return fallback;
  }

  /**
   * Migrate v1.x mv_* keys into schemaVersion 2 shape.
   * @param {Record<string, unknown>} legacy
   */
  function migrateLegacyPrefs(legacy) {
    const src = legacy && typeof legacy === 'object' ? legacy : {};
    return sanitizeStoredPrefs({
      theme: src.mv_theme,
      device: src.mv_device,
      scaleMode: src.mv_scale_mode,
      landscape: parseLegacyBool(src.mv_landscape, DEFAULT_PREFS.landscape),
      touchMode: parseLegacyBool(src.mv_touch_mode, DEFAULT_PREFS.touchMode)
    });
  }

  function resolveStorageArea(areaOverride) {
    if (areaOverride) return areaOverride;
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return chrome.storage.local;
    }
    return null;
  }

  async function loadPrefs(areaOverride) {
    const area = resolveStorageArea(areaOverride);
    if (!area) return { ...DEFAULT_PREFS };
    const prefsKey = constants ? constants.PREFS_KEY : 'mv_prefs_v2';
    const legacyKeys = constants ? constants.LEGACY_KEYS : ['mv_theme', 'mv_device', 'mv_scale_mode', 'mv_landscape', 'mv_touch_mode'];

    try {
      const existing = await area.get(prefsKey);
      if (existing && existing[prefsKey]) {
        return sanitizeStoredPrefs(existing[prefsKey]);
      }
      const legacy = await area.get(Array.from(legacyKeys));
      const hasLegacy = legacy && legacyKeys.some((k) => legacy[k] !== undefined);
      const migrated = hasLegacy ? migrateLegacyPrefs(legacy) : { ...DEFAULT_PREFS };
      await area.set({ [prefsKey]: migrated });
      return migrated;
    } catch (err) {
      console.warn('[Mobile View] loadPrefs fallback to defaults:', err && err.message ? err.message : err);
      return { ...DEFAULT_PREFS };
    }
  }

  function enqueueWrite(area, task) {
    const prev = area ? (writeQueues.get(area) || Promise.resolve()) : fallbackQueue;
    const run = prev.catch(() => {}).then(task);
    const tail = run.catch(() => {});
    if (area) {
      writeQueues.set(area, tail);
    } else {
      fallbackQueue = tail;
    }
    return run;
  }

  function savePrefPatch(patch, areaOverride) {
    const check = validatePrefPatch(patch);
    if (!check.ok) return Promise.resolve(check);

    const area = resolveStorageArea(areaOverride);
    const prefsKey = constants ? constants.PREFS_KEY : 'mv_prefs_v2';
    return enqueueWrite(area, async () => {
      const current = await loadPrefs(area);
      const next = { ...current, ...check.data, schemaVersion: 2 };
      if (area) {
        try {
          await area.set({ [prefsKey]: next });
        } catch (err) {
          return errPref(err && err.message ? err.message : 'Storage write failed');
        }
      }
      return { ok: true, data: next };
    });
  }

  const api = Object.freeze({
    DEFAULT_PREFS,
    validatePrefPatch,
    sanitizeStoredPrefs,
    migrateLegacyPrefs,
    loadPrefs,
    savePrefPatch
  });

  MV.storage = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
