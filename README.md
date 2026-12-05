# E-Kinerja Harian — Data Dukung Laporan PDF

Aplikasi web multi-user untuk mencatat laporan kinerja harian ASN/pegawai, mengelola daftar RHK, melampirkan dokumentasi foto terkompresi, dan mengekspor dokumen `.pdf` resmi (**A4** & **F4/Folio**) berbasis **Google Sheets + Google Apps Script (`apps-script/Code.gs`)** dengan arsitektur modular **Mazte Web Dev** (Alpine.js + Tailwind CSS v3 + `scripts/build.js`).

## Struktur Proyek
```text
e-kinerja-harian/
├── apps-script/       # Backend API Google Apps Script (Code.gs)
├── docs/              # Dokumentasi desain & spesifikasi (DESIGN.md, prd.md)
├── public/            # Aset statis PWA, favicon, logo, manifest.json, sw.js
├── scripts/           # Script build & deploy (build.js, build.sh, deploy-firebase.*)
├── src/               # Source modular frontend (html/, js/, styles/)
├── .firebaserc        # Konfigurasi project Firebase Hosting
├── AGENTS.md          # Panduan arsitektur & konvensi pengembangan
├── firebase.json      # Routing SPA & public directory (dist/)
├── package.json       # Script npm (build, dev, deploy:firebase)
└── vercel.json        # Konfigurasi deploy Vercel (outputDirectory: dist)
```

## Fitur Utama
- **Login Multi-User & Panel Super Admin**: isolasi penuh data, profil, RHK, kegiatan, dan foto per `UserID`.
- **Daftar RHK (`/rhk`)**: master RHK per pengguna (mendukung input manual & impor dari catatan terdahulu).
- **Catatan Kegiatan Harian (`/harian`)**: pemilih tanggal, bulan, dan jam klik-langsung, upload/paste (`Ctrl+V`) multi-foto otomatis terkompresi, duplikat kegiatan, dan aksi **PDF per Kegiatan**.
- **Preview & Export PDF (`/pdf`)**: mode **Per Kegiatan**, **1 Hari**, **Rentang Tanggal**, dan **Rekap Bulanan**; mendukung **A4 & F4/Folio**, **Kop Surat 3 baris + Logo**, blok **Tanda Tangan + Stempel interaktif**, dan halaman **Lampiran Dokumentasi Foto**.
- **Profil, Kop Surat & Backup (`/profil`)**: simpan profil otomatis, sinkron Kop & Atasan dari Admin, ganti password, dan backup/restore `.json`.
- **Petunjuk & Tutorial (`/petunjuk`)**: panduan penggunaan interaktif di sidebar (PC) dan dropdown profil (mobile).

## Menjalankan di PC Baru
```bash
git clone https://github.com/m4zzt3/e-kinerja-harian.git
cd e-kinerja-harian
npm install
npm run build   # compile src/ + public/ -> dist/
npm run dev     # jalankan live server lokal di http://localhost:5173
```

## Deploy
- **Firebase Hosting**: `npm run deploy:firebase` (atau `scripts/deploy-firebase.sh` / `scripts/deploy-firebase.bat`)
- **Vercel**: import repo ini (sudah ada `vercel.json` dengan `outputDirectory: "dist"`)
- **Google Apps Script (Backend API)**: salin [apps-script/Code.gs](apps-script/Code.gs) ke Google Apps Script Editor lalu deploy sebagai Web App (`/exec`).

---
*Dibuat oleh Mazte Projek*
