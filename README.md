# Mobile View - Device Frame Studio (v2.0)

Ekstensi Chromium Manifest V3 zero-bloat untuk pratinjau tampilan mobile 1:1 dalam bingkai fisik smartphone. Tekan `Alt+M`, ubah halaman web aktif ke viewport perangkat presisi piksel tanpa membebani RAM tab idle, tanpa bundler, dan 100% offline.

## Fitur Inti
- **Zero-Injection Saat Idle**: Tidak ada `content_scripts` global dan tidak ada `rules.json` global. Skrip hanya disuntikkan ke tab aktif saat tombol atau `Alt+M` dipicu.
- **Tab-Scoped DNR**: Header `X-Frame-Options`, `Frame-Options`, dan `Content-Security-Policy` hanya dilepas pada `sub_frame` milik `tabId` yang sedang aktif, lalu dibersihkan otomatis saat studio atau tab ditutup.
- **Shadow DOM 100% Borderless Solid Matte**: Satu modul UI (`src/studio/`) melayani mode overlay dan standalone `preview.html` tanpa kebocoran CSS ke situs host (`0` `!important`, `0` font CDN eksternal).
- **4 Perangkat Presisi 1:1**: iPhone 15 Pro (`393x852`), Galaxy S24 (`360x780`), iPhone SE (`375x667`), iPad Mini (`768x1024`) dengan radius bezel konsentris eksak (`R_outer = R_inner + bezel`).
- **Live Touchscreen Simulator**: Toggle ON/OFF (`S`) langsung di iframe `__mv_studio_viewport__` tanpa reload, lengkap dengan drag-to-scroll inersia (`FRICTION = 0.92`), native `TouchEvent`, dan shim `maxTouchPoints` tanpa menyentuh iframe pihak ketiga.

## Topologi Sirkuit
```text
[Alt+M / Ikon Toolbar / Klik Kanan]
       |
       v
[src/background/service-worker.js] <---> [chrome.storage.session: mv_active_tabs]
       |                                 [chrome.storage.local: mv_prefs_v2]
       +-- Tab internal/terproteksi -> buka src/pages/preview.html (MV_REGISTER_STANDALONE)
       +-- Tab web (http/https/file):
             1. dnr-manager.js -> updateSessionRules(tabIds: [tabId], sub_frame)
             2. executeScript(frame 0) -> src/shared/* + src/studio/* + overlay.js
             3. ShadowRoot (#mv-studio-host) + adoptedStyleSheets (CSS dari SW)
             4. iframe (__mv_studio_viewport__) load -> MV_SYNC_SUBFRAME
             5. Tutup / tabs.onRemoved -> hapus session DNR rule tabId
```

## Tech Stack & Guardrail
- **Runtime**: Chromium Manifest V3, Vanilla JS (ES2022 classic IIFE + UMD), Shadow DOM `adoptedStyleSheets`, Vanilla CSS Custom Properties.
- **Zero Bloat**: `0` `node_modules`, `0` bundler, `0` request jaringan eksternal, seluruh berkas sumber `<300` baris.
- **Dev Reloader**: `dev-watcher.js` (Node.js native `http` + `fs.watch`, bind `127.0.0.1:8897`, aktif khusus build unpacked).

## Struktur Direktori
```text
mobile-view/
├── manifest.json
├── dev-watcher.js
├── LICENSE / PRIVACY.md / CHANGELOG.md / README.md
├── docs/          # BRIEF.md, adr/0001..0005, RUNBOOK.md
├── icons/
├── scripts/
│   ├── check.sh
│   └── generate_icons.py
├── src/
│   ├── shared/      # constants.js, devices.js, storage.js, url-guard.js
│   ├── background/  # dnr-manager.js, reload-client.js, service-worker.js
│   ├── studio/      # icons.js, template.js, controller.js, studio.css
│   ├── content/     # overlay.js
│   ├── pages/       # preview.html, preview.js
│   ├── inspect/     # picker.js (direct click-to-copy AI)
│   └── touch/       # subframe.js, main-world-shim.js
└── tests/           # devices, storage, security, studio, touch-watcher, breakit
```

## Instalasi & Pintasan Keyboard
1. Buka `chrome://extensions` (Chrome, Brave, atau Edge) -> aktifkan **Developer mode**.
2. Klik **Load unpacked** -> pilih direktori repositori ini.
3. Pintasan: `Alt+M` (toggle), `R` (putar), `S` (touch live), `I` (inspect copy untuk AI), `T` (tema Dark/Light), `,` (setelan), `Esc` (tutup modal / tutup studio).

## Verifikasi & Smoke Test
```bash
./scripts/check.sh
```
Seluruh 36 pengujian (`AC-01..AC-10` + Break-It Pass), audit sintaks, plafon `<300` baris, kemurnian CSS, dan OPSEC scan wajib keluar dengan `exit 0`.

## Dokumentasi Kerja
- [Ringkasan & Batasan Sistem](docs/BRIEF.md)
- [Keputusan Arsitektur (ADR 0001-0005)](docs/adr/)
- [Prosedur Operasi & Insiden (RUNBOOK)](docs/RUNBOOK.md)

## Lisensi & Atribusi
Lisensi MIT - Copyright (c) 2026 Hizam Nahari / Megapass Intra Solusindo. Nama merek perangkat (iPhone, Galaxy, iPad, Chrome) disebut murni sebagai *nominative fair use* tanpa afiliasi.
