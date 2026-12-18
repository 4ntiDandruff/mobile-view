# Kebijakan Privasi (Privacy Policy)
**Mobile View - Device Frame Studio (v2.0.0)**

Kebijakan Privasi ini menjelaskan komitmen perlindungan data pada ekstensi browser **Mobile View - Device Frame Studio** oleh **Megapass Intra Solusindo**.

## 1. Nol Telemetri & 100% Offline
Ekstensi beroperasi sepenuhnya secara lokal di dalam browser pengguna:
- Tidak mengumpulkan data pribadi, riwayat penjelajahan, kredensial, atau isi formulir.
- Tidak mengirim request jaringan eksternal (tidak ada analitik, tracking, iklan, maupun pemuatan font CDN pihak ketiga).
- Tidak menjual atau membagikan data apa pun kepada pihak ketiga.

## 2. Justifikasi Izin Browser
- `storage`: Menyimpan preferensi lokal (`mv_prefs_v2` di `chrome.storage.local`) dan daftar tab aktif sementara (`mv_active_tabs` di `chrome.storage.session`). Tidak menulis ke `localStorage` situs web pengguna.
- `activeTab` & `tabs`: Membaca URL tab aktif saat pengguna memicu `Alt+M`, klik ikon, atau menu konteks, serta membersihkan aturan sesi saat tab ditutup.
- `scripting`: Menginjeksikan antarmuka Shadow DOM dan simulator sentuh secara on-demand HANYA pada tab yang sedang dibuka pengguna (nol injeksi saat idle).
- `contextMenus`: Menambahkan entri klik kanan "Toggle Mobile View (Alt+M)".
- `declarativeNetRequest`: Memasang aturan sesi (`updateSessionRules`) yang terikat ketat pada `tabIds: [tabId]` aktif untuk melepas `X-Frame-Options`, `Frame-Options`, dan `Content-Security-Policy` pada `sub_frame` selama pratinjau dibuka, lalu menghapusnya otomatis saat ditutup.
- `host_permissions` (`<all_urls>`): Memungkinkan pratinjau responsif pada domain publik maupun server pengembangan lokal yang dibuka pengguna.

## 3. Kontak & Audit Terbuka
- Pengembang: Cak Hizam Nahari (Megapass Intra Solusindo, Sidoarjo, Indonesia)
- Repositori: [https://github.com/4ntiDandruff/mobile-view](https://github.com/4ntiDandruff/mobile-view)
