# LIBRA CCTV — Intelligent Mobile Surveillance System

LIBRA CCTV is a production-oriented intelligent surveillance platform combining:
- **Android CCTV Camera App** (Kotlin + CameraX + on-device AI)
- **Web Security Dashboard** (React + TypeScript + Vite)
- **Supabase Backend** (Postgres + Auth + Storage + Realtime + RLS)
- **Notification Integrations** (in-app, push-ready, Telegram, email via Edge Functions)

> This repository contains real source code and deployment configuration. It is **not** a mockup.
> Some deliverables (signed APK, live hosted dashboard, active Supabase project) require external credentials/services that are not available in the build environment; see `docs/DEPLOYMENT_REPORT.md` for exact status and steps.

## Repository Structure

```
LIBRA-CCTV/
├── android/                 # Android CCTV application (Kotlin, CameraX)
├── web-dashboard/           # Security dashboard (React + TS + Vite)
├── supabase/                # Database migrations, RLS, Edge Functions
│   ├── migrations/
│   └── functions/
├── docs/                    # Architecture, setup, deployment, testing reports
├── scripts/                 # Helper scripts
└── .github/workflows/       # CI: build Android APK + web dashboard
```

## Core Capabilities

### Android App
- Live CameraX preview with front/rear switching, zoom, tap-to-focus, flashlight
- Full-screen surveillance mode
- Motion detection (frame-differencing / OpenCV-ready pipeline)
- On-device object detection & tracking (ML Kit Object Detection) for person/vehicle/object categories
- Configurable detection sensitivity and suspicious-activity rules (intrusion zone, loitering/presence, scene change)
- Event recording: snapshots, video clips, metadata, confidence scores
- Local event store (Room) with sync to Supabase
- Background monitoring via foreground service (within Android OS limits)
- Role-based sign-in (admin/operator/viewer)

### Web Dashboard
- Live camera status & AI analysis panels
- Detection status, object count, motion/recording indicators
- Event timeline with search/filter, playback, download/delete
- Alert notifications & camera health
- User/camera management (admin)
- Dark professional security UI (mobile-first)

### Backend (Supabase)
- PostgreSQL schema for users/profiles, cameras, events, alerts, audit logs
- Row Level Security (RLS) policies
- Storage buckets for snapshots/clips
- Realtime event synchronization
- Edge Functions for Telegram/email alert dispatch

## Quick Start

### Web Dashboard
```bash
cd web-dashboard
cp .env.example .env   # fill in Supabase URL + anon key
npm install
npm run dev
```

### Android
Open `android/` in Android Studio (Giraffe+), configure `local.properties` SDK path and `app/src/main/res/values/secrets.xml` (or BuildConfig fields) with your Supabase values, then build.

CI build: push to GitHub and the included workflow builds a debug APK artifact.

### Supabase
```bash
supabase link --project-ref <your-ref>
supabase db push
supabase functions deploy notify-telegram
supabase functions deploy notify-email
```

## Security Notes
- No secrets are committed. Use environment variables / local.properties / Supabase secrets.
- RLS enforces access by role. Service role key is used only in server-side Edge Functions.
- Camera/recording access requires authentication and role authorization.

## Documentation
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/SETUP.md`](docs/SETUP.md)
- [`docs/DEPLOYMENT_REPORT.md`](docs/DEPLOYMENT_REPORT.md)
- [`docs/TESTING_REPORT.md`](docs/TESTING_REPORT.md)

## License
Proprietary / internal use as specified by project owner.
