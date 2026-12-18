// Strict URL validator for standalone preview & overlay tab eligibility
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('./constants.js') : null);

  const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'file:']);
  const RESTRICTED_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com']);
  const FALLBACK_URL = constants ? constants.DEFAULT_URL : 'https://google.com';
  const ERR_CODE = constants ? constants.ERROR_CODES.INVALID_URL : 'ERR_INVALID_URL';

  /**
   * Validate standalone ?url= query parameter.
   * Empty/missing/about:blank defaults cleanly; non-empty requires explicit http/https/file scheme.
   * @param {unknown} rawUrl
   */
  function validatePreviewUrl(rawUrl) {
    if (rawUrl === null || rawUrl === undefined) {
      return { ok: true, url: FALLBACK_URL, defaulted: true };
    }
    if (typeof rawUrl !== 'string') {
      return { ok: false, code: ERR_CODE, fallbackUrl: FALLBACK_URL, message: 'URL must be a string' };
    }
    const trimmed = rawUrl.trim();
    if (trimmed === '' || trimmed.toLowerCase() === 'about:blank') {
      return { ok: true, url: FALLBACK_URL, defaulted: true };
    }
    let parsed;
    try {
      parsed = new URL(trimmed);
    } catch (_) {
      return { ok: false, code: ERR_CODE, fallbackUrl: FALLBACK_URL, message: 'Malformed URL' };
    }
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return {
        ok: false,
        code: ERR_CODE,
        fallbackUrl: FALLBACK_URL,
        message: `Blocked URL protocol: ${parsed.protocol}`
      };
    }
    return { ok: true, url: parsed.href, defaulted: false };
  }

  /**
   * Check whether a browser tab URL is eligible for on-demand overlay injection.
   * @param {unknown} tabUrl
   */
  function isOverlayEligibleUrl(tabUrl) {
    if (typeof tabUrl !== 'string' || tabUrl.trim() === '') return false;
    let parsed;
    try {
      parsed = new URL(tabUrl);
    } catch (_) {
      return false;
    }
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return false;
    if (RESTRICTED_HOSTS.has(parsed.hostname)) return false;
    return true;
  }

  const api = Object.freeze({
    ALLOWED_PROTOCOLS,
    validatePreviewUrl,
    isOverlayEligibleUrl
  });

  MV.urlGuard = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
