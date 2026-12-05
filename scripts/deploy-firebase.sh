#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
#  DEPLOY TO FIREBASE HOSTING (Mazte — Linux / macOS)
# ==============================================================================

cd "$(dirname "$0")/.."

echo "==================================================="
echo "      DEPLOY TO FIREBASE HOSTING (Mazte)"
echo "==================================================="
echo ""

# Muat nvm jika tersedia
export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
fi

# 1. Periksa Node.js & npm (auto-install via nvm jika belum ada)
if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "[INFO] Node.js/npm belum ditemukan. Menginstall otomatis via nvm (Node LTS)..."
  curl -fsSL https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
  # shellcheck disable=SC1091
  . "$NVM_DIR/nvm.sh"
  nvm install --lts
  nvm alias default 'lts/*'
fi

# 2. Periksa Firebase CLI (auto-install jika belum ada)
if ! command -v firebase >/dev/null 2>&1; then
  echo "[INFO] Firebase CLI (firebase-tools) belum terdeteksi. Menginstall otomatis..."
  npm install -g firebase-tools
fi

# 3. Install dependencies jika node_modules belum ada
if [ -f "package.json" ] && [ ! -d "node_modules" ]; then
  echo "[0/3] Menginstall dependensi project (npm install)..."
  npm install
fi

# 4. Build project
echo ""
echo "[1/3] Membangun file project (npm run build)..."
npm run build
echo "[OK] Build selesai. Folder dist/ siap."

# 5. Periksa login Firebase
echo ""
echo "[2/3] Memeriksa otentikasi Firebase..."
if ! firebase projects:list >/dev/null 2>&1; then
  echo "[INFO] Sesi Firebase belum aktif. Membuka alur login Firebase..."
  firebase login
fi
echo "[OK] Akun Firebase terautentikasi."

# 6. Periksa konfigurasi .firebaserc
echo ""
echo "[3/3] Memeriksa konfigurasi Project ID..."
NEEDS_PROJECT_ID=0
if [ ! -f ".firebaserc" ] || grep -q "PROJECT_ID" ".firebaserc"; then
  NEEDS_PROJECT_ID=1
fi

if [ "$NEEDS_PROJECT_ID" -eq 1 ]; then
  echo ""
  echo "[SETUP] Firebase Project ID belum ditentukan di .firebaserc."
  read -r -p "Masukkan Firebase Project ID Anda: " INPUT_PROJ
  if [ -z "$INPUT_PROJ" ]; then
    echo "[ERROR] Project ID tidak boleh kosong."
    exit 1
  fi
  cat > .firebaserc <<EOF
{
  "projects": {
    "default": "$INPUT_PROJ"
  }
}
EOF
  echo "[OK] .firebaserc diperbarui dengan Project ID: $INPUT_PROJ"
fi

# 7. Deploy ke Firebase Hosting
echo ""
echo "==================================================="
echo "    Mendeploy ke Firebase Hosting..."
echo "==================================================="
echo ""
firebase deploy --only hosting

echo ""
echo "==================================================="
echo " [SUKSES] Website berhasil di-deploy ke Firebase!"
echo "==================================================="
