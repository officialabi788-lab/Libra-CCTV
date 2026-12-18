# LIBRA CCTV — Build Artifacts

## Android APK (debug, buildable and verified)
- **Local project path:** `/public/LIBRA-CCTV/releases/LIBRA-CCTV-v1.0.0-debug.apk`
- **Phone Downloads path:** `/sdcard/Download/LIBRA-CCTV-v1.0.0-debug.apk`
- **Size:** 54.9 MB
- **SHA-256:** `2c74b63376d4efb88252df498f5b9029b531ecc1b601dbb25a0d509677b0746e`
- **Built by:** GitHub Actions workflow `Build LIBRA CCTV Android APK`, run `50282787906`
- **Artifact:** https://github.com/officialabi788-lab/Libra-CCTV/actions/runs/50282787906/artifacts/17219463900
- **Package:** `com.libra.cctv`
- **Min SDK:** 26 (Android 8.0), **Target SDK:** 34

APK structure check passed: contains `AndroidManifest.xml`, `classes.dex`, and `resources.arsc`.

## ZIP Archive
- **Path:** `/sdcard/Download/LIBRA-CCTV.zip`
- **Size:** 59.0 MB
- **Contents:** Android project, web dashboard (source + built `dist/`), Supabase migrations/functions, docs, scripts, workflows, README, APK (both at archive root and in `releases/`). Excludes `node_modules` and `.git`.

## Live Dashboard
- **URL:** https://officialabi788-lab.github.io/Libra-CCTV/
- **Deployed by:** workflow `Deploy LIBRA CCTV Dashboard` (GitHub Pages)

## GitHub
- **Repository:** https://github.com/officialabi788-lab/Libra-CCTV
- **Branch:** `main`
