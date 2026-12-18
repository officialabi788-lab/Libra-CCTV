# LIBRA CCTV — Architecture

## 1. Overview
LIBRA CCTV is a three-tier surveillance system:

1. **Android Camera Node (`android/`)** — captures video, runs on-device AI, records events locally, syncs to cloud.
2. **Supabase Backend (`supabase/`)** — Postgres database, Auth, Storage, Realtime, RLS, Edge Functions for alerts.
3. **Web Security Dashboard (`web-dashboard/`)** — monitoring/admin UI consuming Supabase APIs and Realtime.

```
[Android Camera App]
   |-- CameraX (preview/capture/video)
   |-- AI Engine (ML Kit Object Detection + Motion Analyzer + Rules)
   |-- Local Store (Room + app-private media files)
   |-- Sync Worker (Supabase REST/Storage)
   |-- Alert Dispatcher (local notif + push + Telegram/Email via backend)
        |
        | HTTPS / WSS (Supabase)
        v
[Supabase]
   |-- Auth (email/password, role in profiles)
   |-- Postgres (cameras, events, alerts, audit_logs, camera_health)
   |-- Storage (snapshots/, clips/)
   |-- Realtime (events, alerts, camera_health)
   |-- Edge Functions (notify-telegram, notify-email)
        |
        v
[Web Dashboard]
   |-- React SPA (Vite)
   |-- Supabase JS client (auth, queries, realtime subscriptions)
   |-- Role-gated admin/operator/viewer views
```

## 2. Android App Architecture
- **Language**: Kotlin
- **Min SDK**: 26 (Android 8.0) / Target: 34
- **Camera**: CameraX (Preview + ImageAnalysis + VideoCapture)
- **AI**:
  - `MotionDetector`: frame-differencing on ImageAnalysis luminance planes (configurable sensitivity, no external native dep required).
  - `ObjectDetectorAnalyzer`: ML Kit Object Detection (on-device, streaming mode) for real-time object/person/vehicle-like classification by ML Kit categories + tracking IDs.
  - `SurveillanceRuleEngine`: evaluates intrusion zone, presence, scene-change, suspicious dwell time; emits `DetectionEvent`.
  - `OpenCV` (optional module): included as Gradle dependency for advanced contour/motion analysis when available; code guards gracefully.
- **Data**: Room DB (`events`, `cameras` config). Media stored in app-specific storage; exported/shared via MediaStore when requested.
- **Background**: ForegroundService (`SurveillanceService`) with persistent notification for monitoring while permitted. Boot receiver to optionally resume.
- **Sync**: WorkManager uploads pending events/media to Supabase when network available.
- **Security**: Supabase Auth (JWT). No service role key in app. All DB access through RLS.

### Key Packages
```
com.libra.cctv
├── ui/            (MainActivity, DashboardFragment, EventsFragment, SettingsFragment)
├── camera/        (CameraManager, CameraX bindings)
├── ai/            (MotionDetector, ObjectDetectorAnalyzer, RuleEngine, DetectionOverlay)
├── data/          (Room entities/DAO/DB, repository)
├── sync/          (SupabaseClient, SyncWorker)
├── alerts/        (NotificationHelper, AlertDispatcher)
├── service/       (SurveillanceForegroundService)
└── util/
```

## 3. Data Model (Supabase/Postgres)
- `profiles` — user profile + role (`admin|operator|viewer`), linked to `auth.users`.
- `cameras` — registered camera nodes (device id, name, location, status, config).
- `events` — detection events (camera_id, type, confidence, object_count, snapshot_path, clip_path, metadata, timestamps).
- `alerts` — dispatched alerts (event_id, channel, status).
- `audit_logs` — admin/user actions.
- `camera_health` — heartbeat/status reports.

Storage buckets:
- `event-snapshots` (private)
- `event-clips` (private)

## 4. Security
- RLS on all tables: users read based on role; operators/admins write operational data; admins manage users/cameras.
- Storage policies scoped to authenticated users with role checks.
- Android keeps only anon key + user JWT; service role key only in Edge Function secrets.
- Telegram bot token / email API key stored as Supabase function secrets.
- Audit logging for sensitive actions.

## 5. Alerting Flow
1. Event created locally -> local notification/sound.
2. Event synced to Supabase `events` table.
3. DB webhook/Edge Function trigger (or client call) invokes `notify-telegram` / `notify-email` based on camera/user settings.
4. Android push: FCM-ready integration point (requires `google-services.json` from Firebase project; not fabricated).

## 6. Extensibility
- Multi-camera: `cameras` table + camera_id on events; dashboard filters by camera.
- Remote monitoring: web dashboard subscribes to Realtime events.
- Multi-device sync: Supabase as source of truth.
- RTSP/ONVIF: abstracted `CameraSource` interface; RTSP source can be added using ExoPlayer/RTSP lib (network camera integration requires reachable camera and is marked as extension).
- Offline: Room is primary local store; sync worker retries.
- Schedules: `cameras.config.schedule` JSON + rule engine check.

## 7. Non-Claims / Honest Limits
- No identity/gender/race inference.
- "Person/vehicle" labeling is based on on-device generic object detector categories/confidence; not biometric identification.
- Remote/RTSP works only with compatible reachable sources and proper network config.
- FCM push requires a real Firebase project config (`google-services.json`) — not included.
- Telegram/email require real tokens/keys configured as secrets.
