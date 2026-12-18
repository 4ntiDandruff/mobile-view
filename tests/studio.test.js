'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { ICONS } = require('../src/studio/icons.js');
const { evaluateShortcutEvent } = require('../src/studio/controller.js');

test('AC-10 & R4: seluruh ikon studio adalah inline SVG solid 24x24 tanpa wireframe stroke', () => {
  const expectedNames = ['phone', 'rotate', 'touch', 'inspect', 'reload', 'sun', 'moon', 'settings', 'close', 'github', 'globe'];
  for (const name of expectedNames) {
    const svg = ICONS[name];
    assert.equal(typeof svg, 'string', `Missing icon ${name}`);
    assert.ok(svg.includes('viewBox="0 0 24 24"'), `${name} must use 24x24 viewBox`);
    assert.ok(svg.includes('fill="currentColor"'), `${name} must use fill="currentColor"`);
    assert.ok(!svg.includes('stroke="currentColor"'), `${name} must not use wireframe stroke`);
  }
});

test('AC-08: shortcut R/S/T/, diabaikan saat fokus di INPUT/TEXTAREA/contentEditable atau modifier aktif', () => {
  assert.equal(evaluateShortcutEvent({ key: 'r', target: { tagName: 'INPUT' } }, false), null);
  assert.equal(evaluateShortcutEvent({ key: 't', target: { tagName: 'TEXTAREA' } }, false), null);
  assert.equal(evaluateShortcutEvent({ key: 's', target: { tagName: 'DIV', isContentEditable: true } }, false), null);
  assert.equal(evaluateShortcutEvent({ key: 'r', ctrlKey: true, target: { tagName: 'BODY' } }, false), null);
  assert.equal(evaluateShortcutEvent({ key: 't', metaKey: true, target: { tagName: 'BODY' } }, false), null);
  assert.equal(evaluateShortcutEvent({ key: 's', altKey: true, target: { tagName: 'BODY' } }, false), null);
});

test('AC-08: shortcut valid dan Esc bertingkat (tutup modal dulu sebelum tutup studio)', () => {
  const bodyTarget = { tagName: 'BODY', isContentEditable: false };
  assert.equal(evaluateShortcutEvent({ key: 'r', target: bodyTarget }, false), 'rotate');
  assert.equal(evaluateShortcutEvent({ key: 'R', target: bodyTarget }, false), 'rotate');
  assert.equal(evaluateShortcutEvent({ key: 's', target: bodyTarget }, false), 'touch');
  assert.equal(evaluateShortcutEvent({ key: 't', target: bodyTarget }, false), 'theme');
  assert.equal(evaluateShortcutEvent({ key: ',', target: bodyTarget }, false), 'settings');
  assert.equal(evaluateShortcutEvent({ key: 'Escape', target: bodyTarget }, true), 'close_modal');
  assert.equal(evaluateShortcutEvent({ key: 'Escape', target: bodyTarget }, false), 'close_studio');
});

test('Regression Bug-02: Escape tetap menutup modal/studio meski target fokus adalah INPUT', () => {
  assert.equal(evaluateShortcutEvent({ key: 'Escape', target: { tagName: 'INPUT' } }, true), 'close_modal');
  assert.equal(evaluateShortcutEvent({ key: 'Escape', target: { tagName: 'INPUT' } }, false), 'close_studio');
});
