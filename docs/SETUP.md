# LIBRA CCTV — Setup Guide

## Prerequisites
- Android Studio (Giraffe or later) with Android SDK 34 installed (for local Android build)
- Node.js 22+ (web dashboard)
- Supabase CLI 3.x and a Supabase project (backend)
- GitHub account with the `Libra-CCTV` repository

## 1. Supabase Backend
1. Create a Supabase project at https://supabase.com/dashboard (free tier is fine).
2. Link locally:
   ```bash
   cd supabase
   supabase link --project-ref <your-project-ref>
   ```
3. Apply migrations:
   ```bash
   supabase db push
   ```
4. Enable Email auth in Supabase Authentication settings. Disable public signups if only admin-created users are allowed.
5. Create users via Authentication → Add user. Then promote roles in the SQL editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'admin@yourdomain.com';
   update public.profiles set role = 'operator' where email = 'operator@yourdomain.com';
   -- viewers remain 'viewer'
   ```
6. Deploy alert functions:
   ```bash
   supabase functions deploy notify-telegram
   supabase functions deploy notify-email
   ```
7. Set function secrets:
   ```bash
   supabase secrets set TELEGRAM_BOT_TOKEN=<token> TELEGRAM_CHAT_ID=<chat-id>
   supabase secrets set RESEND_API_KEY=<key> ALERT_FROM_EMAIL="LIBRA CCTV <alerts@yourdomain.com>"
   ```

## 2. Web Dashboard
```bash
cd web-dashboard
cp .env.example .env
# fill VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from Supabase → Project Settings → API
npm install
npm run dev
```
Production build: `npm run build` (output in `dist/`).
Deploy: enable GitHub Pages (Actions source) and push to `main`; the included workflow deploys automatically.

## 3. Android App
Local:
1. Copy `android/local.properties.example` → `android/local.properties` and set real `sdk.dir`.
2. Add your Supabase URL + anon key to `android/gradle.properties` (never commit real secrets):
   ```
   LIBRA_SUPABASE_URL=https://xxxx.supabase.co
   LIBRA_SUPABASE_ANON_KEY=eyJ...
   ```
3. Open `android/` in Android Studio, sync Gradle, run on device.

CI:
- Push to `main`; `.github/workflows/build-android.yml` builds a debug APK and uploads it as a GitHub Actions artifact.
- Set repository **Variables** `LIBRA_SUPABASE_URL` and `LIBRA_SUPABASE_ANON_KEY` for a backend-bound build (anon key is public-safe; service role key must never be used).

## 4. Permissions
Grant Camera and (Android 13+) Notification permission when prompted. For local device mode you can use the explicit "Continue in local device mode" button to test camera/AI without a backend.

## 5. Firebase Cloud Messaging (optional but required for real remote push)
1. Create a Firebase project, add an Android app with package `com.libra.cctv`.
2. Download `google-services.json` into `android/app/` (gitignored).
3. Add the Gradle plugin + FCM dependency and register the device token in `profiles`/`emergency_contacts`.
4. This repo intentionally does not fabricate `google-services.json`.

## Security Checklist
- [ ] RLS enabled on all tables (migration 0002)
- [ ] Service role key only in Edge Functions (never client)
- [ ] Admin account has MFA enabled
- [ ] Strong passwords / no shared accounts
- [ ] Audit log reviewed periodically
- [ ] Telegram/email secrets stored as Supabase secrets, not source code
