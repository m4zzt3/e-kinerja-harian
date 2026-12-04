// ============================================================================
// ACTIONS: KEGIATAN HARIAN & LAMPIRAN FOTO
// ============================================================================

const activityActions = {
  openAddActivityModal(defaultDate) {
    this.activityModal.isEdit = false;
    this.activityModal.customRhkMode = false;
    this.activityModal.error = '';
    this.activityModal.form = {
      id: '',
      tanggal: defaultDate || getTodayIso(),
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
    };
    this.activityModal.open = true;
  },

  openEditActivityModal(item) {
    this.activityModal.isEdit = true;
    const itemRhk = String(item.rhk || '').trim();
    const inDropdown = this.rhkDropdownOptions.some(function (o) {
      return o.judul === itemRhk;
    });
    this.activityModal.customRhkMode = Boolean(itemRhk && !inDropdown);
    this.activityModal.error = '';
    this.activityModal.form = {
      id: item.id,
      tanggal: item.tanggal || getTodayIso(),
      waktuMulai: normalizeTimeHm(item.waktuMulai) || '08:00',
      waktuSelesai: normalizeTimeHm(item.waktuSelesai) || '10:00',
      rhk: itemRhk,
      uraian: item.uraian || '',
      output: item.output || '',
      kuantitas: item.kuantitas || 1,
      satuan: item.satuan || 'Dokumen',
      keterangan: item.keterangan || '',
      photos: (item.photos || []).map(function (p) {
        return Object.assign({}, p);
      }),
      createdAt: item.createdAt || '',
    };
    this.activityModal.open = true;
  },

  onActivityRhkSelectChange(val) {
    if (val === '__CUSTOM__') {
      this.activityModal.customRhkMode = true;
      this.activityModal.form.rhk = '';
      return;
    }
    this.activityModal.customRhkMode = false;
    this.activityModal.form.rhk = val;
    const matched = this.rhkList.find(function (r) {
      return r.judul === val;
    });
    if (matched && matched.satuanDefault && (!this.activityModal.isEdit || this.activityModal.form.satuan === 'Dokumen')) {
      this.activityModal.form.satuan = matched.satuanDefault;
    }
  },

  closeActivityModal() {
    this.closePicker();
    this.activityModal.open = false;
  },

  duplicateActivity(item) {
    this.activityModal.isEdit = false;
    this.activityModal.error = '';
    this.activityModal.form = {
      id: '',
      tanggal: getTodayIso(),
      waktuMulai: normalizeTimeHm(item.waktuMulai) || '08:00',
      waktuSelesai: normalizeTimeHm(item.waktuSelesai) || '10:00',
      rhk: item.rhk || '',
      uraian: item.uraian || '',
      output: item.output || '',
      kuantitas: item.kuantitas || 1,
      satuan: item.satuan || 'Dokumen',
      keterangan: item.keterangan || '',
      photos: [],
      createdAt: '',
    };
    this.activityModal.open = true;
    this.showToast('Kegiatan disalin ke tanggal hari ini. Silakan sesuaikan lalu simpan.');
  },

  async handleActivityPhotoFiles(fileList) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    this.activityModal.isUploadingPhoto = true;
    this.activityModal.error = '';
    try {
      for (let i = 0; i < files.length; i++) {
        const compressed = await compressPhotoFile(files[i]);
        this.activityModal.form.photos.push(compressed);
      }
    } catch (err) {
      this.activityModal.error = err && err.message ? err.message : 'Gagal memproses foto.';
    } finally {
      this.activityModal.isUploadingPhoto = false;
    }
  },

  removeActivityPhoto(photoId) {
    this.activityModal.form.photos = this.activityModal.form.photos.filter(function (p) {
      return p.id !== photoId;
    });
  },

  async submitActivityForm() {
    this.activityModal.error = '';
    const f = this.activityModal.form;
    if (!f.tanggal) {
      this.activityModal.error = 'Tanggal kegiatan wajib dipilih.';
      return;
    }
    if (!String(f.uraian || '').trim()) {
      this.activityModal.error = 'Uraian kegiatan wajib diisi.';
      return;
    }

    const nowIso = new Date().toISOString();
    const uid = this.workspaceOwner.id;
    const payload = {
      id: f.id || 'KEG-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      userId: uid,
      tanggal: f.tanggal,
      waktuMulai: normalizeTimeHm(f.waktuMulai),
      waktuSelesai: normalizeTimeHm(f.waktuSelesai),
      rhk: String(f.rhk || '').trim(),
      uraian: String(f.uraian || '').trim(),
      output: String(f.output || '').trim(),
      kuantitas: Math.max(1, Number(f.kuantitas) || 1),
      satuan: String(f.satuan || 'Kegiatan').trim() || 'Kegiatan',
      keterangan: String(f.keterangan || '').trim(),
      photos: (f.photos || []).map(function (p) {
        return Object.assign({}, p);
      }),
      createdAt: f.createdAt || nowIso,
      updatedAt: nowIso,
    };

    this.activityModal.isSaving = true;
    try {
      await saveActivityApi(this.session, uid, payload);
      // Optimistic local state update + silent sync
      const idx = this.activities.findIndex(function (a) {
        return a.id === payload.id;
      });
      if (idx >= 0) {
        this.activities.splice(idx, 1, payload);
      } else {
        this.activities.unshift(payload);
      }
      this.activities = sortActivitiesDesc(this.activities);
      this.closeActivityModal();
      this.showToast('Kegiatan harian berhasil disimpan.');
      void this.refreshWorkspace(true);
    } catch (err) {
      this.activityModal.error = err && err.message ? err.message : 'Gagal menyimpan kegiatan.';
    } finally {
      this.activityModal.isSaving = false;
    }
  },

  async deleteActivityById(activityId) {
    try {
      const uid = this.workspaceOwner.id;
      await deleteActivityApi(this.session, uid, activityId);
      this.activities = this.activities.filter(function (a) {
        return a.id !== activityId;
      });
      this.confirmDeleteActivityId = null;
      this.showToast('Kegiatan berhasil dihapus.');
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal menghapus kegiatan.', 'error');
    }
  },

  quickExportDate(dateIso) {
    this.exportSelection.mode = 'single-day';
    this.exportSelection.singleDate = dateIso;
    this.exportSelection.tanggalTandaTangan = dateIso;
    this.lastExportResult = null;
    this.exportError = '';
    this.switchTab('pdf');
  },

  quickExportActivity(item) {
    if (!item || !item.id) return;
    this.exportSelection.mode = 'single-activity';
    this.exportSelection.activityId = item.id;
    this.exportSelection.singleDate = item.tanggal || getTodayIso();
    this.exportSelection.tanggalTandaTangan = item.tanggal || getTodayIso();
    this.lastExportResult = null;
    this.exportError = '';
    this.switchTab('pdf');
  },

  selectSingleActivityMode() {
    this.exportSelection.mode = 'single-activity';
    this.lastExportResult = null;
    this.exportError = '';
    const exists = (this.activities || []).some(
      (a) => a.id === this.exportSelection.activityId
    );
    if (!exists && this.activities && this.activities.length > 0) {
      const first = this.activities[0];
      this.exportSelection.activityId = first.id;
      this.exportSelection.tanggalTandaTangan = first.tanggal || getTodayIso();
    }
  },

  onSingleActivitySelectChange() {
    this.lastExportResult = null;
    this.exportError = '';
    const found = (this.activities || []).find(
      (a) => a.id === this.exportSelection.activityId
    );
    if (found && found.tanggal) {
      this.exportSelection.tanggalTandaTangan = found.tanggal;
    }
  },

  openLightbox(photo) {
    this.lightboxPhoto = photo;
  },
};
