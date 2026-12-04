# DESIGN.md — E-Kinerja Harian (Data Dukung Laporan PDF)

## 1. Identitas & Karakter Visual
- **Produk:** E-Kinerja Harian — Aplikasi laporan kinerja harian ASN, manajemen RHK, lampiran foto terkompresi, dan export PDF resmi A4/F4.
- **Kepribadian:** Resmi, tenang, editorial-administratif, berwibawa namun tetap hangat dan cepat dipakai harian di kantor maupun HP.
- **Anti-Slop Dials:** ENERGY 2 (tenang-profesional) / RHYTHM 2 (hierarki dokumen & kartu yang bernapas) / MOTION 2 (transisi enter-only ringan 150–200ms).

## 2. Token Warna (Terverifikasi WCAG AA/AAA via `contrast-check.py`)

### Light Mode (Default)
- **Canvas Background (`bg`):** `#f4f3ef` (warm administrative paper)
- **Surface (`surface`):** `#ffffff`
- **Surface-2 (`surface-2`):** `#f8f7f4`
- **Primary Brand (`brand-700`):** `#195242` (deep institutional emerald)
- **Primary Hover (`brand-800`):** `#164236`
- **Primary Soft (`brand-50`):** `#eff6f3`
- **Accent Badge (`amber-600`):** `#d97706` (hanya untuk aksen ikon/peringatan)
- **Text Primary (`ink`):** `#181c1a` (rasio `17.22:1` di `#ffffff`, `15.50:1` di `#f4f3ef` — PASS)
- **Text Secondary:** `#57534e` (rasio `7.63:1` di `#ffffff` — PASS)
- **Text on Brand:** `#ffffff` di `#195242` (rasio `9.02:1` — PASS)

### Dark Mode (`html.dark`, tersimpan di `localStorage.theme`)
- **Canvas Background:** `#0d1210`
- **Surface:** `#151c19`
- **Surface-2:** `#1c2622`
- **Border:** `#293731`
- **Text Primary:** `#f1f5f3` (rasio `17.19:1` di `#0d1210`, `15.75:1` di `#151c19` — PASS)
- **Text Secondary:** `#a8b3ae` (rasio `8.02:1` di `#151c19` — PASS)
- **Hero Panel:** `#13372d` dengan teks `#d7ebe2` (rasio `10.47:1` — PASS)
- **Catatan Penting:** Lembar **Preview Dokumen PDF (`.print-sheet`)** selalu tetap berwarna kertas putih `#ffffff` dengan tinta `#141716` meskipun Dark Mode aktif agar pratinjau akurat 1:1 dengan hasil cetak/PDF.

## 3. Tipografi
- **UI Sans:** `Plus Jakarta Sans`, system-ui, sans-serif
- **Dokumen Resmi / Print:** `Times New Roman` / `Source Serif 4`, Georgia, serif (opsional Arial/Helvetica)
- **Monospace (NIP, Jam, Statistik, Username):** `JetBrains Mono`, ui-monospace, monospace

## 4. Radius & Elevasi
- **Radius:** `sm 8px` (`rounded-lg`) / `md 12px` (`rounded-xl`) / `lg 16px` (`rounded-2xl`) / `full 9999px`
- **Shadow:** `--shadow-soft` untuk kartu data, `--shadow-sheet` untuk lembar dokumen PDF & kartu login.

## 5. Rules to Never Break
1. **NOL mock data** — seluruh statistik, daftar kegiatan, profil, RHK, dan pengguna berasal dari Google Sheets (`Code.gs`) atau cache lokal aktual pengguna.
2. **Tailwind v3 stable (`cdn.tailwindcss.com` + `tailwind.config`)** dengan `darkMode: 'class'`.
3. **Lembar preview PDF selalu putih** di Light maupun Dark Mode agar WYSIWYG.
4. **Sidebar terkunci diam** (`sticky top-0 h-screen`) pada desktop; profil & pengatur tema berada di topbar kanan atas.
5. **Credit pengembang wajib** `"Dibuat oleh Mazte Projek"` di halaman login, bawah sidebar, dan footer (`no-print`).
