# ADR 0003 - Modul Vanilla JS IIFE+UMD Tanpa Bundler dan Tanpa node_modules

- **Status**: Accepted
- **Tanggal**: 2026-12-18
- **Bukti**: `src/**/*.js`, `scripts/check.sh`, `tests/*.test.js`, commit `86c0345`, `4639e92`

## Konteks
Skrip ekstensi MV3 berjalan pada empat konteks sekaligus: Service Worker (`importScripts`), `chrome.scripting.executeScript` (classic script non-ESM), halaman `preview.html` (`<script>`), dan pengujian otomatis di Node.js (`node --test`). Menggunakan bundler atau TypeScript menambah dependensi `node_modules`, langkah kompilasi, dan menyulitkan pembacaan traceback DevTools.

## Keputusan
Setiap berkas di `src/**/*.js` ditulis sebagai Vanilla ES2022 classic script terbungkus IIFE `(function (root) { ... })(globalThis)` yang menempel pada namespace internal `globalThis.__MV__` tanpa `const`/`let` top-level, dilengkapi footer `module.exports` agar langsung dapat diimpor `node --test`. Validasi kualitas ditangani `./scripts/check.sh` memakai `node --check`, `node --test`, dan Python stdlib tanpa paket pihak ketiga.

## Alternatif yang Ditolak
- **Bundler (Vite/Webpack/esbuild) + TypeScript**: Ditolak karena melanggar kebijakan Zero-Bloat (`node_modules` terlarang) dan menambah beban kompilasi pada hardware hemat RAM.
- **Native ES Modules via `dynamic import()` di content script**: Ditolak karena memaksa seluruh file JS masuk `web_accessible_resources`.

## Konsekuensi
- Nol langkah build, `0` dependensi npm, stacktrace DevTools menunjuk berkas dan baris asli, serta seluruh `30` tes berjalan dalam `<0.5` detik.
- Tidak ada pemeriksaan tipe statis saat kompilasi; disiplin kontrak dijaga lewat JSDoc, validator runtime ketat, dan suite Break-It.

## Syarat Tinjau Ulang
Tinjau ulang hanya jika basis kode tumbuh melampaui 30 modul aktif atau Chromium mendukung ES modules langsung di `chrome.scripting.executeScript` tanpa `web_accessible_resources`.
