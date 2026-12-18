# RUNBOOK: Mobile View - Device Frame Studio (v2.0.0)

## Pagar Merah Insiden
- **DILARANG `pm2 delete all`**: Hentikan/restart secara selektif hanya proses `mv-watcher` (`pm2 restart mv-watcher`) agar daemon lain pada host tidak ikut mati.
- **DILARANG menambah `content_scripts` atau `rules.json` global ke `manifest.json`**: Melanggar isolasi tab dan melemahkan proteksi CSP seluruh browser.
- **DILARANG `git push --force` ke `master` atau menghapus tag arsip `v1.16.0-legacy`**: Tag tersebut adalah titik rollback instan terverifikasi.

## Proses Aktif & Cara Menjalankan
- **Ekstensi Browser (Utama)**: Muat direktori root repositori `./` sebagai *Unpacked Extension* di `chrome://extensions` (Chrome, Brave, atau Edge dengan Developer Mode aktif). Entry point Service Worker: `src/background/service-worker.js`.
- **Dev Auto-Reload Daemon (Opsional, Khusus Dev Unpacked)**:
  - Nama proses PM2: `mv-watcher`
  - Entry point: `dev-watcher.js` (Node.js native, bind ketat `127.0.0.1:8897`, memantau `manifest.json` non-rekursif dan `src/` rekursif)
  - Direktori kerja: root repo `./`
  - Catatan: Client `src/background/reload-client.js` otomatis nonaktif bila `manifest.json` memiliki `update_url` (build rilis).

## Start, Restart, Verifikasi & Rollback Cepat
- **Jalankan daemon watcher pertama kali**:
  ```bash
  pm2 start dev-watcher.js --name mv-watcher
  ```
- **Restart daemon watcher secara selektif**:
  ```bash
  pm2 restart mv-watcher
  ```
- **Deploy / update lokal**:
  1. Jalankan gerbang penuh `./scripts/check.sh` (wajib `exit 0`).
  2. Jika `dev-watcher.js` berubah, jalankan `pm2 restart mv-watcher`.
  3. Jika `manifest.json` berubah, klik **Reload** 1x pada kartu ekstensi di `chrome://extensions`.
- **Rollback Cepat ke Arsip Legacy (`v1.16.0-legacy`)**:
  ```bash
  git checkout v1.16.0-legacy && pm2 restart mv-watcher
  ```
  Verifikasi pasca-rollback:
  ```bash
  curl -sf http://127.0.0.1:8897/ping && git describe --tags --exact-match
  ```
  Setelah itu klik **Reload** pada kartu ekstensi di `chrome://extensions`. Untuk kembali ke `master`: `git checkout master && pm2 restart mv-watcher`.

## Cek Sehat & Lokasi Log
- **Cek kualitas kode, tes (30 kasus), CSS purity & OPSEC**:
  ```bash
  ./scripts/check.sh
  ```
  Keluaran normal berakhir dengan `[+] ALL CHECKS PASSED (exit 0)`.
- **Cek sehat daemon watcher**:
  ```bash
  curl -sf http://127.0.0.1:8897/ping
  ```
  Keluaran normal: `{"status":"ok","service":"mobile-view-watcher","uptime":...}` (HTTP `200`).
- **Cek penolakan metode & path ilegal**:
  ```bash
  curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:8897/ping
  ```
  Keluaran normal: `405`.
- **Baca log daemon & status PM2**:
  ```bash
  pm2 status mv-watcher && pm2 logs mv-watcher --nostream --lines 30
  ```
- **Log runtime ekstensi**: Buka `chrome://extensions` -> aktifkan Developer Mode -> klik tautan **Inspect views: service worker** pada kartu *Mobile View - Device Frame Studio*.

## Gejala Umum & Penanganan
- **Ekstensi gagal memuat Service Worker setelah pull/update** -> Cek sintaks JS (`./scripts/check.sh`) dan path `background.service_worker` di `manifest.json` -> Klik **Reload** di `chrome://extensions`.
- **Iframe menampilkan halaman terblokir / sad-face** -> Buka Console Service Worker, jalankan `await chrome.declarativeNetRequest.getSessionRules()` untuk memastikan rule `10000 + tabId` terpasang -> Tutup overlay lalu tekan `Alt+M` lagi. Jika situs memakai JS *frame-busting* (`top.location`), lihat bagian *Batas Sadar*.
- **Touch simulator tidak aktif atau tidak merespons `S`** -> Periksa apakah `iframe.name === '__mv_studio_viewport__'`; pada mode standalone cek `await chrome.scripting.getRegisteredContentScripts()` untuk memastikan `mv-standalone-touch-main` dan `mv-standalone-touch-iso` terdaftar -> Muat ulang tab standalone.
- **Hot-reload tidak memicu reload ekstensi** -> Cek `curl -sf http://127.0.0.1:8897/ping` dan `pm2 logs mv-watcher --nostream --lines 20` -> Jalankan `pm2 restart mv-watcher`.

## Backup, Pemulihan & Cek Integritas State
- Tidak ada database server maupun file `.db`; seluruh state pengguna berada di `chrome.storage.local` (`mv_prefs_v2`) dan state sesi sementara di `chrome.storage.session` (`mv_active_tabs`).
- Key legacy `mv_*` dipertahankan read-only sehingga rollback ke `v1.16.0-legacy` tidak merusak preferensi lama.
- Verifikasi integritas logika migrasi & validasi penyimpanan:
  ```bash
  node --test tests/storage.test.js
  ```
  Keluaran normal: seluruh tes `pass` dengan `exit 0`.

## Batas Sadar (Known Limits)
- **URL lokal `file://`**: Chromium memblokir `chrome.scripting` pada `file://` kecuali pengguna menyalakan opsi *"Allow access to file URLs"* di `chrome://extensions`; bila mati, ekstensi otomatis membuka fallback standalone `preview.html`.
- **JS Frame-Busting**: DNR hanya menghapus header HTTP (`X-Frame-Options`, `Frame-Options`, `Content-Security-Policy`); situs dengan proteksi JavaScript `if (top !== self) top.location = self.location` tetap akan keluar dari iframe.
- **Standalone Dynamic Scripts**: Saat tab standalone `preview.html` terbuka, dua dynamic content script sesi terdaftar hingga seluruh tab standalone ditutup (masing-masing langsung keluar bila bukan `__mv_studio_viewport__`).
- **Watcher Lokal Saja**: `dev-watcher.js` hanya berjalan di loopback `127.0.0.1:8897` dengan batas `MAX_WAITING_CLIENTS = 32` untuk pengembangan lokal unpacked.
