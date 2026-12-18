// Calibrated 1:1 physical device catalog & proportional centered fit-scale helpers
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});

  const DEVICE_ORDER = Object.freeze(['iphone15pro', 'galaxys24', 'iphonese', 'ipadmini']);
  const TOPBAR_HEIGHT = 60;

  const DEVICES = Object.freeze({
    iphone15pro: Object.freeze({
      key: 'iphone15pro',
      name: 'iPhone 15 Pro',
      shortName: 'iPhone 15 Pro',
      width: 393,
      height: 852,
      radius: 19,
      bezel: 6,
      platform: 'ios'
    }),
    galaxys24: Object.freeze({
      key: 'galaxys24',
      name: 'Samsung Galaxy S24',
      shortName: 'Galaxy S24',
      width: 360,
      height: 780,
      radius: 18,
      bezel: 5,
      platform: 'android'
    }),
    iphonese: Object.freeze({
      key: 'iphonese',
      name: 'iPhone SE (3rd Gen)',
      shortName: 'SE',
      width: 375,
      height: 667,
      radius: 14,
      bezel: 7,
      platform: 'ios'
    }),
    ipadmini: Object.freeze({
      key: 'ipadmini',
      name: 'iPad Mini (6th Gen)',
      shortName: 'iPad',
      width: 768,
      height: 1024,
      radius: 20,
      bezel: 8,
      platform: 'tablet'
    })
  });

  /**
   * @param {string | null | undefined} key
   */
  function getDevice(key) {
    if (typeof key === 'string' && Object.prototype.hasOwnProperty.call(DEVICES, key)) {
      return DEVICES[key];
    }
    return DEVICES.iphone15pro;
  }

  /**
   * @param {string} deviceKey
   * @param {boolean} isLandscape
   */
  function computeViewportGeometry(deviceKey, isLandscape) {
    const dev = getDevice(deviceKey);
    const land = Boolean(isLandscape);
    const screenW = land ? dev.height : dev.width;
    const screenH = land ? dev.width : dev.height;
    const frameW = screenW + (dev.bezel * 2);
    const frameH = screenH + (dev.bezel * 2);
    return {
      device: dev,
      screenW,
      screenH,
      frameW,
      frameH,
      bezel: dev.bezel,
      innerRadius: dev.radius,
      outerRadius: dev.radius + dev.bezel
    };
  }

  /**
   * Proportional always-fit scale with balanced breathing room on all 4 sides
   * (>=32px top/bottom or ~5% canvas height each side; >=24px left/right).
   * @param {number} frameW
   * @param {number} frameH
   * @param {number} viewportW
   * @param {number} viewportH
   */
  function calculateFitScale(frameW, frameH, viewportW, viewportH) {
    if (!Number.isFinite(frameW) || !Number.isFinite(frameH) || frameW <= 0 || frameH <= 0) {
      return 1;
    }
    const safeW = Number.isFinite(viewportW) ? viewportW : 0;
    const safeH = Number.isFinite(viewportH) ? viewportH : 0;
    const canvasH = Math.max(80, safeH - TOPBAR_HEIGHT);
    const padY = Math.max(64, Math.round(canvasH * 0.10));
    const padX = Math.max(48, Math.round(safeW * 0.06));
    const availH = Math.max(80, canvasH - padY);
    const availW = Math.max(80, safeW - padX);
    const best = Math.min(availH / frameH, availW / frameW);
    const clamped = Math.min(1.0, Math.max(0.15, best));
    return Number(clamped.toFixed(3));
  }

  /**
   * Matte side buttons positioned outside chassis bezel (0 for tablets).
   * @param {string} deviceKey
   * @param {boolean} isLandscape
   */
  function getHardwareButtons(deviceKey, isLandscape) {
    const dev = getDevice(deviceKey);
    if (dev.platform === 'tablet') return [];
    if (!isLandscape) {
      return [
        { top: 80, left: -7, width: 3, height: 24 },
        { top: 115, left: -7, width: 3, height: 42 },
        { top: 168, left: -7, width: 3, height: 42 },
        { top: 125, right: -7, width: 3, height: 65 }
      ];
    }
    return [
      { top: -7, left: 80, width: 24, height: 3 },
      { top: -7, left: 115, width: 42, height: 3 },
      { top: -7, left: 168, width: 42, height: 3 },
      { bottom: -7, right: 125, width: 65, height: 3 }
    ];
  }

  const api = Object.freeze({
    DEVICES,
    DEVICE_ORDER,
    TOPBAR_HEIGHT,
    getDevice,
    computeViewportGeometry,
    calculateFitScale,
    getHardwareButtons
  });

  MV.devices = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
