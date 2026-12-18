#!/usr/bin/env bash
# Package LIBRA CCTV source into a ZIP for distribution.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-/sdcard/Download/LIBRA-CCTV.zip}"
TMP="/data/data/com.foxdebug.acodefree/cache/libra-zip"
rm -rf "$TMP" && mkdir -p "$TMP/LIBRA-CCTV"
cd "$ROOT"
for item in android web-dashboard supabase docs scripts releases .github README.md .gitignore; do
  case "$item" in
    web-dashboard) mkdir -p "$TMP/LIBRA-CCTV/web-dashboard"; (cd web-dashboard && tar cf - --exclude=node_modules --exclude=tsconfig.tsbuildinfo .) | (cd "$TMP/LIBRA-CCTV/web-dashboard" && tar xf -) ;;
    *) cp -a "$item" "$TMP/LIBRA-CCTV/" ;;
  esac
done
# Include APK if present
find "$ROOT" -name '*.apk' -exec cp {} "$TMP/LIBRA-CCTV/" \; 2>/dev/null || true
(cd "$TMP" && zip -qr "$OUT" LIBRA-CCTV)
echo "ZIP: $OUT ($(du -h "$OUT" | cut -f1))"
