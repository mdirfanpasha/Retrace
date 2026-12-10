# RETRACE — Baseline Forensic Audit & Evaluation Report

**Audit Date:** 2026-12-10  
**Repository Commit Evaluated:** `3a67a29` (`main`)  
**Live Deployment:** `https://retrace-psi.vercel.app` (`dpl_63iwLjzwvve6PHeS8tmktqydKfvE`)  
**Baseline Verification Executed Before Edits:**

- `npm run quality:check`:
  - `[PASS]` TypeScript (`tsc --noEmit`) — strict + `noUnusedLocals` + `noUnusedParameters`
  - `[PASS]` ESLint (`eslint .`) — 0 errors, 0 warnings
  - `[PASS]` Prettier Format Check
  - `[PASS]` Circular Import Check (`0 circular runtime imports across 134 files`)
  - `[PASS]` Unit & Matching Benchmark Tests
  - `[PASS]` Integration & Security Workflow Tests
  - `[PASS]` Accessibility Tests (`axe-core`)
  - `[PASS]` Production Build (`next build`, 60 routes)
  - `[PASS]` Python Video Worker (`pytest`, 4 tests)
  - `[FAIL]` Dependency Security Audit (`npm audit --audit-level=high`: 1 high vulnerability — `zod <4.6.6`, `GHSA-mrhx-c7xc-m3w5`)
  - `[NOT CONFIGURED]` Supabase pgTAP RLS Suite (`supabase` CLI not installed globally)

---

## 1. Feature Inventory

| Feature / Subsystem                                      | Status                                                                   | Direct Evidence                                                                                                                                                                                                     |
| -------------------------------------------------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lost & Found Report Submission + Photo Upload            | **Fully implemented and verified**                                       | `src/app/report-lost/page.tsx`, `src/app/report-found/page.tsx`, `src/app/api/v1/reports/*`, Vitest integration tests                                                                                               |
| Supabase Auth + Profiles + Session Proxy                 | **Implemented and live**                                                 | `src/components/providers/auth-provider.tsx`, `src/proxy.ts`, `src/app/auth/callback/route.ts`, live `/api/v1/auth/session` (note: Supabase hosted `Site URL` requires dashboard allowlist update by project owner) |
| Deterministic Multimodal Matching & Contradiction Engine | **Fully implemented and verified**                                       | `src/lib/matching/matching-engine.ts`, `tests/matching-benchmark.test.ts` (35/25/20/10/10 weights, penalties, degraded fallback)                                                                                    |
| Gemini Visual Extraction & Embeddings                    | **Implemented with degraded fallback (live API transient 503 observed)** | `src/lib/ai/visual-fingerprint.ts`, `src/lib/ai/visual-embedding-provider.ts` — live test of `gemini-3.8-flash` returned `503 UNAVAILABLE` (`high demand`); inner SDK calls lacked per-call timeout guards          |
| Six Collaborating Agents (`AGENT_1`..`AGENT_6`)          | **Implemented with partial observability**                               | `src/lib/agents/orchestrator.ts`, `src/lib/agents/recovery-service.ts` — missing `durationMs` and `nextWorkflowAction` metadata per run                                                                             |
| Ownership Verification & Recovery Handover               | **Fully implemented and verified**                                       | Fixed `cases_recovery_status_check` normalization; 12-step integration test passes                                                                                                                                  |
| Smart GPS Picker & Leaflet + OpenStreetMap Trails        | **Fully implemented and verified**                                       | `src/components/maps/smart-location-picker.tsx`, `src/components/maps/leaflet-campus-map.tsx`, `src/lib/agents/trail-builder.ts`                                                                                    |
| Isolated Public AI Evaluator Sandbox (`/demo`)           | **Fully implemented and verified**                                       | `src/app/demo/page.tsx`, `src/lib/demo/sandbox.ts`, `tests/demo-sandbox-security.test.tsx`                                                                                                                          |
| Staff CCTV Video Worker (`services/video-worker`)        | **Implemented locally / Unconfigured in live Vercel**                    | `pytest` 4/4 passes locally; `/api/v1/health` reports `videoWorkerConfigured: false`, `videoWorkerReachable: false`                                                                                                 |
| Supabase Postgres pgTAP RLS Automated Suite              | **Blocked by unavailable external configuration**                        | `supabase/tests/` requires Docker + Supabase CLI                                                                                                                                                                    |

---

## 2. Strict Baseline Scorecard

| Category                      | Baseline Score |     Max | Primary Deduction Reason                                                                                                                                                                                                                                                                                                               |
| ----------------------------- | -------------: | ------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem Statement Alignment   |              9 |      10 | Already `RECOVERED`/`CLOSED` reports still enter active matching loops                                                                                                                                                                                                                                                                 |
| Functional Completeness       |             10 |      12 | Live `VIDEO_WORKER_URL` unconfigured; video investigation runs in documented unavailable mode on prod                                                                                                                                                                                                                                  |
| AI & Agentic Intelligence     |              9 |      12 | Missing Gemini request timeouts on visual fingerprint/embedding adapters; missing `durationMs` & `nextWorkflowAction` in `agent_runs`; sort tie-breaker missing                                                                                                                                                                        |
| Code Quality & Architecture   |             10 |      12 | 12 API routes still lack `try/catch` + `handleApiError`/`parseValidatedJson`; 2 `as never` casts in `demo/sandbox/route.ts`                                                                                                                                                                                                            |
| Security & Privacy            |              9 |      12 | `matches/[id]` null-case fallthrough bug; missing institution filters on `reports/found/[id]`, `cameras`, `admin/users`; `media/[...path]` missing trailing `path.sep` check & auth for images; `'unsafe-eval'` in prod CSP; missing rate limits on several mutation endpoints; unbounded rate-limit `Map`; `npm audit` 1 high (`zod`) |
| Database & Data Integrity     |              7 |       8 | Full-table reference fetches (`select("id, ...")`) without `.in("id", ids)` in `repository.ts` (`listVerifications`, `listNotifications`, `listRecoveries`)                                                                                                                                                                            |
| Testing & Reliability         |              8 |      10 | Playwright E2E lacks `/demo` interactive flow, unauthorized access checks, and multi-viewport overflow assertions (`360px`–`1440px`); no coverage measurement runner configured; security edge cases untested                                                                                                                          |
| Performance & Efficiency      |              5 |       7 | Missing timeouts on `visual-fingerprint.ts` (amplified by `withRetry`), `visual-embedding-provider.ts`, and `footage/process`; unbounded lookup queries & rate-limit `Map`                                                                                                                                                             |
| UI/UX & Responsiveness        |              5 |       6 | Automated responsive verification (`360px`, `390px`, `768px`, `1024px`, `1440px`) missing                                                                                                                                                                                                                                              |
| Accessibility                 |              5 |       5 | `axe-core` passes with 0 structural violations across landing, demo, sign-in; accessible map list view implemented                                                                                                                                                                                                                     |
| Explainability & Transparency |              2 |       3 | `agent_runs` lacks duration & next-step telemetry fields                                                                                                                                                                                                                                                                               |
| Deployment & Documentation    |              3 |       3 | Live Vercel + GitHub + comprehensive markdown docs verified                                                                                                                                                                                                                                                                            |
| **TOTAL**                     |         **82** | **100** |                                                                                                                                                                                                                                                                                                                                        |

---

## 3. Detailed Issues & Required Evidence

### Issue B1 — Security: `matches/[id]/route.ts` Authorization Fallthrough on Null Case (High)

- **File:** `src/app/api/v1/matches/[id]/route.ts` line 15
- **Problem:** `if (caseRecord && caseRecord.ownerId !== auth.actor.uid && !isStaff)` permits non-staff users to view a match if `caseRecord` resolves to `null`.
- **Required Fix & Proof:** Enforce `if (!isStaff && (!caseRecord || caseRecord.ownerId !== auth.actor.uid)) return 403`, and verify `finderId` visibility for `storageLocationPrivate`. Prove with automated security test.

### Issue B2 — Security: Missing Institution Scoping & Unauthorized Camera Filtering (High)

- **Files:** `src/app/api/v1/reports/found/[id]/route.ts`, `src/app/api/v1/cameras/route.ts`, `src/app/api/v1/admin/users/route.ts`, `src/app/api/v1/media/[...path]/route.ts`
- **Problem:**
  1. `reports/found/[id]` lacks institution boundary validation.
  2. `cameras` `GET` exposes non-authorized (`authorized: false`) cameras to `USER` actors and across institutions; `PATCH` uses raw `req.json()` instead of Zod schema.
  3. `admin/users` allows admins across institutions or self-demotion from `ADMIN`.
  4. `media/[...path]` path traversal check `startsWith(uploadsRoot)` lacks trailing separator and skips auth for non-footage local uploads.
- **Required Fix & Proof:** Enforce strict institution checks, camera authorization filtering, `path.resolve` + `path.sep` check, and automated Vitest security assertions.

### Issue B3 — Security & Code Quality: Unwrapped API Routes, Missing Rate Limits & Prod CSP `'unsafe-eval'` (High)

- **Files:** 12 API route handlers (`admin/institution`, `admin/users`, `agents/runs`, `audit`, `cameras`, `demo/reset`, `demo/sandbox`, `footage/jobs/[id]`, `footage/process`, `locations/landmarks`, `matches/[id]`, `notifications/[id]/read`, `reports/found/[id]`, `verification`), `next.config.ts`, `src/lib/server/rate-limit.ts`
- **Problem:** Missing `try/catch` + `handleApiError` risks empty 500 JSON failures; `demo/sandbox/route.ts` uses `as never`; `next.config.ts` ships `'unsafe-eval'` in production CSP; `rate-limit.ts` lacks expired-window pruning; admin/camera/footage/recovery mutation endpoints lack rate limits.
- **Required Fix & Proof:** Standardize all route handlers with `handleApiError`/`parseValidatedJson`, tighten production CSP, cap rate-limiter map size cleanly, add rate limits, remove `as never`.

### Issue B4 — Security Dependency Advisory: `zod <4.6.6` (`GHSA-mrhx-c7xc-m3w5`) (Medium)

- **File:** `package.json`
- **Problem:** `npm audit --audit-level=high` fails due to `zod` `<4.6.6`.
- **Required Fix & Proof:** Evaluate safe upgrade to `zod@^4.6.7` (or latest patched release) verified against TypeScript, `@hookform/resolvers`, and all 44+ tests, or document exact compatibility blocker if breaking.

### Issue B5 — AI Reliability & Performance: Unbounded Gemini & Worker Request Timeouts (High)

- **Files:** `src/lib/ai/visual-fingerprint.ts`, `src/lib/ai/visual-embedding-provider.ts`, `src/app/api/v1/footage/process/route.ts`
- **Problem:** Live `gemini-3.8-flash` can return `503 UNAVAILABLE` and stall serverless functions past Vercel timeout limits; `footage/process` `fetch()` has no `AbortSignal.timeout`.
- **Required Fix & Proof:** Add explicit `withTimeout` guards (`<= 4500ms` visual extraction, `<= 3500ms` embeddings, `<= 15000ms` video worker) with instant deterministic degraded fallback and route `maxDuration = 30`.

### Issue B6 — Agent Observability & Matching Hygiene (Medium)

- **Files:** `src/lib/agents/orchestrator.ts`, `src/lib/matching/matching-engine.ts`
- **Problem:**
  1. `runMatchingForLostReport` / `runMatchingForFoundReport` evaluate already `RECOVERED` or `CLOSED` reports.
  2. Multi-word negative distinctive feature phrases (`"without leather strap"`) and tie-break ordering can be strengthened.
  3. `recordAgentRun` omits measured `durationMs` and `nextWorkflowAction`.
- **Required Fix & Proof:** Filter out closed/recovered items from new candidate generation, add deterministic secondary sort tie-breaker + multi-noun absence check, capture `durationMs` and `nextWorkflowAction` in every agent run, add Vitest cases.

### Issue B7 — Database Query Efficiency (Medium)

- **File:** `src/lib/server/repository.ts`
- **Problem:** `listNotifications`, `listVerifications`, and `listRecoveries` issue unbounded `select("id, ...")` queries across entire `cases` / `candidate_matches` tables instead of `.in("id", ids)`.
- **Required Fix & Proof:** Filter lookup queries using deduplicated `.in("id", ids)` batches and return early when array is empty.

### Issue B8 — Testing, Coverage & Responsive E2E Verification (Medium)

- **Files:** `tests/e2e/retrace.spec.ts`, `vitest.config.ts`, unit/security test files
- **Problem:** Playwright skips `/demo` interactive sandbox + unauthorized access + responsive `360px`/`390px`/`768px`/`1024px`/`1440px` checks in Supabase mode; code coverage is not measured.
- **Required Fix & Proof:** Expand Vitest unit/security tests + Playwright E2E across `/demo`, auth protection, and all 5 viewports (`360px`–`1440px`), and run Vitest coverage.

---

## 4. Unverified Assumptions Explicitly Flagged

1. Remote Supabase Hosted Auth `Site URL` (`fecyovobdrsrepscbsop`) cannot be modified programmatically without active dashboard credentials or Chrome remote debugging; manual owner verification of Supabase URL Configuration remains required.
2. Live external Python `VIDEO_WORKER_URL` HTTP round-trip is unverified on Vercel because `VIDEO_WORKER_URL` is not deployed/set in Vercel env; only local FastAPI/OpenCV unit tests (`pytest`) run against sample synthetic frames.
3. Live `gemini-3.8-flash` returned `503 UNAVAILABLE` during baseline verification; Gemini success responses are verified only when external service capacity is available, while timeout fallback behavior is verified deterministically.
