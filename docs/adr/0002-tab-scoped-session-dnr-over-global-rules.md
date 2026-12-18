# ADR 0002 - Aturan DNR Sesi Terikat Tab Menggantikan rules.json Global

- **Status**: Accepted
- **Tanggal**: 2026-12-18
- **Bukti**: `src/background/dnr-manager.js`, `src/background/service-worker.js`, `tests/security.test.js`, commit `b344ed6`, `aedf2fb`

## Konteks
Versi legacy memakai berkas statis `rules.json` yang selalu aktif (`enabled: true`) pada `urlFilter: "*"` untuk menghapus `X-Frame-Options`, `Frame-Options`, dan `Content-Security-Policy` di semua `sub_frame` seluruh browser, termasuk tab perbankan dan email meski Mobile View sedang tidak aktif.

## Keputusan
Seluruh aturan statis `declarative_net_request` dihapus. `src/background/dnr-manager.js` memasang aturan sesi dinamis (`updateSessionRules`) dengan ID deterministik `10000 + tabId` dan `condition: { tabIds: [tabId], resourceTypes: ['sub_frame'] }` hanya saat overlay atau standalone `preview.html` aktif, lalu menghapusnya saat ditutup, di `tabs.onRemoved`, serta melalui *orphan sweep* saat `onStartup`/`onInstalled`.

## Alternatif yang Ditolak
- **`rules.json` statis global (`v1.16.0-legacy`)**: Ditolak karena melemahkan proteksi anti-clickjacking dan CSP secara permanen di seluruh browser.
- **Penomoran `ruleId` memakai counter in-memory**: Ditolak karena counter hilang saat MV3 Service Worker tertidur, rawan meninggalkan aturan yatim.

## Konsekuensi
- Permukaan risiko penurunan header keamanan terkunci ketat pada satu `tabId` selama sesi pratinjau berlangsung.
- Pemasangan aturan harus selesai sebelum `iframe.src` dimuat (diatur via urutan `enableTabDnr` sebelum `MV_TOGGLE_OVERLAY` dan `MV_REGISTER_STANDALONE`).

## Syarat Tinjau Ulang
Tinjau ulang jika Chromium menambah batas maksimum session rules di bawah jumlah tab aktif realistis atau menyediakan API DNR khusus per-frame.
