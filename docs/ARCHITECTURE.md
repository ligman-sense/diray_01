# Architecture

## Android

The app is a single-activity Jetpack Compose UI. MainActivity owns the top-level screen state and observes Room Flows. DiaryDatabase is the local source of truth; the UI persists entries with EntryDao. Dates are stored as epoch days, and entry IDs are UUID strings. The body is stored as the small Markdown subset **bold** and *italic*, rendered by Markdown.

Current data path:

Compose screen → EntryDao → Room database

This prototype keeps UI and persistence in a small number of files. It does not yet have the requested domain/data repository split, dependency injection, DataStore preferences, WorkManager sync, media tables, drafts or schema migrations.

## Backend

The Express process connects to MongoDB before listening. Authentication issues signed access and refresh JWTs; refresh tokens are stored as SHA-256 hashes and rotated. Authenticated routes derive userId exclusively from the verified access token. Entry queries always include that userId. A global sequence counter assigns an increasing serverVersion to stored entry changes.

Docker Compose starts a private MongoDB service and the API. MongoDB has no published host port. Secrets are read from backend/.env and are mandatory at runtime.
