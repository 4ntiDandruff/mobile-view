# BRIEF: Mobile View - Device Frame Studio (v2.0.0)

## Masalah Nyata & Pengguna
- **Masalah**: Pratinjau responsif web pada perangkat kerja hemat memori (Core i3 / AMD APU, RAM 4-8 GB) kerap terhambat oleh DevTools tanpa bingkai fisik, header `X-Frame-Options` / `CSP frame-ancestors` yang memblokir iframe dashboard lokal, serta simulator komersial berbasis Electron yang rakus RAM.
- **Pengguna**: Web developer dan teknisi meja servis yang membutuhkan inspeksi tampilan mobile 1:1 instan langsung di browser Chromium (Chrome, Brave, Edge).

## Lingkup (In Scope)
- Toggle 1-klik toolbar, shortcut `Alt+M` (multi-window resilient), dan menu klik kanan (`contextMenus`).
- Injeksi on-demand berbasis Shadow DOM (`adoptedStyleSheets`) pada tab `http://`, `https://`, dan `file://` (jika izin akses file aktif), serta fallback tab standalone (`src/pages/preview.html`) untuk halaman terproteksi (`chrome://`, `edge://`, `about:`, Chrome Web Store).
- 4 preset perangkat 1:1 (`iphone15pro` 393x852, `galaxys24` 360x780, `iphonese` 375x667, `ipadmini` 768x1024), radius bezel konsentris, tombol hardware non-tablet, rotasi (`R`), skala always-fit proporsional terpusat, reload `#hash`-safe, tema Dark/Light (`T`), modal `<dialog closedby="any">` (`,`), Inspect elemen 1-klik salin konteks AI (`I`, `ArrowUp`/`ArrowDown` parent/child, `Shift+Klik`), dan `Esc` bertingkat.
- Tab-scoped `declarativeNetRequest.updateSessionRules` per `tabId` (overlay & standalone) dengan pembersihan otomatis saat tutup dan *orphan sweep*.
- Simulator touchscreen subframe khusus `window.name === '__mv_studio_viewport__'` dengan live toggle ON/OFF (`S`) tanpa reload, drag-to-scroll inersia (`0.92`), native `TouchEvent`, dan shim MAIN world `maxTouchPoints`.
- Preferensi lokal `mv_prefs_v2` di `chrome.storage.local` (migrasi otomatis dari key legacy `mv_*`) + state sesi tab di `chrome.storage.session`.
- Daemon hot-reload lokal `dev-watcher.js` (Node.js native `http` + `fs.watch`, loopback `127.0.0.1:8897`, khusus build unpacked dev).

## Bukan Lingkup (Out of Scope)
- Login, akun pengguna, sinkronisasi cloud, telemetri, atau request jaringan eksternal (termasuk CDN font).
- Bundler, `node_modules`, TypeScript build step, atau framework SPA.
- Network throttling, perekaman layar, atau manipulasi User-Agent sisi server.

## Batasan Keras
- Nol `content_scripts` statis, nol `rules.json` global, dan nol `web_accessible_resources` di `manifest.json` (`AC-06`).
- Seluruh berkas sumber tulis-tangan wajib `<=300` baris dan lolos `./scripts/check.sh` (`exit 0`).
- Antarmuka 100% Borderless Solid Matte (`0` `!important`, `0` `backdrop-filter`, `0` `box-shadow`, `0` `border:`, `0` `@import` eksternal) dengan target klik/sentuh `>=44x44px` (`AC-10`).
- Zero-telemetry 100% offline sesuai `PRIVACY.md` dan bebas kebocoran OPSEC (`sanitize.py`).

## Asumsi Belum Terverifikasi
- Perilaku pengiriman paket rilis ke Chrome Web Store (apakah repo ini hanya dipakai unpacked lokal atau akan dikemas `.zip` untuk publikasi toko ekstensi).
- Kebijakan penandaan tag rilis git `v2.0.0` dan penghapusan key legacy `mv_*` setelah masa transisi selesai.

## Kriteria Hijau Manual Operator
1. Muat ekstensi unpacked di `chrome://extensions` dan klik **Reload** tanpa ada error pada kartu ekstensi.
2. Buka situs dengan `X-Frame-Options` ketat, fokuskan kursor di kotak input situs, lalu tekan `Alt+M`: overlay terbuka tanpa scrollbar luar, `R`/`T`/`S`/`,`/`Esc` berfungsi normal, dan fokus kembali ke input saat ditutup.
3. Uji jendela sempit (`800x600`) dan monitor besar (`1280x800` / `1920x1080`) dengan iPhone 15 Pro: sasis berada persis di tengah kanvas (margin atas dan bawah simetris >=32px, tidak mentok bawah) dan seluruh ikon topbar tetap terlihat.
4. Uji drag-to-scroll di dalam iframe lalu tekan `S` untuk mematikan Touch: kursor sentuh hilang dan teks kembali bisa diseleksi tanpa reload iframe.
5. Buka tab `chrome://settings` lalu tekan `Alt+M`: terbuka tab standalone `preview.html`, iframe dimuat, dan saat tab ditutup tidak ada rule DNR maupun dynamic script tersisa.
