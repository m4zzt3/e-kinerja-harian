// ============================================================================
// KONFIGURASI API GOOGLE APPS SCRIPT & CACHE — E-KINERJA HARIAN
// ============================================================================

const PROD_WEB_APP_URL =
  'https://script.google.com/macros/s/AKfycbxOEAPjKMFPRTqHwAmQ7-jRCHIzpkgqT_QCmbrWVovQfXw92EGt4n2SikWRzbgudckMLw/exec';
const DEV_WEB_APP_URL = PROD_WEB_APP_URL;
const WEB_APP_URLS = [PROD_WEB_APP_URL];

const CACHE_PREFIX = 'EKH_';
const LS_GAS_URL_KEY = CACHE_PREFIX + 'GAS_WEB_APP_URL';
const LS_FORCE_LOCAL_KEY = CACHE_PREFIX + 'FORCE_LOCAL_MODE';
const LS_SESSION_KEY = CACHE_PREFIX + 'AUTH_SESSION';

function isRunningInAppsScript() {
  return (
    typeof google !== 'undefined' &&
    google &&
    google.script &&
    typeof google.script.run !== 'undefined'
  );
}

function getGasWebAppUrl() {
  try {
    if (localStorage.getItem(LS_FORCE_LOCAL_KEY) === '1') return '';
    const saved = localStorage.getItem(LS_GAS_URL_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch (e) {
    // ignore
  }
  return (WEB_APP_URLS[0] || '').trim();
}

function setGasWebAppUrl(url) {
  const cleaned = String(url || '').trim();
  if (!cleaned) {
    localStorage.removeItem(LS_GAS_URL_KEY);
    localStorage.setItem(LS_FORCE_LOCAL_KEY, '1');
    return;
  }
  localStorage.removeItem(LS_FORCE_LOCAL_KEY);
  localStorage.setItem(LS_GAS_URL_KEY, cleaned);
}

function clearGasWebAppUrl() {
  localStorage.removeItem(LS_GAS_URL_KEY);
  localStorage.setItem(LS_FORCE_LOCAL_KEY, '1');
}

function isGasUrlValid(url) {
  const trimmed = String(url || '').trim();
  return (
    trimmed.startsWith('https://script.google.com/macros/s/') ||
    trimmed.startsWith('https://script.googleusercontent.com/')
  );
}

async function fetchFromAppsScript(action, args, overrideUrl) {
  const url = String(overrideUrl || getGasWebAppUrl()).trim();
  if (!url) {
    throw new Error('URL Google Apps Script (/exec) belum diatur.');
  }

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({ action: action, args: args || [] }),
    redirect: 'follow',
  });

  if (!response.ok) {
    throw new Error('HTTP ' + response.status + ': Gagal terhubung ke server.');
  }

  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new Error(
      'Respon server tidak valid. Pastikan akses deploy Apps Script diset ke "Anyone" dan URL berakhiran /exec.'
    );
  }
}

function runApi(action, args, overrideUrl) {
  const argList = Array.isArray(args) ? args : [];

  if (!overrideUrl && isRunningInAppsScript()) {
    return new Promise(function (resolve, reject) {
      const runner = google.script.run
        .withSuccessHandler(function (res) {
          resolve(res);
        })
        .withFailureHandler(function (err) {
          reject(new Error(err && err.message ? err.message : String(err)));
        });
      if (typeof runner[action] !== 'function') {
        reject(new Error('Fungsi Apps Script tidak ditemukan: ' + action));
        return;
      }
      runner[action].apply(runner, argList);
    });
  }

  return fetchFromAppsScript(action, argList, overrideUrl);
}
