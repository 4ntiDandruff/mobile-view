# ADR 0004 - Penyimpanan Tunggal mv_prefs_v2 Berantrean Tulis dan State Sesi Terpisah

- **Status**: Accepted
- **Tanggal**: 2026-12-18
- **Bukti**: `src/shared/storage.js`, `src/background/dnr-manager.js`, `tests/storage.test.js`, commit `86c0345`, `aedf2fb`

## Konteks
Versi legacy menulis preferensi secara ganda ke `localStorage` milik domain situs host dan `chrome.storage.local`, mencemari storage situs pengguna dan memicu desinkronisasi lintas-domain. Selain itu, panggilan tulis paralel (`R` lalu `T` cepat) rawan kehilangan update, dan state tab aktif in-memory di Service Worker hilang saat SW tidur.

## Keputusan
`localStorage` situs host tidak lagi dibaca maupun ditulis. Preferensi pengguna disimpan tunggal di `chrome.storage.local` di bawah key `mv_prefs_v2` (dengan migrasi otomatis read-only dari key legacy `mv_*`, validasi ketat `validatePrefPatch`, dan antrean tulis berurutan per storage area). Daftar tab aktif dan metadata DNR disimpan di `chrome.storage.session` (`mv_active_tabs`).

## Alternatif yang Ditolak
- **Dual-write `localStorage` + `chrome.storage.local` (`v1.16.0-legacy`)**: Ditolak karena mengotori storage situs web pihak ketiga dan menimbulkan race condition antar-domain.
- **Menghapus key `mv_*` langsung saat migrasi**: Ditolak agar rollback ke tag `v1.16.0-legacy` tetap aman tanpa kehilangan setelan pengguna.

## Konsekuensi
- Zero polusi pada situs host, aman terhadap rapid toggle beruntun, dan tahan terhadap siklus tidur MV3 Service Worker.
- Key legacy `mv_*` tetap tersimpan kecil di `chrome.storage.local` hingga operator memutuskan menghapusnya di versi mendatang.

## Syarat Tinjau Ulang
Tinjau ulang saat tag rollback `v1.16.0-legacy` sudah tidak dipertahankan dan pembersihan key lama `mv_*` diinginkan.
