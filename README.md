# FitOS

Personal, local-first fitness tracker: GPS running, gym logging, nutrition (macros + micros), body metrics, analytics,
share cards, local reminders and optional sync to your own Supabase. Expo SDK 58 · React Native · SQLite.

## Run it on your phone

Background GPS, Health Connect/HealthKit, MapLibre and notifications need a **development build** (not Expo Go).

```bash
npm install
# Android, cloud build (no Android Studio needed), then install the APK on your phone:
npx eas-cli@latest build --profile development --platform android
# or locally with Android Studio + a USB-connected phone:
npx expo run:android
npx expo start --dev-client   # JS server for the dev build
```

iOS needs a Mac (`npx expo run:ios`) or EAS (`--platform ios`, requires an Apple developer account).

### Android checklist for reliable run recording
- Location permission: **Allow all the time**.
- Settings → Apps → FitOS → Battery → **Unrestricted** (otherwise some OEMs kill the GPS service).
- Install **Health Connect** for step counts (built into Android 14+).

## Cloud sync (optional)
1. Create a free project at supabase.com.
2. SQL Editor → paste `supabase/schema.sql` → Run.
3. Auth → Providers → Email: enabled (optionally disable "Confirm email" for a personal app).
4. In the app: Settings → Cloud sync → Project URL + anon/publishable key + email/password.

Photos stay on-device (they are included in local `.db` backups).

## Food data
Built-in USDA foods carry official FoodData Central (SR Legacy) macros + 14 micronutrients, each tagged with its FDC ID.
Regenerate with `node scripts/usda-import.mjs <unzipped SR Legacy CSV folder>` (see script header). Recipe-estimate and
label-based foods keep micros unknown (shown as "no data", never zero).

## Checks
```bash
npm test            # GPS processing + SQLite schema/sync-trigger tests (Node ≥ 22.18)
npm run typecheck
```

## Layout
- `app/` – screens (Expo Router): tabs Home/Run/Workout/Nutrition/Progress, plus settings, run, workout, nutrition, body.
- `src/database/` – SQLite connection, append-only migrations, schema, seed data, repositories.
- `src/features/` – running (GPS filtering, tracker task, GPX, share cards), analytics, body trends, nutrition micros.
- `src/services/` – health (steps), notifications, backup/export, Supabase sync.
