# AGENTS.md — E-Kinerja Harian (Data Dukung Laporan PDF)

Aplikasi laporan kinerja harian ASN & rekap periode multi-user berbasis Google Sheets + Google Apps Script (`apps-script/Code.gs`), dengan lampiran dokumentasi foto terkompresi dan export `.pdf` resmi (A4 & F4/Folio).

## Architecture

- Backend: `apps-script/Code.gs` (Google Apps Script API), database: Google Sheets (`Users`, `Profiles`, `Activities`, `Photos`).
- Frontend (**Modular Source of Truth di `src/`**):
  - `src/html/`: entry shell `index.html` (dengan `<!-- @include ... -->`), `partials/` (`login.html`, `sidebar.html`, `topbar.html`, `mobile-nav.html`, `footer.html`), `views/` (`daily.html`, `rhk.html`, `pdf.html`, `profile.html`, `users.html`, `guide.html`), `modals/` (`activity-form.html`, `user-form.html`, `picker-popovers.html`, `lightbox.html`).
  - `src/styles/`: `fonts.html`, `base.css`, `print-pdf.css` — auto-discovered oleh `scripts/build.js`.
  - `src/js/`: modul JS mandiri (`config.js`, `state.js`, `core.js`, `router.js`, `helpers-date-crypto.js`, `helpers-storage.js`, `helpers-pdf.js`, `getters-ekinerja.js`, `actions-auth.js`, `actions-activities.js`, `actions-profile-pdf.js`, `actions-users-pickers.js`, dan `app.js` yang menggabungkan seluruh modul dengan `Object.defineProperties(..., Object.getOwnPropertyDescriptors(...))`).
- Aset Statis & PWA: `public/` (`favicon.*`, `logo*`, `manifest.json`, `sw.js`) — otomatis disalin ke `dist/` saat build.
- Dokumentasi Proyek: `docs/` (`DESIGN.md`, `prd.md`).
- Script Build & Deploy: `scripts/` (`build.js`, `build.sh`, `deploy-firebase.sh`, `deploy-firebase.bat`).
- Runtime: `google.script.run` di dalam Apps Script, else `runApi()` → `fetchFromAppsScript()` POSTing `{ action, args }` ke `WEB_APP_URLS` (header `'Content-Type': 'text/plain;charset=utf-8'`, diatur di `src/js/config.js`).
- Routing: SPA Clean URL via History API (`src/js/router.js`: `/login`, `/harian`, `/rhk`, `/pdf`, `/profil`, `/pengguna`, `/petunjuk`) dengan isolasi scroll per tab & rewrite SPA di `firebase.json`, `vercel.json`, `serve -s dist`, serta `public/sw.js`.
- `doGet()` & `doPost()` di `apps-script/Code.gs` melayani JSON API dengan whitelist `ALLOWED_ACTIONS`.

## Commands

```bash
npm install
npm run build            # scripts/build.js: src/ + public/ → dist/
npm run dev              # serve -s dist -l 5173 (SPA mode)
npm run deploy:firebase  # build & deploy to Firebase Hosting
# atau jalankan scripts/deploy-firebase.sh / scripts/deploy-firebase.bat
```

Verifikasi utama: `node --check src/js/*.js` dan `npm run build`.

## Build & deploy

- **Edit source files di `src/`** (dan aset statis di `public/`), jangan edit `dist/` secara langsung. Setelah mengubah `src/` atau `public/`, jalankan `npm run build`.
- `scripts/build.js` otomatis menyalin `public/` → `dist/` serta menggabungkan `src/styles/`, `src/js/`, dan `src/html/` menjadi `dist/index.html`.
- Hosting options:
  - **Firebase Hosting**: `firebase.json` + `.firebaserc` + `scripts/deploy-firebase.sh` / `scripts/deploy-firebase.bat`.
  - **Vercel**: `vercel.json` (`outputDirectory: "dist"`).
  - **Google Apps Script (Backend API)**: salin `apps-script/Code.gs` ke Apps Script Editor lalu deploy Web App (`/exec`).

## Environment & API layer

- `PROD_WEB_APP_URL` / `WEB_APP_URLS` di `src/js/config.js` sudah terhubung ke Web App `/exec` Google Sheets.
- Pengaturan URL database dapat diubah secara live oleh Super Admin di menu **Kelola Pengguna → Atur Koneksi Database**.

## Frontend–backend sync rules

- Setiap fungsi yang dipanggil via `runApi('name')` wajib terdaftar di `ALLOWED_ACTIONS` dalam `doPost()` pada `Code.gs`.
- Panggil `clearDataCache()` setelah setiap penulisan data di `Code.gs`.
- Kolom `Tanggal`, `WaktuMulai`, `WaktuSelesai`, dan `NIP` disimpan sebagai Plain Text (`@`) dan dikirim dengan prefix `'` untuk jam agar Google Sheets tidak mengubah `HH:mm` menjadi `1899-12-30`.

## Caching

- Backend: `CacheService.getScriptCache()` dengan prefix `EKH_`.
- Frontend: Cache lokal IndexedDB (`ekinerja_harian_v2_db`) terisolasi per `userId` agar pembukaan halaman tampil instan lalu refresh diam-diam di latar belakang; sesi disimpan di `localStorage` (`EKH_AUTH_SESSION`).

## Data model

- `Users`: `UserID`, `Username`, `PasswordHash`, `Nama`, `NIP`, `Jabatan`, `UnitKerja`, `Role`, `IsActive`, `CreatedAt`, `UpdatedAt`
- `Profiles`: `UserID`, `Nama`, `NIP`, `PangkatGolongan`, `Jabatan`, `UnitKerja`, `Instansi`, `Kota`, `NamaAtasan`, `NIPAtasan`, `PangkatAtasan`, `JabatanAtasan`, `TampilkanKop`, `KopBaris1`, `KopBaris2`, `KopAlamat`, `PaperSize`, `FontFamily`, `TampilkanTtd`, `TampilkanKolomRhk`, `TampilkanLampiranFoto`, `JudulLaporanHarian`, `JudulLaporanRekap`, `LogoDataUrl`, `TtdPegawaiDataUrl`, `TtdAtasanDataUrl`, `UpdatedAt`
- `Activities`: `ActivityID`, `UserID`, `Tanggal`, `WaktuMulai`, `WaktuSelesai`, `RHK`, `Uraian`, `Output`, `Kuantitas`, `Satuan`, `Keterangan`, `CreatedAt`, `UpdatedAt`
- `Photos`: `PhotoID`, `ActivityID`, `UserID`, `Caption`, `FileName`, `SizeKb`, `Width`, `Height`, `Chunk1`, `Chunk2`, `Chunk3`, `Chunk4`, `CreatedAt`

Relational links: `Profiles.UserID → Users.UserID`, `Activities.UserID → Users.UserID`, `Photos.ActivityID → Activities.ActivityID` & `Photos.UserID → Users.UserID`.

Business rules (enforced in `src/js/getters-ekinerja.js`, `src/js/actions-*.js`, and `Code.gs`):
- Setiap pengguna hanya bisa mengakses & mengubah dokumen miliknya sendiri; Super Admin dapat mengelola akun user dan membuka dokumen pegawai untuk supervisi/cetak PDF.
- Foto otomatis dikompresi ke JPEG `<= 172.000` karakter base64 dan dipecah 4 chunk (`Chunk1..Chunk4`) agar aman di bawah batas 50.000 karakter/sel Google Sheets.
- Seluruh input tanggal, bulan, dan jam menggunakan pemilih klik-langsung (`picker-popovers.html`).

## Conventions

- API responses: `{ success: boolean, message?: string, ... }`.
- IDs: `'PREFIX-' + Date.now()`.
- Booleans di Google Sheets disimpan sebagai teks `'TRUE'`/`'FALSE'`.
- Identitas pengembang wajib hadir: `"Dibuat oleh Mazte Projek"` di `login.html`, `sidebar.html`, dan `footer.html` (`no-print`).
