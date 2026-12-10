# RETRACE — Public AI Evaluator & Nova Campus Demo Guide

RETRACE supports both a **zero-login Public Evaluator Sandbox** (`/demo`) and **least-privilege authenticated evaluator accounts** so judges and automated reviewers can inspect every feature safely without weakening Row Level Security.

---

## 1. Public Evaluator Sandbox (`/demo`)

Click **"Explore RETRACE Demo"** on the landing page (`/`) or sign-in page (`/sign-in`), or visit `/demo` directly.

### What You Can Inspect Without Signing In
- **Simplified Demo Dashboard & Interactive Sandbox:** Browse synthetic Nova Campus lost & found reports (`DEMO DATA`), or submit your own synthetic lost/found item in the isolated sandbox to run real `calculateCandidateMatch()` scoring.
- **Multimodal Matching & Decoy Rejection:** Inspect how `FOUND-DEMO-001` (matching black backpack with red side pocket and white star patch) ranks above `FOUND-DEMO-DECOY-1` (conflicting blue pocket) and `FOUND-DEMO-DECOY-2` (impossible early-morning timestamp).
- **Camera Investigation & Leaflet Trail Map:** Explore the 5 synthetic Nova Campus cameras (`CAM-NOVA-A`..`E`), 4 timestamped candidate sightings (`syntheticDemo: true`), and spatial-temporal trail segments on OpenStreetMap.
- **6-Agent Execution Records & Recovery Preview:** Review structured execution outputs from all 6 specialized agents (`Intake`, `Visual Intelligence`, `Matching`, `Investigation`, `Ownership Verification`, `Recovery`) and the simulated handover preview.

### Strict Demo Isolation Guarantees
- `/demo` and `/api/v1/demo/sandbox` **never** read or write production Supabase tables (`profiles`, `lost_reports`, `found_reports`, `private_evidence`, `camera_recordings`, `recovery_records`, or `audit_logs`).
- No real user contact info, private ownership clues, original CCTV footage, or admin controls are ever exposed in demo mode.

---

## 2. Authenticated Evaluator Accounts (Optional Live DB Walkthrough)

To test live authenticated Supabase Auth, PostgreSQL RLS, private Storage uploads, and staff recovery approvals, provision least-privilege `USER` and `STAFF` evaluator accounts via CLI (passwords are never stored in source control):

```bash
EVALUATOR_USER_PASSWORD="<strong-password>" EVALUATOR_STAFF_PASSWORD="<strong-password>" npx tsx --env-file=.env scripts/provision-evaluator-accounts.ts
```

- **USER Evaluator:** Submits a real lost/found report on `/report-lost` or `/report-found` using GPS / campus landmarks and answers private verification questions.
- **STAFF Evaluator:** Reviews candidate matches on `/staff/candidates`, approves ownership verification on `/staff/verification`, and confirms handover on `/staff/recovery`.
- **ADMIN privileges** are never provisioned for public evaluator accounts.
