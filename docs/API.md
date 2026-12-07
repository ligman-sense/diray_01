# API

Base path: /api/v1. JSON requests and responses are used unless otherwise stated.

## Public

- GET /health → { "ok": true }
- POST /auth/register { "email": "...", "password": "minimum 10 characters" } → 201 with accessToken and refreshToken
- POST /auth/login { "email": "...", "password": "..." } → accessToken and refreshToken
- POST /auth/refresh { "refreshToken": "..." } → rotated accessToken and refreshToken; the old refresh token is invalidated

## Authenticated

Pass Authorization: Bearer <accessToken>. Access tokens expire after 15 minutes. Refresh tokens expire after 30 days.

- POST /auth/logout { "refreshToken": "..." } → 204
- DELETE /account → deletes the authenticated user's entry documents and account
- POST /sync/push { "entries": [entry, ...] } → { "accepted": [id, ...], "conflicts": [{ "id", "serverVersion" }] }. Maximum 200 entries.
- GET /sync/pull?since=<serverVersion>&limit=200 → { "changes": [...], "nextCursor": number, "hasMore": boolean }. Limit is bounded to 1..200.

The server currently syncs entries only. Tags, people, places, templates, binary media and conflict-copy persistence are not yet implemented. The Android client does not call this API yet.
