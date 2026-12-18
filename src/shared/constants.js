// Shared constants for Mobile View v2.0 (IIFE + UMD for SW, scripting, preview, node --test)
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});

  const ACTIONS = Object.freeze({
    TOGGLE_OVERLAY: 'MV_TOGGLE_OVERLAY',
    REGISTER_STANDALONE: 'MV_REGISTER_STANDALONE',
    OVERLAY_CLOSED: 'MV_OVERLAY_CLOSED',
    SYNC_SUBFRAME: 'MV_SYNC_SUBFRAME',
    TOUCH_STATE: 'MV_TOUCH_STATE',
    INSPECT_STATE: 'MV_INSPECT_STATE',
    INSPECT_CAPTURED: 'MV_INSPECT_CAPTURED'
  });

  const ERROR_CODES = Object.freeze({
    INVALID_PREF: 'ERR_INVALID_PREF',
    INVALID_URL: 'ERR_INVALID_URL',
    DNR_SYNC_FAILED: 'ERR_DNR_SYNC_FAILED',
    UNKNOWN_ACTION: 'ERR_UNKNOWN_ACTION',
    UNSUPPORTED_TAB: 'ERR_UNSUPPORTED_TAB'
  });

  const PREFS_KEY = 'mv_prefs_v2';
  const SESSION_TABS_KEY = 'mv_active_tabs';
  const LEGACY_KEYS = Object.freeze([
    'mv_theme',
    'mv_device',
    'mv_scale_mode',
    'mv_landscape',
    'mv_touch_mode'
  ]);

  const VIEWPORT_FRAME_NAME = '__mv_studio_viewport__';
  const TOUCH_TOGGLE_EVENT = '__mv_touch_toggle__';
  const DEFAULT_URL = 'https://google.com';
  const DNR_RULE_ID_BASE = 10000;
  const DNR_STRIP_HEADERS = Object.freeze([
    'x-frame-options',
    'frame-options',
    'content-security-policy'
  ]);
  const CONTEXT_MENU_ID = 'mobile-view-context';
  const WATCHER_URL = 'http://127.0.0.1:8897/wait-reload';

  const api = Object.freeze({
    ACTIONS,
    ERROR_CODES,
    PREFS_KEY,
    SESSION_TABS_KEY,
    LEGACY_KEYS,
    VIEWPORT_FRAME_NAME,
    TOUCH_TOGGLE_EVENT,
    DEFAULT_URL,
    DNR_RULE_ID_BASE,
    DNR_STRIP_HEADERS,
    CONTEXT_MENU_ID,
    WATCHER_URL
  });

  MV.constants = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
