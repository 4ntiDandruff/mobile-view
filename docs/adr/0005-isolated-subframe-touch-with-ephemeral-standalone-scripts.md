# ADR 0005 - Isolasi Subframe Touch dan Dynamic Script Sementara untuk Standalone

- **Status**: Accepted
- **Tanggal**: 2026-12-18
- **Bukti**: `src/touch/subframe.js`, `src/touch/main-world-shim.js`, `src/background/service-worker.js`, `tests/touch-watcher.test.js`, commit `cc28278`, `aedf2fb`

## Konteks
Pada v1.16.0, simulator sentuh berjalan di semua iframe situs biasa karena `all_frames: true`, tidak merespons toggle ON/OFF live, dan gagal mengemulasi `navigator.maxTouchPoints` di MAIN world. Pada v2.0, uji runtime di Brave/Chromium membuktikan `chrome.scripting.executeScript({ allFrames: true })` ditolak kernel saat frame 0 adalah `chrome-extension://` (`preview.html`).

## Keputusan
`subframe.js` (ISOLATED) dan `main-world-shim.js` (MAIN) dibatasi ketat pada `window !== window.top && window.name === '__mv_studio_viewport__'`, dikendalikan live via `MV_TOUCH_STATE` dan event DOM `__mv_touch_toggle__`. Pada mode overlay injeksi dilakukan per-tab lewat `executeScript`; khusus saat tab standalone `preview.html` aktif, Service Worker mendaftarkan dynamic content scripts sementara (`persistAcrossSessions: false`, `runAt: 'document_end'`) dan langsung melakukan unregister saat tab standalone terakhir ditutup.

## Alternatif yang Ditolak
- **`all_frames: true` statis di `manifest.json` (`v1.16.0-legacy`)**: Ditolak karena membajak iframe pihak ketiga pada tab normal.
- **Menambahkan izin `webNavigation` untuk mencari `frameId` anak**: Ditolak demi prinsip minimal permission (`PRIVACY.md`) dan Zero Feature Creep.

## Konsekuensi
- Iframe situs normal 100% steril saat tidak memakai Mobile View, dan live toggle ON/OFF (`S`) bekerja identik pada overlay maupun standalone tanpa reload iframe.
- Selama tab standalone terbuka, dynamic script sempat terdaftar secara global namun langsung early-return pada frame yang bukan `__mv_studio_viewport__`, lalu dibersihkan total saat tab standalone ditutup.

## Syarat Tinjau Ulang
Tinjau ulang jika Chromium mengizinkan `chrome.scripting.executeScript` menargetkan subframe HTTP di dalam top-frame `chrome-extension://` tanpa menolak seluruh panggilan.
