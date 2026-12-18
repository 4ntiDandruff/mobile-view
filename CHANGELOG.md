# Changelog

Format mengikuti [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) berbasis perubahan arsitektur dan dampak operasional nyata.

## [2.0.0] - 2026-12-18

### Added
- Arsitektur clean-room modular di bawah `src/` (`shared`, `background`, `studio`, `content`, `pages`, `touch`) dengan batas ketat `<300` baris per berkas sumber.
- Injeksi on-demand berbasis Shadow DOM (`adoptedStyleSheets`) tanpa `web_accessible_resources`, menghasilkan `0 KB` overhead dan nol polusi DOM/CSS pada tab idle.
- Tab-scoped `declarativeNetRequest.updateSessionRules` (`id = 10000 + tabId`) untuk mode overlay maupun standalone `preview.html`, dilengkapi *orphan sweep* saat startup/install dan cleanup otomatis di `tabs.onRemoved`.
- Skema preferensi tunggal `mv_prefs_v2` di `chrome.storage.local` dengan migrasi otomatis dari key v1.x (`mv_*`), validasi ketat (`ERR_INVALID_PREF`), dan state tab aktif di `chrome.storage.session`.
- Validasi URL ketat `src/shared/url-guard.js` (`ERR_INVALID_URL`) yang memblokir `javascript:`, `data:`, `chrome:`, dan skema tidak aman pada standalone preview.
- Simulator touchscreen subframe terisolasi eksklusif pada `window.name === '__mv_studio_viewport__'` dengan live toggle ON/OFF (`MV_TOUCH_STATE` + bridge MAIN world `__mv_touch_toggle__`) tanpa reload iframe.
- **Direct Click-to-Copy AI Element Picker (`Inspect`, shortcut `I`)**: tunjuk elemen di layar HP (`ArrowUp`/`ArrowDown` pindah parent/child, auto-lift anak `<svg>`), 1 klik langsung salin blok konteks AI CLI (rute tersanitasi, selector, path parent, atribut `hx-*`/`x-*`/`data-*`, box-model, tipografi, flag `overflow-x` & `touch-target <44px`), toast solid matte, dan jeda/pulih mode *Touch* otomatis (`Shift+Klik` untuk multi-pilih).
- Dokumentasi kerja operasional (`docs/BRIEF.md`, `docs/adr/0001..0005`, `docs/RUNBOOK.md`); dokumen pra-proyek `blueprint.md` dipensiunkan.
- Gerbang kualitas otomatis `./scripts/check.sh` (cek sintaks JS, validasi MV3 `AC-06`, plafon `<300` baris, kemurnian CSS `AC-10`, `36` unit, regresi & adversarial Break-It tests via `node --test`, dan pemindaian OPSEC portabel).

### Changed
- Menghapus tombol skala `100%` dan mengunci mode **always-fit proporsional** berbasis pemusatan matematis (`top: 50%; left: 50%; translate(-50%, -50%) scale(...)`) dengan ruang napas simetris `>=32px` atas/bawah agar sasis perangkat (termasuk iPhone 15 Pro) selalu persis di tengah layar tanpa mentok bawah.
- Antarmuka dibangun ulang total ke sistem desain **100% Borderless Solid Matte** (Dark OLED `#000000`/`#181B24` & Light `#E2E7EE`/`#FFFFFF`) dengan kontras matematis `>=1.17:1` permukaan dan `>=5.47:1` teks, target sentuh `>=44x44px`, modal `<dialog closedby="any">`, ikon solid SVG 24x24, dan tipografi 100% offline.
- `dev-watcher.js` diperketat memantau `manifest.json` non-rekursif dan `src/` rekursif (`<10` inotify watches), menolak metode non-GET (`405`) dan path asing (`404`); client polling hanya aktif pada build unpacked dev (`!manifest.update_url`).

### Fixed
- Isolasi touch simulator pada mode standalone `preview.html` via dynamic content scripts sesi sementara (`persistAcrossSessions: false`, auto-unregister saat tutup).
- Handoff fokus overlay (`tabindex="-1"`), prioritas `Escape` di atas filter input, supresi klik pasca-drag berbatas waktu (`350ms`), deteksi lepas pointer luar iframe (`e.buttons === 0`), safe flex centering pada zoom `100%`, reload `#hash`-safe, lock double-toggle Service Worker, antrean tulis serial `savePrefPatch`, serta hardening event & shutdown `dev-watcher.js`.

### Removed
- Dihapus `content_scripts` statis global (`<all_urls>`, `all_frames: true`), `rules.json` global permanen, monolit `content.js`/`content.css` (`563` `!important`, `backdrop-filter`, `box-shadow`, gradien 5 warna, dead CSS `.mv-frameless`), `@import` Google Fonts eksternal, penulisan `localStorage` situs host, orphan `import os`, injeksi `url-guard.js` yatim di overlay, dan aset legacy `icons/icon512.png`.

## [1.16.0] - 2026-10-25
- Arsip legacy tersedia pada git tag `v1.16.0-legacy` (simulasi kursor sentuh v1 dan monolit overlay/preview).
