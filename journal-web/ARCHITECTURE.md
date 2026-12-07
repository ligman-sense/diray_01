# Journal architecture

Journal is a standalone Vite PWA hosted on HTTPS. It runs without a backend. The URL selects a screen and entry. Dexie is the source of truth, with live queries feeding React. Zustand holds ephemeral interface state.

- `src/design` holds design tokens, primitives, layout, and the living guide.
- `src/data` defines records, Dexie migrations, serialized entry writes, and vault logic.
- `src/features` contains the application shell, editor, and journal views.
- `src/transfer` contains the file format adapters, archive worker, and sync providers.
- `src/integrations` contains optional date and location context.

IndexedDB transactions protect multi-record changes. Portable backups preserve journal data separately from browser storage. Service worker precaching keeps the app shell available offline. The browser may restrict storage persistence, geolocation, notifications, directory access, and OAuth.
