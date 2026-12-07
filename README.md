# Journal

Journal is a private, account-free progressive web app for writing, organizing, and revisiting entries. It runs in the browser and stores its data in IndexedDB. There is no Journal server, telemetry, or subscription.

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

## Use Journal

- Complete the three onboarding screens, then start writing. Entries save locally as you type. Add files with the attachment picker, by dropping them onto the editor, or by pasting an image.
- Use Calendar, Timeline, Map, Gallery, On this day, Search, and Stats to browse entries. Use Settings → Writing for templates, default tags, and trackers.
- Open Settings → Privacy to set a password or PIN, register a supported device passkey, or enable the encrypted vault. The vault requires its own password to unlock.
- Open Settings → Data to export, import, sync, or restore an entry from Recently deleted. Import previews entries, tags, attachments, and duplicates before writing data.
- Use Ctrl/Cmd+K for the command palette. Open `/design` for the living design guide.

## Demo and verification

Use Settings → Data → Add demo entries to populate the app without replacing your own entries, or run `npm run seed -- 120` and import the generated `journal-demo.json`. The generator accepts up to 10,000 entries.

| Command                           | Purpose                                                                                                            |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `npm run build`                   | Strict TypeScript check and production PWA build                                                                   |
| `npm run lint`                    | ESLint                                                                                                             |
| `npm test`                        | Vitest unit tests for archive, import, search, conflict, encryption, and date logic                                |
| `npx playwright install chromium` | Install the Chromium test browser                                                                                  |
| `npm run e2e`                     | Test onboarding, editing, attachments, search, export, offline reload, lock, and screenshots on desktop and mobile |
| `npm run format`                  | Format sources with Prettier                                                                                       |

Playwright writes light and dark screen captures and failure traces to `test-results/`. It compares the main screens with committed Windows Chromium baselines. To generate baselines for another operating system or approve an intentional visual change, run `npm run e2e -- --update-snapshots` and review the updated images.

## Archive format

The Journal JSON envelope has `schemaVersion: 1` and arrays for `entries`, `tags`, `people`, `templates`, and `attachments`. Entry IDs are opaque strings and dates and times are ISO local calendar values. Timestamps are Unix milliseconds. Entry content is TipTap JSON and plain text. Blob bytes are base64 in JSON and stored as `media/<attachment-id>` in ZIP next to `journal.json`. Send entire ZIP files without renaming paths inside them. Imports merge by ID and skip entries already recorded on the device.

Encrypted exports append `.journalenc`. The binary envelope starts with the eight ASCII bytes `JOURNAL1`, then a 16-byte salt, a 12-byte IV, and AES-256-GCM ciphertext with its authentication tag. The password is derived with PBKDF2-HMAC-SHA256 and 600,000 iterations. Use JSON or ZIP for restorable encrypted backups.

## Sync setup

- **Local folder** uses File System Access in supported Chromium browsers. Choose the same synced folder on each device.
- **WebDAV** uses HTTPS and requires the server to allow your Journal origin, GET and PUT requests, authorization and conditional headers, and ETag exposure through CORS. Use a folder and app password limited to Journal.
- **Dropbox** uses OAuth PKCE. Set `VITE_DROPBOX_CLIENT_ID` in `.env.local`, register the exact redirect URL `https://your-journal-host/sync`, enable files.content.read and files.content.write, then rebuild. [Dropbox OAuth guide](https://developers.dropbox.com/it-it/oauth-guide)
- **Google Drive** uses the Google Identity Services browser token flow to keep the deployment serverless. Set `VITE_GOOGLE_CLIENT_ID` in `.env.local`, authorize your HTTPS origin, enable Drive API, and consent to drive.appdata. Both cloud adapters require live configuration and interoperability verification. [Google browser authorization guide](https://developers.google.com/identity/oauth2/web/guides/use-token-model)
- **OneDrive and iCloud** are reserved adapter names. Provider implementation is a TODO.

Use the same sync password on each device. Sync is manual. It transfers an encrypted snapshot, incrementally merges entry changes using timestamps, and logs competing edits. It does not transfer binary deltas. Files and labels lack independent deletion histories.

## Assumptions and limits

- Dates use the device calendar time zone, with a Monday-first default. The four accent choices use separate light and dark palettes. Inter and Lora are bundled. Other writing fonts depend on operating system availability.
- The vault encrypts private entry fields and attachments in IndexedDB. Index keys, entry dates and times, tag/people labels, template titles and settings remain readable locally. Locking cannot protect against hostile browser extensions, scripts running on the same origin, or an attacker who can edit application storage. Closing other tabs before migration avoids concurrent writes. Journal cannot recover a forgotten vault or archive password.
- Browser reminders run while Journal is open. A service worker displays granted notifications. Scheduled notifications while the app is closed and OS app-switcher protection are unavailable on some platforms.
- Third-party imports are best effort. Only Journal JSON and ZIP are intended to round-trip all entry fields and attachments. Third-party rich formatting, recurring events, unusual export variants, and unsupported media may be simplified.
- Map tiles, reverse geocoding, weather, remote calendars, GitHub, and Last.fm make opt-in network requests. Photo folder matching uses EXIF capture dates. Apple Health and Health Connect require native access. Strava, Facebook, Untappd, Trakt, Microsoft To Do, and Google Timeline are documented integration stubs.
- Export rendering is in a worker. PDF supports paginated text and common raster photos. PDF text rendering uses built-in fonts with limited Unicode coverage. Large archives still depend on browser memory and available storage.
- Lighthouse 13.7 scored **100 Performance**, **96 Accessibility**, and **100 Best Practices** on fresh onboarding in local headless mobile emulation. Chrome removed the separate Lighthouse PWA category. Playwright verified that Journal loads and saves entries offline. [Chrome’s Lighthouse PWA update](https://developer.chrome.com/blog/update-install-criteria)
- The seed script generated 10,000 entries. A 10,000-entry / 5,000-photo browser benchmark, cross-browser testing, and live cloud sync verification remain open.
