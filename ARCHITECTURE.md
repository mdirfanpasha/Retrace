# RETRACE — System Architecture

## High-Level Architecture

```
Browser (Next.js App Router + Tailwind + Leaflet / OpenStreetMap)
   │
   ├── Supabase Auth (SSR Cookies via src/proxy.ts / @supabase/ssr) + Realtime Channels
   │
   ▼
Next.js API Routes (/api/v1/*)  [Auth + DB Profile Role Guard + Zod + Rate Limiter]
   │
   ├──► Multi-Agent Orchestrator (6 Specialised Agents + Audit Logs)
   │      ├── Agent 1: Intake Agent (Validation + Case + private_evidence isolation)
   │      ├── Agent 2: Visual Intelligence Agent (Gemini 3.8 Flash + VisualEmbeddingProvider)
   │      ├── Agent 3: Matching Agent (Deterministic weighted scorer + Contradictions)
   │      ├── Agent 4: Investigation Agent (Authorised cameras + Trail consistency)
   │      ├── Agent 5: Ownership Verification Agent (Private clue challenge)
   │      └── Agent 6: Recovery Agent (Notifications + Staff-approved handover)
   │
   ├──► Supabase PostgreSQL (17 Tables + Strict Row Level Security)
   ├──► Supabase Storage (Private buckets: item-images, camera-footage, sighting-evidence, avatars)
   └──► Python FastAPI Video Worker (OpenCV + Short-Lived Signed URL + Video Intelligence Adapter)
```

---

## Problem Statement Alignment Mapping

| Official Requirement | Implemented Feature | Backend Service / Agent | Data Model | Automated Test |
|---|---|---|---|---|
| Unified lost-item registration | `/report-lost` form & `/my-lost-reports` | `POST /api/v1/reports/lost` + Agent 1 | `lost_reports`, `cases`, `private_evidence` | `tests/backend-security-workflow.test.ts` |
| Unified found-item registration | `/report-found` form & `/my-found-reports` | `POST /api/v1/reports/found` + Agent 1 | `found_reports` (masked custody field) | `tests/backend-security-workflow.test.ts` |
| Image analysis | Visual fingerprint card + attribute correction | `extractVisualFingerprint` + `VisualEmbeddingProvider` | `lost_reports.visual_attributes` | `src/lib/ai/visual-fingerprint.ts` |
| Description analysis | Tokenized Jaccard + feature extraction | `calculateCandidateMatch` | `candidate_matches.description_similarity` | `tests/matching-benchmark.test.ts` |
| Timestamp comparison | Delta hours check + pre-loss penalty | `calculateCandidateMatch` | `candidate_matches.time_compatibility` | `tests/matching-benchmark.test.ts` |
| Location comparison | Haversine distance + impossible transition check | `haversineDistanceMeters` + `CampusMap` | `last_seen_location`, `found_location` | `tests/matching-benchmark.test.ts` |
| Automatic candidate matching | `/matches` & auto-run on report creation | Agent 3 (`runMatchingForLostReport`) | `candidate_matches` | `tests/matching-benchmark.test.ts` |
| Ownership verification | Private clue challenge & attempt limits | Agent 5 (`startOwnershipVerification`, `evaluateOwnershipAnswers`) | `private_evidence`, `verifications` | `tests/backend-security-workflow.test.ts` |
| User notifications | `/notifications` + Realtime + mark-read | Agent 6 (`dispatchSafeNotification`) | `notifications` | `tests/backend-security-workflow.test.ts`, `tests/supabase-auth-db.test.tsx` |
| Coordinated item recovery | `/staff/verification`, `/staff/recovery`, `/recovery` | `approveOrRejectRecovery`, `confirmRecoveryHandover` | `recovery_records`, `audit_logs` | `tests/backend-security-workflow.test.ts` |
| Authorised camera trail | `/trail-map`, `/staff/cameras`, `/staff/footage` | Agent 4 + `services/video-worker` + `buildConsistentObjectTrails` | `camera_registry`, `camera_recordings`, `sightings` | `tests/matching-benchmark.test.ts`, `services/video-worker/tests/test_worker.py` |
