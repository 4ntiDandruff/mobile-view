# ADR 0001 - Injeksi On-Demand Berbasis Shadow DOM Tanpa Content Script Statis

- **Status**: Accepted
- **Tanggal**: 2026-12-18
- **Bukti**: `manifest.json`, `src/background/service-worker.js`, `src/content/overlay.js`, `src/studio/studio.css`, commit `86c0345`, `41865ed`

## Konteks
Versi legacy (`v1.16.0-legacy`) mendaftarkan `content_scripts` statis pada `<all_urls>` dengan `all_frames: true` serta menyuntikkan `content.css` (1.157 baris, 563 `!important`, variabel `:root`, dan `@import` Google Fonts) ke Light DOM setiap tab. Dampaknya adalah konsumsi memori permanen pada tab idle, bocornya variabel CSS ke situs host, dan request eksternal ke Google Fonts yang melanggar klaim 100% offline.

## Keputusan
Ekstensi menghapus seluruh `content_scripts` statis dan `web_accessible_resources` dari `manifest.json`. Overlay hanya diinjeksi on-demand ke `frameIds: [0]` via `chrome.scripting.executeScript` saat dipicu pengguna, dipasang ke dalam Shadow DOM (`mode: 'open'`), dan menerima `src/studio/studio.css` dari Service Worker lewat `CSSStyleSheet.replaceSync()` (`adoptedStyleSheets`).

## Alternatif yang Ditolak
- **Static `content_scripts` + Light DOM CSS (`v1.16.0-legacy`)**: Ditolak karena mencemari semua tab idle, butuh ratusan `!important`, dan memicu konflik CSS dengan situs host.
- **Memuat CSS lewat `web_accessible_resources`**: Ditolak karena mengekspos URL `chrome-extension://` ke situs pihak ketiga (vektor fingerprinting ekstensi).

## Konsekuensi
- Tab yang tidak memakai Mobile View menanggung overhead `0 KB` dan nol mutasi DOM/CSS.
- `studio.css` menyusut ke 248 baris dengan `0` `!important` dan dipakai bersama oleh overlay maupun standalone `preview.html`.
- Pembukaan pertama kali pada tab baru menambah latensi injeksi skrip singkat (~10-30 ms) dan membutuhkan pengelolaan fokus manual (`overlay.js`) agar shortcut tidak tertahan input latar.

## Syarat Tinjau Ulang
Tinjau ulang hanya jika fitur masa depan wajib mendeteksi event di seluruh tab sebelum pengguna menekan `Alt+M`.
