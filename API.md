# RETRACE — Versioned API Reference (`/api/v1`)

All protected endpoints verify Supabase Auth (SSR cookies or `Authorization: Bearer <token>`) and return JSON error bodies `{ "error": string }` on failure (`503` if Supabase persistence is required and unconfigured).

## Health & Authentication
- `GET /api/v1/health` — Public health & live Supabase/Gemini/Leaflet/Worker integration status.
- `GET /api/v1/auth/session` — Verify current Supabase session claims (`profiles` row) and fetch server-managed `UserProfile`.
- `POST /api/v1/auth/session` — Issue offline evaluation token exclusively when `VITEST`, `PLAYWRIGHT_TEST`, or `RETRACE_LOCAL_DEMO_MODE=true` with Supabase unset.
- `GET /auth/callback` — Supabase Auth PKCE exchange callback route.

## Reports & Media
- `GET /api/v1/dashboard` — Role-scoped dashboard summary (`cases`, `matches`, `notifications`, counts).
- `GET /api/v1/reports/lost` | `POST /api/v1/reports/lost` — List or create lost report (triggers Agents 1–3).
- `GET /api/v1/reports/lost/:id` | `PATCH /api/v1/reports/lost/:id` — View report or correct extracted fingerprint attributes (re-runs matching).
- `GET /api/v1/reports/found` | `POST /api/v1/reports/found` — List (privacy-masked custody) or create found report.
- `GET /api/v1/reports/found/:id` — View privacy-projected found report.
- `POST /api/v1/uploads/image` — Validate MIME + magic bytes, resize & generate WebP thumbnail + SHA-256.
- `GET /api/v1/media/[...path]` — Serve report media (`footage/*` restricted to `STAFF`/`ADMIN`).

## Matching, Investigation & Cameras
- `GET /api/v1/matches/run` | `POST /api/v1/matches/run` — Retrieve or compute deterministic candidate rankings.
- `GET /api/v1/matches/:id` — Inspect detailed signal breakdown, evidence, and contradictions.
- `POST /api/v1/investigations/start` — Run Investigation Agent (Agent 4) across authorised cameras.
- `GET /api/v1/investigations/:id` — Retrieve full case, fingerprint, matches, sightings, trail, verification, and agent runs.
- `GET /api/v1/cameras` | `POST /api/v1/cameras` (`STAFF`/`ADMIN`) | `PATCH /api/v1/cameras` (`ADMIN`).
- `GET /api/v1/footage/upload` | `POST /api/v1/footage/upload` (`STAFF`/`ADMIN`) — Upload authorised MP4 footage.
- `POST /api/v1/footage/process` (`STAFF`/`ADMIN`) — Dispatch MP4 job to FastAPI video worker.
- `GET /api/v1/footage/jobs/:id` (`STAFF`/`ADMIN`) — Inspect processing status.

## Verification, Recovery, Notifications & Admin
- `GET /api/v1/verification` | `POST /api/v1/verification/start` | `POST /api/v1/verification/submit`
- `GET /api/v1/recovery` | `POST /api/v1/recovery/approve` (`STAFF`/`ADMIN`) | `POST /api/v1/recovery/handover` (`STAFF`/`ADMIN`)
- `GET /api/v1/notifications` | `POST /api/v1/notifications/:id/read`
- `GET /api/v1/agents/runs` — Inspect agent execution logs.
- `GET /api/v1/audit` (`STAFF`/`ADMIN`) — Inspect audit logs.
- `GET /api/v1/admin/users` | `POST /api/v1/admin/users` (`ADMIN`) — Manage `public.profiles.role` & server `app_metadata`.
- `GET /api/v1/admin/institution` | `PATCH /api/v1/admin/institution` (`ADMIN`) — Update campus settings.
- `POST /api/v1/demo/reset` (`STAFF`/`ADMIN`) — Reset reproducible Nova Campus demo data.
