'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { ACTIONS } = require('../src/shared/constants.js');
const {
  sanitizeInspectUrl,
  buildTargetLabel,
  detectMobileFlags,
  formatInspectPayload
} = require('../src/shared/inspect-format.js');
const { evaluateShortcutEvent } = require('../src/studio/controller.js');

test('Inspect constants: ACTIONS memuat INSPECT_STATE dan INSPECT_CAPTURED', () => {
  assert.equal(ACTIONS.INSPECT_STATE, 'MV_INSPECT_STATE');
  assert.equal(ACTIONS.INSPECT_CAPTURED, 'MV_INSPECT_CAPTURED');
});

test('sanitizeInspectUrl: ekstrak pathname/hash dan masking parameter sensitif', () => {
  assert.equal(
    sanitizeInspectUrl('https://app.example.com/checkout?step=2&token=secret123&api_key=abc#pay'),
    '/checkout?step=2&token=%5BREDACTED%5D&api_key=%5BREDACTED%5D#pay'
  );
  assert.equal(sanitizeInspectUrl('http://localhost:8000/dashboard'), '/dashboard');
  assert.equal(sanitizeInspectUrl('not-a-url'), '/');
});

test('buildTargetLabel: gabungkan tag, id, dan maks 4 class bersih', () => {
  assert.equal(
    buildTargetLabel({ tag: 'BUTTON', id: 'btn-pay', classes: ['btn', 'btn-primary', 'w-full', 'mt-4', 'extra-5'] }),
    'button#btn-pay.btn.btn-primary.w-full.mt-4'
  );
  assert.equal(buildTargetLabel({ tag: 'div', id: '', classes: [] }), 'div');
});

test('detectMobileFlags: deteksi overflow-x dan touch-target <44px secara akurat', () => {
  const flags = detectMobileFlags({
    tag: 'button',
    role: '',
    rect: { left: 16, right: 417, width: 401, height: 38 },
    viewportW: 393,
    scrollWidth: 401,
    clientWidth: 380
  });
  assert.ok(flags.some((f) => f.includes('overflow-x')));
  assert.ok(flags.some((f) => f.includes('touch-target <44px')));

  const cleanDiv = detectMobileFlags({
    tag: 'div',
    role: '',
    rect: { left: 16, right: 377, width: 361, height: 24 },
    viewportW: 393,
    scrollWidth: 361,
    clientWidth: 361
  });
  assert.deepEqual(cleanDiv, []);
});

test('formatInspectPayload: susun snippet CLI padat dan sembunyikan baris kosong', () => {
  const out = formatInspectPayload({
    url: 'https://shop.example.com/checkout#step-2',
    deviceName: 'iPhone 15 Pro',
    viewportW: 393,
    viewportH: 852,
    tag: 'button',
    id: 'btn-pay',
    classes: ['btn-primary', 'w-full'],
    path: 'main > section.summary > button#btn-pay',
    attrs: { type: 'submit', 'hx-post': '/api/pay', 'x-on:click': 'submit()' },
    text: '  Bayar   Sekarang  ',
    rect: { left: 16, top: 780, right: 377, width: 361, height: 38 },
    scrollWidth: 361,
    clientWidth: 361,
    styles: {
      padding: '8px 16px',
      margin: '0px',
      borderRadius: '12px',
      display: 'flex',
      gap: '8px',
      fontSize: '14px',
      fontWeight: '600',
      color: '#ffffff',
      backgroundColor: '#252a38'
    },
    html: '<button id="btn-pay" class="btn-primary w-full" type="submit">Bayar Sekarang</button>'
  });

  assert.ok(out.startsWith('[Mobile View Inspect]\n'));
  assert.ok(out.includes('URL    : /checkout#step-2 (iPhone 15 Pro · 393×852)'));
  assert.ok(out.includes('Target : button#btn-pay.btn-primary.w-full'));
  assert.ok(out.includes('Attrs  : type="submit", hx-post="/api/pay", x-on:click="submit()"'));
  assert.ok(out.includes('Text   : "Bayar Sekarang"'));
  assert.ok(out.includes('Flags  : touch-target <44px (361×38)'));

  const minimal = formatInspectPayload({
    url: 'http://localhost:8000/',
    deviceName: 'Galaxy S24',
    viewportW: 360,
    viewportH: 780,
    tag: 'div',
    id: '',
    classes: [],
    path: 'body > div',
    attrs: {},
    text: '',
    rect: { left: 0, top: 0, right: 360, width: 360, height: 120 },
    scrollWidth: 360,
    clientWidth: 360,
    styles: {},
    html: '<div></div>'
  });
  assert.ok(!minimal.includes('Attrs  :'));
  assert.ok(!minimal.includes('Text   :'));
  assert.ok(!minimal.includes('Flags  :'));
});

test('Shortcut Inspect (I) dan urutan Esc (modal -> inspect -> studio)', () => {
  const body = { tagName: 'BODY', isContentEditable: false };
  assert.equal(evaluateShortcutEvent({ key: 'i', target: body }, false, false), 'inspect');
  assert.equal(evaluateShortcutEvent({ key: 'I', target: body }, false, false), 'inspect');
  assert.equal(evaluateShortcutEvent({ key: 'Escape', target: body }, true, true), 'close_modal');
  assert.equal(evaluateShortcutEvent({ key: 'Escape', target: body }, false, true), 'close_inspect');
  assert.equal(evaluateShortcutEvent({ key: 'Escape', target: body }, false, false), 'close_studio');
});
