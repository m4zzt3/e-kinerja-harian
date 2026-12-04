// ============================================================================
// INITIAL STATE FACTORY — E-KINERJA HARIAN
// ============================================================================

const DEFAULT_SATUAN_OPTIONS = [
  'Dokumen',
  'Kegiatan',
  'Laporan',
  'Surat',
  'Berkas',
  'Data',
  'Layanan',
  'Materi',
  'Notulen',
  'File',
  'Unit',
];

function createDefaultProfile() {
  return {
    nama: '',
    nip: '',
    pangkatGolongan: '',
    jabatan: '',
    unitKerja: '',
    instansi: '',
    kota: '',
    ttdPegawaiDataUrl: '',

    namaAtasan: '',
    nipAtasan: '',
    pangkatAtasan: '',
    jabatanAtasan: '',
    ttdAtasanDataUrl: '',

    tampilkanKop: false,
    logoDataUrl: '',
    logoKananDataUrl: '',
    kopBaris1: '',
    kopBaris2: '',
    kopBaris3: '',
    kopAlamat: '',

    paperSize: 'a4',
    fontFamily: 'times',
    tampilkanTtd: true,
    tampilkanKolomRhk: true,
    tampilkanLampiranFoto: true,
    judulLaporanHarian: 'LAPORAN KINERJA HARIAN',
    judulLaporanRekap: 'REKAPITULASI LAPORAN KINERJA HARIAN',
    rhkList: [],
  };
}

function createInitialState() {
  const today = getTodayIso();
  const currentMonth = getCurrentMonthIso();

  return {
    // Auth & Session
    session: null,
    sessionUser: {},
    workspaceOwner: {},
    backendMode: 'sheets',

    // Login Form
    loginForm: {
      username: '',
      password: '',
      showPassword: false,
    },
    loginLoading: false,
    loginError: '',

    // Navigation, Theme & Scroll isolation
    darkMode: false,
    activeTab: 'daily',
    profileMenuOpen: false,
    _tabScrollPositions: {},
    isLoadingWorkspace: false,
    loadError: '',

    // Core Data (isolated per workspaceOwner)
    profile: createDefaultProfile(),
    profileForm: createDefaultProfile(),
    activities: [],

    // Daily Log Filter
    dailyFilter: {
      month: currentMonth,
      showAllMonths: false,
      search: '',
    },
    confirmDeleteActivityId: null,

    // Activity Modal
    satuanOptions: DEFAULT_SATUAN_OPTIONS,
    activityModal: {
      open: false,
      isEdit: false,
      isSaving: false,
      isUploadingPhoto: false,
      isDragOver: false,
      customRhkMode: false,
      error: '',
      form: {
        id: '',
        tanggal: today,
        waktuMulai: '08:00',
        waktuSelesai: '10:00',
        rhk: '',
        uraian: '',
        output: '',
        kuantitas: 1,
        satuan: 'Dokumen',
        keterangan: '',
        photos: [],
        createdAt: '',
      },
    },

    // PDF Export Selection
    exportSelection: {
      mode: 'single-day',
      singleDate: today,
      activityId: '',
      startDate: currentMonth + '-01',
      endDate: today,
      month: currentMonth,
      tanggalTandaTangan: today,
      photoLayout: (typeof localStorage !== 'undefined' && localStorage.getItem('EKH_PHOTO_LAYOUT')) || 'auto',
    },
    isExportingPdf: false,
    lastExportResult: null,
    exportError: '',

    // Master RHK Form
    rhkForm: {
      id: '',
      judul: '',
      indikator: '',
      satuanDefault: '',
    },
    isSavingRhk: false,
    confirmDeleteRhkId: null,

    // Profile & Password & Backup
    isSavingProfile: false,
    isSyncingKop: false,
    isSyncingAtasan: false,
    passwordForm: {
      oldPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
    isChangingPassword: false,
    restoreMode: 'merge',
    confirmResetActivities: false,

    // Super Admin Users
    usersList: [],
    isLoadingUsers: false,
    userSearchQuery: '',
    confirmDeleteUserId: null,
    userModal: {
      open: false,
      isEdit: false,
      isSaving: false,
      error: '',
      form: {
        id: '',
        username: '',
        password: '',
        nama: '',
        nip: '',
        jabatan: '',
        unitKerja: '',
        role: 'user',
        isActive: true,
        copyKopFromAdmin: true,
      },
    },

    // Super Admin Database Connection Config
    showSheetsConfig: false,
    draftWebAppUrl: '',
    isTestingSheets: false,
    sheetsFeedback: null,

    // Global Click-to-Pick Date/Time/Month Popover
    bulanPendekList: BULAN_PENDEK_ID,
    bulanPanjangList: BULAN_PANJANG_ID,
    hariPendekList: HARI_PENDEK_ID,
    quickTimePresets: QUICK_TIME_PRESETS,
    pickerHoursList: PICKER_HOURS_LIST,
    pickerMinutesList: PICKER_MINUTES_LIST,
    picker: {
      type: null, // 'date' | 'time' | 'month' | null
      value: '',
      viewYear: new Date().getFullYear(),
      viewMonth: new Date().getMonth(),
      top: 0,
      left: 0,
      width: 300,
      onSelect: null,
    },

    // Lightbox & Toast
    lightboxPhoto: null,
    toast: null,
    _toastTimer: null,
  };
}
