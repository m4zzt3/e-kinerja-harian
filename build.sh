#!/bin/bash
set -e
cd "$(dirname "$0")"

# Gunakan build.js (mendukung struktur modular src/ + fallback root) jika Node tersedia
if command -v node >/dev/null 2>&1; then
  node build.js
  exit 0
fi

# Fallback bash untuk mode legacy (root Index.html / Stylesheet.html / JavaScript.html)
rm -rf dist
mkdir -p dist

for f in logo-192.png logo-512.png favicon.png favicon.ico logo.png manifest.json sw.js; do
  if [ -f "$f" ]; then
    cp "$f" dist/
    echo "Copied: $f"
  fi
done

STYLESHEET=$(cat Stylesheet.html)
JAVASCRIPT=$(cat JavaScript.html)

for file in *.html; do
  if [ "$file" = "Stylesheet.html" ] || [ "$file" = "JavaScript.html" ]; then
    continue
  fi
  echo "Compiling: $file"
  content=$(cat "$file")
  content=$(echo "$content" | sed "s|<?!= include('Stylesheet'); ?>|$STYLESHEET|g" | sed "s|<?!= include('JavaScript'); ?>|$JAVASCRIPT|g" | sed "s|<?!= serverData ?>|{}|g")
  outname=$(echo "$file" | tr '[:upper:]' '[:lower:]' | sed 's/ /-/g')
  echo "$content" > "dist/$outname"
  echo "Saved: dist/$outname"
done

echo "Build completed successfully!"
