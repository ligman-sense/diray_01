# VB Diary v2

A private, local-first diary for Android and the web. Entries stay on your device, save as you write, and need no account.

## Download for Android

### [Download VB-Diary.apk](https://github.com/ligman-sense/diray_01/raw/refs/heads/main/downloads/VB-Diary.apk)

Download the APK above, open it on your Android device, and allow installation when prompted. The APK is a debug-signed build for direct installation and testing.

## What’s new in 2.0.0

- Use a full-width calendar and a single compact title per section. The calendar remembers the last date you opened.
- Move between saved entries with Previous and Next. The Android editor stays at device width and shows Bold and Italic above the keyboard.
- Enter a four-digit PIN on the keypad at the bottom of the unlock screen. It submits automatically after the fourth digit.

- Scroll through months with weekdays fixed above the grid. Days with entries use your theme’s accent color, and today has a ring. Tap a date to open its entry or start writing.
- Import and export portable VB Diary JSON with the original entry dates.
- Move your diary using local files and restore a complete ZIP backup with attachments.
- Set and enter a four-digit app lock PIN with the in-app keypad.

## What’s included

- Calendar-first entry selection with one editable entry per date
- Automatic saving after you begin writing
- Rich text editing and file attachments
- Local storage that works offline
- The VB Diary app icon and Android app name
- A browser version with import, export, and encrypted backups

The Android app and browser version keep separate local data. To move browser entries to Android, export a ZIP backup from the browser and import it on the target device.

## Build the Android app

Install the web dependencies from `journal-web/`:

```sh
cd journal-web
npm ci
cd ..
```

Build the APK from the repository root:

```sh
./gradlew :journal-android:assembleDebug
```

On Windows, use:

```powershell
.\gradlew.bat :journal-android:assembleDebug
```

The generated APK is at `journal-android/build/outputs/apk/debug/journal-android-debug.apk`. To refresh the download in this repository after rebuilding, copy the generated APK to `downloads/VB-Diary.apk`.

## Run the web app

```sh
cd journal-web
npm ci
npm run dev
```

Run checks with `npm run lint`, `npm run build`, `npm run test`, and `npm run e2e`.

## Repository layout

| Path | Contents |
| --- | --- |
| `journal-android/` | Android app that bundles the VB Diary web interface |
| `journal-web/` | React, TypeScript, and Vite web app and PWA |
| `backend/` | Historical Express and MongoDB service |
| `app/` | Older native Compose and Room diary project |

See [the web app guide](journal-web/README.md) and [the backend API guide](docs/API.md) for project-specific instructions.

## Privacy and current scope

VB Diary stores entries locally. The browser app supports encrypted archive backups. The Android wrapper currently uses its own local web storage. Browser-only integrations and browser permission features may not be available in the Android wrapper. Transfers use files you choose.
