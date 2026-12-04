// ============================================================================
// ACTIONS: SUPER ADMIN USERS & GLOBAL CLICK-TO-PICK DATE/TIME/MONTH POPOVERS
// ============================================================================

const usersAndPickerActions = {
  // --- Super Admin User Management ---
  async loadUsersList() {
    if (!this.isSuperAdmin) return;
    this.isLoadingUsers = true;
    try {
      this.usersList = await listUsersApi(this.session);
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal memuat daftar pengguna.', 'error');
    } finally {
      this.isLoadingUsers = false;
    }
  },

  openCreateUserModal() {
    this.userModal.isEdit = false;
    this.userModal.error = '';
    this.userModal.form = {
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
    };
    this.userModal.open = true;
  },

  openEditUserModal(u) {
    this.userModal.isEdit = true;
    this.userModal.error = '';
    this.userModal.form = {
      id: u.id,
      username: u.username,
      password: '',
      nama: u.nama,
      nip: u.nip || '',
      jabatan: u.jabatan || '',
      unitKerja: u.unitKerja || '',
      role: u.role || 'user',
      isActive: Boolean(u.isActive),
      copyKopFromAdmin: false,
    };
    this.userModal.open = true;
  },

  async submitUserForm() {
    this.userModal.error = '';
    const f = this.userModal.form;
    const uname = String(f.username || '').trim().toLowerCase().replace(/\s+/g, '');
    const nama = String(f.nama || '').trim();
    const pwd = String(f.password || '').trim();

    if (!uname || !nama) {
      this.userModal.error = 'Username dan Nama Lengkap wajib diisi.';
      return;
    }
    if (!this.userModal.isEdit && pwd.length < 4) {
      this.userModal.error = 'Password pengguna baru minimal 4 karakter.';
      return;
    }
    if (this.userModal.isEdit && pwd && pwd.length < 4) {
      this.userModal.error = 'Password baru minimal 4 karakter.';
      return;
    }

    this.userModal.isSaving = true;
    try {
      const res = await saveUserApi(
        this.session,
        {
          id: f.id || '',
          username: uname,
          nama: nama,
          nip: String(f.nip || '').trim(),
          jabatan: String(f.jabatan || '').trim(),
          unitKerja: String(f.unitKerja || '').trim(),
          role: f.role,
          isActive: Boolean(f.isActive),
        },
        pwd,
        Boolean(f.copyKopFromAdmin)
      );

      if (!res || !res.success) {
        this.userModal.error = (res && res.message) || 'Gagal menyimpan pengguna.';
        return;
      }

      this.userModal.open = false;
      this.showToast(res.message || 'Data pengguna tersimpan.');
      await this.loadUsersList();
    } catch (err) {
      this.userModal.error = err && err.message ? err.message : 'Gagal menyimpan pengguna.';
    } finally {
      this.userModal.isSaving = false;
    }
  },

  async deleteUserById(targetId) {
    try {
      const res = await deleteUserApi(this.session, targetId);
      if (!res || !res.success) {
        this.showToast((res && res.message) || 'Gagal menghapus pengguna.', 'error');
        return;
      }
      this.confirmDeleteUserId = null;
      this.showToast(res.message || 'Pengguna berhasil dihapus.');
      await this.loadUsersList();
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal menghapus pengguna.', 'error');
    }
  },

  async testAndSaveWebAppUrl() {
    this.sheetsFeedback = null;
    const trimmed = String(this.draftWebAppUrl || '').trim();
    if (!trimmed) {
      clearGasWebAppUrl();
      this.backendMode = 'local';
      this.sheetsFeedback = {
        ok: true,
        message: 'Beralih ke Mode Lokal. Silakan login ulang.',
      };
      this.logout();
      return;
    }
    if (!isGasUrlValid(trimmed)) {
      this.sheetsFeedback = {
        ok: false,
        message: 'URL harus diawali https://script.google.com/macros/s/ dan diakhiri /exec.',
      };
      return;
    }

    this.isTestingSheets = true;
    try {
      const res = await runApi('ping', [], trimmed);
      if (!res || !res.success) {
        this.sheetsFeedback = {
          ok: false,
          message: (res && res.message) || 'Gagal verifikasi koneksi server.',
        };
        return;
      }
      setGasWebAppUrl(trimmed);
      this.backendMode = 'sheets';
      this.sheetsFeedback = {
        ok: true,
        message: 'Terhubung ke "' + (res.spreadsheetName || 'Database') + '" (' + (res.totalUsers || 1) + ' akun).',
        url: res.spreadsheetUrl || '',
      };
    } catch (err) {
      this.sheetsFeedback = {
        ok: false,
        message: err && err.message ? err.message : 'Gagal menghubungi server.',
      };
    } finally {
      this.isTestingSheets = false;
    }
  },

  // --- Global Floating Click-to-Pick Popovers ---
  _positionPicker(anchorEl, desiredWidth, estHeight) {
    const rect = anchorEl.getBoundingClientRect();
    const w = Math.min(desiredWidth, window.innerWidth - 16);
    let top = rect.bottom + 6;
    if (top + estHeight > window.innerHeight - 12 && rect.top - estHeight - 6 > 12) {
      top = rect.top - estHeight - 6;
    } else if (top + estHeight > window.innerHeight - 12) {
      top = Math.max(12, window.innerHeight - estHeight - 12);
    }
    let left = rect.left;
    if (left + w > window.innerWidth - 8) {
      left = Math.max(8, window.innerWidth - w - 8);
    }
    return { top: Math.round(top), left: Math.round(left), width: Math.round(w) };
  },

  openDatePicker(anchorEl, currentIso, onSelect) {
    const parsed = parseIsoDate(currentIso) || new Date();
    const pos = this._positionPicker(anchorEl, 300, 345);
    this.picker = {
      type: 'date',
      value: currentIso || getTodayIso(),
      viewYear: parsed.getFullYear(),
      viewMonth: parsed.getMonth(),
      top: pos.top,
      left: pos.left,
      width: pos.width,
      onSelect: onSelect,
    };
  },

  openTimePicker(anchorEl, currentHm, onSelect) {
    const pos = this._positionPicker(anchorEl, 304, 340);
    this.picker = {
      type: 'time',
      value: normalizeTimeHm(currentHm) || '08:00',
      viewYear: new Date().getFullYear(),
      viewMonth: new Date().getMonth(),
      top: pos.top,
      left: pos.left,
      width: pos.width,
      onSelect: onSelect,
    };
  },

  openMonthPicker(anchorEl, currentMonthIso, onSelect) {
    const y = Number(String(currentMonthIso || getCurrentMonthIso()).split('-')[0]) || new Date().getFullYear();
    const pos = this._positionPicker(anchorEl, 268, 250);
    this.picker = {
      type: 'month',
      value: currentMonthIso || getCurrentMonthIso(),
      viewYear: y,
      viewMonth: 0,
      top: pos.top,
      left: pos.left,
      width: pos.width,
      onSelect: onSelect,
    };
  },

  closePicker() {
    this.picker.type = null;
    this.picker.onSelect = null;
  },

  pickerPrevMonth() {
    if (this.picker.viewMonth === 0) {
      this.picker.viewMonth = 11;
      this.picker.viewYear -= 1;
    } else {
      this.picker.viewMonth -= 1;
    }
  },

  pickerNextMonth() {
    if (this.picker.viewMonth === 11) {
      this.picker.viewMonth = 0;
      this.picker.viewYear += 1;
    } else {
      this.picker.viewMonth += 1;
    }
  },

  selectPickerDate(iso) {
    if (typeof this.picker.onSelect === 'function') {
      this.picker.onSelect(iso);
    }
    this.closePicker();
  },

  selectPickerTime(hm, shouldClose) {
    this.picker.value = hm;
    if (typeof this.picker.onSelect === 'function') {
      this.picker.onSelect(hm);
    }
    if (shouldClose) this.closePicker();
  },

  selectPickerHour(h) {
    const next = h + ':' + this.pickerCurrentMinute;
    this.selectPickerTime(next, false);
  },

  selectPickerMinute(m) {
    const next = this.pickerCurrentHour + ':' + m;
    this.selectPickerTime(next, true);
  },

  selectPickerMonth(monthIndex) {
    const isoMonth = this.picker.viewYear + '-' + pad2(monthIndex + 1);
    this.selectPickerMonthIso(isoMonth);
  },

  selectPickerMonthIso(isoMonth) {
    if (typeof this.picker.onSelect === 'function') {
      this.picker.onSelect(isoMonth);
    }
    this.closePicker();
  },
};
