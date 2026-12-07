// ============================================================================
// GETTERS REAKTIF ALPINE.JS — E-KINERJA HARIAN
// (Wajib digabungkan lewat Object.getOwnPropertyDescriptors di app.js)
// ============================================================================

const ekinerjaGetters = {
  get isAuthenticated() {
    return Boolean(this.session && this.session.user && this.session.user.id);
  },

  get isSuperAdmin() {
    return Boolean(this.sessionUser && this.sessionUser.role === 'super_admin');
  },

  get isInspectingOtherUser() {
    return Boolean(
      this.sessionUser &&
        this.workspaceOwner &&
        this.workspaceOwner.id &&
        this.workspaceOwner.id !== this.sessionUser.id
    );
  },

  get isProfileIncomplete() {
    return !((this.profile && this.profile.nama && this.profile.nama.trim()) && (this.profile && this.profile.nip && this.profile.nip.trim()));
  },

  get rhkList() {
    return (this.profile && Array.isArray(this.profile.rhkList)) ? this.profile.rhkList : [];
  },

  get rhkUsageCounts() {
    const counts = {};
    (this.activities || []).forEach(function (a) {
      const key = String(a.rhk || '').trim().toLowerCase();
      if (key) counts[key] = (counts[key] || 0) + 1;
    });
    return counts;
  },

  get unregisteredPastRhks() {
    const existing = {};
    this.rhkList.forEach(function (r) {
      existing[String(r.judul || '').trim().toLowerCase()] = true;
    });
    const found = [];
    const seen = {};
    (this.activities || []).forEach(function (a) {
      const text = String(a.rhk || '').trim();
      const key = text.toLowerCase();
      if (text && !existing[key] && !seen[key]) {
        seen[key] = true;
        found.push(text);
      }
    });
    return found;
  },

  get rhkDropdownOptions() {
    const seen = {};
    const options = [];
    this.rhkList.forEach(function (r) {
      const judul = String(r.judul || '').trim();
      const key = judul.toLowerCase();
      if (judul && !seen[key]) {
        seen[key] = true;
        options.push({
          judul: judul,
          satuanDefault: r.satuanDefault || '',
          fromMaster: true,
        });
      }
    });
    // Include previously used RHKs so existing entries stay selectable
    (this.activities || []).forEach(function (a) {
      const judul = String(a.rhk || '').trim();
      const key = judul.toLowerCase();
      if (judul && !seen[key]) {
        seen[key] = true;
        options.push({
          judul: judul,
          satuanDefault: '',
          fromMaster: false,
        });
      }
    });
    return options;
  },

  get rhkSuggestions() {
    return this.rhkDropdownOptions.map(function (o) {
      return o.judul;
    });
  },

  get filteredActivities() {
    const q = String((this.dailyFilter && this.dailyFilter.search) || '').trim().toLowerCase();
    const showAll = Boolean(this.dailyFilter && this.dailyFilter.showAllMonths);
    const month = String((this.dailyFilter && this.dailyFilter.month) || '');

    return (this.activities || []).filter(function (item) {
      if (!showAll && month && String(item.tanggal || '').indexOf(month) !== 0) {
        return false;
      }
      if (!q) return true;
      return (
        String(item.uraian || '').toLowerCase().indexOf(q) !== -1 ||
        String(item.output || '').toLowerCase().indexOf(q) !== -1 ||
        String(item.rhk || '').toLowerCase().indexOf(q) !== -1 ||
        String(item.keterangan || '').toLowerCase().indexOf(q) !== -1
      );
    });
  },

  get groupedActivities() {
    const groups = {};
    this.filteredActivities.forEach(function (item) {
      const tgl = item.tanggal || '';
      if (!groups[tgl]) groups[tgl] = [];
      groups[tgl].push(item);
    });

    return Object.keys(groups)
      .sort(function (a, b) {
        return b.localeCompare(a);
      })
      .map(function (tgl) {
        const items = groups[tgl].slice().sort(function (a, b) {
          return String(a.waktuMulai || '').localeCompare(String(b.waktuMulai || ''));
        });
        let totalMinutes = 0;
        let totalPhotos = 0;
        items.forEach(function (it) {
          totalMinutes += hitungDurasiMenit(it.waktuMulai, it.waktuSelesai);
          totalPhotos += (it.photos && it.photos.length) || 0;
        });
        return {
          tanggal: tgl,
          items: items,
          totalMinutes: totalMinutes,
          totalPhotos: totalPhotos,
        };
      });
  },

  get dailyStats() {
    const list = this.filteredActivities;
    let totalFoto = 0;
    let totalMenit = 0;
    list.forEach(function (a) {
      totalFoto += (a.photos && a.photos.length) || 0;
      totalMenit += hitungDurasiMenit(a.waktuMulai, a.waktuSelesai);
    });
    return {
      totalKegiatan: list.length,
      totalHari: this.groupedActivities.length,
      totalFoto: totalFoto,
      totalMenit: totalMenit,
    };
  },

  get totalAllPhotos() {
    return (this.activities || []).reduce(function (sum, a) {
      return sum + ((a.photos && a.photos.length) || 0);
    }, 0);
  },

  get activityFormDurasi() {
    return hitungDurasiMenit(
      this.activityModal.form.waktuMulai,
      this.activityModal.form.waktuSelesai
    );
  },

  get singleActivityOptions() {
    const list = Array.isArray(this.activities) ? this.activities : [];
    const filterDate = String((this.exportSelection && this.exportSelection.activityDate) || '').trim();
    if (!filterDate) {
      return list;
    }
    return list
      .filter(function (a) {
        return a.tanggal === filterDate;
      })
      .sort(function (a, b) {
        if (a.waktuMulai !== b.waktuMulai) {
          return String(a.waktuMulai || '').localeCompare(String(b.waktuMulai || ''));
        }
        return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
      });
  },

  get filteredReport() {
    return computeFilteredReport(this.activities, this.exportSelection);
  },

  get flatReportPhotos() {
    if (!this.profile || !this.profile.tampilkanLampiranFoto) return [];
    const list = [];
    this.filteredReport.activities.forEach(function (act, idx) {
      (act.photos || []).forEach(function (p) {
        list.push({
          activityIndex: idx + 1,
          tanggal: act.tanggal,
          uraian: act.uraian,
          id: p.id,
          dataUrl: p.dataUrl,
          caption: p.caption,
        });
      });
    });
    return list;
  },

  get resolvedPhotoLayout() {
    const pref = (this.exportSelection && this.exportSelection.photoLayout) || 'auto';
    if (pref === 'full' || pref === 'medium' || pref === 'compact') return pref;
    return this.flatReportPhotos.length === 1 ? 'full' : 'medium';
  },

  get hasKopContent() {
    const p = this.profile || {};
    return (
      Boolean(p.tampilkanKop) &&
      Boolean(
        p.logoDataUrl ||
          p.logoKananDataUrl ||
          (p.kopBaris1 && p.kopBaris1.trim()) ||
          (p.kopBaris2 && p.kopBaris2.trim()) ||
          (p.kopBaris3 && p.kopBaris3.trim()) ||
          (p.kopAlamat && p.kopAlamat.trim())
      )
    );
  },

  get pdfDocumentTitle() {
    const p = this.profile || {};
    const raw = this.filteredReport.isMultiDay
      ? p.judulLaporanRekap || 'REKAPITULASI LAPORAN KINERJA HARIAN'
      : p.judulLaporanHarian || 'LAPORAN KINERJA HARIAN';
    return String(raw).toUpperCase();
  },

  get pdfSummaryLine() {
    const r = this.filteredReport;
    const parts = ['Total Kegiatan: ' + r.activities.length];
    if (r.isMultiDay) parts.push('Hari Kerja Tercatat: ' + r.uniqueDatesCount + ' hari');
    if (r.totalMinutes > 0) parts.push('Total Durasi: ' + formatDurasi(r.totalMinutes));
    if (this.profile.tampilkanLampiranFoto && r.totalPhotos > 0) {
      parts.push('Lampiran Foto: ' + r.totalPhotos + ' dokumentasi');
    }
    return parts.join('   |   ');
  },

  get pdfTempatTanggal() {
    const tgl = formatTanggalIndo(this.exportSelection.tanggalTandaTangan);
    const kota = (this.profile && this.profile.kota && this.profile.kota.trim()) || '';
    return kota ? kota + ', ' + tgl : tgl;
  },

  get filteredUsersList() {
    const q = String(this.userSearchQuery || '').trim().toLowerCase();
    if (!q) return this.usersList || [];
    return (this.usersList || []).filter(function (u) {
      return (
        String(u.nama || '').toLowerCase().indexOf(q) !== -1 ||
        String(u.username || '').toLowerCase().indexOf(q) !== -1 ||
        String(u.nip || '').toLowerCase().indexOf(q) !== -1 ||
        String(u.jabatan || '').toLowerCase().indexOf(q) !== -1 ||
        String(u.unitKerja || '').toLowerCase().indexOf(q) !== -1
      );
    });
  },

  get adminUserStats() {
    const list = this.usersList || [];
    return {
      totalUsers: list.length,
      activeUsers: list.filter(function (u) { return u.isActive; }).length,
      totalActivities: list.reduce(function (s, u) { return s + (u.activityCount || 0); }, 0),
      totalPhotos: list.reduce(function (s, u) { return s + (u.photoCount || 0); }, 0),
    };
  },

  // Picker Getters
  get pickerYearOptions() {
    const y = Number(this.picker.viewYear) || new Date().getFullYear();
    return Array.from({ length: 11 }, function (_, i) {
      return y - 5 + i;
    });
  },

  get pickerCalendarCells() {
    const y = Number(this.picker.viewYear) || new Date().getFullYear();
    const m = Number(this.picker.viewMonth) || 0;
    const firstWeekday = new Date(y, m, 1).getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const todayIso = getTodayIso();

    const cells = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const iso = y + '-' + pad2(m + 1) + '-' + pad2(day);
      cells.push({ day: day, iso: iso, isToday: iso === todayIso });
    }
    return cells;
  },

  get pickerCurrentHour() {
    const parts = String(this.picker.value || '08:00').split(':');
    return PICKER_HOURS_LIST.indexOf(parts[0]) !== -1 ? parts[0] : '08';
  },

  get pickerCurrentMinute() {
    const parts = String(this.picker.value || '08:00').split(':');
    return parts[1] && /^\d{2}$/.test(parts[1]) ? parts[1] : '00';
  },
};
