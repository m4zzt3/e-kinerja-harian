// ============================================================================
// CORE LIFECYCLE & WORKSPACE SYNC — E-KINERJA HARIAN
// ============================================================================

const coreMethods = {
  async init() {
    this.initTheme();
    this.initSidebar();
    this.registerServiceWorker();
    this.draftWebAppUrl = getGasWebAppUrl();
    this.backendMode = isRunningInAppsScript() || getGasWebAppUrl() ? 'sheets' : 'local';
    this.initRouter();

    const saved = loadSavedSession(this.backendMode);
    if (saved && saved.user && saved.user.id) {
      this.session = saved;
      this.sessionUser = saved.user;
      this.workspaceOwner = saved.user;
      this.syncRouteToState();
      await this.loadWorkspaceWithCache();
      if (this.activeTab === 'users' && this.isSuperAdmin) {
        void this.loadUsersList();
      }
    } else {
      this.replaceUrlIfSafe('/login');
    }
  },

  initTheme() {
    try {
      const saved = localStorage.getItem('theme');
      this.darkMode = saved === 'dark';
    } catch (e) {
      this.darkMode = false;
    }
    document.documentElement.classList.toggle('dark', this.darkMode);
  },

  toggleDarkMode() {
    this.darkMode = !this.darkMode;
    document.documentElement.classList.toggle('dark', this.darkMode);
    try {
      localStorage.setItem('theme', this.darkMode ? 'dark' : 'light');
    } catch (e) {
      // ignore
    }
  },

  initSidebar() {
    try {
      this.sidebarCollapsed = localStorage.getItem('EKH_SIDEBAR_COLLAPSED') === '1';
    } catch (e) {
      this.sidebarCollapsed = false;
    }
  },

  toggleSidebar() {
    this.sidebarCollapsed = !this.sidebarCollapsed;
    this.sidebarTooltip = null;
    try {
      localStorage.setItem('EKH_SIDEBAR_COLLAPSED', this.sidebarCollapsed ? '1' : '0');
    } catch (e) {
      // ignore
    }
  },

  showSidebarTooltip(el, label) {
    if (!this.sidebarCollapsed || !el || !label) return;
    const rect = el.getBoundingClientRect();
    this.sidebarTooltip = {
      label: String(label),
      top: Math.round(rect.top + rect.height / 2),
      left: Math.round(rect.right + 10),
    };
  },

  hideSidebarTooltip() {
    this.sidebarTooltip = null;
  },

  registerServiceWorker() {
    if (
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      !isRunningInAppsScript() &&
      window.location.protocol !== 'file:'
    ) {
      navigator.serviceWorker.register('/sw.js').catch(function () {
        // Silent ignore in dev/sandbox
      });
    }
  },

  async loadWorkspaceWithCache() {
    if (!this.session || !this.workspaceOwner || !this.workspaceOwner.id) return;
    const uid = this.workspaceOwner.id;
    this.loadTtdLayout(uid);

    const cached = await getCachedWorkspaceLocal(uid);
    if (cached.hasCache) {
      this.profile = Object.assign(createDefaultProfile(), cached.profile);
      this.profileForm = Object.assign(createDefaultProfile(), cached.profile);
      this.syncTtdLayoutFromProfile(this.profile);
      this.activities = cached.activities;
      // Silent background refresh so UI opens instantaneously
      void this.refreshWorkspace(true);
    } else {
      await this.refreshWorkspace(false);
    }
  },

  async refreshWorkspace(silent) {
    if (!this.session || !this.workspaceOwner || !this.workspaceOwner.id) return;
    const uid = this.workspaceOwner.id;

    if (!silent) this.isLoadingWorkspace = true;
    this.loadError = '';

    try {
      const data = await fetchUserWorkspaceApi(this.session, uid);
      this.profile = Object.assign(createDefaultProfile(), data.profile || {});
      this.profileForm = Object.assign(createDefaultProfile(), data.profile || {});
      this.syncTtdLayoutFromProfile(this.profile);
      this.activities = data.activities || [];
    } catch (err) {
      const msg = err && err.message ? err.message : 'Gagal memuat ruang dokumen.';
      if (!silent) this.loadError = msg;
      if (msg.toLowerCase().indexOf('sesi login') !== -1) {
        this.logout();
        this.loginError = msg;
      }
    } finally {
      if (!silent) this.isLoadingWorkspace = false;
    }
  },

  showToast(text, tone) {
    const t = tone === 'error' ? 'error' : 'success';
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
    }
    this.toast = { text: text, tone: t };
    const self = this;
    this._toastTimer = setTimeout(function () {
      self.toast = null;
    }, 3600);
  },
};
