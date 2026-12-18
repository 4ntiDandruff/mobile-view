'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DEVICES,
  DEVICE_ORDER,
  getDevice,
  computeViewportGeometry,
  calculateFitScale,
  getHardwareButtons
} = require('../src/shared/devices.js');

test('AC-01: katalog 4 perangkat terkunci dengan spesifikasi presisi', () => {
  assert.deepEqual(DEVICE_ORDER, ['iphone15pro', 'galaxys24', 'iphonese', 'ipadmini']);
  assert.equal(DEVICES.iphone15pro.width, 393);
  assert.equal(DEVICES.iphone15pro.height, 852);
  assert.equal(DEVICES.iphone15pro.bezel, 6);
  assert.equal(DEVICES.iphone15pro.radius, 19);
  assert.equal(DEVICES.galaxys24.width, 360);
  assert.equal(DEVICES.galaxys24.height, 780);
  assert.equal(DEVICES.galaxys24.bezel, 5);
  assert.equal(DEVICES.galaxys24.radius, 18);
  assert.equal(DEVICES.iphonese.width, 375);
  assert.equal(DEVICES.iphonese.height, 667);
  assert.equal(DEVICES.iphonese.bezel, 7);
  assert.equal(DEVICES.iphonese.radius, 14);
  assert.equal(DEVICES.ipadmini.width, 768);
  assert.equal(DEVICES.ipadmini.height, 1024);
  assert.equal(DEVICES.ipadmini.bezel, 8);
  assert.equal(DEVICES.ipadmini.radius, 20);
  assert.equal(DEVICES.ipadmini.platform, 'tablet');
});

test('AC-01: geometri 1:1 portrait dan landscape dengan radius konsentris eksak', () => {
  const portrait = computeViewportGeometry('iphone15pro', false);
  assert.equal(portrait.screenW, 393);
  assert.equal(portrait.screenH, 852);
  assert.equal(portrait.frameW, 405);
  assert.equal(portrait.frameH, 864);
  assert.equal(portrait.innerRadius, 19);
  assert.equal(portrait.outerRadius, 25);

  const landscape = computeViewportGeometry('iphone15pro', true);
  assert.equal(landscape.screenW, 852);
  assert.equal(landscape.screenH, 393);
  assert.equal(landscape.frameW, 864);
  assert.equal(landscape.frameH, 405);
  assert.equal(landscape.outerRadius, 25);

  const tablet = computeViewportGeometry('ipadmini', false);
  assert.equal(tablet.frameW, 784);
  assert.equal(tablet.frameH, 1040);
  assert.equal(tablet.outerRadius, 28);
});

test('AC-01: tombol hardware 4 untuk smartphone dan 0 untuk tablet', () => {
  const phoneP = getHardwareButtons('iphone15pro', false);
  const phoneL = getHardwareButtons('galaxys24', true);
  const tabletP = getHardwareButtons('ipadmini', false);

  assert.equal(phoneP.length, 4);
  assert.equal(phoneL.length, 4);
  assert.equal(tabletP.length, 0);
  assert.ok(phoneP.every((b) => b.width === 3 && b.height > 10));
  assert.ok(phoneL.every((b) => b.height === 3 && b.width > 10));
});

test('AC-01: fallback ke iphone15pro bila device key tidak dikenal', () => {
  assert.equal(getDevice('unknown-phone').key, 'iphone15pro');
  assert.equal(getDevice(null).key, 'iphone15pro');
});

test('AC-02: calculateFitScale terkalibrasi [0.15, 1.0] tanpa NaN atau Infinity', () => {
  assert.equal(calculateFitScale(405, 864, 1920, 1080), 1);
  const scaled = calculateFitScale(405, 864, 1366, 768);
  assert.equal(scaled, 0.737);
  assert.equal(calculateFitScale(405, 864, 1280, 800), 0.771);
  assert.ok(scaled >= 0.15 && scaled <= 1.0);

  assert.equal(calculateFitScale(405, 864, 80, 90), 0.15);
  assert.equal(calculateFitScale(405, 864, 0, -50), 0.15);
  assert.equal(calculateFitScale(0, -10, 1200, 800), 1);
  assert.equal(calculateFitScale(NaN, Infinity, NaN, undefined), 1);
});
