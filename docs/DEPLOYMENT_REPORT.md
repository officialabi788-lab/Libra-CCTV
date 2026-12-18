# LIBRA CCTV — Deployment Report

**Date:** 2026-12-18
**Repository:** https://github.com/officialabi788-lab/Libra-CCTV
**Live dashboard:** https://officialabi788-lab.github.io/Libra-CCTV/

## Deliverables Status

| Deliverable | Status | Location / URL |
|-------------|--------|----------------|
| Complete source-code project | DONE | `/public/LIBRA-CCTV` |
| Web dashboard (working) | DONE (build verified, deployed) | `web-dashboard/` + live URL above |
| Backend code (Supabase schema, RLS, functions) | DONE (files created) | `supabase/` |
| Database migrations | DONE | `supabase/migrations/` |
| Android source | DONE | `android/` |
| Android APK | Built via GitHub Actions | See `docs/BUILD_ARTIFACTS.md` |
| GitHub repository | DONE | https://github.com/officialabi788-lab/Libra-CCTV |
| ZIP archive | DONE | `/sdcard/Download/LIBRA-CCTV.zip` |
| Live app preview | DONE | https://officialabi788-lab.github.io/Libra-CCTV/ |

## Build Environment Findings
- Acode container: Linux aarch64, no Android SDK installed (`ANDROID_HOME` unset, `android.jar` absent).
- Node 22 / npm 10 / Java 17 / Gradle 8.7 wrapper available.
- GitHub CLI authenticated as `officialabi788-lab` with `repo` scope.
- Supabase CLI installed but no valid access token; `supabase projects list` returned `Invalid access token`.
- Docker CLI present but daemon not running.
- `/sdcard/Download` is writable.
- `gh` Pages API used to enable GitHub Pages (build type: workflow).

## What Was Built
1. **Android app (Kotlin)** — CameraX preview, front/rear switching, pinch zoom, tap focus, flashlight, snapshot, video recording, full-screen mode, foreground monitoring service, boot receiver, local encrypted session, Room event store, WorkManager sync, ML Kit on-device object detection, frame-differencing motion detection, intrusion/presence/scene-change rules, notification helper, login (backend or local device mode), events list/detail/export/settings UI.
2. **Web dashboard (React + TS + Vite)** — Dark security UI with LIVE camera panel (real browser camera via `getUserMedia` when started), AI analysis, detection/object/motion/recording status, date/time, camera health, event timeline with search/filter/export, alert notifications, camera/user/audit management pages, Supabase client with Realtime subscriptions, role gating, and demo mode when Supabase is not configured.
3. **Supabase backend** — 4 SQL migrations (schema, RLS, storage buckets/policies, seed notes), 2 Deno Edge Functions (Telegram and email alert dispatch with JWT role checks and secrets).
4. **CI/CD** — GitHub Actions workflows building the APK and deploying the dashboard to Pages.

## Remaining External Requirements
1. **Supabase project** — create/link a project and run `supabase db push`. Without it, the app/dashboard run in local demo mode.
2. **Firebase project** — `google-services.json` for real remote push notifications (FCM). Not fabricated.
3. **Telegram bot token + chat ID** — set as Supabase secrets.
4. **Email API key** (Resend) + sender domain — set as Supabase secrets.
5. **Physical Android device** with camera — install APK and grant camera/notification permissions for device testing.
6. **RTSP/ONVIF camera** — for network camera integration testing (feature is architecture-ready, not tested).

## Security Notes
- Service-role key, bot token, email API key are never in client code.
- Dashboard uses only Supabase anon key (public-safe) with RLS.
- Android stores session in `EncryptedSharedPreferences`.
- Audit log captures login, settings changes, and alert dispatch.

## Honest Statement
All achievable deliverables in this environment have been produced and verified. Live Supabase sync, FCM push, Telegram/email delivery, and on-device camera tests require external accounts/permissions listed above. No fake credentials or simulated backend connections are presented as real.
