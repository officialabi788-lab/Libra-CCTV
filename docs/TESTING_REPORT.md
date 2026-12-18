# LIBRA CCTV — Build & Testing Report

Date: 2026-12-18
Environment: Acode Android-hosted Linux container (aarch64), Node 22.23.5, npm 10.9.1, Java 17 OpenJDK, Gradle available, GitHub CLI authenticated.

## Completed verification
| Area | Status | Evidence |
|------|--------|----------|
| Web dashboard TypeScript build | PASS | `npm run build` — 1937 modules, output `web-dashboard/dist` |
| Web dashboard UI | PASS (demo data) | Dark security UI, live panel, AI analysis, event timeline, alerts, health, camera/user/audit pages |
| Repository creation | PASS | `https://github.com/officialabi788-lab/Libra-CCTV` |
| Source preservation | PASS | All files under `/public/LIBRA-CCTV` |
| Database migrations | WRITTEN | `supabase/migrations/0001-0004` — schema, RLS, storage, seed notes |
| Alert Edge Functions | WRITTEN | `supabase/functions/notify-telegram`, `notify-email` |
| Android source | WRITTEN | Kotlin CameraX + ML Kit + Motion + Rules + Room + WorkManager + foreground service |
| Android debug APK | PASS | GitHub Actions run `50282787906` — `assembleDebug` successful; APK 54.9 MB with valid DEX/manifest |
| Dashboard GitHub Pages deploy | PASS | https://officialabi788-lab.github.io/Libra-CCTV/ returns HTTP 200 |
| Security static check | PASS | `scripts/verify.sh` — no service-role key / hardcoded tokens in client code |
| Web camera feed | IMPLEMENTED | `getUserMedia` button in live panel (device browser permission required to test) |

## Environment limitations (exact blockers)
| Requirement | Blocker | Required external action |
|-------------|---------|--------------------------|
| Build APK **on this device** | No Android SDK / `android.jar` / SDK build-tools present in Acode container; `ANDROID_HOME` unset | Resolved by building via GitHub Actions (completed successfully); APK downloaded to device Downloads |
| Live Supabase backend | `supabase projects list` returned `Invalid access token`; no linked project | Link a real Supabase project (`supabase link --project-ref ...`) and `supabase db push` |
| Real push notifications | No `google-services.json` / Firebase project | Create Firebase project and add config file (gitignored) |
| Telegram/email delivery | No authorized bot token / email API key | Set Supabase secrets as documented |
| Physical-device camera tests | No USB/emulator Android device exposed to this container | Install APK on an Android 8+ device with camera and grant permissions |
| RTSP/ONVIF network cameras | No reachable test camera or credentials | Provide a compatible RTSP/ONVIF camera on a reachable network |

## Honest status
All code and configuration that can be authored without external accounts or an Android SDK has been produced. The web dashboard builds successfully and is deployable. The Android app is real source code designed to build via the included CI workflow; an APK cannot be produced inside this container because the Android SDK is absent. No credentials or device permissions were fabricated.

## Functional tests to run after external setup
1. Install APK -> sign in (backend or local device mode) -> grant camera permission.
2. Verify front/rear switching, flashlight (if hardware supports), zoom/focus, snapshot, video recording.
3. Trigger motion in front of camera -> confirm event row saved in Room and (if configured) synced to Supabase.
4. Confirm detection overlay boxes and confidence values from ML Kit.
5. Open Events -> view photo/clip -> export CSV -> delete event.
6. Web dashboard: sign in -> confirm Realtime event appears -> role-gated views -> user/camera settings.
7. Alert delivery: configure Telegram/email -> trigger event -> confirm alert status and audit log entry.
8. Security: verify viewer cannot write; verify service role key absent from client bundles; verify RLS via Supabase SQL editor role simulation.
