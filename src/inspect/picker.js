// Isolated Direct Click-to-Copy AI Element Picker for __mv_studio_viewport__
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('../shared/constants.js') : null);
  const fmt = MV.inspectFormat || (typeof require === 'function' ? require('../shared/inspect-format.js') : null);

  const FRAME_NAME = constants ? constants.VIEWPORT_FRAME_NAME : '__mv_studio_viewport__';
  const ACTION_STATE = constants ? constants.ACTIONS.INSPECT_STATE : 'MV_INSPECT_STATE';
  const ACTION_CAPTURED = constants ? constants.ACTIONS.INSPECT_CAPTURED : 'MV_INSPECT_CAPTURED';
  const BOX_ID = 'mv-inspect-box';
  const TIP_ID = 'mv-inspect-tip';
  const SVG_CHILD_TAGS = new Set(['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'g', 'use']);
  const ATTR_ALLOW_PREFIX = ['data-', 'hx-', 'x-', 'aria-'];
  const ATTR_ALLOW_EXACT = new Set(['type', 'name', 'href', 'role', 'placeholder', 'for', 'action', 'method', 'value']);

  function isEligibleFrame(win) {
    if (!win || win === win.top) return false;
    try { return win.name === FRAME_NAME; } catch (_) { return false; }
  }

  function liftSvgChild(el) {
    if (!el || el.nodeType !== 1) return null;
    if (SVG_CHILD_TAGS.has(el.tagName.toLowerCase())) {
      const svg = el.closest && el.closest('svg');
      if (svg) return svg;
    }
    return el;
  }

  function isSensitiveEl(el) {
    if (!el || !el.getAttribute || !fmt) return false;
    return fmt.isSensitiveField(el.getAttribute('type'), el.getAttribute('name'), el.id);
  }

  function buildElementPath(el) {
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && parts.length < 5) {
      const tag = cur.tagName.toLowerCase();
      if (tag === 'html') break;
      const id = cur.id ? `#${cur.id}` : '';
      const cls = !id && cur.classList && cur.classList.length > 0 ? `.${cur.classList[0]}` : '';
      parts.unshift(`${tag}${id}${cls}`);
      if ((id && parts.length > 1) || tag === 'body') break;
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }

  function extractKeyAttrs(el) {
    const out = {};
    if (!el || !el.attributes) return out;
    const sensitiveVal = isSensitiveEl(el);
    let count = 0;
    for (const attr of Array.from(el.attributes)) {
      if (count >= 6) break;
      const n = attr.name;
      if (n === 'id' || n === 'class' || n === 'style') continue;
      if (ATTR_ALLOW_EXACT.has(n) || ATTR_ALLOW_PREFIX.some((p) => n.startsWith(p)) || n.startsWith('@') || n.startsWith(':')) {
        let val = attr.value;
        if (n === 'value' && sensitiveVal) val = '[REDACTED]';
        else if (n === 'href' && /^https?:\/\//i.test(val) && fmt) val = fmt.sanitizeInspectUrl(val);
        out[n] = val;
        count += 1;
      }
    }
    return out;
  }

  function buildOpeningHtml(el) {
    try {
      const clone = el.cloneNode(false);
      if (isSensitiveEl(el) && clone.hasAttribute && clone.hasAttribute('value')) {
        clone.setAttribute('value', '[REDACTED]');
      }
      if (clone.hasAttribute && clone.hasAttribute('href') && /^https?:\/\//i.test(clone.getAttribute('href') || '') && fmt) {
        clone.setAttribute('href', fmt.sanitizeInspectUrl(clone.getAttribute('href')));
      }
      return (clone.outerHTML || '').replace(/></g, '>...<');
    } catch (_) {
      return `<${String(el.tagName || 'el').toLowerCase()}>`;
    }
  }

  async function tryCopyInFrame(win, doc, text) {
    try {
      const host = doc.body || doc.documentElement;
      if (host) {
        const ta = doc.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;';
        host.appendChild(ta);
        ta.focus({ preventScroll: true });
        ta.select();
        const ok = doc.execCommand && doc.execCommand('copy');
        ta.remove();
        if (ok) return true;
      }
    } catch (_) {}
    try {
      if (win.navigator && win.navigator.clipboard && typeof win.navigator.clipboard.writeText === 'function') {
        await win.navigator.clipboard.writeText(text);
        return true;
      }
    } catch (_) {}
    return false;
  }

  function installPicker(win, doc) {
    if (!isEligibleFrame(win) || win.__mv_picker_wired) return null;
    win.__mv_picker_wired = true;

    let enabled = false;
    let meta = { deviceName: 'Mobile', screenW: 0, screenH: 0 };
    let currentEl = null;
    let childStack = [];
    let boxEl = null;
    let tipEl = null;

    function ensureOverlay() {
      const mount = doc.documentElement || doc.body;
      if (!mount) return;
      if (!boxEl || !boxEl.isConnected) {
        boxEl = doc.createElement('div');
        boxEl.id = BOX_ID;
        boxEl.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;box-sizing:border-box;background:rgba(56,189,248,0.16);border:2px solid #38BDF8;border-radius:4px;display:none;';
        mount.appendChild(boxEl);
      }
      if (!tipEl || !tipEl.isConnected) {
        tipEl = doc.createElement('div');
        tipEl.id = TIP_ID;
        tipEl.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#181B24;color:#F5F5F7;font:600 12px/1.3 ui-monospace,Menlo,monospace;padding:4px 8px;border-radius:6px;white-space:nowrap;max-width:calc(100vw - 12px);overflow:hidden;text-overflow:ellipsis;display:none;';
        mount.appendChild(tipEl);
      }
    }

    function teardownOverlay() {
      if (boxEl) { boxEl.remove(); boxEl = null; }
      if (tipEl) { tipEl.remove(); tipEl = null; }
      currentEl = null;
      childStack = [];
    }

    function renderHighlight(el) {
      if (!enabled || !el || !el.isConnected) {
        if (boxEl) boxEl.style.display = 'none';
        if (tipEl) tipEl.style.display = 'none';
        return;
      }
      ensureOverlay();
      if (!boxEl || !tipEl) return;
      const r = el.getBoundingClientRect();
      boxEl.style.display = 'block';
      boxEl.style.left = `${Math.round(r.left)}px`;
      boxEl.style.top = `${Math.round(r.top)}px`;
      boxEl.style.width = `${Math.max(2, Math.round(r.width))}px`;
      boxEl.style.height = `${Math.max(2, Math.round(r.height))}px`;

      const label = fmt.buildTargetLabel({ tag: el.tagName, id: el.id, classes: el.classList ? Array.from(el.classList) : [] });
      tipEl.textContent = `${label} \u00b7 ${Math.round(r.width)}\u00d7${Math.round(r.height)}`;
      tipEl.style.display = 'block';

      const tipH = tipEl.offsetHeight || 26;
      const tipW = Math.min(win.innerWidth - 12, tipEl.offsetWidth || 180);
      const topPos = r.top > tipH + 8 ? r.top - tipH - 4 : Math.min(win.innerHeight - tipH - 6, r.bottom + 4);
      const leftPos = Math.max(6, Math.min(win.innerWidth - tipW - 6, r.left));
      tipEl.style.top = `${Math.max(4, Math.round(topPos))}px`;
      tipEl.style.left = `${Math.round(leftPos)}px`;
    }

    function setEnabled(next, nextMeta) {
      enabled = Boolean(next);
      if (nextMeta) meta = { ...meta, ...nextMeta };
      if (!enabled) teardownOverlay();
      else ensureOverlay();
    }

    async function captureElement(el, keepOpen) {
      const r = el.getBoundingClientRect();
      const cs = win.getComputedStyle(el);
      const info = {
        url: win.location.href,
        deviceName: meta.deviceName || 'Mobile',
        viewportW: meta.screenW || win.innerWidth,
        viewportH: meta.screenH || win.innerHeight,
        tag: el.tagName.toLowerCase(),
        id: el.id || '',
        role: el.getAttribute ? (el.getAttribute('role') || '') : '',
        classes: el.classList ? Array.from(el.classList) : [],
        path: buildElementPath(el),
        attrs: extractKeyAttrs(el),
        text: isSensitiveEl(el) ? '' : (el.innerText || el.textContent || '').slice(0, 120),
        rect: { left: r.left, top: r.top, right: r.right, width: r.width, height: r.height },
        scrollWidth: el.scrollWidth || 0,
        clientWidth: el.clientWidth || 0,
        styles: {
          padding: cs.padding, margin: cs.margin, borderRadius: cs.borderRadius,
          display: cs.display, gap: cs.gap, fontSize: cs.fontSize, fontWeight: cs.fontWeight,
          color: fmt.rgbToHex(cs.color), backgroundColor: fmt.rgbToHex(cs.backgroundColor)
        },
        html: buildOpeningHtml(el)
      };
      const text = fmt.formatInspectPayload(info);
      const label = `${fmt.buildTargetLabel(info)} \u00b7 ${Math.round(r.width)}\u00d7${Math.round(r.height)}`;
      const copied = await tryCopyInFrame(win, doc, text);
      if (!keepOpen) setEnabled(false);
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
        chrome.runtime.sendMessage({ action: ACTION_CAPTURED, text, label, copied, keepOpen: Boolean(keepOpen) }).catch(() => {});
      }
      return { text, label, copied };
    }

    win.addEventListener('mousemove', (e) => {
      if (!enabled) return;
      const raw = doc.elementFromPoint(e.clientX, e.clientY);
      if (!raw || raw.id === BOX_ID || raw.id === TIP_ID) return;
      const target = liftSvgChild(raw);
      if (target && target !== currentEl) {
        currentEl = target;
        childStack = [];
        renderHighlight(currentEl);
      }
    }, { capture: true, passive: true });
    const blockEvent = (e) => {
      if (!enabled) return;
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
    };
    for (const evName of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
      win.addEventListener(evName, blockEvent, { capture: true });
    }
    win.addEventListener('click', (e) => {
      if (!enabled) return;
      blockEvent(e);
      const target = (currentEl && currentEl.isConnected ? currentEl : null) || liftSvgChild(doc.elementFromPoint(e.clientX, e.clientY));
      if (target) captureElement(target, e.shiftKey);
    }, { capture: true });
    win.addEventListener('keydown', (e) => {
      if (!enabled) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setEnabled(false);
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({ action: ACTION_CAPTURED, cancelled: true }).catch(() => {});
        }
        return;
      }
      if (e.key === 'ArrowUp' && currentEl && currentEl.isConnected && currentEl.parentElement && currentEl.parentElement.tagName.toLowerCase() !== 'html') {
        e.preventDefault();
        e.stopPropagation();
        childStack.push(currentEl);
        currentEl = currentEl.parentElement;
        renderHighlight(currentEl);
        return;
      }
      if (e.key === 'ArrowDown' && childStack.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        currentEl = childStack.pop();
        renderHighlight(currentEl);
      }
    }, { capture: true });
    win.addEventListener('scroll', () => { if (enabled && currentEl) renderHighlight(currentEl); }, { capture: true, passive: true });
    if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
        if (!msg || msg.action !== ACTION_STATE) return false;
        setEnabled(msg.enabled, { deviceName: msg.deviceName, screenW: msg.screenW, screenH: msg.screenH });
        sendResponse({ ok: true, data: { enabled } });
        return true;
      });
    }

    return Object.freeze({ setEnabled, isEnabled: () => enabled, captureElement });
  }

  if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    MV.inspectPicker = installPicker(window, document);
  }

  const api = Object.freeze({ isEligibleFrame, liftSvgChild, extractKeyAttrs, buildOpeningHtml, installPicker });
  MV.inspectMod = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
