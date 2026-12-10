# RETRACE — Automated Test & Verification Results

> Recorded from actual local test runs after final code edits. No results are fabricated.

## 1. TypeScript & Linting
- `npm run typecheck` (`tsc --noEmit`): **PASS** (0 errors).
- `npm run lint` (`eslint .`): **PASS** (0 errors; 2 React Compiler `watch()` memoization notices in form pages `src/app/report-found/page.tsx` and `src/app/report-lost/page.tsx`).

## 2. Production Build
- `npm run build` (`next build`): **PASS** — compiled all 56 static/dynamic routes with `output: "standalone"` and Next.js 16 `ƒ Proxy (Middleware)` (`src/proxy.ts`).

## 3. Vitest Suite (`npm test`) — 6/6 files, 26/26 tests PASS
- `tests/supabase-auth-db.test.tsx`: **9/9 PASS**
  - Verifies complete removal of Firebase dependencies/files and presence of `@supabase/supabase-js` and `@supabase/ssr`.
  - Verifies PostgreSQL schema, RLS helpers (`SET search_path = ''`), anti-role-escalation trigger, private Storage buckets (`item-images`, `camera-footage`, `sighting-evidence`), and 10-plan pgTAP test suite.
  - Verifies `src/lib/supabase/middleware.ts` `getClaims()` protection (307 redirect when unauthenticated, 200 pass-through when authenticated).
  - Verifies client-side JPEG/MP4 magic-byte signature & size validation before private Supabase Storage upload + 1-hour signed URL generation.
  - Verifies user-scoped Realtime channel subscriptions and `removeChannel` teardown.
  - Verifies deterministic UUID mapping from human-readable RETRACE codes and explicit `SupabasePersistenceError` failure (no silent local JSON fallback when unconfigured in production).
  - Verifies `SupabaseConnectivityDiagnostic` UI rendering.
- `tests/lost-found-core-workflow.test.ts`: **1/1 PASS**
  - Two-account workflow with real PNG image uploads (`item-images/user-student-1/...`), deterministic multimodal scoring, and contradictory-patch ranking rejection.
- `tests/backend-security-workflow.test.ts`: **4/4 PASS**
  - Unauthenticated rejection (`401`), cross-user isolation (`403`), role-escalation block (`403`), magic-byte executable spoofing rejection, and complete 12-step recovery workflow.
- `tests/matching-benchmark.test.ts`: **5/5 PASS**
  - Matching signal weights, contradiction penalties, benchmark precision/recall, and sighting trail consistency checks.
- `tests/leaflet-map.test.tsx`: **5/5 PASS**
  - OpenStreetMap tiles & attribution, all 6 custom SVG marker categories, spatial clustering, layer toggles, location picker, and accessible list view.
- `tests/frontend-accessibility.test.tsx`: **2/2 PASS**
  - Landing page WCAG 2.2 AA `axe-core` audit (0 violations) and non-colour status badges.

## 4. Python FastAPI Video Worker (`pytest -v`)
- `services/video-worker/tests/test_worker.py`: **4/4 PASS**
  - `GET /health` service check.
  - `401` enforcement when `X-Service-Token` is missing.
  - Real OpenCV frame extraction & colour-contour candidate detection on a generated synthetic MP4.
  - `404` returned for missing MP4 path (verifying no fabricated detections).

## 5. Playwright End-to-End Browser Tests (`npm run test:e2e`) — 2/2 PASS
- `tests/e2e/retrace.spec.ts` (Headless Chromium against production build on port `3100`): **2/2 PASS**
  - Test 1 (`Supabase Authentication Active` mode against configured project): Verified `/sign-in` renders Supabase Email/Password Sign In, invalid login credential error handling against Supabase Auth, Create Account password mismatch validation, and Forgot Password tab.
  - Test 2: Verified public pages on desktop and `390x844` mobile viewport.

## 6. Live Supabase Project Verification (`fecyovobdrsrepscbsop.supabase.co`)
- Verified via `@supabase/supabase-js` admin query against `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SECRET_KEY`:
  - `public.institutions`: **PASS** (`nova-campus` seeded).
  - `public.profiles` + `auth.users` trigger: **PASS** (`mdirfanpasha7866@gmail.com` present with `role: "user"`).
  - Storage buckets (`storage.listBuckets()`): **PASS** (`item-images`, `camera-footage`, `sighting-evidence`, `avatars` provisioned).
- Interactive mapping via Leaflet + OpenStreetMap works without any API key.
- Local `.retrace-local/store.json` records were backed up to `migration-backup/retrace-local-store.backup.json` (not imported automatically).
- `supabase` CLI is not installed globally on `PATH` on this machine, so `supabase/tests/rls_security.test.sql` (`pgTAP`) was verified syntactically and awaits `supabase test db` in a Docker/CLI environment.
