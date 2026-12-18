// Pure AI CLI inspect snippet formatter & mobile layout flag detector
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});

  const SENSITIVE_PARAM_RE = /(token|key|secret|pass|auth|code|session|jwt)/i;
  const SENSITIVE_FIELD_RE = /(pass|token|secret|key|auth|csrf|session|jwt|otp|pin)/i;
  const INTERACTIVE_TAGS = new Set(['button', 'a', 'input', 'select', 'textarea', 'summary']);
  const INTERACTIVE_ROLES = new Set(['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem']);

  function sanitizeInspectUrl(rawUrl) {
    if (typeof rawUrl !== 'string' || rawUrl.trim() === '') return '/';
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch (_) {
      return '/';
    }
    const cleanParams = new URLSearchParams();
    for (const [k, v] of parsed.searchParams.entries()) {
      cleanParams.append(k, SENSITIVE_PARAM_RE.test(k) ? '[REDACTED]' : v);
    }
    const q = cleanParams.toString();
    return `${parsed.pathname || '/'}${q ? `?${q}` : ''}${parsed.hash || ''}`;
  }

  function buildTargetLabel(info) {
    const tag = String((info && info.tag) || 'el').toLowerCase();
    const id = info && typeof info.id === 'string' && info.id.trim() ? `#${info.id.trim()}` : '';
    const classes = Array.isArray(info && info.classes)
      ? info.classes.filter((c) => typeof c === 'string' && c.trim() !== '').slice(0, 4).map((c) => `.${c.trim()}`).join('')
      : '';
    return `${tag}${id}${classes}`;
  }

  function detectMobileFlags(info) {
    const flags = [];
    const rect = (info && info.rect) || {};
    const vw = Number(info && info.viewportW) || 0;
    const width = Math.round(Number(rect.width) || 0);
    const height = Math.round(Number(rect.height) || 0);
    const rightOver = vw > 0 && Number.isFinite(rect.right) ? Math.round(rect.right - vw) : 0;
    const leftOver = Number.isFinite(rect.left) && rect.left < -1 ? Math.round(Math.abs(rect.left)) : 0;
    const scrollOver = Number(info && info.scrollWidth) - Number(info && info.clientWidth);
    const maxOver = Math.max(rightOver, leftOver, Number.isFinite(scrollOver) ? Math.round(scrollOver) : 0);

    if (maxOver > 1) {
      flags.push(`overflow-x: +${maxOver}px`);
    }

    const tag = String((info && info.tag) || '').toLowerCase();
    const role = String((info && info.role) || '').toLowerCase();
    const isInteractive = INTERACTIVE_TAGS.has(tag) || INTERACTIVE_ROLES.has(role);
    if (isInteractive && width > 0 && height > 0 && (width < 44 || height < 44)) {
      flags.push(`touch-target <44px (${width}\u00d7${height})`);
    }
    return flags;
  }

  function compactText(raw, maxLen = 80) {
    if (typeof raw !== 'string') return '';
    const norm = raw.replace(/\s+/g, ' ').trim();
    if (!norm) return '';
    return norm.length > maxLen ? `${norm.slice(0, maxLen - 3)}...` : norm;
  }

  function formatAttrs(attrs) {
    if (!attrs || typeof attrs !== 'object') return '';
    const pairs = [];
    for (const [k, v] of Object.entries(attrs)) {
      if (!k || v === undefined || v === null) continue;
      const val = String(v).replace(/\s+/g, ' ').trim();
      pairs.push(val === '' ? k : `${k}="${val.slice(0, 60)}"`);
    }
    return pairs.join(', ');
  }

  function formatBoxLine(rect, styles) {
    const w = Math.round(Number(rect.width) || 0);
    const h = Math.round(Number(rect.height) || 0);
    const x = Math.round(Number(rect.left) || 0);
    const y = Math.round(Number(rect.top) || 0);
    const parts = [`${w}\u00d7${h} px @ (${x}, ${y})`];
    const st = styles || {};
    if (st.padding && st.padding !== '0px') parts.push(`pad: ${st.padding}`);
    if (st.margin && st.margin !== '0px') parts.push(`margin: ${st.margin}`);
    if (st.borderRadius && st.borderRadius !== '0px') parts.push(`radius: ${st.borderRadius}`);
    if (st.display) {
      const gap = st.gap && st.gap !== 'normal' && st.gap !== '0px' ? ` gap: ${st.gap}` : '';
      parts.push(`${st.display}${gap}`);
    }
    return parts.join(' | ');
  }

  function formatTypeLine(styles) {
    const st = styles || {};
    const parts = [];
    if (st.fontSize) parts.push(`${st.fontSize}/${st.fontWeight || '400'}`);
    if (st.color) parts.push(`color: ${st.color}`);
    if (st.backgroundColor && st.backgroundColor !== 'rgba(0, 0, 0, 0)' && st.backgroundColor !== 'transparent') {
      parts.push(`bg: ${st.backgroundColor}`);
    }
    return parts.join(' | ');
  }

  function formatInspectPayload(info) {
    const src = info && typeof info === 'object' ? info : {};
    const safeUrl = sanitizeInspectUrl(src.url);
    const dev = src.deviceName || 'Mobile';
    const vw = Math.round(Number(src.viewportW) || 0);
    const vh = Math.round(Number(src.viewportH) || 0);
    const target = buildTargetLabel(src);
    const attrsStr = formatAttrs(src.attrs);
    const textStr = compactText(src.text, 80);
    const boxStr = formatBoxLine(src.rect || {}, src.styles);
    const typeStr = formatTypeLine(src.styles);
    const htmlStr = compactText(src.html, 180);
    const flags = detectMobileFlags(src);

    const lines = [
      '[Mobile View Inspect]',
      `URL    : ${safeUrl} (${dev} \u00b7 ${vw}\u00d7${vh})`,
      `Target : ${target}`
    ];
    if (src.path) lines.push(`Path   : ${src.path}`);
    if (attrsStr) lines.push(`Attrs  : ${attrsStr}`);
    if (textStr) lines.push(`Text   : "${textStr}"`);
    lines.push(`Box    : ${boxStr}`);
    if (typeStr) lines.push(`Type   : ${typeStr}`);
    if (htmlStr) lines.push(`HTML   : ${htmlStr}`);
    if (flags.length > 0) lines.push(`Flags  : ${flags.join(' | ')}`);
    return lines.join('\n');
  }

  function isSensitiveField(type, name, id) {
    if (String(type || '').toLowerCase() === 'password') return true;
    return SENSITIVE_FIELD_RE.test(String(name || '')) || SENSITIVE_FIELD_RE.test(String(id || ''));
  }

  function rgbToHex(rgb) {
    const m = /^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(rgb || '');
    if (!m) return rgb || '';
    if (m[4] !== undefined) {
      const alpha = Number(m[4]);
      if (alpha === 0) return 'transparent';
      if (alpha < 1) return rgb;
    }
    return '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  }

  const api = Object.freeze({
    sanitizeInspectUrl,
    buildTargetLabel,
    detectMobileFlags,
    formatInspectPayload,
    isSensitiveField,
    rgbToHex
  });

  MV.inspectFormat = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
