# PRD — E-Kinerja Harian (Data Dukung Laporan PDF)

## 1. Ringkasan Produk
Aplikasi web multi-user untuk mencatat laporan kinerja harian ASN/pegawai lengkap dengan lampiran dokumentasi foto terkompresi dan mencetak dokumen `.pdf` resmi (A4 & F4/Folio) untuk data dukung E-Kinerja, terhubung langsung ke backend Google Apps Script (`Code.gs`) + Google Sheets.

## 2. Peran & Hak Akses
- **Super Admin (`super_admin`)**:
  - Login dengan akun super admin (`superadmin` / `admin123` awal).
  - Mengelola pengguna (`Users`): tambah, edit, reset password, aktifkan/nonaktifkan, hapus user (beserta seluruh dokumen user tsb).
  - Membuka ruang dokumen milik pegawai lain (supervisi & export PDF) lalu kembali ke dokumen sendiri.
  - Mengatur koneksi Web App URL (`/exec`) Google Sheets.
  - Memiliki ruang dokumen harian, profil, kop surat, dan PDF sendiri.
- **Pegawai / User (`user`)**:
  - Login dengan username & password yang dibuat Super Admin.
  - Hanya mengakses dan mengelola dokumen harian, profil, kop surat, foto, dan export PDF miliknya sendiri (isolasi penuh berbasis `UserID`).
  - Dapat mengganti password sendiri di halaman Profil.

## 3. Halaman, Route & Modal
- `/login` — Halaman login bersih profesional.
- `/harian` — **Catatan Harian**: ringkasan metrik nyata (kegiatan, hari kerja, durasi, foto), filter bulan klik-langsung + pencarian, daftar kegiatan dikelompokkan per tanggal, tambah/edit/duplikat/hapus, shortcut Preview PDF hari itu.
- `/pdf` — **Preview & Export PDF**: mode **1 Hari (Harian)**, **Rentang Tanggal**, **Rekap Bulanan**, pemilih tanggal & bulan klik-langsung, format kertas **A4 / F4 Folio**, pilihan font **Times New Roman / Arial**, toggle Kop Surat / Kolom RHK / Tanda Tangan / Lampiran Foto, pratinjau dokumen langsung, tombol **Unduh PDF (.pdf)** (`jsPDF` + `jspdf-autotable`) dan **Cetak**.
- `/profil` — **Profil & Kop Surat**: identitas pegawai, atasan langsung, upload logo instansi & scan tanda tangan, judul laporan default, ganti password sendiri, backup/restore JSON.
- `/pengguna` — **Kelola Pengguna** (khusus `super_admin`): statistik akun & dokumen, tambah/edit/reset password/hapus user, buka ruang dokumen user, pengaturan koneksi Google Sheets.
- **Modals**:
  - `activity-form.html` — Form Tambah/Edit Kegiatan dengan pemilih Tanggal (kalender klik) & Jam Mulai/Selesai (preset & grid jam/menit klik), autocomplete RHK, multi-upload foto terkompresi + caption.
  - `user-form.html` — Form Tambah/Edit/Reset Password Pengguna oleh Super Admin.
  - `lightbox.html` — Pratinjau foto dokumentasi ukuran penuh.

## 4. Model Data (Google Sheets)
- **Users**: `UserID`, `Username`, `PasswordHash`, `Nama`, `NIP`, `Jabatan`, `UnitKerja`, `Role`, `IsActive`, `CreatedAt`, `UpdatedAt`
- **Profiles**: `UserID`, `Nama`, `NIP`, `PangkatGolongan`, `Jabatan`, `UnitKerja`, `Instansi`, `Kota`, `NamaAtasan`, `NIPAtasan`, `PangkatAtasan`, `JabatanAtasan`, `TampilkanKop`, `KopBaris1`, `KopBaris2`, `KopAlamat`, `PaperSize`, `FontFamily`, `TampilkanTtd`, `TampilkanKolomRhk`, `TampilkanLampiranFoto`, `JudulLaporanHarian`, `JudulLaporanRekap`, `LogoDataUrl`, `TtdPegawaiDataUrl`, `TtdAtasanDataUrl`, `UpdatedAt`
- **Activities**: `ActivityID`, `UserID`, `Tanggal`, `WaktuMulai`, `WaktuSelesai`, `RHK`, `Uraian`, `Output`, `Kuantitas`, `Satuan`, `Keterangan`, `CreatedAt`, `UpdatedAt`
- **Photos**: `PhotoID`, `ActivityID`, `UserID`, `Caption`, `FileName`, `SizeKb`, `Width`, `Height`, `Chunk1`, `Chunk2`, `Chunk3`, `Chunk4`, `CreatedAt`

## 5. Aturan Bisnis & Kualitas
- Nol mock data; seluruh data berasal dari Google Sheets API (`Code.gs`) dengan cache IndexedDB/localStorage instan agar halaman tampil tanpa layar loading sinkronisasi.
- Jam mulai & selesai disimpan sebagai teks murni (`HH:mm`) agar tidak pernah diubah Google Sheets menjadi `1899-12-30`.
- Seluruh input tanggal, bulan, dan jam menggunakan pemilih visual klik-langsung (tidak perlu mengetik).
- Identitas pengembang wajib: **"Dibuat oleh Mazte Projek"** di halaman login, sidebar bawah, dan footer (`no-print`).
