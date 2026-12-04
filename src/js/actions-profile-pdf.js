// ============================================================================
// ACTIONS: PROFIL, KOP SURAT, EXPORT PDF & BACKUP JSON
// ============================================================================

const profilePdfActions = {
  async uploadProfileAsset(event, fieldName) {
    const file = event && event.target && event.target.files ? event.target.files[0] : null;
    if (!file) return;
    try {
      const isLogo = fieldName === 'logoDataUrl' || fieldName === 'logoKananDataUrl';
      const dataUrl = await compressBrandAsset(file, isLogo ? 21500 : 44000);
      this.profileForm[fieldName] = dataUrl;
      this.showToast('Gambar berhasil diunggah. Klik "Simpan Profil" untuk menyimpan.');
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
          adminData.ttdAtasanDataUrl
      );
      if (!hasAtasan) {
        this.showToast('Super Admin belum mengisi data Atasan Langsung di profilnya.', 'error');
        return;
      }

      this.profileForm.namaAtasan = adminData.namaAtasan || '';
      this.profileForm.nipAtasan = adminData.nipAtasan || '';
      this.profileForm.jabatanAtasan = adminData.jabatanAtasan || '';
      this.profileForm.ttdAtasanDataUrl = adminData.ttdAtasanDataUrl || '';

      const next = Object.assign(createDefaultProfile(), this.profileForm, {
        rhkList: this.rhkList,
      });
      await saveProfileApi(this.session, this.workspaceOwner.id, next);
      this.profile = Object.assign(createDefaultProfile(), next);
      this.profileForm = Object.assign(createDefaultProfile(), next);
      this.showToast('Data Atasan Langsung berhasil disinkronkan dari Admin!');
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
      });
      if (next.logoDataUrl && next.logoKananDataUrl && next.logoDataUrl.length + next.logoKananDataUrl.length > 43000) {
        next.logoDataUrl = await shrinkDataUrlToBudget(next.logoDataUrl, 21500);
        next.logoKananDataUrl = await shrinkDataUrlToBudget(next.logoKananDataUrl, 21500);
      }
      await saveProfileApi(this.session, this.workspaceOwner.id, next);
      this.profile = Object.assign(createDefaultProfile(), next);
      this.profileForm = Object.assign(createDefaultProfile(), next);
      this.showToast('Profil pegawai & pengaturan PDF tersimpan.');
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

  async downloadPdfReport() {
    if (this.filteredReport.activities.length === 0) return;
    this.isExportingPdf = true;
    this.exportError = '';
    try {
      const result = await generateOfficialPdf(this.profile, this.activities, this.exportSelection);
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
