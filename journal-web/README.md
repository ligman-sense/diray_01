# VB Diary

VB Diary is a private, account-free journaling app. It runs in the browser and in the `journal-android` app and stores entries locally in IndexedDB. Core journaling requires no server.

## Run locally

From `journal-web`, using Node 22.12 or newer:

```sh
npm ci
npm run dev
```

For an installable, offline build:

```sh
npm run build
npm run preview
```

Open the URL printed by Vite. For production, deploy `dist/` at the root of an HTTPS origin and route navigation requests to `index.html`. Give the service worker time to finish its first install before going offline. See [Vite's Node requirements](https://vite.dev/guide/).

## Build the Android APK

From the repository root, run `./gradlew.bat :journal-android:assembleDebug` on Windows. The APK is written to `journal-android/build/outputs/apk/debug/journal-android-debug.apk`. Install it over the previous web-based Journal APK to keep the existing on-device diary.

## Open VB Diary on your phone over Wi-Fi

Use a trusted home network with both devices connected. The host serves only `dist/`. Keep this terminal and the PC running while the phone opens Journal for the first time.

In PowerShell, from `journal-web`, replace the example address with the PC’s Wi-Fi IPv4 address:

```powershell
npm ci
npm run build
$env:JOURNAL_HOST = '192.168.1.20'
npm run cert:lan -- $env:JOURNAL_HOST
$env:JOURNAL_TLS_CERT = '.journal-tls/server-cert.pem'
$env:JOURNAL_TLS_KEY = '.journal-tls/server-key.pem'
npm run serve
```

Transfer only `.journal-tls/journal-phone.cer` to the phone and install it as a trusted CA certificate. On iPhone, also enable full trust for the certificate in Settings → General → About → Certificate Trust Settings. Then open the HTTPS address printed by the server and install Journal from your browser menu. Keep both private keys on the PC. [Apple certificate trust instructions](https://support.apple.com/en-ie/102390)

Windows Firewall or guest Wi-Fi client isolation may prevent the phone from reaching the PC. Keep inbound access restricted to the Private firewall profile and local subnet. The HTTPS origin has its own journal storage. To move existing entries from localhost, use a password-protected ZIP export and import it at the new address.

For private access outside the Wi-Fi network, the same server can listen on its default loopback address behind Tailscale Serve. Use `npm run serve` with the LAN environment variables unset, then run `tailscale serve --bg http://127.0.0.1:4180` in an elevated Windows terminal on an authenticated tailnet. [Tailscale Serve setup](https://tailscale.com/docs/reference/tailscale-cli/serve)

## Use VB Diary

- Open Calendar or tap **+**, then select a date. The **Today** shortcut sits directly below the calendar. Dates are displayed as DD/MM/YYYY.
- Each date opens one editable entry. Entries save as you type and a new date is saved after you write journal text. The editor keeps timestamps internally and shows the date alone.
- Add files with the compact attachment picker, by dropping them onto the editor, or by pasting an image. Open **Details** to edit metadata.
- Use Calendar, Timeline, Map, Gallery, On this day, Search, and Stats to browse entries. Use Settings → Writing for templates, default tags, and trackers.
- Open Settings → Privacy to set a password or PIN, register a supported device passkey, or enable the encrypted vault. The vault requires its own password to unlock.
- Open Settings → Data to export or import. Import previews entries, tags, attachments, and duplicates before writing data.
- The update combines existing entries for the same date and carries over their text and attachments. It restores any entries still in the old Recently deleted bin. The editor has no entry delete action.
- Use Ctrl/Cmd+K for the command palette. Open `/design` for the living design guide.

## Demo and verification

Use Settings → Data → Add demo entries to populate the app without replacing your own entries, or run `npm run seed -- 120` and import the generated `journal-demo.json`. The generator accepts up to 10,000 entries.

| Command                           | Purpose                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `npm run build`                   | Strict TypeScript check and production PWA build                                                                   |
| `npm run lint`                    | ESLint                                                                                                             |
| `npm test`                        | Vitest unit tests for archive, import, search, encryption, and date logic                                |
| `npx playwright install chromium` | Install the Chromium test browser                                                                                  |
| `npm run e2e`                     | Test onboarding, editing, attachments, search, export, offline reload, lock, and screenshots on desktop and mobile |
| `npm run format`                  | Format sources with Prettier                                                                                       |

Playwright writes light and dark screen captures and failure traces to `test-results/`. It compares the main screens with committed Windows Chromium baselines. To generate baselines for another operating system or approve an intentional visual change, run `npm run e2e -- --update-snapshots` and review the updated images.

## Portable VB Diary JSON

Choose **VB Diary JSON** in Import or Export. The UTF-8 file uses this format.

```json
{
  "format": "vb-diary-migration",
  "version": 1,
  "entries": [
    {
      "date": "2024-03-16",
      "title": "A day at the coast",
      "text": "We took the train to Brighton.\nWe walked along the beach.",
      "tags": ["travel", "family"],
      "rating": 4,
      "location": "Brighton, UK",
      "createdAt": "2024-03-16T18:30:00Z"
    },
    {
      "date": "2024-03-17",
      "text": "Read a book and made dinner at home."
    }
  ]
}
```

Each entry needs a `date` in YYYY-MM-DD and a `text` string. All other fields are optional. Use an integer from 1 to 5 for `rating` and an ISO 8601 timestamp with a time zone for `createdAt`. The preview shows invalid records, duplicates, and dates to merge. Confirm to append distinct text to the entry for its original date. The first available title, rating and location take precedence when records share a date. Use ZIP to preserve rich formatting and attachments.

## Archive format

The Journal JSON envelope has `schemaVersion: 1` and arrays for `entries`, `tags`, `people`, `templates`, and `attachments`. Entry IDs are opaque strings and dates and times are ISO local calendar values. Timestamps are Unix milliseconds. Entry content is TipTap JSON and plain text. Blob bytes are base64 in JSON and stored as `media/<attachment-id>` in ZIP next to `journal.json`. Send entire ZIP files without renaming paths inside them. Imports match existing entries by ID and combine distinct entries for the same date.

Encrypted exports append `.journalenc`. The binary envelope starts with the eight ASCII bytes `JOURNAL1`, then a 16-byte salt, a 12-byte IV, and AES-256-GCM ciphertext with its authentication tag. The password is derived with PBKDF2-HMAC-SHA256 and 600,000 iterations. Use JSON or ZIP for restorable encrypted backups.

## Assumptions and limits

- Dates use the device calendar time zone, with a Monday-first default. The four accent choices use separate light and dark palettes. Inter and Lora are bundled. Other writing fonts depend on operating system availability.
- The vault encrypts private entry fields and attachments in IndexedDB. Index keys, entry dates and times, tag/people labels, template titles and settings remain readable locally. Locking cannot protect against hostile browser extensions, scripts running on the same origin, or an attacker who can edit application storage. Closing other tabs before migration avoids concurrent writes. Journal cannot recover a forgotten vault or archive password.
- Browser reminders run while Journal is open. A service worker displays granted notifications. Scheduled notifications while the app is closed and OS app-switcher protection are unavailable on some platforms.
- Third-party imports are best effort. Only Journal JSON and ZIP are intended to round-trip all entry fields and attachments. Third-party rich formatting, recurring events, unusual export variants, and unsupported media may be simplified.
- Map tiles, reverse geocoding, weather, remote calendars, GitHub, and Last.fm make opt-in network requests. Photo folder matching uses EXIF capture dates. Apple Health and Health Connect require native access. Strava, Facebook, Untappd, Trakt, Microsoft To Do, and Google Timeline are documented integration stubs.
- Export rendering is in a worker. PDF supports paginated text and common raster photos. PDF text rendering uses built-in fonts with limited Unicode coverage. Large archives still depend on browser memory and available storage.
- Lighthouse 13.7 scored **100 Performance**, **96 Accessibility**, and **100 Best Practices** on fresh onboarding in local headless mobile emulation. Chrome removed the separate Lighthouse PWA category. Playwright verified that Journal loads and saves entries offline. [Chrome’s Lighthouse PWA update](https://developer.chrome.com/blog/update-install-criteria)
- The seed script generated 10,000 entries. A 10,000-entry / 5,000-photo browser benchmark, and cross-browser testing remain open.
