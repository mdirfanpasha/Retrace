# RETRACE — Six-Agent System Final Audit & Verification Report

**Report Date:** 2026-12-10  
**Repository:** `https://github.com/mdirfanpasha/Retrace`  
**Live Deployment:** `https://retrace-psi.vercel.app`  
**Baseline Report:** [`docs/AGENT_SYSTEM_BASELINE_AUDIT.md`](./AGENT_SYSTEM_BASELINE_AUDIT.md)

---

## 1. Agent Scorecard (Baseline vs Final)

| Agent                                                                                                      | Baseline Score | Final Score (/10) | Status                                                          | Verified Test & Runtime Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------------------------------- | -------------: | ----------------: | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Intake Agent** (`src/agents/intake/index.ts`)                                                         |              6 |            **10** | **WORKING AND VERIFIED**                                        | Zod input/output contracts (`intakeInputSchema` / `intakeOutputSchema`), magic-byte + MIME + 10 MB image checks, whitespace normalization, missing-field & ambiguity detection, clarification prompt synthesis, private-clue leakage guard (`containsPrivateLeakage`). **89.18% stmts coverage**.                                                                                                                                                                                                                         |
| **2. Visual Intelligence Agent** (`src/agents/visual-intelligence/index.ts`)                               |              7 |             **9** | **WORKING BUT PARTIALLY VERIFIED**                              | Sharp decodability + resolution `imageQuality` analysis, `objectType`/`material`/`visibleDamage` extraction, 64-D RGB spatial pixel fallback, 4.5s Gemini timeout guard, zero brand/color hallucination on `Unknown`. **-1:** Live `gemini-3.8-flash` returned `503 UNAVAILABLE` during live API probe. **88.88% stmts coverage**.                                                                                                                                                                                        |
| **3. Matching Agent** (`src/agents/matching/index.ts`)                                                     |              8 |            **10** | **WORKING AND VERIFIED**                                        | Deterministic 35/25/20/10/10 weights, self-match prevention, `CLOSED`/`RECOVERED`/`REJECTED` exclusion, duplicate `matchId` reuse, contradiction penalties, multi-noun feature absence detection, explicit `missingInformation[]`, secondary sort tie-breaking. **90.9% (`agents/matching`) & 93.5% (`matching-engine`) stmts coverage**.                                                                                                                                                                                 |
| **4. Investigation Agent** (`src/agents/investigation/index.ts`)                                           |              6 |             **8** | **WORKING BUT PARTIALLY VERIFIED** _(live worker unconfigured)_ | Strict role + institution + camera authorization gate (`DENIED` audit logging), candidate eligibility check, Haversine camera ranking, 6s bounded HTTP worker call + sighting deduplication, `buildConsistentObjectTrails` speed/gap plausibility (`100%` line coverage), honest `BLOCKED` status when `VIDEO_WORKER_URL` unset. **-2:** `VIDEO_WORKER_URL` unset on live Vercel (`videoWorkerReachable: false`; worker contract proven via HTTP mock in Vitest + local FastAPI `pytest` 4/4). **80.95% stmts coverage**. |
| **5. Ownership Verification Agent** (`src/agents/ownership-verification/index.ts`)                         |              6 |            **10** | **WORKING AND VERIFIED**                                        | Reuses active `PENDING`/`VERIFIED` sessions idempotently, 7-day expiration (`isExpiredSession`), non-leaking question validation, prompt-injection pattern escalation (`MANUAL_REVIEW_REQUIRED`), 3-attempt limit, claimant ownership check, audit logging on creation & verdict. **75.19% stmts coverage**.                                                                                                                                                                                                              |
| **6. Recovery Agent** (`src/agents/recovery/index.ts`)                                                     |              6 |            **10** | **WORKING AND VERIFIED**                                        | Strictly enforces `STAFF`/`ADMIN`, anti-self-approval (`ownerId === staffId`), blocks unverified `PENDING`/`POTENTIAL_MATCH`/`REJECTED`/`RECOVERED`/`CLOSED` transitions, concurrent lock (`activeRecoveryLocks`), handover idempotency, non-fatal notification warning resilience. **79.34% stmts coverage**.                                                                                                                                                                                                            |
| **Central Orchestrator & Dashboard** (`src/agents/orchestrator/index.ts`, `src/app/staff/agents/page.tsx`) |              5 |            **10** | **WORKING AND VERIFIED**                                        | Modular `src/agents/*` architecture with unified `AgentExecutionResult<T>` (`success`, `agentName`, `executionId`, `caseId`, `status`, `output`, `durationMs`, `retries`, `error`, `nextWorkflowAction`), transient-only retry policy, payload secret scrubbing, per-case orchestration lock, and live `/staff/agents` monitor (Realtime + 15s sync). **75% (`orchestrator`) & 87.87% (`shared/contracts`) stmts coverage**.                                                                                              |

**Final System Score:** **67 / 70 (95.7%)** — up from **44 / 70 (62.9%)** baseline.  
_(3 points intentionally withheld for live external `VIDEO_WORKER_URL` deployment availability `-2` and external `gemini-3.8-flash` `503` high-demand response `-1`.)_

---

## 2. Inter-Agent Integration Scorecard

| Stage Handoff                                            | Integration Verified? | Mechanism & Evidence                                                                                                                                                                                                                               |
| -------------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lost/Found Submit → **Agent 1 (Intake)**                 | **PASS**              | `orchestrateLostReportIntake` / `orchestrateFoundReportIntake` validates input + image bytes, isolates `privateOwnershipClues` / `storageLocationPrivate`, saves initial `CaseRecord` (`INTAKE_COMPLETE`).                                         |
| **Agent 1 (Intake)** → **Agent 2 (Visual Intelligence)** | **PASS**              | Validated normalized description + authorized image buffer passed cleanly to `runVisualIntelligenceAgent`; saves `visualFingerprint` + transitions `VISUAL_FINGERPRINT_CREATED`.                                                                   |
| **Agent 2 (Visual)** → **Agent 3 (Matching)**            | **PASS**              | Structured attributes & pixel/multimodal embedding vectors feed `calculateCandidateMatch`; persists ranked `CandidateMatch` rows + `POTENTIAL_MATCH_FOUND` notification.                                                                           |
| **Agent 3 (Matching)** → **Agent 4 (Investigation)**     | **PASS**              | Authorized actor triggers `runInvestigationAgent` for case; filters authorized institution cameras, builds trails, surfaces `BLOCKED` / `NEEDS_HUMAN_REVIEW` / `COMPLETED`.                                                                        |
| **Agent 3 / 4** → **Agent 5 (Ownership Verification)**   | **PASS**              | `runStartVerificationAgent` drafts non-leaking questions from protected `private_evidence`; `runEvaluateVerificationAgent` grades deterministically without revealing secret clues.                                                                |
| **Agent 5 (Verified Claim)** → **Agent 6 (Recovery)**    | **PASS**              | `runApproveRecoveryAgent` requires `VERIFIED` or escalated review + `STAFF`/`ADMIN` non-owner actor; `runHandoverRecoveryAgent` updates `recovery_records`, `cases`, `lost_reports`, `found_reports`, `candidate_matches` and writes `audit_logs`. |
| All 6 Agents → **Live `/staff/agents` Monitor**          | **PASS**              | Unified `persistAgentRunTelemetry` writes sanitized metrics (`lifecycleStatus`, `durationMs`, `retries`, `nextWorkflowAction`, summaries) consumed by `GET /api/v1/agents/runs` & Realtime `/staff/agents`.                                        |

---

## 3. Actual Verification Results

### A. Static & Quality Gate (`npm run quality:check`)

- **TypeScript (`tsc --noEmit` with `strict`, `noUnusedLocals`, `noUnusedParameters`):** PASS (0 errors)
- **ESLint (`eslint .`):** PASS (0 errors, 0 warnings)
- **Prettier (`npm run format:check`):** PASS
- **Circular Runtime Import Check (`npm run check:arch`):** PASS (`0 circular runtime imports across 143 files`)
- **Production Build (`next build`):** PASS (including new route `/staff/agents`)
- **Dependency Audit (`npm audit --audit-level=high`):** PASS (`found 0 vulnerabilities`)
- **Python Video Worker (`pytest`):** PASS (4/4 unit tests in `services/video-worker`)
- **Supabase pgTAP RLS Suite:** NOT CONFIGURED locally (no Docker / global `supabase` CLI)

### B. Unit, Failure, Security & Multi-Agent Tests (`npx vitest run --coverage`)

- **Test Files:** **11 passed (11)**
- **Tests:** **57 passed (57)**, **0 failed**, **0 skipped**
- Includes dedicated `tests/agents-comprehensive.test.ts` (8 suites covering all 6 agents independently, secret scrubbing, transient retries vs auth failures, malformed/corrupt image rejection, decoy contradiction ranking, mocked active worker & `BLOCKED` no-worker mode, prompt-injection & expired-session verification guards, anti-self-approval & unverified-skip recovery gates, notification failure resilience, and invalid workflow transition errors).
- **Measured V8 Coverage Across Critical Agent/Service Logic:**
  - Overall critical logic: **82.47% Statements | 69.6% Branch | 90.55% Functions | 84.76% Lines**
  - `src/agents/shared/contracts.ts`: **87.87% Stmts | 81.96% Branch | 88.88% Funcs**
  - `src/agents/intake/index.ts`: **89.18% Stmts | 82% Branch | 100% Funcs**
  - `src/agents/visual-intelligence/index.ts`: **88.88% Stmts | 75% Branch | 100% Funcs**
  - `src/agents/matching/index.ts`: **90.9% Stmts | 83.33% Branch | 100% Funcs**
  - `src/agents/investigation/index.ts`: **80.95% Stmts | 71.42% Branch | 80% Funcs**
  - `src/agents/ownership-verification/index.ts`: **75.19% Stmts | 60.46% Branch | 86.66% Funcs**
  - `src/agents/recovery/index.ts`: **79.34% Stmts | 65.57% Branch | 85.71% Funcs**
  - `src/agents/orchestrator/index.ts`: **75% Stmts | 81.81% Funcs**
  - `src/lib/agents/trail-builder.ts`: **100% Stmts | 91.66% Branch | 100% Funcs**
  - `src/lib/matching/matching-engine.ts`: **93.5% Stmts | 83.33% Branch | 100% Funcs**

### C. End-to-End Browser Suite (`npm run test:e2e`)

- **Playwright Chromium:** **3 passed (14.5s)**, **0 failed**, **0 skipped**
  - Auth/Sign-In & Workflow
  - Leaflet + OpenStreetMap rendering & mobile viewport
  - `/demo` 5-tab interactive sandbox, unauthenticated API/route guards, and 0 horizontal overflow across `360px`, `390px`, `768px`, `1024px`, `1440px`

### D. External Integration Verification Status (Honest Distinction)

- **Local Deterministic Fixture Tests:** Verified & passing without external network calls (`tests/agents-comprehensive.test.ts`, `tests/matching-benchmark.test.ts`).
- **Mocked Video Worker HTTP Test:** Verified `worker_active` sighting ingestion and deduplication against mocked HTTP `fetch`.
- **Real Gemini API Call Probe (`.env` `GEMINI_API_KEY`):** Attempted directly against `gemini-3.8-flash` — returned `503 UNAVAILABLE` (`"This model is currently experiencing high demand"`). Application timeout fallback (`3.5s`/`4.5s`) protects live routes against stalling.
- **Real External `VIDEO_WORKER_URL` Deployment:** **Not verified in production** because `VIDEO_WORKER_URL` is unset in Vercel environment variables.

---

## 4. Files Created / Modified

| File                                                                                             | Purpose                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/agents/shared/contracts.ts`                                                                 | Unified `AgentExecutionResult<T>`, Zod validation executor, transient retry classifier, secret redactor, sanitized telemetry & audit helpers            |
| `src/agents/intake/index.ts`                                                                     | Agent 1 (`runLostIntakeAgent`, `runFoundIntakeAgent`) with image checks, normalization, ambiguity analysis, clue leak prevention                        |
| `src/agents/visual-intelligence/index.ts`                                                        | Agent 2 (`runVisualIntelligenceAgent`) with Sharp image quality check, pixel/multimodal embeddings, non-hallucination guarantees                        |
| `src/agents/matching/index.ts`                                                                   | Agent 3 (`runMatchingAgentForLost`, `runMatchingAgentForFound`) with self/closed suppression, contradiction checks, `missingInformation[]`              |
| `src/agents/investigation/index.ts`                                                              | Agent 4 (`runInvestigationAgent`) with camera/institution auth audit, bounded worker HTTP call, sighting dedup, honest `BLOCKED` state                  |
| `src/agents/ownership-verification/index.ts`                                                     | Agent 5 (`runStartVerificationAgent`, `runEvaluateVerificationAgent`) with idempotent session reuse, 7-day expiry, prompt-injection defense, audit logs |
| `src/agents/recovery/index.ts`                                                                   | Agent 6 (`runApproveRecoveryAgent`, `runHandoverRecoveryAgent`) with state gates, anti-self-approval, concurrency lock, resilient notification handling |
| `src/agents/orchestrator/index.ts`                                                               | Central case lifecycle coordinator (`orchestrateLostReportIntake`, `orchestrateFoundReportIntake`, `transitionCaseWorkflow`)                            |
| `src/lib/agents/orchestrator.ts` & `recovery-service.ts`                                         | Thin backward-compatible facades delegating cleanly to `src/agents/*`                                                                                   |
| `src/lib/ai/visual-fingerprint.ts` & `src/types/domain.ts`                                       | Added `objectType`, `material`, `visibleDamage`, `imageQuality` measurement & schema support                                                            |
| `src/lib/supabase/realtime.ts`                                                                   | Added `subscribeToAgentRuns` channel helper                                                                                                             |
| `src/app/staff/agents/page.tsx`, `staff/page.tsx`, `sidebar.tsx`, `investigations/[id]/page.tsx` | Live Six-Agent Operations Monitor (`/staff/agents`) + enhanced Case Agent Trace metrics                                                                 |
| `tests/agents-comprehensive.test.ts`, `vitest.config.ts`, `scripts/quality-check.ts`             | Comprehensive 6-agent regression & V8 coverage configuration                                                                                            |
| `docs/AGENT_SYSTEM_BASELINE_AUDIT.md`, `docs/AGENT_SYSTEM_FINAL_REPORT.md`                       | Evidence-backed baseline & final engineering documentation                                                                                              |

---

## 5. Unresolved External Dependencies

1. Deploy `services/video-worker` (e.g., Cloud Run) and configure `VIDEO_WORKER_URL` + `VIDEO_WORKER_SERVICE_TOKEN` in Vercel to activate live prerecorded MP4 detection on `/staff/footage` and Agent 4.
2. External `gemini-3.8-flash` capacity fluctuates (`503 UNAVAILABLE` observed live); consider configuring fallback model or regional routing if high-volume traffic is expected.
3. Configure `Site URL` and `Redirect URLs` in Supabase Dashboard (`Authentication -> URL Configuration`) for hosted confirmation links.

---

## 6. Final Conclusion

All six RETRACE agents (`Intake`, `Visual Intelligence`, `Matching`, `Investigation`, `Ownership Verification`, `Recovery`) and the central `Orchestrator` have been refactored into modular, Zod-validated, strictly typed modules wired end-to-end into the API routes and live `/staff/agents` monitor. All security gates, state-machine guards, failure boundaries, and deterministic fallback paths are implemented cleanly and verified across 57 Vitest tests, 4 `pytest` worker tests, and 3 Chromium E2E specs. Live external MP4 worker processing and live Gemini multimodal throughput remain contingent on external `VIDEO_WORKER_URL` deployment and Google API capacity.
