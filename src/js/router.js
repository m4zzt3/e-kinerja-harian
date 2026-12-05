// ============================================================================
// SPA CLEAN URL ROUTER + ISOLASI POSISI SCROLL PER TAB
// ============================================================================

const TAB_ROUTES = {
  daily: '/harian',
  rhk: '/rhk',
  pdf: '/pdf',
  profile: '/profil',
  users: '/pengguna',
  guide: '/petunjuk',
};

const ROUTE_TO_TAB = {
  '/': 'daily',
  '/harian': 'daily',
  '/rhk': 'rhk',
  '/pdf': 'pdf',
  '/profil': 'profile',
  '/pengguna': 'users',
  '/petunjuk': 'guide',
  '/panduan': 'guide',
  '/tutorial': 'guide',
};

const routerMethods = {
  canUseHistoryApi() {
    if (isRunningInAppsScript()) return false;
    if (typeof window === 'undefined' || !window.history || !window.history.pushState) {
      return false;
    }
    if (window.location.protocol === 'file:') return false;
    return true;
  },

  initRouter() {
    if (!this.canUseHistoryApi()) return;

    try {
      window.history.scrollRestoration = 'manual';
    } catch (e) {
      // ignore
    }

    const self = this;
    window.addEventListener(
      'scroll',
      function () {
        if (self.isAuthenticated && self.activeTab) {
          self._tabScrollPositions[self.activeTab] = window.scrollY || 0;
        }
      },
      { passive: true }
    );

    window.addEventListener('popstate', function () {
      if (!self.isAuthenticated) return;
      self.syncRouteToState();
    });
  },

  syncRouteToState() {
    if (!this.canUseHistoryApi()) return;
    const path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    let target = ROUTE_TO_TAB[path] || 'daily';
    if (target === 'users' && !this.isSuperAdmin) {
      target = 'daily';
    }
    this.activeTab = target;
    if (target === 'users' && this.isSuperAdmin) {
      void this.loadUsersList();
    }
    this.restoreTabScroll(target);
  },

  replaceUrlIfSafe(path) {
    if (!this.canUseHistoryApi()) return;
    try {
      if (window.location.pathname !== path) {
        window.history.replaceState({ path: path }, '', path);
      }
    } catch (e) {
      // ignore in restricted iframe
    }
  },

  switchTab(tab) {
    if (tab === 'users' && !this.isSuperAdmin) return;
    if (this.activeTab) {
      this._tabScrollPositions[this.activeTab] = window.scrollY || 0;
    }
    this.activeTab = tab;
    this.profileMenuOpen = false;
    this.closePicker();

    if (tab === 'profile') {
      this.profileForm = Object.assign(createDefaultProfile(), this.profile);
    }
    if (tab === 'users' && this.isSuperAdmin) {
      void this.loadUsersList();
    }

    const routePath = TAB_ROUTES[tab] || '/harian';
    if (this.canUseHistoryApi()) {
      try {
        if (window.location.pathname !== routePath) {
          window.history.pushState({ tab: tab }, '', routePath);
        }
      } catch (e) {
        // ignore
      }
    }
    this.restoreTabScroll(tab);
  },

  restoreTabScroll(tab) {
    const savedY = this._tabScrollPositions[tab] || 0;
    this.$nextTick(function () {
      window.scrollTo({ top: savedY, left: 0, behavior: 'instant' });
    });
  },
};
