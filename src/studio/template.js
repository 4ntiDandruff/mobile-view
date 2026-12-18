// Single cached <template> DOM builder shared by overlay and standalone studio
(function (root) {
  'use strict';

  const MV = (root.__MV__ = root.__MV__ || {});
  const constants = MV.constants || (typeof require === 'function' ? require('../shared/constants.js') : null);
  const devicesMod = MV.devices || (typeof require === 'function' ? require('../shared/devices.js') : null);
  const iconsMod = MV.icons || (typeof require === 'function' ? require('./icons.js') : null);

  let cachedTemplate = null;

  function buildDeviceChips(className) {
    const order = devicesMod.DEVICE_ORDER;
    return order
      .map((key) => {
        const dev = devicesMod.DEVICES[key];
        return `<button type="button" class="mv-pill ${className}" data-dev="${dev.key}">${dev.shortName}</button>`;
      })
      .join('');
  }

  function getTemplate() {
    if (cachedTemplate) return cachedTemplate;
    const I = iconsMod.ICONS;
    const frameName = constants.VIEWPORT_FRAME_NAME;
    const tpl = document.createElement('template');
    tpl.innerHTML = `
      <div id="mv-studio-overlay" class="mv-theme-dark" tabindex="-1">
        <header id="mv-topbar" aria-label="Kontrol Mobile View Studio">
          <div class="mv-group">
            <div class="mv-brand">${I.phone}<span class="mv-label">Mobile View</span></div>
            <div class="mv-track" role="group" aria-label="Pilih Perangkat">
              ${buildDeviceChips('mv-dev-chip')}
            </div>
          </div>

          <div class="mv-group">
            <div id="mv-dim-hud" class="mv-dim-hud" aria-live="polite">393 x 852 px</div>
            <button type="button" id="mv-rot-btn" class="mv-btn" title="Putar Layar (R)">
              ${I.rotate}<span class="mv-label">Putar</span><span class="mv-kbd">R</span>
            </button>
            <button type="button" id="mv-touch-btn" class="mv-btn" title="Simulasi Touchscreen (S)">
              ${I.touch}<span class="mv-label">Touch</span><span class="mv-kbd">S</span>
            </button>
            <button type="button" id="mv-reload-btn" class="mv-btn" title="Muat Ulang Layar" aria-label="Muat Ulang Layar">
              ${I.reload}
            </button>
          </div>

          <div class="mv-group">
            <div class="mv-track" role="group" aria-label="Skala Zoom">
              <button type="button" id="mv-fit-btn" class="mv-pill">Fit</button>
              <button type="button" id="mv-z100-btn" class="mv-pill">100%</button>
            </div>
            <button type="button" id="mv-theme-btn" class="mv-btn" title="Ganti Tema (T)" aria-label="Ganti Tema">
              <span id="mv-theme-icon">${I.sun}</span><span class="mv-kbd">T</span>
            </button>
            <button type="button" id="mv-settings-btn" class="mv-btn" title="Pengaturan (Koma)">
              ${I.settings}<span class="mv-label">Setelan</span><span class="mv-kbd">,</span>
            </button>
            <button type="button" id="mv-close-btn" class="mv-btn" title="Tutup (Esc)">
              ${I.close}<span class="mv-label">Tutup</span><span class="mv-kbd">Esc</span>
            </button>
          </div>
        </header>

        <main id="mv-canvas">
          <div id="mv-scale-wrapper">
            <div id="mv-phone-frame" class="mv-phone-frame">
              <div id="mv-hw-buttons"></div>
              <div id="mv-screen-container" class="mv-screen-container">
                <iframe id="mv-viewport-iframe" name="${frameName}" src="about:blank" title="Viewport Mobile"></iframe>
              </div>
            </div>
          </div>
        </main>

        <dialog id="mv-settings-dialog" class="mv-dialog" closedby="any" aria-labelledby="mv-dialog-title">
          <div class="mv-dialog-header">
            <div>
              <h2 id="mv-dialog-title" class="mv-dialog-title">Mobile View Studio</h2>
              <p class="mv-dialog-sub">Preferensi Bawaan &amp; Identitas Studio</p>
            </div>
            <button type="button" id="mv-dialog-close" class="mv-btn" title="Tutup (Esc)" aria-label="Tutup Modal">
              ${I.close}
            </button>
          </div>

          <div class="mv-track mv-dialog-tabs" role="tablist">
            <button type="button" id="mv-tab-prefs" class="mv-pill mv-active" role="tab" aria-selected="true">Preferensi Bawaan</button>
            <button type="button" id="mv-tab-about" class="mv-pill" role="tab" aria-selected="false">Tentang &amp; Changelog</button>
          </div>

          <section id="mv-panel-prefs" class="mv-tab-panel" role="tabpanel">
            <div class="mv-setting-row">
              <div><span class="mv-setting-name">Tema Tampilan</span><span class="mv-setting-desc">Gelap OLED atau Terang Matte</span></div>
              <div class="mv-track">
                <button type="button" class="mv-pill mv-opt-theme" data-val="dark">Gelap</button>
                <button type="button" class="mv-pill mv-opt-theme" data-val="light">Terang</button>
              </div>
            </div>
            <div class="mv-setting-row">
              <div><span class="mv-setting-name">Perangkat Bawaan</span><span class="mv-setting-desc">Dimensi 1:1 saat dibuka</span></div>
              <div class="mv-track">${buildDeviceChips('mv-opt-dev')}</div>
            </div>
            <div class="mv-setting-row">
              <div><span class="mv-setting-name">Skala Zoom</span><span class="mv-setting-desc">Pas layar atau 100% asli</span></div>
              <div class="mv-track">
                <button type="button" class="mv-pill mv-opt-scale" data-val="fit">Fit</button>
                <button type="button" class="mv-pill mv-opt-scale" data-val="1.0">100%</button>
              </div>
            </div>
            <div class="mv-setting-row">
              <div><span class="mv-setting-name">Orientasi</span><span class="mv-setting-desc">Posisi sasis perangkat</span></div>
              <div class="mv-track">
                <button type="button" class="mv-pill mv-opt-orient" data-val="portrait">Portrait</button>
                <button type="button" class="mv-pill mv-opt-orient" data-val="landscape">Landscape</button>
              </div>
            </div>
            <div class="mv-setting-row">
              <div><span class="mv-setting-name">Simulasi Touchscreen</span><span class="mv-setting-desc">Drag-scroll inersia &amp; TouchEvent live</span></div>
              <div class="mv-track">
                <button type="button" class="mv-pill mv-opt-touch" data-val="true">Aktif</button>
                <button type="button" class="mv-pill mv-opt-touch" data-val="false">Nonaktif</button>
              </div>
            </div>
            <p class="mv-note-line">Perubahan disimpan otomatis ke chrome.storage.local.</p>
          </section>

          <section id="mv-panel-about" class="mv-tab-panel mv-hidden" role="tabpanel">
            <div class="mv-about-card">
              <div class="mv-setting-name" id="mv-about-version">Mobile View Studio v2.0.0</div>
              <p class="mv-setting-desc">Simulator responsif smartphone presisi 1:1 berarsitektur clean-room Shadow DOM, 100% borderless solid matte, dan 100% offline tanpa telemetri.</p>
              <div class="mv-about-meta">
                <span>Arsitek: Cak Hizam Nahari (Megapass Intra Solusindo)</span>
                <span>Rilis v2.0.0: Injeksi on-demand, tab-scoped DNR, live touch toggle, Shadow DOM borderless.</span>
              </div>
              <a class="mv-link-btn" href="https://github.com/4ntiDandruff/mobile-view" target="_blank" rel="noopener noreferrer">
                ${I.github}<span>GitHub (@4ntiDandruff/mobile-view)</span>
              </a>
            </div>
          </section>
        </dialog>
      </div>
    `;
    cachedTemplate = tpl;
    return cachedTemplate;
  }

  function cloneStudioFragment() {
    return getTemplate().content.cloneNode(true);
  }

  const api = Object.freeze({ cloneStudioFragment });
  MV.template = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(globalThis);
