// ============================================================================
// ACTIONS: AUTENTIKASI, GANTI PASSWORD & SUPERVISI WORKSPACE
// ============================================================================

const authActions = {
  async submitLogin() {
    this.loginError = '';
    const uname = String(this.loginForm.username || '').trim();
    const pwd = String(this.loginForm.password || '').trim();
    if (!uname || !pwd) {
      this.loginError = 'Masukkan username dan password Anda.';
      return;
    }

    this.loginLoading = true;
    try {
      const res = await loginApi(uname, pwd, this.backendMode);
      if (!res || !res.success || !res.session) {
        this.loginError = (res && res.message) || 'Username atau password salah.';
        return;
      }
      this.session = res.session;
      this.sessionUser = res.session.user;
      this.workspaceOwner = res.session.user;
      this.loginForm.password = '';
      this.switchTab('daily');
      this.showToast('Selamat datang, ' + res.session.user.nama + '!');
      await this.loadWorkspaceWithCache();
    } catch (err) {
      this.loginError = err && err.message ? err.message : 'Gagal login.';
    } finally {
      this.loginLoading = false;
    }
  },

  async confirmAndLogout() {
    this.profileMenuOpen = false;
    const ok = await confirmDialog({
      title: 'Keluar dari Aplikasi?',
      text: 'Sesi login Anda akan diakhiri. Seluruh data yang sudah disimpan tetap aman.',
      confirmText: 'Ya, Keluar',
      cancelText: 'Batal',
      danger: true,
    });
    if (ok) this.logout();
  },

  logout() {
    persistSession(null);
    this.session = null;
    this.sessionUser = {};
    this.workspaceOwner = {};
    this.activities = [];
    this.profile = createDefaultProfile();
    this.profileForm = createDefaultProfile();
    this.usersList = [];
    this.activeTab = 'daily';
    this.closePicker();
    this.replaceUrlIfSafe('/login');
  },

  async submitPasswordChange() {
    const oldP = String(this.passwordForm.oldPassword || '').trim();
    const newP = String(this.passwordForm.newPassword || '').trim();
    const confP = String(this.passwordForm.confirmPassword || '').trim();

    if (newP.length < 4) {
      this.showToast('Password baru minimal 4 karakter.', 'error');
      return;
    }
    if (newP !== confP) {
      this.showToast('Konfirmasi password baru tidak cocok.', 'error');
      return;
    }

    this.isChangingPassword = true;
    try {
      const res = await changeOwnPasswordApi(this.session, oldP, newP);
      if (!res || !res.success) {
        this.showToast((res && res.message) || 'Gagal mengganti password.', 'error');
        return;
      }
      this.passwordForm.oldPassword = '';
      this.passwordForm.newPassword = '';
      this.passwordForm.confirmPassword = '';
      this.showToast(res.message || 'Password berhasil diperbarui.');
    } catch (err) {
      this.showToast(err && err.message ? err.message : 'Gagal mengganti password.', 'error');
    } finally {
      this.isChangingPassword = false;
    }
  },

  async inspectUserWorkspace(targetUser) {
    if (!targetUser || !targetUser.id) return;
    this.workspaceOwner = targetUser;
    this.switchTab('daily');
    this.showToast(
      targetUser.id === this.sessionUser.id
        ? 'Kembali ke ruang dokumen Anda sendiri.'
        : 'Membuka ruang dokumen milik ' + targetUser.nama + ' (@' + targetUser.username + ').'
    );
    await this.loadWorkspaceWithCache();
  },
};
