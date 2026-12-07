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

  _buildClipboardImageFile(blob) {
    const now = new Date();
    const stamp =
      pad2(now.getDate()) +
      '-' +
      pad2(now.getMonth() + 1) +
      '-' +
      now.getFullYear() +
      '_' +
      pad2(now.getHours()) +
      '-' +
      pad2(now.getMinutes());
    const mime = blob && blob.type && blob.type.indexOf('image/') === 0 ? blob.type : 'image/png';
    const ext = mime.split('/')[1] ? mime.split('/')[1].replace('jpeg', 'jpg') : 'png';
    const name = 'Dokumentasi_' + stamp + '.' + ext;
    try {
      return new File([blob], name, { type: mime });
    } catch (e) {
      blob.name = name;
      return blob;
    }
  },

  async handleActivityModalPaste(event) {
    if (!this.activityModal.open) return;
    const cd = event && event.clipboardData;
    if (!cd) return;

    const imageFiles = [];
    if (cd.items && cd.items.length > 0) {
      for (let i = 0; i < cd.items.length; i++) {
        const item = cd.items[i];
        if (item && item.kind === 'file' && item.type && item.type.indexOf('image/') === 0) {
          const blob = item.getAsFile();
          if (blob) imageFiles.push(this._buildClipboardImageFile(blob));
        }
      }
    }
    if (imageFiles.length === 0 && cd.files && cd.files.length > 0) {
      for (let j = 0; j < cd.files.length; j++) {
        const f = cd.files[j];
        if (f && f.type && f.type.indexOf('image/') === 0) {
          imageFiles.push(this._buildClipboardImageFile(f));
        }
      }
    }

    // Do nothing if clipboard only has text so normal typing/pasting works cleanly
    if (imageFiles.length === 0) return;

    event.preventDefault();
    await this.handleActivityPhotoFiles(imageFiles);
    this.showToast(
      imageFiles.length > 1
        ? imageFiles.length + ' foto dari clipboard berhasil ditempel.'
        : 'Foto dari clipboard berhasil ditempel.'
    );
  },

  async pastePhotoFromClipboardButton() {
    if (!navigator.clipboard || typeof navigator.clipboard.read !== 'function') {
      this.showToast('Tekan Ctrl+V langsung di keyboard untuk menempel foto dari clipboard.', 'error');
      return;
    }

    try {
      const clipboardItems = await navigator.clipboard.read();
      const imageFiles = [];
      for (let i = 0; i < clipboardItems.length; i++) {
        const item = clipboardItems[i];
        const imgType = (item.types || []).find(function (t) {
          return t.indexOf('image/') === 0;
        });
        if (imgType) {
          const blob = await item.getType(imgType);
          if (blob) imageFiles.push(this._buildClipboardImageFile(blob));
        }
      }

      if (imageFiles.length === 0) {
        this.showToast('Tidak ada gambar di clipboard. Salin gambar / screenshot dulu lalu coba lagi.', 'error');
        return;
      }

      await this.handleActivityPhotoFiles(imageFiles);
      this.showToast(
        imageFiles.length > 1
          ? imageFiles.length + ' foto dari clipboard berhasil ditempel.'
          : 'Foto dari clipboard berhasil ditempel.'
      );
    } catch (err) {
      this.showToast('Izinkan akses clipboard atau cukup tekan Ctrl+V langsung di keyboard.', 'error');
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
    if (!activityId || this.deletingActivityId) return;
    this.deletingActivityId = activityId;
    try {
      const uid = this.workspaceOwner.id;
      await deleteActivityApi(this.session, uid, activityId);
      this.deletingActivityId = null;
      this.confirmDeleteActivityId = null;
      this.removingActivityId = activityId;
      await new Promise(function (resolve) {
        setTimeout(resolve, 280);
      });
      this.activities = this.activities.filter(function (a) {
        return a.id !== activityId;
      });
      this.removingActivityId = null;
      this.showToast('Kegiatan berhasil dihapus.');
    } catch (err) {
      this.deletingActivityId = null;
      this.removingActivityId = null;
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
    this.exportSelection.activityDate = item.tanggal || getTodayIso();
    this.exportSelection.activityId = item.id;
    this.exportSelection.singleDate = item.tanggal || getTodayIso();
    this.exportSelection.tanggalTandaTangan = item.tanggal || getTodayIso();
    this.lastExportResult = null;
    this.exportError = '';
    this.switchTab('pdf');
    this._syncSingleActivitySelectEl();
  },

  selectSingleActivityMode() {
    this.exportSelection.mode = 'single-activity';
    this.lastExportResult = null;
    this.exportError = '';
    const all = this.activities || [];
    const current = all.find((a) => a.id === this.exportSelection.activityId);
    if (current) {
      if (this.exportSelection.activityDate && this.exportSelection.activityDate !== current.tanggal) {
        this.exportSelection.activityDate = current.tanggal || getTodayIso();
      }
      this._syncSingleActivitySelectEl();
      return;
    }

    const preferredDate = this.exportSelection.singleDate || getTodayIso();
    const hasPreferred = all.some((a) => a.tanggal === preferredDate);
    if (hasPreferred) {
      this.exportSelection.activityDate = preferredDate;
    } else if (all.length > 0) {
      this.exportSelection.activityDate = all[0].tanggal || getTodayIso();
    } else {
      this.exportSelection.activityDate = preferredDate;
    }

    const opts = this.singleActivityOptions;
    if (opts.length > 0) {
      this.exportSelection.activityId = opts[0].id;
      this.exportSelection.tanggalTandaTangan = opts[0].tanggal || getTodayIso();
    } else {
      this.exportSelection.activityId = '';
    }
    this._syncSingleActivitySelectEl();
  },

  setSingleActivityDateFilter(dateIso) {
    this.exportSelection.activityDate = dateIso || '';
    this.lastExportResult = null;
    this.exportError = '';
    const opts = this.singleActivityOptions;
    if (opts.length > 0) {
      const stillValid = opts.some((a) => a.id === this.exportSelection.activityId);
      if (!stillValid) {
        this.exportSelection.activityId = opts[0].id;
      }
      const chosen = opts.find((a) => a.id === this.exportSelection.activityId) || opts[0];
      this.exportSelection.tanggalTandaTangan = (chosen && chosen.tanggal) || dateIso || getTodayIso();
    } else {
      this.exportSelection.activityId = '';
      if (dateIso) {
        this.exportSelection.tanggalTandaTangan = dateIso;
      }
    }
    this._syncSingleActivitySelectEl();
  },

  _syncSingleActivitySelectEl() {
    const self = this;
    if (typeof this.$nextTick === 'function') {
      this.$nextTick(function () {
        if (self.$refs && self.$refs.singleActivitySelect) {
          self.$refs.singleActivitySelect.value = self.exportSelection.activityId || '';
        }
      });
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
