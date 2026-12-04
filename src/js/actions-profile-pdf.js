// ============================================================================
// ACTIONS: PROFIL, KOP SURAT, EXPORT PDF & BACKUP JSON
// ============================================================================

const profilePdfActions = {
  async uploadProfileAsset(event, fieldName) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;
    try {
      const dataUrl = await readOriginalAsset(file);
      this.profileForm[fieldName] = dataUrl;
      this.showToast('Gambar berhasil diunggah tanpa kompresi. Klik "Simpan Profil" untuk menyimpan.');
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal memproses gambar.', 'error');
    } finally {
      if (event && event.target) event.target.value = '';
    }
  },

  async syncKopFromAdmin() {
    this.isSyncingKop = true;
    try {
      const adminKop = await fetchAdminKopTemplateApi(this.session);
      const hasAnyKop = Boolean(
        adminKop.kopBaris1 ||
          adminKop.kopBaris2 ||
          adminKop.kopBaris3 ||
          adminKop.kopAlamat ||
          adminKop.logoDataUrl ||
          adminKop.logoKananDataUrl
      );
      if (!hasAnyKop) {
        this.showToast('Super Admin belum mengisi pengaturan Kop Surat.', 'error');
        return;
      }

      this.profileForm.tampilkanKop = Boolean(adminKop.tampilkanKop);
      this.profileForm.kopBaris1 = adminKop.kopBaris1 || '';
      this.profileForm.kopBaris2 = adminKop.kopBaris2 || '';
      this.profileForm.kopBaris3 = adminKop.kopBaris3 || '';
      this.profileForm.kopAlamat = adminKop.kopAlamat || '';
      this.profileForm.logoDataUrl = adminKop.logoDataUrl || '';
      this.profileForm.logoKananDataUrl = adminKop.logoKananDataUrl || '';
      if (!String(this.profileForm.instansi || '').trim() && adminKop.instansi) {
        this.profileForm.instansi = adminKop.instansi;
      }
      if (!String(this.profileForm.kota || '').trim() && adminKop.kota) {
        this.profileForm.kota = adminKop.kota;
      }

      const next = Object.assign(createDefaultProfile(), this.profileForm, {
        rhkList: this.rhkList,
      });
      await saveProfileApi(this.session, this.workspaceOwner.id, next);
      this.profile = Object.assign(createDefaultProfile(), next);
      this.profileForm = Object.assign(createDefaultProfile(), next);
      this.showToast('Kop Surat & Logo berhasil disinkronkan dari Admin!');
    } catch (err) {
      const rawMsg = err && err.message ? err.message : 'Gagal sinkron Kop Surat dari Admin.';
      if (rawMsg.indexOf('tidak diizinkan') !== -1 || rawMsg.indexOf('getAdminKopTemplate') !== -1) {
        this.showToast('Update Code.gs di Apps Script (Deploy -> Manage deployments -> New version) agar tombol sinkron aktif.', 'error');
      } else {
        this.showToast(rawMsg, 'error');
      }
    } finally {
      this.isSyncingKop = false;
    }
  },

  async syncAtasanFromAdmin() {
    this.isSyncingAtasan = true;
    try {
      let adminData = await fetchAdminKopTemplateApi(this.session);

      // Fallback otomatis jika Super Admin membuka profil user lain & Code.gs belum diredeploy
      if (!adminData._hasAtasanSchema && this.isSuperAdmin) {
        const ownWs = await fetchUserWorkspaceApi(this.session, this.sessionUser.id);
        if (ownWs && ownWs.profile) {
          adminData = ownWs.profile;
          adminData._hasAtasanSchema = true;
        }
      }

      if (adminData._hasAtasanSchema === false) {
        this.showToast(
          'Apps Script perlu di-update ke Code.gs terbaru (Deploy -> Manage deployments -> Edit -> New version) agar Sinkron Atasan aktif untuk user.',
          'error'
        );
        return;
      }

      const hasAtasan = Boolean(
        adminData.namaAtasan ||
          adminData.nipAtasan ||
          adminData.jabatanAtasan ||
          adminData.ttdAtasanDataUrl ||
          adminData.stempelDataUrl
      );
      if (!hasAtasan) {
        this.showToast('Super Admin belum mengisi data Atasan Langsung di profilnya.', 'error');
        return;
      }

      this.profileForm.namaAtasan = adminData.namaAtasan || '';
      this.profileForm.nipAtasan = adminData.nipAtasan || '';
      this.profileForm.jabatanAtasan = adminData.jabatanAtasan || '';
      this.profileForm.ttdAtasanDataUrl = adminData.ttdAtasanDataUrl || '';
      this.profileForm.stempelDataUrl = adminData.stempelDataUrl || '';

      const next = Object.assign(createDefaultProfile(), this.profileForm, {
        rhkList: this.rhkList,
      });
      await saveProfileApi(this.session, this.workspaceOwner.id, next);
      this.profile = Object.assign(createDefaultProfile(), next);
      this.profileForm = Object.assign(createDefaultProfile(), next);
      this.showToast('Data Atasan Langsung & Stempel berhasil disinkronkan dari Admin!');
    } catch (err) {
      const rawMsg = err && err.message ? err.message : 'Gagal sinkron data Atasan dari Admin.';
      if (rawMsg.indexOf('tidak diizinkan') !== -1 || rawMsg.indexOf('getAdminKopTemplate') !== -1) {
        this.showToast('Update Code.gs di Apps Script (Deploy -> Manage deployments -> New version) agar tombol sinkron aktif.', 'error');
      } else {
        this.showToast(rawMsg, 'error');
      }
    } finally {
      this.isSyncingAtasan = false;
    }
  },

  async submitProfile() {
    this.isSavingProfile = true;
    try {
      const next = Object.assign(createDefaultProfile(), this.profileForm, {
        rhkList: this.rhkList,
        ttdLayout: normalizeTtdLayout(this.ttdLayout),
      });
      await saveProfileApi(this.session, this.workspaceOwner.id, next);
      this.profile = Object.assign(createDefaultProfile(), next);
      this.profileForm = Object.assign(createDefaultProfile(), next);
      this.saveTtdLayout();
      this.showToast('Profil pegawai, Kop Surat & posisi TTD tersimpan.');
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal menyimpan profil.', 'error');
    } finally {
      this.isSavingProfile = false;
    }
  },

  // --- Master RHK Actions ---
  async _persistRhkList(nextList, successMsg) {
    this.isSavingRhk = true;
    try {
      const nextProfile = Object.assign(createDefaultProfile(), this.profile, {
        rhkList: nextList,
      });
      await saveProfileApi(this.session, this.workspaceOwner.id, nextProfile);
      this.profile = Object.assign(createDefaultProfile(), nextProfile);
      this.profileForm = Object.assign(createDefaultProfile(), nextProfile);
      if (successMsg) this.showToast(successMsg);
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal menyimpan daftar RHK.', 'error');
    } finally {
      this.isSavingRhk = false;
    }
  },

  async submitRhkForm() {
    const judul = String(this.rhkForm.judul || '').trim();
    if (!judul) {
      this.showToast('Nama / uraian RHK wajib diisi.', 'error');
      return;
    }
    const indikator = String(this.rhkForm.indikator || '').trim();
    const satuanDefault = String(this.rhkForm.satuanDefault || '').trim();

    const current = this.rhkList.slice();
    const editId = this.rhkForm.id;
    const dup = current.find(function (r) {
      return r.judul.toLowerCase() === judul.toLowerCase() && r.id !== editId;
    });
    if (dup) {
      this.showToast('RHK dengan nama tersebut sudah ada di daftar.', 'error');
      return;
    }

    if (editId) {
      const idx = current.findIndex(function (r) { return r.id === editId; });
      if (idx >= 0) {
        current[idx] = {
          id: editId,
          judul: judul,
          indikator: indikator,
          satuanDefault: satuanDefault,
        };
      }
      await this._persistRhkList(current, 'RHK berhasil diperbarui.');
    } else {
      current.push({
        id: 'RHK-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
        judul: judul,
        indikator: indikator,
        satuanDefault: satuanDefault,
      });
      await this._persistRhkList(current, 'RHK baru berhasil ditambahkan.');
    }

    this.cancelEditRhk();
  },

  editRhkItem(item) {
    this.rhkForm = {
      id: item.id,
      judul: item.judul || '',
      indikator: item.indikator || '',
      satuanDefault: item.satuanDefault || '',
    };
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  cancelEditRhk() {
    this.rhkForm = { id: '', judul: '', indikator: '', satuanDefault: '' };
  },

  async deleteRhkItem(id) {
    const next = this.rhkList.filter(function (r) {
      return r.id !== id;
    });
    this.confirmDeleteRhkId = null;
    await this._persistRhkList(next, 'RHK berhasil dihapus dari daftar.');
  },

  async importPastRhks() {
    const missing = this.unregisteredPastRhks;
    if (missing.length === 0) return;
    const next = this.rhkList.slice();
    missing.forEach(function (judul, idx) {
      next.push({
        id: 'RHK-' + Date.now() + '-' + idx,
        judul: judul,
        indikator: '',
        satuanDefault: '',
      });
    });
    await this._persistRhkList(next, missing.length + ' RHK dari catatan terdahulu berhasil dimasukkan.');
  },

  async quickSaveProfile() {
    try {
      const next = Object.assign(createDefaultProfile(), this.profile);
      this.profileForm = Object.assign(createDefaultProfile(), next);
      await saveProfileApi(this.session, this.workspaceOwner.id, next);
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    }
  },

  // --- Interactive TTD & Stempel Direct Drag, Resize & Rotate (configured in Profil, rendered in PDF) ---
  _isValidTtdKey(who) {
    return who === 'atasan' || who === 'stempel' || who === 'pegawai';
  },

  _ttdLayoutStorageKey(uid) {
    return CACHE_PREFIX + 'TTD_LAYOUT_' + (uid || (this.workspaceOwner && this.workspaceOwner.id) || 'default');
  },

  loadTtdLayout(uid) {
    try {
      const raw = localStorage.getItem(this._ttdLayoutStorageKey(uid));
      if (!raw) {
        this.ttdLayout = createDefaultTtdLayout();
        return;
      }
      this.ttdLayout = normalizeTtdLayout(JSON.parse(raw));
    } catch (e) {
      this.ttdLayout = createDefaultTtdLayout();
    }
  },

  syncTtdLayoutFromProfile(prof) {
    if (prof && prof.ttdLayout && isTtdLayoutCustom(prof.ttdLayout)) {
      this.ttdLayout = normalizeTtdLayout(prof.ttdLayout);
      this.saveTtdLayout();
    }
  },

  saveTtdLayout() {
    this.ttdLayout = normalizeTtdLayout(this.ttdLayout);
    if (this.profile) this.profile.ttdLayout = normalizeTtdLayout(this.ttdLayout);
    if (this.profileForm) this.profileForm.ttdLayout = normalizeTtdLayout(this.ttdLayout);
    try {
      localStorage.setItem(this._ttdLayoutStorageKey(), JSON.stringify(this.ttdLayout));
    } catch (e) {
      // ignore
    }
  },

  onTtdImageLoad(who, event) {
    if (!this._isValidTtdKey(who)) return;
    const img = event && event.target;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    const maxW = who === 'stempel' ? 32 : 36;
    const maxH = who === 'stempel' ? 32 : 17;
    const fit = fitPdfRect(img.naturalWidth, img.naturalHeight, maxW, maxH);
    const pxPerMm = 3.86;
    this.ttdNaturalDims[who] = {
      w: Math.max(16, Math.round(fit.w * pxPerMm * 10) / 10),
      h: Math.max(12, Math.round(fit.h * pxPerMm * 10) / 10),
    };
  },

  resetTtdLayout(who) {
    if (!this._isValidTtdKey(who)) return;
    const defs = createDefaultTtdLayout();
    this.ttdLayout[who] = Object.assign({}, defs[who]);
    this.saveTtdLayout();
  },

  getTtdBoxStyle(who) {
    const defs = createDefaultTtdLayout();
    const cfg = (this.ttdLayout && this.ttdLayout[who]) || defs[who] || defs.atasan;
    const fallbackDims = who === 'stempel' ? { w: 124, h: 124 } : { w: 139, h: 66 };
    const base = (this.ttdNaturalDims && this.ttdNaturalDims[who]) || fallbackDims;
    const pxPerMm = 3.86;
    const tx = Math.round((Number(cfg.offsetX) || 0) * pxPerMm * 10) / 10;
    const ty = Math.round((Number(cfg.offsetY) || 0) * pxPerMm * 10) / 10;
    const sx = Number(cfg.scaleX || cfg.scale) || 1;
    const sy = Number(cfg.scaleY || cfg.scale) || 1;
    const rot = Number(cfg.rotate) || 0;
    const boxW = Math.round(base.w * sx * 10) / 10;
    const boxH = Math.round(base.h * sy * 10) / 10;
    return (
      'width: ' +
      boxW +
      'px; height: ' +
      boxH +
      'px; transform: translate(' +
      tx +
      'px, ' +
      ty +
      'px) rotate(' +
      rot +
      'deg); transform-origin: center center;'
    );
  },

  getTtdPreviewStyle(who) {
    const defs = createDefaultTtdLayout();
    const cfg = (this.ttdLayout && this.ttdLayout[who]) || defs[who] || defs.atasan;
    const pxPerMm = 3.86;
    const tx = Math.round((Number(cfg.offsetX) || 0) * pxPerMm * 10) / 10;
    const ty = Math.round((Number(cfg.offsetY) || 0) * pxPerMm * 10) / 10;
    const sx = Number(cfg.scaleX || cfg.scale) || 1;
    const sy = Number(cfg.scaleY || cfg.scale) || 1;
    const rot = Number(cfg.rotate) || 0;
    return (
      'transform: translate(' +
      tx +
      'px, ' +
      ty +
      'px) rotate(' +
      rot +
      'deg) scale(' +
      sx +
      ', ' +
      sy +
      '); transform-origin: center center;'
    );
  },

  startDragTtd(who, event) {
    if (!this._isValidTtdKey(who)) return;
    this.selectedTtd = who;
    const startX = event.clientX;
    const startY = event.clientY;
    const startOffX = Number(this.ttdLayout[who].offsetX) || 0;
    const startOffY = Number(this.ttdLayout[who].offsetY) || 0;
    const minX = who === 'stempel' ? -70 : -60;
    const maxX = who === 'stempel' ? 120 : 60;
    const pxPerMm = 3.86;
    const self = this;

    this.draggingTtd = who;

    const onMove = function (ev) {
      const dxMm = (ev.clientX - startX) / pxPerMm;
      const dyMm = (ev.clientY - startY) / pxPerMm;
      const nextX = Math.max(minX, Math.min(maxX, Math.round((startOffX + dxMm) * 2) / 2));
      const nextY = Math.max(-40, Math.min(40, Math.round((startOffY + dyMm) * 2) / 2));
      self.ttdLayout[who].offsetX = nextX;
      self.ttdLayout[who].offsetY = nextY;
    };

    const onUp = function () {
      self.draggingTtd = null;
      self.saveTtdLayout();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  },

  startResizeTtd(who, handle, event) {
    if (!this._isValidTtdKey(who)) return;
    this.selectedTtd = who;
    this.draggingTtd = who + ':resize';
    const startX = event.clientX;
    const startY = event.clientY;
    const cfg = this.ttdLayout[who];
    const fallbackDims = who === 'stempel' ? { w: 124, h: 124 } : { w: 139, h: 66 };
    const base = (this.ttdNaturalDims && this.ttdNaturalDims[who]) || fallbackDims;
    const startSx = Number(cfg.scaleX || cfg.scale) || 1;
    const startSy = Number(cfg.scaleY || cfg.scale) || 1;
    const startW = base.w * startSx;
    const startH = base.h * startSy;
    const startOffX = Number(cfg.offsetX) || 0;
    const startOffY = Number(cfg.offsetY) || 0;
    const minX = who === 'stempel' ? -70 : -60;
    const maxX = who === 'stempel' ? 120 : 60;
    const rad = ((Number(cfg.rotate) || 0) * Math.PI) / 180;
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);
    const pxPerMm = 3.86;

    const signX = handle.indexOf('e') !== -1 ? 1 : handle.indexOf('w') !== -1 ? -1 : 0;
    const signY = handle.indexOf('s') !== -1 ? 1 : handle.indexOf('n') !== -1 ? -1 : 0;
    const isCorner = signX !== 0 && signY !== 0;
    const self = this;

    const onMove = function (ev) {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      // Project pointer delta onto box local rotated axes
      const localDx = dx * cos + dy * sin;
      const localDy = -dx * sin + dy * cos;

      let nextSx = startSx;
      let nextSy = startSy;

      if (isCorner) {
        // Corner handles scale proportionally cleanly
        const factorX = (startW + localDx * signX) / Math.max(startW, 1);
        const factorY = (startH + localDy * signY) / Math.max(startH, 1);
        const factor = Math.abs(factorX - 1) >= Math.abs(factorY - 1) ? factorX : factorY;
        const maxFactor = Math.min(4.0 / startSx, 4.0 / startSy);
        const minFactor = Math.max(0.25 / startSx, 0.25 / startSy);
        const clampedFactor = Math.max(minFactor, Math.min(maxFactor, factor));
        nextSx = Math.round(startSx * clampedFactor * 100) / 100;
        nextSy = Math.round(startSy * clampedFactor * 100) / 100;
      } else {
        // Side handles freely stretch width (e/w) or height (n/s)
        if (signX !== 0) {
          const wNew = startW + localDx * signX;
          nextSx = Math.max(0.25, Math.min(4.0, Math.round((wNew / base.w) * 100) / 100));
        }
        if (signY !== 0) {
          const hNew = startH + localDy * signY;
          nextSy = Math.max(0.25, Math.min(4.0, Math.round((hNew / base.h) * 100) / 100));
        }
      }

      const actualDW = base.w * nextSx - startW;
      const actualDH = base.h * nextSy - startH;
      const localShiftX = (actualDW / 2) * signX;
      const localShiftY = (actualDH / 2) * signY;
      const screenShiftX = localShiftX * cos - localShiftY * sin;
      const screenShiftY = localShiftX * sin + localShiftY * cos;

      self.ttdLayout[who].scaleX = nextSx;
      self.ttdLayout[who].scaleY = nextSy;
      self.ttdLayout[who].scale = Math.round(((nextSx + nextSy) / 2) * 100) / 100;
      self.ttdLayout[who].offsetX = Math.max(minX, Math.min(maxX, Math.round((startOffX + screenShiftX / pxPerMm) * 2) / 2));
      self.ttdLayout[who].offsetY = Math.max(-40, Math.min(40, Math.round((startOffY + screenShiftY / pxPerMm) * 2) / 2));
    };

    const onUp = function () {
      self.draggingTtd = null;
      self.saveTtdLayout();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  },

  startRotateTtd(who, event) {
    if (!this._isValidTtdKey(who)) return;
    this.selectedTtd = who;
    this.draggingTtd = who + ':rotate';
    const boxEl = event.currentTarget && event.currentTarget.closest('[data-ttd-box]');
    if (!boxEl) return;
    const rect = boxEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const self = this;

    const onMove = function (ev) {
      let deg = Math.round((Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90);
      while (deg > 180) deg -= 360;
      while (deg < -180) deg += 360;
      // Gentle snap to 0°, ±90°, ±180° within 3°
      const snaps = [-180, -90, 0, 90, 180];
      for (let i = 0; i < snaps.length; i++) {
        if (Math.abs(deg - snaps[i]) <= 3) {
          deg = snaps[i];
          break;
        }
      }
      self.ttdLayout[who].rotate = deg;
    };

    const onUp = function () {
      self.draggingTtd = null;
      self.saveTtdLayout();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  },

  async downloadPdfReport() {
    if (this.filteredReport.activities.length === 0) return;
    this.isExportingPdf = true;
    this.exportError = '';
    try {
      const selectionWithTtd = Object.assign({}, this.exportSelection, {
        ttdLayout: this.ttdLayout,
      });
      const result = await generateOfficialPdf(this.profile, this.activities, selectionWithTtd);
      this.lastExportResult = result;
    } catch (err) {
      this.exportError = err && err.message ? err.message : 'Gagal membuat file PDF.';
    } finally {
      this.isExportingPdf = false;
    }
  },

  exportBackupJson() {
    const payload = {
      version: 2,
      exportedAt: new Date().toISOString(),
      app: 'ekinerja-laporan-harian',
      profile: this.profile,
      activities: this.activities,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Backup_EKinerja_Harian_' + getTodayIso() + '.json';
    a.click();
    URL.revokeObjectURL(url);
    this.showToast('File backup JSON berhasil diunduh.');
  },

  async importBackupJson(event) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.activities)) {
        throw new Error('Format file backup tidak valid.');
      }
      const incomingProf = Object.assign(createDefaultProfile(), parsed.profile || {});
      const incomingActs = parsed.activities.filter(function (a) {
        return a && a.id && a.tanggal && a.uraian;
      });
      let finalActs = incomingActs;
      if (this.restoreMode === 'merge') {
        const map = {};
        this.activities.forEach(function (a) { map[a.id] = a; });
        incomingActs.forEach(function (a) { map[a.id] = a; });
        finalActs = Object.keys(map).map(function (k) { return map[k]; });
      }
      await Promise.all([
        saveProfileApi(this.session, this.workspaceOwner.id, incomingProf),
        replaceActivitiesApi(this.session, this.workspaceOwner.id, finalActs),
      ]);
      this.profile = incomingProf;
      this.profileForm = Object.assign(createDefaultProfile(), incomingProf);
      this.activities = sortActivitiesDesc(finalActs);
      this.showToast('Berhasil memulihkan ' + incomingActs.length + ' kegiatan.');
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal membaca file backup.', 'error');
    } finally {
      if (event && event.target) event.target.value = '';
    }
  },

  async resetAllActivities() {
    try {
      await replaceActivitiesApi(this.session, this.workspaceOwner.id, []);
      this.activities = [];
      this.confirmResetActivities = false;
      this.showToast('Seluruh catatan kegiatan pada dokumen ini telah dibersihkan.');
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal membersihkan data.', 'error');
    }
  },
};
