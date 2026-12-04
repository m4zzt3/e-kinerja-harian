// ============================================================================
// HELPERS: INDEXEDDB CACHE & UNIFIED API CLIENT (SHEETS + LOCAL FALLBACK)
// ============================================================================

const LOCAL_DB_NAME = 'ekinerja_harian_v2_db';
const LOCAL_DB_VERSION = 1;
const STORE_ACTIVITIES = 'activities';
const STORE_SETTINGS = 'settings';
const STORE_USERS = 'users';
const DEFAULT_SUPERADMIN_ID = 'USR-SUPERADMIN';

let _idbPromise = null;

function openLocalDb() {
  if (_idbPromise) return _idbPromise;
  _idbPromise = new Promise(function (resolve, reject) {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }
    const req = indexedDB.open(LOCAL_DB_NAME, LOCAL_DB_VERSION);
    req.onupgradeneeded = function () {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_ACTIVITIES)) {
        const s = db.createObjectStore(STORE_ACTIVITIES, { keyPath: 'id' });
        s.createIndex('tanggal', 'tanggal', { unique: false });
        s.createIndex('userId', 'userId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_USERS)) {
        const u = db.createObjectStore(STORE_USERS, { keyPath: 'id' });
        u.createIndex('username', 'username', { unique: true });
      }
    };
    req.onblocked = function () {
      _idbPromise = null;
      reject(new Error('Database lokal sedang dipakai tab lain. Muat ulang halaman.'));
    };
    req.onsuccess = function () {
      const db = req.result;
      db.onversionchange = function () {
        db.close();
        _idbPromise = null;
      };
      resolve(db);
    };
    req.onerror = function () {
      _idbPromise = null;
      reject(req.error || new Error('Gagal membuka database lokal.'));
    };
  });
  return _idbPromise;
}

function sortActivitiesDesc(items) {
  return (items || []).slice().sort(function (a, b) {
    if (a.tanggal !== b.tanggal) return String(b.tanggal).localeCompare(String(a.tanggal));
    if (a.waktuMulai !== b.waktuMulai) return String(a.waktuMulai).localeCompare(String(b.waktuMulai));
    return String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  });
}

function loadSavedSession(activeBackendMode) {
  try {
    const raw = localStorage.getItem(LS_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.user || !parsed.user.id || !parsed.token) return null;
    if (parsed.backendMode !== activeBackendMode) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function persistSession(session) {
  if (!session) {
    localStorage.removeItem(LS_SESSION_KEY);
    return;
  }
  localStorage.setItem(LS_SESSION_KEY, JSON.stringify(session));
}

async function ensureLocalSeed() {
  const db = await openLocalDb();
  const users = await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_USERS, 'readonly');
    const req = tx.objectStore(STORE_USERS).getAll();
    req.onsuccess = function () { resolve(req.result || []); };
    req.onerror = function () { reject(req.error); };
  });
  if (users.length === 0) {
    const now = new Date().toISOString();
    await new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE_USERS, 'readwrite');
      tx.objectStore(STORE_USERS).put({
        id: DEFAULT_SUPERADMIN_ID,
        username: 'superadmin',
        nama: 'Super Admin',
        nip: '',
        jabatan: 'Administrator Sistem',
        unitKerja: '',
        role: 'super_admin',
        isActive: true,
        passwordHash: DEFAULT_SUPERADMIN_PASSWORD_HASH,
        createdAt: now,
        updatedAt: now,
      });
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error); };
    });
  }
}

async function getUserProfileLocal(userId) {
  try {
    const db = await openLocalDb();
    const res = await new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE_SETTINGS, 'readonly');
      const req = tx.objectStore(STORE_SETTINGS).get('profile:' + userId);
      req.onsuccess = function () { resolve(req.result ? req.result.value : null); };
      req.onerror = function () { reject(req.error); };
    });
    return Object.assign(createDefaultProfile(), res || {});
  } catch (e) {
    return createDefaultProfile();
  }
}

async function saveUserProfileLocal(userId, profile) {
  const db = await openLocalDb();
  const merged = Object.assign(createDefaultProfile(), profile || {});
  await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_SETTINGS, 'readwrite');
    tx.objectStore(STORE_SETTINGS).put({ key: 'profile:' + userId, value: merged });
    tx.oncomplete = function () { resolve(); };
    tx.onerror = function () { reject(tx.error); };
  });
}

async function getUserActivitiesLocal(userId) {
  try {
    const db = await openLocalDb();
    const all = await new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE_ACTIVITIES, 'readonly');
      const req = tx.objectStore(STORE_ACTIVITIES).getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    });
    return sortActivitiesDesc(
      all.filter(function (a) {
        return (a.userId || DEFAULT_SUPERADMIN_ID) === userId;
      })
    );
  } catch (e) {
    return [];
  }
}

async function saveUserActivityLocal(userId, activity) {
  const db = await openLocalDb();
  const row = Object.assign({}, activity, { userId: userId });
  await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_ACTIVITIES, 'readwrite');
    tx.objectStore(STORE_ACTIVITIES).put(row);
    tx.oncomplete = function () { resolve(); };
    tx.onerror = function () { reject(tx.error); };
  });
}

async function deleteUserActivityLocal(userId, activityId) {
  const db = await openLocalDb();
  await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_ACTIVITIES, 'readwrite');
    tx.objectStore(STORE_ACTIVITIES).delete(activityId);
    tx.oncomplete = function () { resolve(); };
    tx.onerror = function () { reject(tx.error); };
  });
}

async function replaceUserActivitiesLocal(userId, activities) {
  const db = await openLocalDb();
  const old = await getUserActivitiesLocal(userId);
  await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_ACTIVITIES, 'readwrite');
    const store = tx.objectStore(STORE_ACTIVITIES);
    for (let i = 0; i < old.length; i++) store.delete(old[i].id);
    for (let j = 0; j < activities.length; j++) {
      store.put(Object.assign({}, activities[j], { userId: userId }));
    }
    tx.oncomplete = function () { resolve(); };
    tx.onerror = function () { reject(tx.error); };
  });
}

async function getCachedWorkspaceLocal(userId) {
  const results = await Promise.all([
    getUserProfileLocal(userId),
    getUserActivitiesLocal(userId),
  ]);
  const prof = unpackProfileFromSheets(results[0]);
  const acts = results[1];
  const hasCache = Boolean(
    acts.length > 0 || (prof.nama && prof.nama.trim()) || (prof.nip && prof.nip.trim())
  );
  return { profile: prof, activities: acts, hasCache: hasCache };
}

const RHK_STORAGE_PREFIX = '__RHK_JSON__:';
const META_STORAGE_PREFIX = '__META_JSON__:';
const LOGO_KANAN_SEP = '__LOGO_KANAN__';
const STEMPEL_SEP = '__STEMPEL__';

function normalizeTtdLayout(raw) {
  const clamp = function (v, min, max, def) {
    const n = Number(v);
    return isNaN(n) ? def : Math.min(max, Math.max(min, n));
  };
  const normOne = function (src, defOffX, minX, maxX) {
    const o = src || {};
    const baseScale = clamp(o.scale, 0.25, 4.0, 1);
    const sx = o.scaleX !== undefined && o.scaleX !== null ? clamp(o.scaleX, 0.25, 4.0, baseScale) : baseScale;
    const sy = o.scaleY !== undefined && o.scaleY !== null ? clamp(o.scaleY, 0.25, 4.0, baseScale) : baseScale;
    return {
      scale: Math.round(((sx + sy) / 2) * 100) / 100,
      scaleX: Math.round(sx * 100) / 100,
      scaleY: Math.round(sy * 100) / 100,
      offsetX: Math.round(clamp(o.offsetX, minX, maxX, defOffX) * 2) / 2,
      offsetY: Math.round(clamp(o.offsetY, -40, 40, 0) * 2) / 2,
      rotate: Math.round(clamp(o.rotate, -180, 180, 0)),
    };
  };
  return {
    atasan: normOne(raw && raw.atasan, 0, -60, 60),
    stempel: normOne(raw && raw.stempel, -12, -70, 120),
    pegawai: normOne(raw && raw.pegawai, 0, -60, 60),
  };
}

function isTtdLayoutCustom(layout) {
  const l = normalizeTtdLayout(layout);
  return (
    l.atasan.scale !== 1 ||
    l.atasan.scaleX !== 1 ||
    l.atasan.scaleY !== 1 ||
    l.atasan.offsetX !== 0 ||
    l.atasan.offsetY !== 0 ||
    l.atasan.rotate !== 0 ||
    l.stempel.scale !== 1 ||
    l.stempel.scaleX !== 1 ||
    l.stempel.scaleY !== 1 ||
    l.stempel.offsetX !== -12 ||
    l.stempel.offsetY !== 0 ||
    l.stempel.rotate !== 0 ||
    l.pegawai.scale !== 1 ||
    l.pegawai.scaleX !== 1 ||
    l.pegawai.scaleY !== 1 ||
    l.pegawai.offsetX !== 0 ||
    l.pegawai.offsetY !== 0 ||
    l.pegawai.rotate !== 0
  );
}

function normalizeRhkList(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter(function (item) {
      return item && String(item.judul || '').trim();
    })
    .map(function (item) {
      return {
        id: String(item.id || 'RHK-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5)),
        judul: String(item.judul || '').trim(),
        indikator: String(item.indikator || '').trim(),
        satuanDefault: String(item.satuanDefault || '').trim(),
      };
    });
}

function packProfileForSheets(profile) {
  const b2 = String(profile.kopBaris2 || '').split('\n')[0].trim();
  const b3 = String(profile.kopBaris3 || '').trim();
  const rhkList = normalizeRhkList(profile.rhkList);
  const ttdLayout = normalizeTtdLayout(profile.ttdLayout);
  const hasMeta = rhkList.length > 0 || isTtdLayoutCustom(ttdLayout);
  const packedMeta = hasMeta
    ? META_STORAGE_PREFIX + JSON.stringify({ rhk: rhkList, ttd: ttdLayout })
    : '';
  const logoLeft = String(profile.logoDataUrl || '').split(LOGO_KANAN_SEP)[0].trim();
  const logoRight = String(profile.logoKananDataUrl || '').trim();
  const ttdAtasan = String(profile.ttdAtasanDataUrl || '').split(STEMPEL_SEP)[0].trim();
  const stempel = String(profile.stempelDataUrl || '').trim();
  return Object.assign({}, profile, {
    kopBaris2: b3 ? b2 + '\n' + b3 : b2,
    kopBaris3: b3,
    logoDataUrl: logoLeft,
    logoKananDataUrl: logoRight,
    ttdAtasanDataUrl: ttdAtasan,
    stempelDataUrl: stempel,
    pangkatAtasan: packedMeta,
    rhkList: rhkList,
    ttdLayout: ttdLayout,
  });
}

function unpackProfileFromSheets(raw) {
  const p = Object.assign(createDefaultProfile(), raw || {});
  const rawB2 = String(p.kopBaris2 || '');
  const rawB3 = String(p.kopBaris3 || '').trim();
  if (rawB2.indexOf('\n') !== -1) {
    const parts = rawB2.split('\n');
    p.kopBaris2 = String(parts[0] || '').trim();
    p.kopBaris3 = rawB3 || parts.slice(1).join(' ').trim();
  } else {
    p.kopBaris3 = rawB3;
  }

  const rawLogo = String(p.logoDataUrl || '');
  const rawLogoRight = String(p.logoKananDataUrl || '').trim();
  if (rawLogo.indexOf(LOGO_KANAN_SEP) !== -1) {
    const logoParts = rawLogo.split(LOGO_KANAN_SEP);
    p.logoDataUrl = String(logoParts[0] || '').trim();
    p.logoKananDataUrl = rawLogoRight || String(logoParts[1] || '').trim();
  } else {
    p.logoKananDataUrl = rawLogoRight;
  }

  const rawTtdAtasan = String(p.ttdAtasanDataUrl || '');
  const rawStempel = String(p.stempelDataUrl || '').trim();
  if (rawTtdAtasan.indexOf(STEMPEL_SEP) !== -1) {
    const ttdParts = rawTtdAtasan.split(STEMPEL_SEP);
    p.ttdAtasanDataUrl = String(ttdParts[0] || '').trim();
    p.stempelDataUrl = rawStempel || String(ttdParts[1] || '').trim();
  } else {
    p.stempelDataUrl = rawStempel;
  }

  let list = normalizeRhkList(p.rhkList);
  let ttdLayout = normalizeTtdLayout(p.ttdLayout);
  const rawPangkatAtasan = String(p.pangkatAtasan || '');
  if (rawPangkatAtasan.indexOf(META_STORAGE_PREFIX) === 0) {
    try {
      const parsedMeta = JSON.parse(rawPangkatAtasan.slice(META_STORAGE_PREFIX.length));
      if (parsedMeta && Array.isArray(parsedMeta.rhk) && list.length === 0) {
        list = normalizeRhkList(parsedMeta.rhk);
      }
      if (parsedMeta && parsedMeta.ttd) {
        ttdLayout = normalizeTtdLayout(parsedMeta.ttd);
      }
    } catch (e) {
      // ignore malformed json
    }
    p.pangkatAtasan = '';
  } else if (rawPangkatAtasan.indexOf(RHK_STORAGE_PREFIX) === 0) {
    try {
      const parsed = JSON.parse(rawPangkatAtasan.slice(RHK_STORAGE_PREFIX.length));
      if (list.length === 0) {
        list = normalizeRhkList(parsed);
      }
    } catch (e) {
      // ignore malformed json
    }
    p.pangkatAtasan = '';
  }
  p.rhkList = list;
  p.ttdLayout = ttdLayout;
  return p;
}

function formatActivityForSheets(activity) {
  const s = normalizeTimeHm(activity.waktuMulai);
  const e = normalizeTimeHm(activity.waktuSelesai);
  return Object.assign({}, activity, {
    waktuMulai: s ? "'" + s : '',
    waktuSelesai: e ? "'" + e : '',
  });
}

// Unified API Wrappers
async function loginApi(username, password, backendMode) {
  const pwdHash = await sha256Hex(String(password || '').trim());
  if (backendMode === 'sheets') {
    const res = await runApi('doLogin', [String(username || '').trim(), pwdHash]);
    if (!res || !res.success || !res.user || !res.token) {
      return { success: false, message: (res && res.message) || 'Username atau password salah.' };
    }
    const session = {
      user: res.user,
      token: res.token,
      loggedInAt: new Date().toISOString(),
      backendMode: 'sheets',
    };
    persistSession(session);
    return { success: true, session: session };
  }

  await ensureLocalSeed();
  const db = await openLocalDb();
  const uname = String(username || '').trim().toLowerCase();
  const users = await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_USERS, 'readonly');
    const req = tx.objectStore(STORE_USERS).getAll();
    req.onsuccess = function () { resolve(req.result || []); };
    req.onerror = function () { reject(req.error); };
  });
  const found = users.find(function (u) {
    return String(u.username || '').trim().toLowerCase() === uname;
  });
  if (!found) return { success: false, message: 'Username tidak ditemukan.' };
  if (!found.isActive) return { success: false, message: 'Akun dinonaktifkan. Hubungi Super Admin.' };
  if (found.passwordHash !== pwdHash) return { success: false, message: 'Password salah.' };

  const publicUser = Object.assign({}, found);
  delete publicUser.passwordHash;
  const session = {
    user: publicUser,
    token: 'local.' + publicUser.id + '.' + Date.now(),
    loggedInAt: new Date().toISOString(),
    backendMode: 'local',
  };
  persistSession(session);
  return { success: true, session: session };
}

async function fetchUserWorkspaceApi(session, targetUserId) {
  if (session.backendMode === 'sheets') {
    const res = await runApi('getUserWorkspace', [targetUserId, session.user.id, session.token]);
    if (!res || !res.success || !res.profile) {
      throw new Error((res && res.message) || 'Gagal memuat data laporan.');
    }
    const cleanProfile = unpackProfileFromSheets(res.profile);
    const acts = sortActivitiesDesc(
      (res.activities || []).map(function (a) {
        return Object.assign({}, a, {
          waktuMulai: normalizeTimeHm(a.waktuMulai),
          waktuSelesai: normalizeTimeHm(a.waktuSelesai),
        });
      })
    );
    void Promise.all([
      saveUserProfileLocal(targetUserId, cleanProfile),
      replaceUserActivitiesLocal(targetUserId, acts),
    ]).catch(function () {});
    return { profile: cleanProfile, activities: acts };
  }

  const results = await Promise.all([
    getUserProfileLocal(targetUserId),
    getUserActivitiesLocal(targetUserId),
  ]);
  return { profile: unpackProfileFromSheets(results[0]), activities: results[1] };
}

async function fetchAdminKopTemplateApi(session) {
  if (session.backendMode === 'sheets') {
    const res = await runApi('getAdminKopTemplate', [session.user.id, session.token]);
    if (!res || !res.success || !res.kop) {
      throw new Error((res && res.message) || 'Gagal mengambil data template dari Admin.');
    }
    const hasAtasanSchema =
      Object.prototype.hasOwnProperty.call(res.kop, 'namaAtasan') ||
      Object.prototype.hasOwnProperty.call(res.kop, 'nipAtasan') ||
      Object.prototype.hasOwnProperty.call(res.kop, 'jabatanAtasan');
    const unpacked = unpackProfileFromSheets(res.kop);
    unpacked._hasAtasanSchema = hasAtasanSchema;
    return unpacked;
  }
  const localAdmin = await getUserProfileLocal(DEFAULT_SUPERADMIN_ID);
  const unpackedLocal = unpackProfileFromSheets(localAdmin);
  unpackedLocal._hasAtasanSchema = true;
  return unpackedLocal;
}

async function saveProfileApi(session, targetUserId, profile) {
  const cleanLocal = unpackProfileFromSheets(profile);
  if (session.backendMode === 'sheets') {
    const res = await runApi('saveProfile', [
      targetUserId,
      packProfileForSheets(cleanLocal),
      session.user.id,
      session.token,
    ]);
    if (!res || !res.success) throw new Error((res && res.message) || 'Gagal menyimpan profil.');
  }
  await saveUserProfileLocal(targetUserId, cleanLocal);
}

async function saveActivityApi(session, targetUserId, activity) {
  if (session.backendMode === 'sheets') {
    const res = await runApi('saveActivity', [
      targetUserId,
      formatActivityForSheets(activity),
      session.user.id,
      session.token,
    ]);
    if (!res || !res.success) throw new Error((res && res.message) || 'Gagal menyimpan kegiatan.');
  }
  await saveUserActivityLocal(targetUserId, activity);
}

async function deleteActivityApi(session, targetUserId, activityId) {
  if (session.backendMode === 'sheets') {
    const res = await runApi('deleteActivity', [targetUserId, activityId, session.user.id, session.token]);
    if (!res || !res.success) throw new Error((res && res.message) || 'Gagal menghapus kegiatan.');
  }
  await deleteUserActivityLocal(targetUserId, activityId);
}

async function replaceActivitiesApi(session, targetUserId, activities) {
  if (session.backendMode === 'sheets') {
    const formatted = (activities || []).map(formatActivityForSheets);
    const res = await runApi('replaceUserActivities', [
      targetUserId,
      formatted,
      session.user.id,
      session.token,
    ]);
    if (!res || !res.success) throw new Error((res && res.message) || 'Gagal menyimpan daftar kegiatan.');
  }
  await replaceUserActivitiesLocal(targetUserId, activities || []);
}

async function changeOwnPasswordApi(session, oldPwd, newPwd) {
  const oldHash = await sha256Hex(String(oldPwd || '').trim());
  const newHash = await sha256Hex(String(newPwd || '').trim());
  if (session.backendMode === 'sheets') {
    return runApi('changeOwnPassword', [session.user.id, oldHash, newHash, session.token]);
  }
  const db = await openLocalDb();
  const user = await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_USERS, 'readonly');
    const req = tx.objectStore(STORE_USERS).get(session.user.id);
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
  if (!user) return { success: false, message: 'Pengguna tidak ditemukan.' };
  if (user.passwordHash !== oldHash) return { success: false, message: 'Password lama tidak sesuai.' };
  user.passwordHash = newHash;
  user.updatedAt = new Date().toISOString();
  await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_USERS, 'readwrite');
    tx.objectStore(STORE_USERS).put(user);
    tx.oncomplete = function () { resolve(); };
    tx.onerror = function () { reject(tx.error); };
  });
  return { success: true, message: 'Password berhasil diperbarui.' };
}

async function listUsersApi(session) {
  if (session.backendMode === 'sheets') {
    const res = await runApi('listUsers', [session.user.id, session.token]);
    if (!res || !res.success) throw new Error((res && res.message) || 'Gagal memuat pengguna.');
    return res.users || [];
  }
  await ensureLocalSeed();
  const db = await openLocalDb();
  const results = await Promise.all([
    new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE_USERS, 'readonly');
      const req = tx.objectStore(STORE_USERS).getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    }),
    new Promise(function (resolve, reject) {
      const tx = db.transaction(STORE_ACTIVITIES, 'readonly');
      const req = tx.objectStore(STORE_ACTIVITIES).getAll();
      req.onsuccess = function () { resolve(req.result || []); };
      req.onerror = function () { reject(req.error); };
    }),
  ]);
  const actCounts = {};
  const photoCounts = {};
  results[1].forEach(function (a) {
    const uid = a.userId || DEFAULT_SUPERADMIN_ID;
    actCounts[uid] = (actCounts[uid] || 0) + 1;
    photoCounts[uid] = (photoCounts[uid] || 0) + ((a.photos && a.photos.length) || 0);
  });
  return results[0].map(function (u) {
    const pub = Object.assign({}, u);
    delete pub.passwordHash;
    pub.activityCount = actCounts[u.id] || 0;
    pub.photoCount = photoCounts[u.id] || 0;
    return pub;
  });
}

async function saveUserApi(session, userInput, rawPassword, copyKopFromAdmin) {
  const pwdHash = rawPassword && rawPassword.trim() ? await sha256Hex(rawPassword.trim()) : '';
  if (session.backendMode === 'sheets') {
    return runApi('saveUser', [
      userInput,
      pwdHash,
      Boolean(copyKopFromAdmin),
      session.user.id,
      session.token,
    ]);
  }
  await ensureLocalSeed();
  const db = await openLocalDb();
  const uname = String(userInput.username || '').trim().toLowerCase();
  const users = await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_USERS, 'readonly');
    const req = tx.objectStore(STORE_USERS).getAll();
    req.onsuccess = function () { resolve(req.result || []); };
    req.onerror = function () { reject(req.error); };
  });
  const existing = userInput.id ? users.find(function (u) { return u.id === userInput.id; }) : null;
  const dup = users.find(function (u) {
    return u.username.toLowerCase() === uname && (!existing || u.id !== existing.id);
  });
  if (dup) return { success: false, message: 'Username "' + uname + '" sudah dipakai.' };
  const now = new Date().toISOString();
  const id = existing ? existing.id : 'USR-' + Date.now();
  const record = {
    id: id,
    username: uname,
    nama: String(userInput.nama || '').trim(),
    nip: String(userInput.nip || '').trim(),
    jabatan: String(userInput.jabatan || '').trim(),
    unitKerja: String(userInput.unitKerja || '').trim(),
    role: userInput.role === 'super_admin' ? 'super_admin' : 'user',
    isActive: userInput.isActive !== false,
    passwordHash: pwdHash || (existing ? existing.passwordHash : DEFAULT_SUPERADMIN_PASSWORD_HASH),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
  };
  await new Promise(function (resolve, reject) {
    const tx = db.transaction(STORE_USERS, 'readwrite');
    tx.objectStore(STORE_USERS).put(record);
    tx.oncomplete = function () { resolve(); };
    tx.onerror = function () { reject(tx.error); };
  });
  if (!existing) {
    await saveUserProfileLocal(id, Object.assign(createDefaultProfile(), {
      nama: record.nama,
      nip: record.nip,
      jabatan: record.jabatan,
      unitKerja: record.unitKerja,
    }));
  }
  return { success: true, userId: id, message: existing ? 'Data pengguna diperbarui.' : 'Pengguna baru berhasil dibuat.' };
}

async function deleteUserApi(session, targetUserId) {
  if (session.backendMode === 'sheets') {
    return runApi('deleteUser', [targetUserId, session.user.id, session.token]);
  }
  if (targetUserId === session.user.id) {
    return { success: false, message: 'Tidak dapat menghapus akun sendiri.' };
  }
  const db = await openLocalDb();
  const acts = await getUserActivitiesLocal(targetUserId);
  await new Promise(function (resolve, reject) {
    const tx = db.transaction([STORE_USERS, STORE_SETTINGS, STORE_ACTIVITIES], 'readwrite');
    tx.objectStore(STORE_USERS).delete(targetUserId);
    tx.objectStore(STORE_SETTINGS).delete('profile:' + targetUserId);
    const s = tx.objectStore(STORE_ACTIVITIES);
    acts.forEach(function (a) { s.delete(a.id); });
    tx.oncomplete = function () { resolve(); };
    tx.onerror = function () { reject(tx.error); };
  });
  return { success: true, message: 'Pengguna berhasil dihapus.' };
}
