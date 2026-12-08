# Diary apps

This repository contains two local-first diary apps and their optional sync API.

| Folder | Project |
| --- | --- |
| [`journal-web/`](journal-web/) | Journal, an installable React web app. See its [setup and private HTTPS guide](journal-web/README.md). |
| [`journal-android/`](journal-android/) | VB Diary Android APK with the bundled web interface. |
| [`app/`](app/) | My Diary, the older native Android app using Compose and Room. |
| [`backend/`](backend/) | Express and MongoDB API. Journal can use it as an optional encrypted archive sync provider. |

The apps store entries on each device and work without a server account.

## Build the Journal Android APK

Install the web dependencies with `npm ci` from `journal-web/`. From the repository root, run `./gradlew :journal-android:assembleDebug` (Windows: `.\gradlew.bat :journal-android:assembleDebug`). The APK is `journal-android/build/outputs/apk/debug/journal-android-debug.apk`.

The VB Diary APK bundles the React interface and runs offline under `com.example.journal`. One entry is kept per date. Existing entries for the same date are combined, and attachments are retained. The calendar uses day/month/year display, and new days save after you enter body text. Android Journal and the browser have separate storage. To transfer entries, export a ZIP from the browser and import it in the APK. Android document exports are limited to 16 MiB per file. Browser-dependent features such as folder sync, OAuth, passkeys, notifications, microphone and location permissions are not configured in the Android shell.

## Run the older native My Diary app

1. Open this folder in Android Studio and allow Gradle sync to finish.
2. Use an API 35+ emulator (the app minimum is API 26).
3. Run the app configuration, or from the project root run .\gradlew.bat assembleDebug and .\gradlew.bat test.

The application ID is com.example.mydiary. The calendar is the initial screen. Tap a date or the plus button to write, then Save. Entries are local to the device.

## Run the API with Docker

1. Copy backend/.env.example to backend/.env.
2. Set JWT_SECRET and JWT_REFRESH_SECRET to different random values (at least 32 characters each).
3. From the project root run docker compose up --build.
4. The API is available at http://localhost:3000; GET /api/v1/health checks readiness. The Android emulator reaches the host as http://10.0.2.2:3000.

MongoDB is only exposed to the API container and is not published on the host. For local development without Docker, install Node.js 20 and MongoDB, then run npm install and npm run dev from backend/.

## Backend API

All routes are under /api/v1. Register and login return 15-minute access tokens and 30-day refresh tokens. Authenticated requests use Authorization: Bearer <accessToken>. See docs/API.md.

## Implemented in this prototype

- Dark Compose interface with month calendar, selected-day entries, streak count, timeline with title/body search, entry editing, bold/italic Markdown toggles, mood, favorites, soft-delete trash and restore.
- Room-backed local persistence, date markers derived from saved entries, simple writing statistics and plain-text sharing.
- TypeScript/Express/MongoDB API scaffold with registration, login, refresh rotation, logout, account deletion, tenant-scoped entry push/pull, validation, request logging, rate limiting and Docker Compose.
- Markdown rendering and toggle unit tests.

## Known limitations

This is a working prototype, not the full product described in the source brief. The editor currently supports the date it was opened for; changing a saved entry's date, multi-entry day picker, drafts/autosave and selection shortcuts need completion. Exports currently share plain text; PDF, Markdown, JSON, ZIP, import and backup flows are not implemented. Tags, people, places, media, location, weather, reminders, lock/PIN/biometrics, preferences, widget, map, advanced insights, cloud-sync UI/client, media upload, server conflict-copy behavior, refresh-token TTL cleanup and the requested comprehensive tests are also not implemented. The backend stores synced entries only and does not yet handle tags, people, places or templates. Avoid production use until those security and product requirements are completed and independently reviewed.

## Assumptions

- The blank starter project is being replaced by a prototype centered on the required offline diary path.
- Entries use local calendar dates and device-local creation timestamps.
- The API remains optional and is not connected to the Android UI yet.
- MongoDB Atlas and local MongoDB use the same server code; Docker Compose is the local development path.
- English is the only included language. The dark visual system is fixed.
- A safe .env file is created from the example before starting Docker; secrets are supplied by the operator and are not committed.
