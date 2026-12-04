// ============================================================================
// HELPERS: TANGGAL INDONESIA, WAKTU, CRYPTO SHA-256 & KOMPRESI GAMBAR
// ============================================================================

const HARI_PANJANG_ID = [
  'Minggu',
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
];

const HARI_PENDEK_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

const BULAN_PANJANG_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const BULAN_PENDEK_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const QUICK_TIME_PRESETS = [
  '07:30',
  '08:00',
  '09:00',
  '10:00',
  '12:00',
  '13:00',
  '15:00',
  '16:00',
];

const PICKER_HOURS_LIST = Array.from({ length: 24 }, function (_, i) {
  return String(i).padStart(2, '0');
});

const PICKER_MINUTES_LIST = Array.from({ length: 12 }, function (_, i) {
  return String(i * 5).padStart(2, '0');
});

const DEFAULT_SUPERADMIN_PASSWORD_HASH =
  '240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9';

function pad2(n) {
  return String(n).padStart(2, '0');
}

function getTodayIso() {
  const now = new Date();
  return now.getFullYear() + '-' + pad2(now.getMonth() + 1) + '-' + pad2(now.getDate());
}

function getYesterdayIso() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function getCurrentMonthIso() {
  const now = new Date();
  return now.getFullYear() + '-' + pad2(now.getMonth() + 1);
}

function getNowTimeHm() {
  const now = new Date();
  return pad2(now.getHours()) + ':' + pad2(now.getMinutes());
}

function parseIsoDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate))) return null;
  const parts = String(isoDate).split('-').map(Number);
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  if (d.getFullYear() !== parts[0] || d.getMonth() !== parts[1] - 1 || d.getDate() !== parts[2]) {
    return null;
  }
  return d;
}

function formatTanggalIndo(isoDate) {
  const d = parseIsoDate(isoDate);
  if (!d) return isoDate || '-';
  return d.getDate() + ' ' + BULAN_PANJANG_ID[d.getMonth()] + ' ' + d.getFullYear();
}

function formatHariTanggalIndo(isoDate) {
  const d = parseIsoDate(isoDate);
  if (!d) return isoDate || '-';
  return HARI_PANJANG_ID[d.getDay()] + ', ' + d.getDate() + ' ' + BULAN_PANJANG_ID[d.getMonth()] + ' ' + d.getFullYear();
}

function formatTanggalPendek(isoDate) {
  const d = parseIsoDate(isoDate);
  if (!d) return isoDate || '-';
  return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear();
}

function formatBulanTahun(isoMonth) {
  if (!isoMonth || !/^\d{4}-\d{2}$/.test(String(isoMonth))) return isoMonth || '-';
  const parts = String(isoMonth).split('-').map(Number);
  if (parts[1] < 1 || parts[1] > 12) return isoMonth;
  return BULAN_PANJANG_ID[parts[1] - 1] + ' ' + parts[0];
}

function normalizeTimeHm(raw) {
  const s = String(raw || '').trim().replace(/^'+/, '');
  if (!s) return '';
  const hmMatch = s.match(/^(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?$/);
  if (hmMatch) {
    const h = Number(hmMatch[1]);
    const m = Number(hmMatch[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return pad2(h) + ':' + pad2(m);
    }
  }
  if (s.indexOf('T') !== -1) {
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return pad2(d.getHours()) + ':' + pad2(d.getMinutes());
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return '';
  }
  return s;
}

function hitungDurasiMenit(mulai, selesai) {
  const m1 = normalizeTimeHm(mulai);
  const m2 = normalizeTimeHm(selesai);
  if (!m1 || !m2) return 0;
  const p1 = m1.split(':').map(Number);
  const p2 = m2.split(':').map(Number);
  const t1 = p1[0] * 60 + p1[1];
  const t2 = p2[0] * 60 + p2[1];
  return t2 > t1 ? t2 - t1 : 0;
}

function formatDurasi(totalMenit) {
  if (!totalMenit || totalMenit <= 0) return '-';
  const jam = Math.floor(totalMenit / 60);
  const menit = totalMenit % 60;
  if (jam === 0) return menit + ' mnt';
  if (menit === 0) return jam + ' jam';
  return jam + ' jam ' + menit + ' mnt';
}

function sanitizeFilename(value) {
  return String(value || '')
    .trim()
    .replace(/[^a-zA-Z0-9\s_-]/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 48);
}

// SHA-256 (Web Crypto + Pure JS fallback)
async function sha256Hex(input) {
  const data = new TextEncoder().encode(String(input || ''));
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map(function (b) {
        return b.toString(16).padStart(2, '0');
      })
      .join('');
  }
  return sha256Fallback(data);
}

function sha256Fallback(msg) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
    0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
    0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
    0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
    0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
    0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
    0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
    0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = msg.length * 8;
  const paddedLen = Math.ceil((msg.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(msg);
  padded[msg.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const W = new Uint32Array(64);
  const rotr = function (n, x) {
    return (x >>> n) | (x << (32 - n));
  };

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) W[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(7, W[i - 15]) ^ rotr(18, W[i - 15]) ^ (W[i - 15] >>> 3);
      const s1 = rotr(17, W[i - 2]) ^ rotr(19, W[i - 2]) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
  }
  return H.map(function (v) {
    return v.toString(16).padStart(8, '0');
  }).join('');
}

// Image Compression (fits Google Sheets 4x45k chunks safely)
const MAX_PHOTO_DATAURL_CHARS = 172000;
const MAX_ASSET_DATAURL_CHARS = 44000;

function loadHtmlImage(src) {
  return new Promise(function (resolve, reject) {
    const img = new Image();
    img.onload = function () {
      resolve(img);
    };
    img.onerror = function () {
      reject(new Error('Gagal membaca berkas gambar.'));
    };
    img.src = src;
  });
}

function readFileAsDataUrl(file) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () {
      resolve(String(reader.result || ''));
    };
    reader.onerror = function () {
      reject(new Error('Gagal membaca file dari perangkat.'));
    };
    reader.readAsDataURL(file);
  });
}

function estimateDataUrlKb(dataUrl) {
  if (!dataUrl) return 0;
  const idx = dataUrl.indexOf(',');
  const base64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  return Math.max(1, Math.round((base64.length * 3) / 4 / 1024));
}

function renderCanvasDataUrl(img, maxDim, mimeType, quality) {
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((height * maxDim) / width);
      width = maxDim;
    } else {
      width = Math.round((width * maxDim) / height);
      height = maxDim;
    }
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }
  ctx.drawImage(img, 0, 0, width, height);
  return {
    dataUrl: canvas.toDataURL(mimeType, quality),
    width: width,
    height: height,
  };
}

async function compressPhotoFile(file) {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('File bukan gambar yang valid.');
  }
  const raw = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(raw);
  const natW = img.naturalWidth || img.width || 100;
  const natH = img.naturalHeight || img.height || 100;
  const isPdfNative =
    raw.indexOf('data:image/png') === 0 ||
    raw.indexOf('data:image/jpeg') === 0 ||
    raw.indexOf('data:image/jpg') === 0;

  let rendered = null;

  // Jangan kompres jika file PNG/JPG sudah kecil (<= ~125 KB / 172.000 char) — tajam 100% asli!
  if (isPdfNative && raw.length <= MAX_PHOTO_DATAURL_CHARS) {
    rendered = { dataUrl: raw, width: natW, height: natH };
  } else if (!isPdfNative && raw.length <= MAX_PHOTO_DATAURL_CHARS) {
    // Format lain (misal WEBP) ukuran kecil: ubah ke PNG lossless tanpa resize jika muat
    const losslessPng = renderCanvasDataUrl(img, Math.max(natW, natH), 'image/png', 1);
    if (losslessPng.dataUrl.length <= MAX_PHOTO_DATAURL_CHARS) {
      rendered = losslessPng;
    }
  }

  // Hanya kompres dokumen/foto berukuran besar agar muat aman di 4 chunk Google Sheets
  if (!rendered) {
    let maxDim = 1800;
    let quality = 0.85;
    rendered = renderCanvasDataUrl(img, maxDim, 'image/jpeg', quality);
    let attempts = 0;
    while (rendered.dataUrl.length > MAX_PHOTO_DATAURL_CHARS && attempts < 6) {
      attempts++;
      quality = Math.max(0.45, quality - 0.08);
      maxDim = Math.round(maxDim * 0.84);
      rendered = renderCanvasDataUrl(img, maxDim, 'image/jpeg', quality);
    }
  }

  const cleanName = String(file.name || '').replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
  return {
    id: 'FOTO-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    dataUrl: rendered.dataUrl,
    caption: cleanName || 'Dokumentasi kegiatan',
    fileName: file.name || 'foto.jpg',
    sizeKb: estimateDataUrlKb(rendered.dataUrl),
    width: rendered.width,
    height: rendered.height,
    createdAt: new Date().toISOString(),
  };
}

async function shrinkDataUrlToBudget(dataUrl, maxChars) {
  const s = String(dataUrl || '').trim();
  if (!s || s.length <= maxChars) return s;
  try {
    const img = await loadHtmlImage(s);
    let dim = 220;
    let rendered = renderCanvasDataUrl(img, dim, 'image/png', 0.88);
    let attempts = 0;
    while (rendered.dataUrl.length > maxChars && attempts < 4) {
      attempts++;
      dim = Math.round(dim * 0.74);
      rendered = renderCanvasDataUrl(img, dim, 'image/png', 0.85);
    }
    if (rendered.dataUrl.length > maxChars) {
      let jDim = 220;
      let jQual = 0.76;
      rendered = renderCanvasDataUrl(img, jDim, 'image/jpeg', jQual);
      let jAttempts = 0;
      while (rendered.dataUrl.length > maxChars && jAttempts < 4) {
        jAttempts++;
        jDim = Math.round(jDim * 0.8);
        jQual = Math.max(0.48, jQual - 0.08);
        rendered = renderCanvasDataUrl(img, jDim, 'image/jpeg', jQual);
      }
    }
    return rendered.dataUrl;
  } catch (e) {
    return s;
  }
}

async function readOriginalAsset(file) {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar (PNG, JPG, atau WEBP).');
  }
  const MAX_RAW_BYTES = 2 * 1024 * 1024; // 2 MB batas aman pengiriman
  if (file.size > MAX_RAW_BYTES) {
    throw new Error('Ukuran gambar maksimal 2 MB agar pengiriman ke Google Sheets tetap lancar.');
  }
  return readFileAsDataUrl(file);
}

async function compressBrandAsset(file, maxChars) {
  if (!file || !file.type || !file.type.startsWith('image/')) {
    throw new Error('Pilih file gambar (PNG, JPG, atau WEBP).');
  }
  const budget = maxChars || MAX_ASSET_DATAURL_CHARS;
  const raw = await readFileAsDataUrl(file);
  const img = await loadHtmlImage(raw);
  let dim = budget <= 24000 ? 240 : 360;
  let rendered = renderCanvasDataUrl(img, dim, 'image/png', 0.9);
  let attempts = 0;
  while (rendered.dataUrl.length > budget && attempts < 4) {
    attempts++;
    dim = Math.round(dim * 0.74);
    rendered = renderCanvasDataUrl(img, dim, 'image/png', 0.85);
  }
  if (rendered.dataUrl.length > budget) {
    let jDim = 240;
    let jQual = 0.78;
    rendered = renderCanvasDataUrl(img, jDim, 'image/jpeg', jQual);
    let jAttempts = 0;
    while (rendered.dataUrl.length > budget && jAttempts < 4) {
      jAttempts++;
      jDim = Math.round(jDim * 0.8);
      jQual = Math.max(0.5, jQual - 0.08);
      rendered = renderCanvasDataUrl(img, jDim, 'image/jpeg', jQual);
    }
  }
  return rendered.dataUrl;
}
