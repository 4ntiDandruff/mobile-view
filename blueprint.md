# BLUEPRINT: Mobile View - Device Frame Studio v2.0 (Chromium MV3 Zero-Bloat)
**Status**: Spesifikasi Arsitektur Definitif (Ter-audit Anti-Ambigu)
**Target Proyek**: ./
**Operator & Orchestrator**: Cak Hizam Nahari & AI Orchestrator
**Skill Rujukan**: Fase 1: test-driven-development; Fase 3: dark-modern-tech-ui-skill, modern-web-guidance; Fase 5: web-security-audit-skill, workbench-opsec-sanitization-skill

## 1. Ringkasan Eksekutif & Batas Scope
**Mobile View v2.0** adalah overhaul *clean-room* ekstensi Chromium Manifest V3 untuk pratinjau responsif web dalam bingkai fisik smartphone 1:1. Target pengguna adalah web developer dan teknisi meja servis pada perangkat keras hemat memori (Core i3 / AMD APU, RAM 4-8 GB).

- **Masuk Scope**:
  - Toggle 1-klik toolbar, shortcut `Alt+M` (multi-window resilient), dan context menu klik kanan.
  - Mode overlay pada tab `http://`, `https://`, `file://` (jika izin akses file aktif) via injeksi on-demand Shadow DOM, serta fallback tab standalone (`src/pages/preview.html`) untuk halaman internal/terproteksi (`chrome://`, `edge://`, `about:`, `chrome-extension://`, Chrome Web Store, atau `file://` tanpa izin).
  - 4 preset perangkat 1:1 (`iphone15pro`, `galaxys24`, `iphonese`, `ipadmini`), rotasi Portrait/Landscape (`R`), skala `Fit`/`100%` (resize `rAF`), reload iframe (`iframe.src = currentUrl`), tema Dark/Light (`T`), modal `<dialog>` Preferensi & Tentang (`,`), dan `Esc` bertingkat.
  - Tab-scoped DNR session rules untuk melepas `x-frame-options`, `frame-options`, dan `content-security-policy` HANYA pada `tabId` aktif (baik mode overlay maupun tab standalone `preview.html`).
  - Simulator touchscreen terisolasi khusus iframe `__mv_studio_viewport__` dengan toggle live ON/OFF (`S`) tanpa reload iframe, drag-to-scroll inersia, dan native `TouchEvent`.
  - Daemon hot-reload lokal `dev-watcher.js` (PM2 `mv-watcher`, loopback-only, aktif khusus mode unpacked dev).
- **Non-Goals (Dilarang Masuk)**:
  - Akun user, login, sinkronisasi cloud, telemetri, analitik, atau request jaringan eksternal (termasuk CDN font).
  - Network throttling, perekaman video, atau emulasi User-Agent server-side.
  - Bundler, `node_modules`, TypeScript build pipeline, atau framework SPA.

## 2. Audit Legacy (v1.16.0) vs Solusi Baru (v2.0)
- **Emas Dipertahankan**: Kalibrasi viewport 1:1 + rumus radius konsentris, 4 preset perangkat + tombol sasis non-tablet, shortcut `Alt+M`/`R`/`S`/`T`/`,`/`Esc`, query tab multi-window, simulasi touch inertia, `PRIVACY.md` zero-telemetry, pipeline ikon `scripts/generate_icons.py`, dan daemon `dev-watcher.js`.
- **Ampas Dibuang -> Solusi Bersih**:
  1. Static `content_scripts` `<all_urls>` + `all_frames: true` memakan RAM di semua tab dan membajak iframe situs biasa saat ekstensi OFF -> **Injeksi on-demand `chrome.scripting.executeScript` hanya pada tab aktif; 0 KB overhead saat idle**.
  2. `rules.json` global permanen melucuti `CSP` & `X-Frame-Options` di seluruh browser 24/7 -> **`declarativeNetRequest.updateSessionRules` terikat `tabIds: [tabId]`, otomatis dihapus saat overlay/tab ditutup + orphan sweep saat SW start**.
  3. Monolit `content.js` (1.070L) + duplikasi penuh `preview.html`/`preview.js` (779L) memicu drift changelog & responsive -> **Satu `src/studio/` (template + controller + CSS) dipakai bersama oleh adapter tipis `overlay.js` dan `preview.js`**.
  4. `content.css` (1.157L) pakai 563 `!important`, bocorkan `:root`, 8 `backdrop-filter`, 30 `box-shadow`, 35 `border`, gradien 5 warna, dead CSS `.mv-frameless`, dan `@import` Google Fonts -> **Shadow DOM + `adoptedStyleSheets`, 100% Borderless Solid Matte, 0 `!important`, system font offline**.
  5. Toggle `Touch` hanya ubah class parent tanpa mematikan subframe; `ontouchstart`/`maxTouchPoints` hanya di ISOLATED world -> **Subframe mendengar `MV_TOUCH_STATE` live + shim `world: 'MAIN'` via event `__mv_touch_toggle__`**.
  6. Dual-write `localStorage` situs host + `chrome.storage.local` mencemari domain user -> **Single source of truth `chrome.storage.local` (`mv_prefs_v2`) + state tab aktif di `chrome.storage.session` (tahan SW sleep)**.
  7. Polling `127.0.0.1:8897` hardcoded selalu aktif di produksi -> **Gating mode dev (`!manifest.update_url`) dengan backoff tenang**.

## 3. Tech Stack, Resource Guard & Topologi
- **Stack Terkunci**:
  - **Ekstensi**: Chromium Manifest V3, Vanilla JS (ES2022 classic scripts berbungkus IIFE `(function (root) { /* modul */ })(globalThis)` yang menempel pada namespace tunggal `globalThis.__MV__` tanpa `const`/`let` top-level agar aman diinjeksi ulang, plus footer `if (typeof module !== 'undefined') module.exports = api` agar berjalan native di SW `importScripts`, `chrome.scripting`, `preview.html`, dan `node --test`), Shadow DOM (`adoptedStyleSheets`), Vanilla CSS Custom Properties.
  - **Uji & Gate**: `node --test` + `node --check` (Node bawaan), validator Python 3, headless `google-chrome` CDP (skrip sementara di `/tmp/`).
  - **Dev Watcher**: Node.js native `http` + `fs.watch` (`dev-watcher.js`, dikelola PM2 `mv-watcher`).
- **Alasan & Trade-Off**: Tanpa bundler, traceback DevTools menunjuk berkas & baris asli dan tiap modul `<300` baris sehingga mudah dirawat AI agent harness. *Trade-off*: tanpa cek tipe statis TypeScript, keamanan kontrak dijaga lewat JSDoc, validator runtime ketat, dan suite `node --test` yang mengunci seluruh kriteria penerimaan.
- **Teknologi Dilarang**: `node_modules`, npm runtime deps, Webpack/Vite/esbuild, React/Vue/Alpine, Google Fonts/CDN eksternal, static `content_scripts`, `rules.json` global, `web_accessible_resources` JS/CSS.
- **Resource Budget & Guardrail**:
  - RAM idle ekstensi `<5 MB` (0 tab aktif), tab aktif `<25 MB`, CPU standby `0.0%`, `dev-watcher.js` `<25 MB`.
  - Seluruh berkas sumber tulis-tangan (`src/**/*.js`, `src/**/*.css`, `src/**/*.html`, `dev-watcher.js`) wajib `<300` baris.
  - Pengiriman CSS ke Shadow DOM: Service Worker membaca `src/studio/studio.css` via `fetch(chrome.runtime.getURL('src/studio/studio.css'))` (di-cache di memori SW), kirim `cssText` lewat IPC -> `CSSStyleSheet.replaceSync(cssText)` -> `shadowRoot.adoptedStyleSheets` (nol `web_accessible_resources`).

```text
[Alt+M / Toolbar / ContextMenu]
       |
       v
[src/background/service-worker.js] <---> [chrome.storage.session: mv_active_tabs]
       |                                 [chrome.storage.local: mv_prefs_v2]
       +-- (tab internal/terproteksi atau executeScript ditolak):
       |     1. buka tab src/pages/preview.html?url=<safeUrl>
       |     2. preview.js kirim MV_REGISTER_STANDALONE -> pasang DNR tabId ini
       |
       +-- (tab http/https/file diizinkan):
             1. Coba sendMessage(frameId:0, MV_TOGGLE_OVERLAY); jika belum terinjeksi:
                executeScript(frameId:0) -> src/shared/* + src/studio/* + overlay.js
             2. Saat mount -> pasang DNR session rule tabId (ruleId = 10000 + tabId)
             3. overlay.js -> ShadowRoot (#mv-studio-host) + adoptedStyleSheets
             4. iframe (name="__mv_studio_viewport__") load -> MV_SYNC_SUBFRAME
             5. executeScript(allFrames) -> subframe.js + main-world-shim.js
             6. Tutup overlay / tab (tabs.onRemoved) -> hapus rule tabId & state sesi
```

## 4. Struktur Folder & Kontrak Antarmuka
```text
mobile-view/
├── blueprint.md                  # Kontrak arsitektur tunggal (<=350 baris)
├── manifest.json                 # MV3 minimal, 0 static content_scripts, 0 rules.json
├── dev-watcher.js                # Server inotify loopback 127.0.0.1:8897 (PM2)
├── PRIVACY.md / README.md / CHANGELOG.md / LICENSE
├── icons/                        # Paket ikon flat eksisting (dipertahankan)
├── src/
│   ├── shared/
│   │   ├── constants.js          # Aksi IPC, kode error, nama frame, default (<110L)
│   │   ├── devices.js            # Katalog 4 perangkat + rumus geometri/fit-scale (<150L)
│   │   ├── storage.js            # Validator ketat, sanitizer & migrator mv_prefs_v2 (<170L)
│   │   └── url-guard.js          # Validator skema URL preview & fallback aman (<90L)
│   ├── background/
│   │   ├── dnr-manager.js        # Session DNR rules per tabId + orphan sweep (<150L)
│   │   ├── reload-client.js      # Dev-only long-poll watcher client (<90L)
│   │   └── service-worker.js     # Command/action/contextMenu/IPC router (<240L)
│   ├── studio/
│   │   ├── icons.js              # Inline SVG solid 24x24 (fill=currentColor) (<120L)
│   │   ├── template.js           # Builder DOM topbar, sasis, <dialog> modal (<250L)
│   │   ├── controller.js         # State UI, shortcut, rAF resize, modal (<260L)
│   │   └── studio.css            # 100% Borderless Solid Matte Dark+Light (<280L)
│   ├── content/
│   │   └── overlay.js            # Adapter overlay Shadow DOM di tab host (<120L)
│   ├── pages/
│   │   ├── preview.html          # Shell standalone minimal (<35L)
│   │   └── preview.js            # Adapter standalone Shadow DOM (<120L)
│   └── touch/
│       ├── subframe.js           # Drag-scroll, momentum, TouchEvent, live toggle (<240L)
│       └── main-world-shim.js    # Shim ontouchstart & maxTouchPoints (<75L)
├── scripts/
│   ├── check.sh                  # Gate portabel (syntax, test, CSS, <300L, OPSEC)
│   └── generate_icons.py         # Generator ikon eksisting (dipertahankan)
└── tests/
    ├── devices.test.js           # Uji geometri 1:1, radius konsentris, fit-scale
    ├── storage.test.js           # Uji migrasi v1->v2, strict patch & korup recovery
    ├── security.test.js          # Uji url-guard, DNR lifecycle, orphan sweep, IPC
    └── breakit.test.js           # Uji merusak (payload cacat, field asing, batas)
```

### Kontrak IPC (`chrome.runtime.sendMessage` / `chrome.tabs.sendMessage`)
Seluruh respons wajib berbentuk `{ ok: true, data }` atau `{ ok: false, code, message }`:
- `MV_TOGGLE_OVERLAY` (SW -> Tab frame 0): `{ action, cssText, prefs, version }` -> `{ ok: true, data: { mounted: boolean } }`. Jika `mounted: false`, SW langsung hapus session DNR rule `tabId`.
- `MV_REGISTER_STANDALONE` (Preview -> SW): `{ action }` -> SW pasang session DNR rule untuk `sender.tab.id` & kembalikan `{ ok: true, data: { cssText, prefs, version, ruleId } }`.
- `MV_OVERLAY_CLOSED` (Overlay/Preview -> SW): `{ action }` -> SW hapus session DNR rule `sender.tab.id` & entri `mv_active_tabs`.
- `MV_SYNC_SUBFRAME` (Overlay/Preview -> SW): `{ action, touchMode: boolean }` -> SW injeksikan `subframe.js` (ISOLATED) + `main-world-shim.js` (MAIN) pada `allFrames: true` untuk `sender.tab.id`, lalu kirim `MV_TOUCH_STATE`.
- `MV_TOUCH_STATE` (SW -> Tab frames): `{ action, enabled: boolean }` -> subframe `__mv_studio_viewport__` aktifkan/matikan simulasi touch live.
- **Kontrak HTTP `dev-watcher.js`** (`127.0.0.1:8897` saja): `GET /ping` -> `200`, `GET /wait-reload` -> `200` (`{ reload, file }`), `OPTIONS *` -> `204`, metode lain -> `405` (`{ error: 'METHOD_NOT_ALLOWED' }`), path lain -> `404` (`{ error: 'NOT_FOUND' }`).

## 5. Skema State & Strategi Migrasi Data
Tidak ada database SQL; seluruh state tersimpan lokal via Chromium Storage API:
- **`chrome.storage.local` (`mv_prefs_v2`)**:
  - `schemaVersion`: `2` (integer konstan)
  - `theme`: `'dark' | 'light'` (default `'dark'`)
  - `device`: `'iphone15pro' | 'galaxys24' | 'iphonese' | 'ipadmini'` (default `'iphone15pro'`)
  - `scaleMode`: `'fit' | '1.0'` (default `'fit'`)
  - `landscape`: `boolean` (default `false`)
  - `touchMode`: `boolean` (default `true`)
- **`chrome.storage.session` (`mv_active_tabs`)**: Map `{ [String(tabId)]: { ruleId: number, mode: 'overlay' | 'standalone', openedAt: number } }` agar status tab aktif bertahan saat Service Worker sleep.
- **Migrasi Otomatis dari Legacy v1.x (Zero Data Loss)**:
  1. Saat `loadPrefs()` berjalan dan `mv_prefs_v2` belum ada, baca key lama `['mv_theme', 'mv_device', 'mv_scale_mode', 'mv_landscape', 'mv_touch_mode']` dari `chrome.storage.local`.
  2. Konversi string `'true'`/`'false'` ke boolean, jalankan `sanitizeStoredPrefs()` (nilai korup per-field fallback ke default aman), lalu tulis ke `mv_prefs_v2` secara atomik.
  3. Key lama dibiarkan read-only agar rollback ke `v1.16.0-legacy` tetap aman; `localStorage` situs host tidak lagi dibaca maupun ditulis.
- **Strategi Isolasi & Zero-Downtime Cutover**:
  - Direktori produksi aktif `./` dan PM2 `mv-watcher` tetap online sepanjang Fase 1-4.
  - Fase 1 menandai commit produksi saat ini dengan git tag `v1.16.0-legacy`, lalu membangun v2.0 di git worktree terisolasi (`../mobile-view-v2`, branch `v2-cleanroom`).
  - Cutover di Fase 5 via fast-forward merge ke `master` + `pm2 restart mv-watcher` + verifikasi `/ping` & reload ekstensi.

## 6. Aturan Bisnis, Formula & Kriteria Penerimaan
- **Formula Geometri 1:1 & Sasis**:
  - `screenW = isLandscape ? dev.height : dev.width`, `screenH = isLandscape ? dev.width : dev.height`.
  - `frameW = screenW + (2 * dev.bezel)`, `frameH = screenH + (2 * dev.bezel)`.
  - `R_outer = dev.radius + dev.bezel` (konsentris eksak dengan kaca layar `R_inner = dev.radius`).
  - `fitScale = clamp(min(max(80, innerHeight - 96) / frameH, max(80, innerWidth - 32) / frameW), 0.15, 1.0)` dibulatkan 3 desimal.
  - Tombol hardware sasis: untuk `platform !== 'tablet'`, render 4 tombol matte luar bezel (mute, vol+, vol-, power) pada sisi kiri/kanan saat portrait dan atas/bawah saat landscape; untuk `tablet`, render `0` tombol samping.
- **Daftar Perangkat Terkunci**:
  - `iphone15pro`: `393x852`, `bezel=6`, `radius=19`, `platform='ios'`
  - `galaxys24`: `360x780`, `bezel=5`, `radius=18`, `platform='android'`
  - `iphonese`: `375x667`, `bezel=7`, `radius=14`, `platform='ios'`
  - `ipadmini`: `768x1024`, `bezel=8`, `radius=20`, `platform='tablet'`
- **Perilaku Aksi Inti**:
  - **Reload**: menyetel ulang `iframe.src = currentUrl` (aman lintas-origin dan otomatis memicu `load` -> `MV_SYNC_SUBFRAME`).
  - **Tutup / `Esc` (saat modal tertutup)**: mode overlay melepas `#mv-studio-host`, memulihkan `overflow` pada `html`/`body`, lalu kirim `MV_OVERLAY_CLOSED`; mode standalone kirim `MV_OVERLAY_CLOSED` lalu jalankan `history.length > 1 ? history.back() : window.close()`.
  - **Modal `<dialog>`**: Tab 1 (*Preferensi Bawaan*) memuat 5 kontrol (Tema, Perangkat, Skala Zoom, Orientasi, Simulasi Touchscreen) auto-save instan tanpa tombol Submit/Confirm; Tab 2 (*Tentang & Changelog*) membaca versi dinamis dari `chrome.runtime.getManifest().version`, deskripsi, kredit Cak Hizam Nahari / Megapass Intra Solusindo, tautan GitHub, dan catatan rilis v2.0.0.
- **Kriteria Penerimaan Bernomor (Wajib Teruji)**:
  1. `AC-01` **Geometri 1:1**: Setiap preset menghasilkan `iframe` persis `screenW x screenH`, sasis `frameW x frameH`, `R_outer = R_inner + bezel`, dan jumlah tombol hardware sesuai `platform` pada portrait & landscape.
  2. `AC-02` **Fit-Scale Non-Fullscreen**: `calculateFitScale` mengembalikan nilai `[0.15, 1.0]` bebas `NaN`/`Infinity` untuk input normal, jendela sempit `<100px`, hingga input `0`/negatif.
  3. `AC-03` **Kontrak Validasi vs Migrasi Pref**: `validatePrefPatch(patch)` bersifat **ketat** (menolak field asing seperti `isAdmin` atau nilai di luar enum dengan `{ ok: false, code: 'ERR_INVALID_PREF' }` tanpa menulis storage); `sanitizeStoredPrefs()` / `migrateLegacyPrefs()` bersifat **resilien** (migrasi `mv_*` ke `mv_prefs_v2` dan fallback per-field untuk nilai korup).
  4. `AC-04` **URL Guard Standalone**: Input kosong/missing/`'about:blank'` menghasilkan `{ ok: true, url: 'https://google.com', defaulted: true }`; input non-kosong wajib ber-skema eksplisit `http:`, `https:`, atau `file:`; skema lain (`javascript:`, `data:`, `chrome:`, `edge:`, `blob:`) atau string tanpa skema valid ditolak dengan `{ ok: false, code: 'ERR_INVALID_URL', fallbackUrl: 'https://google.com' }`.
  5. `AC-05` **Tab-Scoped DNR Lifecycle**: Pembukaan overlay atau standalone pada `tabId` memasang tepat 1 session rule deterministik (`id = 10000 + tabId`, `tabIds: [tabId]`, `resourceTypes: ['sub_frame']`, hapus `x-frame-options`/`frame-options`/`content-security-policy`); penutupan overlay/tab menghapus rule tersebut (`0` tersisa); orphan sweep menghapus rule yatim; kegagalan DNR mengembalikan `{ ok: false, code: 'ERR_DNR_SYNC_FAILED' }`.
  6. `AC-06` **Zero Pollution Saat Idle**: `manifest.json` memiliki `0` static `content_scripts`, `0` static `declarative_net_request`, dan `0` `web_accessible_resources`; tab biasa & iframe pihak ketiga tidak terinjeksi CSS/JS apa pun.
  7. `AC-07` **Live Touch Toggle**: Toggle `Touch` atau `S` menyiarkan `MV_TOUCH_STATE` ke iframe `window.name === '__mv_studio_viewport__'` dan meneruskan event `__mv_touch_toggle__` ke MAIN world; saat `false`, style kursor dilepas, drag-hijack nonaktif, dan `maxTouchPoints` dipulihkan tanpa reload iframe; saat `true`, drag `>4px` menggulir dengan momentum `0.92` dan menekan `click` palsu.
  8. `AC-08` **Shortcut Guard**: `R`, `S`, `T`, `,` diabaikan saat fokus berada di `INPUT`/`TEXTAREA`/`contentEditable` atau modifier `Ctrl`/`Meta`/`Alt` aktif; `Esc` menutup `<dialog>` lebih dulu sebelum menutup studio.
  9. `AC-09` **IPC & Watcher Error Contract**: Aksi IPC asing -> `{ ok: false, code: 'ERR_UNKNOWN_ACTION' }`; tab tak didukung/injeksi ditolak -> `{ ok: false, code: 'ERR_UNSUPPORTED_TAB' }` + fallback standalone; `dev-watcher.js` -> `405` untuk `POST /ping` dan `404` untuk path asing.
  10. `AC-10` **Offline & CSS Purity**: `src/studio/studio.css` memiliki `0` `!important`, `0` `@import` eksternal, `0` `backdrop-filter`, `0` `box-shadow`, `0` `border:`.

## 7. Standar UI/UX (100% Borderless Solid Matte)
- **Palet Dual Theme Terverifikasi Matematis (Semua Permukaan `>=1.17:1`, Semua Teks `>=5.47:1`)**:
  - **Dark Solid Matte (Default)**: Canvas `#000000`, Topbar & Modal `#181B24`, Track `#06070A`, Kontrol `#252A38`, Hover `#32394D`, Aktif `#404A64`, Sasis `#1C202B`, Teks `#F5F5F7` / `#A1A1A6`.
  - **Light Solid Matte**: Canvas `#E2E7EE`, Topbar & Modal `#FFFFFF`, Track `#D5DCE6`, Kontrol `#E8EDF4`, Hover `#CDD6E2`, Aktif `#181B23` (teks `#FFFFFF`), Sasis `#242730`, Teks `#111827` / `#4B5563`.
- **Fisika Visual, Geometri Konsentris & Ergonomi (0px Clipping)**:
  - Nol `border`, `stroke`, `outline`, `backdrop-filter`, `box-shadow`, gradien warna, stiker pil status, dot dekoratif (`.mv-dim-dot` dihapus), dan `transition-all`. Pemisahan elemen murni via kontras luminansi flat matte + step tonal hover/focus.
  - Modal memakai `<dialog>` native (pengecualian tunggal R3: `::backdrop` scrim gelap `rgba(0,0,0,0.62)`).
  - Presisi tinggi vertikal cocok 1:1 dengan `fitScale` (`96px`): Topbar full-width docked `height: 60px; padding: 5px 12px` + Canvas `padding: 18px 16px` (`60 + 36 = 96px`, lebar `16 + 16 = 32px`).
  - Radius konsentris: `.mv-track` (`padding: 3px; border-radius: 12px`) -> tombol & pill (`min-height: 44px; min-width: 44px; border-radius: 9px`, eksak `12 - 3 = 9px`); `<dialog>` (`border-radius: 18px; padding: 16px`) -> kartu/track dalam `12px` -> pill `9px`.
  - Tipografi offline: `system-ui, -apple-system, sans-serif` (lantai `12px`, isi `14px`), `ui-monospace, monospace` + `tabular-nums` khusus HUD dimensi & lencana `.mv-kbd`.
  - Ikon: inline SVG solid `24x24` (`fill="currentColor"`), tanpa kotak pembungkus warna-warni, nol emoji.
  - Responsif jendela non-fullscreen: `<=1080px` sembunyikan teks brand, `<=960px` sembunyikan label teks tombol (termasuk `#mv-touch-btn`), `<=820px` sembunyikan `.mv-kbd`, `<=640px` sembunyikan HUD dimensi; `#mv-topbar` `overflow-x: auto` tanpa memotong tombol.

## 8. Engine Touch Emulation & Dev Watcher
- **Subframe Touch Engine (`src/touch/subframe.js` + `main-world-shim.js`)**:
  - Aktif eksklusif saat `window !== window.top && window.name === '__mv_studio_viewport__'`.
  - Live toggle via pesan `MV_TOUCH_STATE` -> simpan flag `touchEnabled` + dispatch `window.dispatchEvent(new CustomEvent('__mv_touch_toggle__', { detail: { enabled } }))` ke MAIN world.
  - Saat `false`, hapus `<style id="mv-touch-cursor-style">` dan early-return seluruh pointer listener. Kursor sentuh & ripple memakai SVG flat matte solid (tanpa `feDropShadow` atau glow).
  - Fisika: `DRAG_THRESHOLD = 4px`, deteksi kontainer scroll terdekat (`overflowY`/`overflowX`), inersia `FRICTION = 0.92`, supresi `click` sekali tembak pasca-drag, dispatch native `TouchEvent` (`touchstart`/`touchmove`/`touchend`).
  - `main-world-shim.js` (MAIN world) mendengar `__mv_touch_toggle__` untuk menyetel/memulihkan `navigator.maxTouchPoints` (`5` vs nilai asli) dan `window.ontouchstart`.
- **Dev Watcher (`dev-watcher.js`)**:
  - Bind ketat `127.0.0.1:8897`. Memasang 2 watcher ringan: `fs.watch(WATCH_DIR, { recursive: false })` khusus `manifest.json` + `fs.watch(path.join(WATCH_DIR, 'src'), { recursive: true })` khusus `.js`/`.css`/`.html` (`<10` inotify watches, tidak menyentuh `.git/` atau `_metadata/`), debounce `250ms`, timeout long-poll `45s`.
  - Di `reload-client.js`, polling otomatis HANYA jalan bila `!('update_url' in chrome.runtime.getManifest())` dengan exponential backoff `3s -> 30s`.

## 9. Keamanan, Privasi & Kontrol Akses
- **Model Auth (R12)**: Ekstensi lokal 100% offline tanpa akun/server publik; tidak memerlukan login page.
- **Minimal Permission**: `activeTab`, `tabs`, `scripting`, `contextMenus`, `storage`, `declarativeNetRequest`, `host_permissions: ["<all_urls>"]`. Setiap izin dipakai ketat sesuai `PRIVACY.md`.
- **Proteksi Serangan**:
  - **Anti Global CSP Downgrade**: Aturan DNR terikat `tabIds: [tabId]` di session rules, dibersihkan saat overlay/standalone ditutup, `tabs.onRemoved`, serta orphan sweep saat `runtime.onStartup`/`onInstalled`.
  - **Anti XSS & URL Injection**: `preview.js` memvalidasi `?url=` lewat `url-guard.js`; seluruh teks dinamis (dimensi, versi manifest) ditulis via `textContent`.
  - **Zero Fingerprinting**: Nol `web_accessible_resources` dan nol panggilan domain pihak ketiga.
  - **OPSEC Publik**: Gate `./scripts/check.sh` mencakup regex OPSEC portabel bawaan + pemanggilan opsional `OPSEC_SANITIZER` (`sanitize.py`) tanpa hardcode path home OS.

## 10. Rencana Implementasi Bertahap & Phase Exit Gate
Semua fase wajib mematuhi Phase Exit Gate (exit code `0` penuh sebelum lanjut ke fase berikutnya, maks 3x iterasi perbaikan sebelum lapor operator).

- **Fase 1 - Fondasi, Isolasi Legacy & Gate `./scripts/check.sh`**:
  - Buat tag git `v1.16.0-legacy` pada `master` (produksi tetap online), buat worktree `../mobile-view-v2` (branch `v2-cleanroom`).
  - Bangun `manifest.json` v2.0, `src/shared/*` (`constants.js`, `devices.js`, `storage.js`, `url-guard.js`), unit test `tests/devices.test.js` & `tests/storage.test.js` (TDD: tulis tes dulu sesuai `AC-01..AC-04`), dan `./scripts/check.sh` (cek `node --check`, `node --test`, validasi JSON, plafon `<300L`, audit CSS `AC-10`, OPSEC portabel).
  - *Exit Gate*: `./scripts/check.sh` exit `0`, semua tes Fase 1 hijau, repo lama & PM2 `mv-watcher` tidak tersentuh.
- **Fase 2 - Kontrak Inti, Service Worker & Keamanan Tab-Scoped DNR**:
  - Bangun `src/background/dnr-manager.js`, `reload-client.js`, `service-worker.js`, serta `tests/security.test.js` (`AC-05`, `AC-06`, `AC-09`, pemulihan `chrome.storage.session`, orphan sweep, fallback standalone).
  - *Exit Gate*: `./scripts/check.sh` exit `0`, seluruh tes DNR lifecycle & IPC error code hijau.
- **Fase 3 - Antarmuka Shadow DOM & Studio Tunggal (Overlay + Standalone)**:
  - Bangun `src/studio/icons.js`, `studio.css` (100% Borderless Solid Matte Dark+Light, 0 `!important`), `template.js`, `controller.js`, adapter `src/content/overlay.js`, `src/pages/preview.html` & `preview.js`.
  - Uji shortcut (`AC-08`), `<dialog>` modal, responsif topbar, dan kemurnian CSS (`AC-10`).
  - *Exit Gate*: `./scripts/check.sh` exit `0` + verifikasi render `preview.html` via headless Chrome CDP di `/tmp/`.
- **Fase 4 - Simulator Touchscreen Terisolasi & Hardening Dev-Watcher**:
  - Bangun `src/touch/subframe.js` & `main-world-shim.js` (`AC-07`), sambungkan toggle live `MV_TOUCH_STATE` + `__mv_touch_toggle__`, dan perbarui `dev-watcher.js` (watch `manifest.json` + `src/` recursive, status `405`/`404`).
  - *Exit Gate*: `./scripts/check.sh` exit `0` + uji live toggle touch ON/OFF & drag-scroll inertia via CDP + uji HTTP `/ping`, `/wait-reload`, `POST /ping -> 405`.
- **Fase 5 - Audit Keamanan, Break-It Pass, Verifikasi Visual & Cutover Aman**:
  - Jalankan `tests/breakit.test.js` (payload IPC cacat, field asing `isAdmin`, URL berbahaya, dimensi `0`/negatif/overflow, double-toggle idempotency, simulasi gagal DNR/storage).
  - Audit visual headless Chrome CDP di `/tmp/` (Dark/Light, Portrait/Landscape, 4 perangkat, modal `<dialog>`, jendela sempit `800x600`, verifikasi 0 polusi pada tab idle), lalu hapus seluruh artefak `/tmp/`.
  - Sinkronkan `README.md`, `CHANGELOG.md`, `PRIVACY.md` (versi `2.0.0`), jalankan OPSEC scan penuh.
  - **Cutover**: merge `v2-cleanroom` ke `master`, jalankan `pm2 restart mv-watcher`, verifikasi `curl -s http://127.0.0.1:8897/ping`, lalu hapus worktree sementara. Rollback instan: `git checkout v1.16.0-legacy && pm2 restart mv-watcher`.
