/**
 * ============================================================================
 * E-KINERJA HARIAN — GOOGLE APPS SCRIPT BACKEND (Code.gs)
 * Database: Google Sheets (Users, Profiles, Activities, Photos)
 * Mendukung Multi-User terisolasi + Role Super Admin + HMAC Session Token
 * Dibuat oleh Mazte Projek
 * ============================================================================
 */

// Opsional: Isi Spreadsheet ID jika script dijalankan standalone.
// Jika dipasang lewat Extensions -> Apps Script dari Google Sheet, biarkan kosong ('') atau isi ID-nya.
var SPREADSHEET_ID = '';

var CACHE_PREFIX = 'EKH_';
var CHUNK_SIZE = 45000; // Aman di bawah batas 50.000 karakter per sel Google Sheets

// SHA-256("admin123")
var DEFAULT_ADMIN_HASH = '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9';

var HEADERS = {
  Users: [
    'UserID',
    'Username',
    'PasswordHash',
    'Nama',
    'NIP',
    'Jabatan',
    'UnitKerja',
    'Role',
    'IsActive',
    'CreatedAt',
    'UpdatedAt',
  ],
  Profiles: [
    'UserID',
    'Nama',
    'NIP',
    'PangkatGolongan',
    'Jabatan',
    'UnitKerja',
    'Instansi',
    'Kota',
    'NamaAtasan',
    'NIPAtasan',
    'PangkatAtasan',
    'JabatanAtasan',
    'TampilkanKop',
    'KopBaris1',
    'KopBaris2',
    'KopAlamat',
    'PaperSize',
    'FontFamily',
    'TampilkanTtd',
    'TampilkanKolomRhk',
    'TampilkanLampiranFoto',
    'JudulLaporanHarian',
    'JudulLaporanRekap',
    'LogoDataUrl',
    'TtdPegawaiDataUrl',
    'TtdAtasanDataUrl',
    'UpdatedAt',
  ],
  Activities: [
    'ActivityID',
    'UserID',
    'Tanggal',
    'WaktuMulai',
    'WaktuSelesai',
    'RHK',
    'Uraian',
    'Output',
    'Kuantitas',
    'Satuan',
    'Keterangan',
    'CreatedAt',
    'UpdatedAt',
  ],
  Photos: [
    'PhotoID',
    'ActivityID',
    'UserID',
    'Caption',
    'FileName',
    'SizeKb',
    'Width',
    'Height',
    'Chunk1',
    'Chunk2',
    'Chunk3',
    'Chunk4',
    'CreatedAt',
  ],
  ProfileAssets: [
    'AssetKey',
    'UserID',
    'Field',
    'ChunkIndex',
    'Data',
    'UpdatedAt',
  ],
};

var ASSET_REF_PREFIX = '__ASSET__:';

var ALLOWED_ACTIONS = [
  'ping',
  'setupDatabase',
  'doLogin',
  'getUserWorkspace',
  'getAdminKopTemplate',
  'saveProfile',
  'saveActivity',
  'deleteActivity',
  'replaceUserActivities',
  'changeOwnPassword',
  'listUsers',
  'saveUser',
  'deleteUser',
];

function getSpreadsheet_() {
  if (SPREADSHEET_ID && String(SPREADSHEET_ID).trim() !== '') {
    return SpreadsheetApp.openById(String(SPREADSHEET_ID).trim());
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getSessionSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('EKH_SESSION_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + new Date().getTime();
    props.setProperty('EKH_SESSION_SECRET', secret);
  }
  return secret;
}

function sha256Hex_(text) {
  var bytes = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    String(text || ''),
    Utilities.Charset.UTF_8
  );
  return bytes
    .map(function (b) {
      var v = (b < 0 ? b + 256 : b).toString(16);
      return v.length === 1 ? '0' + v : v;
    })
    .join('');
}

function createSessionToken_(userId, role) {
  var exp = new Date().getTime() + 7 * 24 * 60 * 60 * 1000; // 7 hari
  var payload = userId + '|' + role + '|' + exp;
  var sigBytes = Utilities.computeHmacSha256Signature(payload, getSessionSecret_());
  var sig = Utilities.base64EncodeWebSafe(sigBytes);
  return Utilities.base64EncodeWebSafe(payload) + '.' + sig;
}

function verifySessionToken_(token, expectedUserId) {
  if (!token || String(token).indexOf('.') === -1) return null;
  var parts = String(token).split('.');
  if (parts.length !== 2) return null;
  var payload;
  try {
    payload = Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString();
  } catch (e) {
    return null;
  }
  var expectedSig = Utilities.base64EncodeWebSafe(
    Utilities.computeHmacSha256Signature(payload, getSessionSecret_())
  );
  if (expectedSig !== parts[1]) return null;

  var fields = payload.split('|');
  if (fields.length !== 3) return null;
  var uid = fields[0];
  var role = fields[1];
  var exp = Number(fields[2]);
  if (!exp || new Date().getTime() > exp) return null;
  if (expectedUserId && uid !== expectedUserId) return null;

  return { userId: uid, role: role, exp: exp };
}

function toBool_(val) {
  return String(val).toUpperCase() === 'TRUE';
}

function fromBool_(val) {
  return val ? 'TRUE' : 'FALSE';
}

function ensureSheet_(ss, name, headers) {
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet
      .getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#e8efec')
      .setFontColor('#12241e');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function setupDatabase() {
  var ss = getSpreadsheet_();
  var usersSheet = ensureSheet_(ss, 'Users', HEADERS.Users);
  ensureSheet_(ss, 'Profiles', HEADERS.Profiles);
  ensureSheet_(ss, 'Activities', HEADERS.Activities);
  ensureSheet_(ss, 'Photos', HEADERS.Photos);
  ensureSheet_(ss, 'ProfileAssets', HEADERS.ProfileAssets);

  // Seed default Super Admin if Users sheet has no rows
  if (usersSheet.getLastRow() <= 1) {
    var now = new Date().toISOString();
    usersSheet.appendRow([
      'USR-SUPERADMIN',
      'superadmin',
      DEFAULT_ADMIN_HASH,
      'Super Admin',
      '',
      'Administrator Sistem',
      '',
      'super_admin',
      'TRUE',
      now,
      now,
    ]);
  }

  clearDataCache();
  return {
    success: true,
    message: 'Database Google Sheets berhasil disiapkan.',
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
  };
}

function clearDataCache() {
  var cache = CacheService.getScriptCache();
  cache.removeAll([CACHE_PREFIX + 'USERS']);
}

function readSheetObjects_(sheetName) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    setupDatabase();
    sheet = ss.getSheetByName(sheetName);
  }
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow <= 1 || lastCol === 0) return [];

  var range = sheet.getRange(1, 1, lastRow, lastCol);
  var values = range.getValues();
  var displayValues = range.getDisplayValues();
  var headers = values[0].map(function (h) {
    return String(h).trim();
  });

  var tz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var row = values[r];
    var dispRow = displayValues[r];
    var isEmpty = true;
    for (var c = 0; c < row.length; c++) {
      if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
        isEmpty = false;
        break;
      }
    }
    if (isEmpty) continue;
    var obj = { _rowIndex: r + 1 };
    for (var i = 0; i < headers.length; i++) {
      var colName = headers[i];
      var val = row[i];
      if (colName === 'WaktuMulai' || colName === 'WaktuSelesai') {
        if (val instanceof Date) {
          var disp = String(dispRow[i] || '').trim();
          var mDisp = disp.match(/^(\d{1,2})[:.](\d{2})/);
          if (mDisp) {
            val = (mDisp[1].length === 1 ? '0' + mDisp[1] : mDisp[1]) + ':' + mDisp[2];
          } else {
            val = Utilities.formatDate(val, tz, 'HH:mm');
          }
        } else {
          val = String(val || '').replace(/^'+/, '');
        }
      } else if (val instanceof Date) {
        if (colName === 'CreatedAt' || colName === 'UpdatedAt') {
          val = val.toISOString();
        } else {
          val = Utilities.formatDate(val, tz, 'yyyy-MM-dd');
        }
      }
      obj[colName] = val === null || val === undefined ? '' : val;
    }
    rows.push(obj);
  }
  return rows;
}

function mapUserPublic_(row) {
  return {
    id: String(row.UserID || ''),
    username: String(row.Username || ''),
    nama: String(row.Nama || ''),
    nip: String(row.NIP || ''),
    jabatan: String(row.Jabatan || ''),
    unitKerja: String(row.UnitKerja || ''),
    role: String(row.Role || 'user') === 'super_admin' ? 'super_admin' : 'user',
    isActive: toBool_(row.IsActive),
    createdAt: String(row.CreatedAt || ''),
    updatedAt: String(row.UpdatedAt || ''),
  };
}

function loadProfileAssetsMap_(userId) {
  var ss = getSpreadsheet_();
  var sheet = ss.getSheetByName('ProfileAssets');
  if (!sheet || sheet.getLastRow() <= 1) return {};
  var rows = readSheetObjects_('ProfileAssets');
  var buckets = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i];
    if (String(r.UserID) !== String(userId)) continue;
    var field = String(r.Field || '');
    if (!field) continue;
    if (!buckets[field]) buckets[field] = [];
    buckets[field].push({
      idx: Number(r.ChunkIndex) || 0,
      data: String(r.Data || ''),
    });
  }
  var out = {};
  var fields = Object.keys(buckets);
  for (var f = 0; f < fields.length; f++) {
    var key = fields[f];
    buckets[key].sort(function (a, b) {
      return a.idx - b.idx;
    });
    var joined = '';
    for (var j = 0; j < buckets[key].length; j++) {
      joined += buckets[key][j].data;
    }
    out[key] = joined;
  }
  return out;
}

function resolveProfileAsset_(rawVal, field, assetsMap) {
  var s = String(rawVal || '');
  if (s === ASSET_REF_PREFIX + field) {
    return (assetsMap && assetsMap[field]) || '';
  }
  return s;
}

function saveProfileAssetChunks_(ss, userId, field, fullStr, now, forceAssetSheet) {
  var str = String(fullStr || '');
  var assetSheet = ensureSheet_(ss, 'ProfileAssets', HEADERS.ProfileAssets);
  var existing = readSheetObjects_('ProfileAssets');
  var toDelete = [];
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i].UserID) === String(userId) && String(existing[i].Field) === String(field)) {
      toDelete.push(existing[i]._rowIndex);
    }
  }
  toDelete.sort(function (a, b) {
    return b - a;
  });
  for (var d = 0; d < toDelete.length; d++) {
    assetSheet.deleteRow(toDelete[d]);
  }

  if (!str) return '';
  if (!forceAssetSheet && str.length <= CHUNK_SIZE) {
    return str;
  }

  var chunkRows = [];
  var idx = 0;
  for (var pos = 0; pos < str.length; pos += CHUNK_SIZE) {
    chunkRows.push([
      String(userId) + ':' + String(field) + ':' + idx,
      String(userId),
      String(field),
      idx,
      str.slice(pos, pos + CHUNK_SIZE),
      now,
    ]);
    idx++;
  }
  if (chunkRows.length > 0) {
    assetSheet
      .getRange(assetSheet.getLastRow() + 1, 1, chunkRows.length, HEADERS.ProfileAssets.length)
      .setValues(chunkRows);
  }
  return ASSET_REF_PREFIX + field;
}

function mapProfileRow_(row, fallbackUser, assetsMap) {
  var am = assetsMap || {};
  if (!row) {
    return {
      nama: fallbackUser ? fallbackUser.nama : '',
      nip: fallbackUser ? fallbackUser.nip : '',
      pangkatGolongan: '',
      jabatan: fallbackUser ? fallbackUser.jabatan : '',
      unitKerja: fallbackUser ? fallbackUser.unitKerja : '',
      instansi: '',
      kota: '',
      ttdPegawaiDataUrl: '',
      namaAtasan: '',
      nipAtasan: '',
      pangkatAtasan: '',
      jabatanAtasan: '',
      ttdAtasanDataUrl: '',
      stempelDataUrl: '',
      tampilkanKop: false,
      logoDataUrl: '',
      logoKananDataUrl: '',
      kopBaris1: '',
      kopBaris2: '',
      kopAlamat: '',
      paperSize: 'a4',
      fontFamily: 'times',
      tampilkanTtd: true,
      tampilkanKolomRhk: true,
      tampilkanLampiranFoto: true,
      judulLaporanHarian: 'LAPORAN KINERJA HARIAN',
      judulLaporanRekap: 'REKAPITULASI LAPORAN KINERJA HARIAN',
    };
  }
  return {
    nama: String(row.Nama || ''),
    nip: String(row.NIP || ''),
    pangkatGolongan: String(row.PangkatGolongan || ''),
    jabatan: String(row.Jabatan || ''),
    unitKerja: String(row.UnitKerja || ''),
    instansi: String(row.Instansi || ''),
    kota: String(row.Kota || ''),
    ttdPegawaiDataUrl: resolveProfileAsset_(row.TtdPegawaiDataUrl, 'ttdPegawaiDataUrl', am),
    namaAtasan: String(row.NamaAtasan || ''),
    nipAtasan: String(row.NIPAtasan || ''),
    pangkatAtasan: String(row.PangkatAtasan || ''),
    jabatanAtasan: String(row.JabatanAtasan || ''),
    ttdAtasanDataUrl: resolveProfileAsset_(row.TtdAtasanDataUrl, 'ttdAtasanDataUrl', am),
    stempelDataUrl: String(am.stempelDataUrl || ''),
    tampilkanKop: toBool_(row.TampilkanKop),
    logoDataUrl: resolveProfileAsset_(row.LogoDataUrl, 'logoDataUrl', am),
    logoKananDataUrl: String(am.logoKananDataUrl || ''),
    kopBaris1: String(row.KopBaris1 || ''),
    kopBaris2: String(row.KopBaris2 || ''),
    kopAlamat: String(row.KopAlamat || ''),
    paperSize: String(row.PaperSize || 'a4') === 'f4' ? 'f4' : 'a4',
    fontFamily: String(row.FontFamily || 'times') === 'helvetica' ? 'helvetica' : 'times',
    tampilkanTtd: row.TampilkanTtd === '' ? true : toBool_(row.TampilkanTtd),
    tampilkanKolomRhk: row.TampilkanKolomRhk === '' ? true : toBool_(row.TampilkanKolomRhk),
    tampilkanLampiranFoto:
      row.TampilkanLampiranFoto === '' ? true : toBool_(row.TampilkanLampiranFoto),
    judulLaporanHarian: String(row.JudulLaporanHarian || 'LAPORAN KINERJA HARIAN'),
    judulLaporanRekap: String(row.JudulLaporanRekap || 'REKAPITULASI LAPORAN KINERJA HARIAN'),
  };
}

function splitIntoChunks_(str) {
  var s = String(str || '');
  return [
    s.slice(0, CHUNK_SIZE),
    s.slice(CHUNK_SIZE, CHUNK_SIZE * 2),
    s.slice(CHUNK_SIZE * 2, CHUNK_SIZE * 3),
    s.slice(CHUNK_SIZE * 3, CHUNK_SIZE * 4),
  ];
}

function ping() {
  var ss = getSpreadsheet_();
  var users = readSheetObjects_('Users');
  return {
    success: true,
    app: 'ekinerja-laporan-harian',
    spreadsheetName: ss.getName(),
    spreadsheetUrl: ss.getUrl(),
    totalUsers: users.length,
  };
}

function doLogin(username, passwordHashOrPlain) {
  var uname = String(username || '').trim().toLowerCase();
  var pwdInput = String(passwordHashOrPlain || '').trim();
  if (!uname || !pwdInput) {
    return { success: false, message: 'Username dan password wajib diisi.' };
  }

  var users = readSheetObjects_('Users');
  if (users.length === 0) {
    setupDatabase();
    users = readSheetObjects_('Users');
  }

  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].Username || '').trim().toLowerCase() === uname) {
      found = users[i];
      break;
    }
  }

  if (!found) {
    return { success: false, message: 'Username tidak ditemukan.' };
  }
  if (!toBool_(found.IsActive)) {
    return {
      success: false,
      message: 'Akun Anda dinonaktifkan. Hubungi Super Admin.',
    };
  }

  var storedHash = String(found.PasswordHash || '').trim();
  var inputAsHash = sha256Hex_(pwdInput);
  var match = storedHash === pwdInput || storedHash === inputAsHash || sha256Hex_(storedHash) === pwdInput;

  if (!match) {
    return { success: false, message: 'Password salah.' };
  }

  var publicUser = mapUserPublic_(found);
  var token = createSessionToken_(publicUser.id, publicUser.role);

  return {
    success: true,
    user: publicUser,
    token: token,
  };
}

function authorize_(requesterId, requesterToken, targetUserId, requireSuperAdmin) {
  var session = verifySessionToken_(requesterToken, requesterId);
  if (!session) {
    return { ok: false, message: 'Sesi login tidak valid atau telah berakhir. Silakan login ulang.' };
  }
  // Confirm requester still active in Users sheet
  var users = readSheetObjects_('Users');
  var reqUser = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].UserID) === session.userId) {
      reqUser = users[i];
      break;
    }
  }
  if (!reqUser || !toBool_(reqUser.IsActive)) {
    return { ok: false, message: 'Akun tidak aktif atau telah dihapus.' };
  }
  var realRole = String(reqUser.Role || 'user') === 'super_admin' ? 'super_admin' : 'user';
  if (requireSuperAdmin && realRole !== 'super_admin') {
    return { ok: false, message: 'Akses ditolak. Hanya Super Admin yang diizinkan.' };
  }
  if (targetUserId && targetUserId !== session.userId && realRole !== 'super_admin') {
    return { ok: false, message: 'Akses ditolak. Anda hanya dapat mengakses dokumen Anda sendiri.' };
  }
  return { ok: true, user: mapUserPublic_(reqUser) };
}

function getUserWorkspace(targetUserId, requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, targetUserId, false);
  if (!auth.ok) return { success: false, message: auth.message };

  var users = readSheetObjects_('Users');
  var targetUser = null;
  for (var u = 0; u < users.length; u++) {
    if (String(users[u].UserID) === String(targetUserId)) {
      targetUser = mapUserPublic_(users[u]);
      break;
    }
  }

  var profiles = readSheetObjects_('Profiles');
  var profileRow = null;
  for (var p = 0; p < profiles.length; p++) {
    if (String(profiles[p].UserID) === String(targetUserId)) {
      profileRow = profiles[p];
      break;
    }
  }

  var allPhotos = readSheetObjects_('Photos');
  var photosByActivity = {};
  for (var f = 0; f < allPhotos.length; f++) {
    var ph = allPhotos[f];
    if (String(ph.UserID) !== String(targetUserId)) continue;
    var actId = String(ph.ActivityID);
    if (!photosByActivity[actId]) photosByActivity[actId] = [];
    photosByActivity[actId].push({
      id: String(ph.PhotoID || ''),
      dataUrl:
        String(ph.Chunk1 || '') +
        String(ph.Chunk2 || '') +
        String(ph.Chunk3 || '') +
        String(ph.Chunk4 || ''),
      caption: String(ph.Caption || ''),
      fileName: String(ph.FileName || ''),
      sizeKb: Number(ph.SizeKb) || 0,
      width: Number(ph.Width) || 0,
      height: Number(ph.Height) || 0,
      createdAt: String(ph.CreatedAt || ''),
    });
  }

  var allActivities = readSheetObjects_('Activities');
  var userActivities = [];
  for (var a = 0; a < allActivities.length; a++) {
    var act = allActivities[a];
    if (String(act.UserID) !== String(targetUserId)) continue;
    var aid = String(act.ActivityID || '');
    userActivities.push({
      id: aid,
      userId: String(act.UserID || ''),
      tanggal: String(act.Tanggal || ''),
      waktuMulai: String(act.WaktuMulai || ''),
      waktuSelesai: String(act.WaktuSelesai || ''),
      rhk: String(act.RHK || ''),
      uraian: String(act.Uraian || ''),
      output: String(act.Output || ''),
      kuantitas: Number(act.Kuantitas) || 1,
      satuan: String(act.Satuan || 'Kegiatan'),
      keterangan: String(act.Keterangan || ''),
      photos: photosByActivity[aid] || [],
      createdAt: String(act.CreatedAt || ''),
      updatedAt: String(act.UpdatedAt || ''),
    });
  }

  var assetsMap = loadProfileAssetsMap_(targetUserId);

  return {
    success: true,
    user: targetUser,
    profile: mapProfileRow_(profileRow, targetUser, assetsMap),
    activities: userActivities,
  };
}

function getAdminKopTemplate(requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, null, false);
  if (!auth.ok) return { success: false, message: auth.message };

  var users = readSheetObjects_('Users');
  var adminId = '';
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].Role) === 'super_admin' && toBool_(users[i].IsActive)) {
      if (String(users[i].UserID) === 'USR-SUPERADMIN') {
        adminId = 'USR-SUPERADMIN';
        break;
      }
      if (!adminId) adminId = String(users[i].UserID);
    }
  }

  if (!adminId) {
    return { success: false, message: 'Akun Super Admin tidak ditemukan.' };
  }

  var profiles = readSheetObjects_('Profiles');
  var adminProf = null;
  for (var p = 0; p < profiles.length; p++) {
    if (String(profiles[p].UserID) === adminId) {
      adminProf = profiles[p];
      break;
    }
  }

  if (!adminProf) {
    return { success: false, message: 'Super Admin belum mengatur Kop Surat.' };
  }

  var adminAssets = loadProfileAssetsMap_(adminId);

  return {
    success: true,
    kop: {
      tampilkanKop: toBool_(adminProf.TampilkanKop),
      kopBaris1: String(adminProf.KopBaris1 || ''),
      kopBaris2: String(adminProf.KopBaris2 || ''),
      kopAlamat: String(adminProf.KopAlamat || ''),
      logoDataUrl: resolveProfileAsset_(adminProf.LogoDataUrl, 'logoDataUrl', adminAssets),
      logoKananDataUrl: String(adminAssets.logoKananDataUrl || ''),
      instansi: String(adminProf.Instansi || ''),
      kota: String(adminProf.Kota || ''),
      namaAtasan: String(adminProf.NamaAtasan || ''),
      nipAtasan: String(adminProf.NIPAtasan || ''),
      jabatanAtasan: String(adminProf.JabatanAtasan || ''),
      ttdAtasanDataUrl: resolveProfileAsset_(adminProf.TtdAtasanDataUrl, 'ttdAtasanDataUrl', adminAssets),
      stempelDataUrl: String(adminAssets.stempelDataUrl || ''),
      paperSize: String(adminProf.PaperSize || 'a4') === 'f4' ? 'f4' : 'a4',
      fontFamily: String(adminProf.FontFamily || 'times') === 'helvetica' ? 'helvetica' : 'times',
    },
  };
}

function saveProfile(targetUserId, profileObj, requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, targetUserId, false);
  if (!auth.ok) return { success: false, message: auth.message };

  var ss = getSpreadsheet_();
  var sheet = ensureSheet_(ss, 'Profiles', HEADERS.Profiles);
  var rows = readSheetObjects_('Profiles');
  var existingRowIndex = -1;
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].UserID) === String(targetUserId)) {
      existingRowIndex = rows[i]._rowIndex;
      break;
    }
  }

  var p = profileObj || {};
  var now = new Date().toISOString();

  var storedLogo = saveProfileAssetChunks_(ss, targetUserId, 'logoDataUrl', p.logoDataUrl || '', now, false);
  saveProfileAssetChunks_(ss, targetUserId, 'logoKananDataUrl', p.logoKananDataUrl || '', now, true);
  var storedTtdPegawai = saveProfileAssetChunks_(ss, targetUserId, 'ttdPegawaiDataUrl', p.ttdPegawaiDataUrl || '', now, false);
  var storedTtdAtasan = saveProfileAssetChunks_(ss, targetUserId, 'ttdAtasanDataUrl', p.ttdAtasanDataUrl || '', now, false);
  saveProfileAssetChunks_(ss, targetUserId, 'stempelDataUrl', p.stempelDataUrl || '', now, true);

  var rowValues = [
    String(targetUserId),
    String(p.nama || ''),
    String(p.nip || ''),
    String(p.pangkatGolongan || ''),
    String(p.jabatan || ''),
    String(p.unitKerja || ''),
    String(p.instansi || ''),
    String(p.kota || ''),
    String(p.namaAtasan || ''),
    String(p.nipAtasan || ''),
    String(p.pangkatAtasan || ''),
    String(p.jabatanAtasan || ''),
    fromBool_(p.tampilkanKop),
    String(p.kopBaris1 || ''),
    String(p.kopBaris2 || ''),
    String(p.kopAlamat || ''),
    String(p.paperSize || 'a4'),
    String(p.fontFamily || 'times'),
    fromBool_(p.tampilkanTtd !== false),
    fromBool_(p.tampilkanKolomRhk !== false),
    fromBool_(p.tampilkanLampiranFoto !== false),
    String(p.judulLaporanHarian || 'LAPORAN KINERJA HARIAN'),
    String(p.judulLaporanRekap || 'REKAPITULASI LAPORAN KINERJA HARIAN'),
    storedLogo,
    storedTtdPegawai,
    storedTtdAtasan,
    now,
  ];

  if (existingRowIndex > 1) {
    sheet.getRange(existingRowIndex, 3).setNumberFormat('@'); // NIP
    sheet.getRange(existingRowIndex, 10).setNumberFormat('@'); // NIPAtasan
    sheet.getRange(existingRowIndex, 1, 1, rowValues.length).setValues([rowValues]);
  } else {
    var profRowIdx = sheet.getLastRow() + 1;
    sheet.getRange(profRowIdx, 3).setNumberFormat('@');
    sheet.getRange(profRowIdx, 10).setNumberFormat('@');
    sheet.getRange(profRowIdx, 1, 1, rowValues.length).setValues([rowValues]);
  }

  clearDataCache();
  return { success: true, message: 'Profil tersimpan di Google Sheets.' };
}

function deletePhotosForActivity_(photoSheet, targetUserId, activityId) {
  var rows = readSheetObjects_('Photos');
  var toDelete = [];
  for (var i = 0; i < rows.length; i++) {
    if (
      String(rows[i].UserID) === String(targetUserId) &&
      String(rows[i].ActivityID) === String(activityId)
    ) {
      toDelete.push(rows[i]._rowIndex);
    }
  }
  toDelete.sort(function (a, b) {
    return b - a;
  });
  for (var j = 0; j < toDelete.length; j++) {
    photoSheet.deleteRow(toDelete[j]);
  }
}

function saveActivity(targetUserId, activityObj, requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, targetUserId, false);
  if (!auth.ok) return { success: false, message: auth.message };

  var a = activityObj || {};
  if (!a.tanggal || !a.uraian) {
    return { success: false, message: 'Tanggal dan uraian kegiatan wajib diisi.' };
  }

  var ss = getSpreadsheet_();
  var actSheet = ensureSheet_(ss, 'Activities', HEADERS.Activities);
  var photoSheet = ensureSheet_(ss, 'Photos', HEADERS.Photos);

  var actId = String(a.id || 'KEG-' + new Date().getTime());
  var now = new Date().toISOString();

  var rows = readSheetObjects_('Activities');
  var existingRowIndex = -1;
  for (var i = 0; i < rows.length; i++) {
    if (
      String(rows[i].ActivityID) === actId &&
      String(rows[i].UserID) === String(targetUserId)
    ) {
      existingRowIndex = rows[i]._rowIndex;
      break;
    }
  }

  var rowValues = [
    actId,
    String(targetUserId),
    String(a.tanggal || '').replace(/^'+/, ''),
    String(a.waktuMulai || '').replace(/^'+/, ''),
    String(a.waktuSelesai || '').replace(/^'+/, ''),
    String(a.rhk || ''),
    String(a.uraian || ''),
    String(a.output || ''),
    Number(a.kuantitas) || 1,
    String(a.satuan || 'Kegiatan'),
    String(a.keterangan || ''),
    String(a.createdAt || now),
    now,
  ];

  if (existingRowIndex > 1) {
    var targetRange = actSheet.getRange(existingRowIndex, 1, 1, rowValues.length);
    // Keep Tanggal, WaktuMulai, WaktuSelesai as plain text so Sheets never converts HH:mm to 1899-12-30
    actSheet.getRange(existingRowIndex, 3, 1, 3).setNumberFormat('@');
    targetRange.setValues([rowValues]);
  } else {
    var newRowIdx = actSheet.getLastRow() + 1;
    actSheet.getRange(newRowIdx, 3, 1, 3).setNumberFormat('@');
    actSheet.getRange(newRowIdx, 1, 1, rowValues.length).setValues([rowValues]);
  }

  // Replace photos for this activity
  deletePhotosForActivity_(photoSheet, targetUserId, actId);
  var photos = Array.isArray(a.photos) ? a.photos : [];
  for (var p = 0; p < photos.length; p++) {
    var ph = photos[p];
    var chunks = splitIntoChunks_(ph.dataUrl || '');
    photoSheet.appendRow([
      String(ph.id || 'FOTO-' + new Date().getTime() + '-' + p),
      actId,
      String(targetUserId),
      String(ph.caption || ''),
      String(ph.fileName || ''),
      Number(ph.sizeKb) || 0,
      Number(ph.width) || 0,
      Number(ph.height) || 0,
      chunks[0],
      chunks[1],
      chunks[2],
      chunks[3],
      String(ph.createdAt || now),
    ]);
  }

  clearDataCache();
  return { success: true, id: actId, message: 'Kegiatan tersimpan di Google Sheets.' };
}

function deleteActivity(targetUserId, activityId, requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, targetUserId, false);
  if (!auth.ok) return { success: false, message: auth.message };

  var ss = getSpreadsheet_();
  var actSheet = ensureSheet_(ss, 'Activities', HEADERS.Activities);
  var photoSheet = ensureSheet_(ss, 'Photos', HEADERS.Photos);

  var rows = readSheetObjects_('Activities');
  for (var i = rows.length - 1; i >= 0; i--) {
    if (
      String(rows[i].ActivityID) === String(activityId) &&
      String(rows[i].UserID) === String(targetUserId)
    ) {
      actSheet.deleteRow(rows[i]._rowIndex);
    }
  }
  deletePhotosForActivity_(photoSheet, targetUserId, activityId);

  clearDataCache();
  return { success: true, message: 'Kegiatan berhasil dihapus dari Google Sheets.' };
}

function replaceUserActivities(targetUserId, activitiesArr, requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, targetUserId, false);
  if (!auth.ok) return { success: false, message: auth.message };

  var ss = getSpreadsheet_();
  var actSheet = ensureSheet_(ss, 'Activities', HEADERS.Activities);
  var photoSheet = ensureSheet_(ss, 'Photos', HEADERS.Photos);

  // Remove old activities for this user only
  var oldActs = readSheetObjects_('Activities');
  for (var i = oldActs.length - 1; i >= 0; i--) {
    if (String(oldActs[i].UserID) === String(targetUserId)) {
      actSheet.deleteRow(oldActs[i]._rowIndex);
    }
  }
  var oldPhotos = readSheetObjects_('Photos');
  for (var j = oldPhotos.length - 1; j >= 0; j--) {
    if (String(oldPhotos[j].UserID) === String(targetUserId)) {
      photoSheet.deleteRow(oldPhotos[j]._rowIndex);
    }
  }

  var list = Array.isArray(activitiesArr) ? activitiesArr : [];
  var now = new Date().toISOString();
  for (var k = 0; k < list.length; k++) {
    var a = list[k];
    var actId = String(a.id || 'KEG-' + new Date().getTime() + '-' + k);
    var repRowIdx = actSheet.getLastRow() + 1;
    actSheet.getRange(repRowIdx, 3, 1, 3).setNumberFormat('@');
    actSheet.getRange(repRowIdx, 1, 1, 13).setValues([[
      actId,
      String(targetUserId),
      String(a.tanggal || '').replace(/^'+/, ''),
      String(a.waktuMulai || '').replace(/^'+/, ''),
      String(a.waktuSelesai || '').replace(/^'+/, ''),
      String(a.rhk || ''),
      String(a.uraian || ''),
      String(a.output || ''),
      Number(a.kuantitas) || 1,
      String(a.satuan || 'Kegiatan'),
      String(a.keterangan || ''),
      String(a.createdAt || now),
      String(a.updatedAt || now),
    ]]);
    var photos = Array.isArray(a.photos) ? a.photos : [];
    for (var p = 0; p < photos.length; p++) {
      var ph = photos[p];
      var chunks = splitIntoChunks_(ph.dataUrl || '');
      photoSheet.appendRow([
        String(ph.id || 'FOTO-' + new Date().getTime() + '-' + k + '-' + p),
        actId,
        String(targetUserId),
        String(ph.caption || ''),
        String(ph.fileName || ''),
        Number(ph.sizeKb) || 0,
        Number(ph.width) || 0,
        Number(ph.height) || 0,
        chunks[0],
        chunks[1],
        chunks[2],
        chunks[3],
        String(ph.createdAt || now),
      ]);
    }
  }

  clearDataCache();
  return { success: true, count: list.length };
}

function changeOwnPassword(targetUserId, oldHash, newHash, requesterToken) {
  var auth = authorize_(targetUserId, requesterToken, targetUserId, false);
  if (!auth.ok) return { success: false, message: auth.message };
  if (!newHash || String(newHash).length < 16) {
    return { success: false, message: 'Password baru tidak valid.' };
  }

  var ss = getSpreadsheet_();
  var sheet = ensureSheet_(ss, 'Users', HEADERS.Users);
  var rows = readSheetObjects_('Users');
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i].UserID) === String(targetUserId)) {
      var stored = String(rows[i].PasswordHash || '').trim();
      if (stored !== oldHash && sha256Hex_(stored) !== oldHash) {
        return { success: false, message: 'Password lama tidak sesuai.' };
      }
      sheet.getRange(rows[i]._rowIndex, 3).setValue(String(newHash));
      sheet.getRange(rows[i]._rowIndex, 11).setValue(new Date().toISOString());
      clearDataCache();
      return { success: true, message: 'Password berhasil diperbarui.' };
    }
  }
  return { success: false, message: 'Pengguna tidak ditemukan.' };
}

function listUsers(requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, null, true);
  if (!auth.ok) return { success: false, message: auth.message };

  var users = readSheetObjects_('Users');
  var activities = readSheetObjects_('Activities');
  var photos = readSheetObjects_('Photos');

  var actCounts = {};
  for (var a = 0; a < activities.length; a++) {
    var uid = String(activities[a].UserID);
    actCounts[uid] = (actCounts[uid] || 0) + 1;
  }
  var photoCounts = {};
  for (var p = 0; p < photos.length; p++) {
    var puid = String(photos[p].UserID);
    photoCounts[puid] = (photoCounts[puid] || 0) + 1;
  }

  var result = users.map(function (row) {
    var u = mapUserPublic_(row);
    u.activityCount = actCounts[u.id] || 0;
    u.photoCount = photoCounts[u.id] || 0;
    return u;
  });

  return { success: true, users: result };
}

function saveUser(userObj, passwordHash, copyKopFromAdmin, requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, null, true);
  if (!auth.ok) return { success: false, message: auth.message };

  var u = userObj || {};
  var uname = String(u.username || '').trim().toLowerCase();
  if (!uname || !String(u.nama || '').trim()) {
    return { success: false, message: 'Username dan Nama lengkap wajib diisi.' };
  }

  var ss = getSpreadsheet_();
  var sheet = ensureSheet_(ss, 'Users', HEADERS.Users);
  var rows = readSheetObjects_('Users');

  var existing = null;
  var activeSuperAdminCount = 0;
  for (var i = 0; i < rows.length; i++) {
    var rowId = String(rows[i].UserID);
    var rowUname = String(rows[i].Username || '').trim().toLowerCase();
    if (String(rows[i].Role) === 'super_admin' && toBool_(rows[i].IsActive)) {
      activeSuperAdminCount++;
    }
    if (u.id && rowId === String(u.id)) {
      existing = rows[i];
    } else if (rowUname === uname) {
      return { success: false, message: 'Username "' + uname + '" sudah dipakai pengguna lain.' };
    }
  }

  var now = new Date().toISOString();
  var role = String(u.role) === 'super_admin' ? 'super_admin' : 'user';
  var isActive = u.isActive !== false;

  if (existing) {
    var wasActiveSuperAdmin =
      String(existing.Role) === 'super_admin' && toBool_(existing.IsActive);
    if (wasActiveSuperAdmin && (role !== 'super_admin' || !isActive) && activeSuperAdminCount <= 1) {
      return {
        success: false,
        message: 'Tidak dapat menonaktifkan atau menurunkan satu-satunya Super Admin aktif.',
      };
    }

    var nextHash = passwordHash ? String(passwordHash) : String(existing.PasswordHash || '');
    var rowValues = [
      String(existing.UserID),
      uname,
      nextHash,
      String(u.nama || '').trim(),
      String(u.nip || '').trim(),
      String(u.jabatan || '').trim(),
      String(u.unitKerja || '').trim(),
      role,
      fromBool_(isActive),
      String(existing.CreatedAt || now),
      now,
    ];
    sheet.getRange(existing._rowIndex, 5).setNumberFormat('@'); // NIP
    sheet.getRange(existing._rowIndex, 1, 1, rowValues.length).setValues([rowValues]);
    clearDataCache();
    return { success: true, userId: String(existing.UserID), message: 'Data pengguna diperbarui.' };
  } else {
    if (!passwordHash) {
      return { success: false, message: 'Password wajib diisi untuk pengguna baru.' };
    }
    var newId = 'USR-' + new Date().getTime() + '-' + Math.floor(Math.random() * 900 + 100);
    var newUserRow = sheet.getLastRow() + 1;
    sheet.getRange(newUserRow, 5).setNumberFormat('@'); // NIP
    sheet.getRange(newUserRow, 1, 1, 11).setValues([[
      newId,
      uname,
      String(passwordHash),
      String(u.nama || '').trim(),
      String(u.nip || '').trim(),
      String(u.jabatan || '').trim(),
      String(u.unitKerja || '').trim(),
      role,
      fromBool_(isActive),
      now,
      now,
    ]]);

    // Initialize isolated Profile row for the new user
    var adminKop = null;
    if (copyKopFromAdmin) {
      var profs = readSheetObjects_('Profiles');
      for (var p = 0; p < profs.length; p++) {
        if (String(profs[p].UserID) === String(requesterId)) {
          adminKop = profs[p];
          break;
        }
      }
    }

    var copiedLogo = '';
    var copiedTtdAtasan = '';
    if (adminKop) {
      var adminAssetsForCopy = loadProfileAssetsMap_(requesterId);
      var rawLogoCopy = resolveProfileAsset_(adminKop.LogoDataUrl, 'logoDataUrl', adminAssetsForCopy);
      var rawLogoKananCopy = String(adminAssetsForCopy.logoKananDataUrl || '');
      var rawTtdAtasanCopy = resolveProfileAsset_(adminKop.TtdAtasanDataUrl, 'ttdAtasanDataUrl', adminAssetsForCopy);
      var rawStempelCopy = String(adminAssetsForCopy.stempelDataUrl || '');
      copiedLogo = saveProfileAssetChunks_(ss, newId, 'logoDataUrl', rawLogoCopy, now, false);
      if (rawLogoKananCopy) {
        saveProfileAssetChunks_(ss, newId, 'logoKananDataUrl', rawLogoKananCopy, now, true);
      }
      copiedTtdAtasan = saveProfileAssetChunks_(ss, newId, 'ttdAtasanDataUrl', rawTtdAtasanCopy, now, false);
      if (rawStempelCopy) {
        saveProfileAssetChunks_(ss, newId, 'stempelDataUrl', rawStempelCopy, now, true);
      }
    }

    var profSheet = ensureSheet_(ss, 'Profiles', HEADERS.Profiles);
    profSheet.appendRow([
      newId,
      String(u.nama || '').trim(),
      String(u.nip || '').trim(),
      '',
      String(u.jabatan || '').trim(),
      String(u.unitKerja || '').trim(),
      adminKop ? String(adminKop.Instansi || '') : '',
      adminKop ? String(adminKop.Kota || '') : '',
      adminKop ? String(adminKop.NamaAtasan || '') : '',
      adminKop ? String(adminKop.NIPAtasan || '') : '',
      '',
      adminKop ? String(adminKop.JabatanAtasan || '') : '',
      adminKop ? String(adminKop.TampilkanKop || 'FALSE') : 'FALSE',
      adminKop ? String(adminKop.KopBaris1 || '') : '',
      adminKop ? String(adminKop.KopBaris2 || '') : '',
      adminKop ? String(adminKop.KopAlamat || '') : '',
      adminKop ? String(adminKop.PaperSize || 'a4') : 'a4',
      adminKop ? String(adminKop.FontFamily || 'times') : 'times',
      'TRUE',
      'TRUE',
      'TRUE',
      'LAPORAN KINERJA HARIAN',
      'REKAPITULASI LAPORAN KINERJA HARIAN',
      copiedLogo,
      '',
      copiedTtdAtasan,
      now,
    ]);

    clearDataCache();
    return { success: true, userId: newId, message: 'Pengguna baru berhasil dibuat.' };
  }
}

function deleteUser(targetUserId, requesterId, requesterToken) {
  var auth = authorize_(requesterId, requesterToken, null, true);
  if (!auth.ok) return { success: false, message: auth.message };

  if (String(targetUserId) === String(requesterId)) {
    return { success: false, message: 'Anda tidak dapat menghapus akun Anda sendiri.' };
  }

  var ss = getSpreadsheet_();
  var usersSheet = ensureSheet_(ss, 'Users', HEADERS.Users);
  var profSheet = ensureSheet_(ss, 'Profiles', HEADERS.Profiles);
  var actSheet = ensureSheet_(ss, 'Activities', HEADERS.Activities);
  var photoSheet = ensureSheet_(ss, 'Photos', HEADERS.Photos);
  var assetSheet = ensureSheet_(ss, 'ProfileAssets', HEADERS.ProfileAssets);

  var delByUid = function (sheet, sheetName) {
    var rows = readSheetObjects_(sheetName);
    for (var i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i].UserID) === String(targetUserId)) {
        sheet.deleteRow(rows[i]._rowIndex);
      }
    }
  };

  delByUid(photoSheet, 'Photos');
  delByUid(assetSheet, 'ProfileAssets');
  delByUid(actSheet, 'Activities');
  delByUid(profSheet, 'Profiles');
  delByUid(usersSheet, 'Users');

  clearDataCache();
  return { success: true, message: 'Pengguna beserta seluruh dokumennya berhasil dihapus.' };
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function doGet(e) {
  try {
    var page = e && e.parameter && e.parameter.p ? String(e.parameter.p) : 'Index';
    if (page !== 'Index') page = 'Index';
    var template = HtmlService.createTemplateFromFile(page);
    template.serverData = '{}';
    return template
      .evaluate()
      .setTitle('E-Kinerja Harian — Data Dukung Laporan PDF')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1.0, viewport-fit=cover');
  } catch (err) {
    // Fallback JSON if Index.html hasn't been added to Apps Script project yet
    return ContentService.createTextOutput(
      JSON.stringify({
        success: true,
        service: 'E-Kinerja Harian GAS API',
        hint: 'Gunakan POST JSON { action, args } atau tambahkan file HTML Index, Stylesheet, dan JavaScript di Apps Script.',
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var payload = JSON.parse(raw);
    var action = String(payload.action || '');
    var args = Array.isArray(payload.args) ? payload.args : [];

    if (ALLOWED_ACTIONS.indexOf(action) === -1 || typeof this[action] !== 'function') {
      return ContentService.createTextOutput(
        JSON.stringify({ success: false, message: 'Aksi tidak diizinkan: ' + action })
      ).setMimeType(ContentService.MimeType.JSON);
    }

    var result = this[action].apply(this, args);
    return ContentService.createTextOutput(JSON.stringify(result)).setMimeType(
      ContentService.MimeType.JSON
    );
  } catch (err) {
    return ContentService.createTextOutput(
      JSON.stringify({
        success: false,
        message: 'Server Error: ' + (err && err.message ? err.message : String(err)),
      })
    ).setMimeType(ContentService.MimeType.JSON);
  }
}
