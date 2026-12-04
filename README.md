# E-Kinerja Harian — Data Dukung Laporan PDF

Aplikasi web multi-user untuk mencatat laporan kinerja harian ASN/pegawai, mengelola daftar RHK, melampirkan dokumentasi foto terkompresi, dan mengekspor dokumen `.pdf` resmi (**A4** & **F4/Folio**) berbasis **Google Sheets + Google Apps Script (`Code.gs`)** dengan arsitektur modular **Mazte Web Dev** (Alpine.js + Tailwind CSS v3 + `build.js`).

## Fitur Utama
- **Login Multi-User & Panel Super Admin**: isolasi penuh data, profil, RHK, kegiatan, dan foto per `UserID`.
- **Daftar RHK (`/rhk`)**: master RHK per pengguna yang langsung muncul sebagai pilihan dropdown di form Catat Kegiatan.
- **Catatan Kegiatan Harian (`/harian`)**: pemilih tanggal, bulan, dan jam klik-langsung, upload multi-foto otomatis terkompresi, duplikat kegiatan, dan aksi **PDF per Kegiatan**.
- **Preview & Export PDF (`/pdf`)**: mode **Per Kegiatan**, **1 Hari**, **Rentang Tanggal**, dan **Rekap Bulanan**; mendukung **A4 & F4/Folio**, **Kop Surat 3 baris + Logo**, blok **Tanda Tangan + scan TTD**, dan halaman **Lampiran Dokumentasi Foto**.
- **Profil, Kop Surat & Backup (`/profil`)**: simpan profil otomatis, ganti password sendiri, dan backup/restore `.json`.

## Menjalankan di PC Baru
```bash
git clone git@github.com:m4zzt3/e-kinerja-harian.git
cd e-kinerja-harian
npm install
npm run build   # src/ -> Index.html, Stylesheet.html, JavaScript.html & dist/
npm run dev     # jalankan live server lokal di http://localhost:5173
```

## Deploy
- **Firebase Hosting**: `npm run deploy:firebase` (atau `deploy-firebase.sh` / `deploy-firebase.bat`)
- **Vercel**: import repo ini (sudah ada `vercel.json` dengan `outputDirectory: "dist"`)
- **Google Apps Script**: salin `Code.gs`, `Index.html`, `Stylesheet.html`, `JavaScript.html` ke Apps Script Editor.

---
*Dibuat oleh Mazte Projek*
