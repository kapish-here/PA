# Tasks

A shareable web workspace for daily commitments, calendar, and activity. Each visitor gets a private workspace with a sample day they can rename or clear.

## Run locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:43123`.

## Mac Companion sync

The web app works on its own. A Mac companion can push a snapshot with a workspace sync token:

- `POST /api/sync/snapshot`
- `POST /api/sync` (alias)
- `GET /api/sync/status`

Authenticate with `Authorization: Bearer <sync token>`.

The snapshot accepts `kirana-tasks.json` fields plus `tasks`, `day`, `tracking` (`threads`, `segments`, `moments`), `search_hits`, and `health`. Device metadata may be `device_name` / `deviceName` and `synced_at` / `syncedAt`.

## Data

Workspaces persist in Postgres when `DATABASE_URL` is set, and in local PGlite during development.
