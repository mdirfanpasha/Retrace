# RETRACE — Security Architecture

## Authentication & Role Integrity
- **Supabase SSR & JWT Claims Verification:** `src/proxy.ts` refreshes SSR session cookies and validates JWT claims via `getClaims()` on protected routes (`src/lib/supabase/middleware.ts`). Protected API routes authenticate via SSR cookies or `Authorization: Bearer <token>` and resolve authoritative roles strictly from `public.profiles` (never editable `user_metadata`).
- **No Client-Trusted Identities or Roles:** Signup trigger `handle_new_auth_user()` forces `role = 'user'`; trigger `trg_prevent_role_self_escalation` prevents users from modifying their own `role`.
- **Admin-Only Role Assignment:** `/api/v1/admin/users` requires `ADMIN` role, validates caller identity/institution, updates `public.profiles.role` and server `app_metadata` via `getSupabaseAdminClient()`, and writes audit logs.
- **No Silent Mock Fallback:** Production/configured environments never fall back to local JSON when Supabase fails (`SupabasePersistenceError` HTTP `503`). Offline test personas work only in `VITEST`, `PLAYWRIGHT_TEST`, or explicit `RETRACE_LOCAL_DEMO_MODE=true` when Supabase is unset.

## Database & Storage Isolation
- **PostgreSQL Row Level Security (`supabase/migrations/202612100002_rls_and_storage.sql`):** Security-definer helpers with `SET search_path = ''` enforce owner-scoped access on `lost_reports`, `private_evidence`, and `notifications`; institution-scoped `staff`/`admin` access on `camera_registry`, `camera_recordings`, `investigations`, `recovery_records`, and `audit_logs`. Verified by pgTAP tests (`supabase/tests/rls_security.test.sql`).
- **Private Storage Buckets & Validation (`item-images`, `camera-footage`, `sighting-evidence`, `avatars`, `src/lib/server/storage.ts`):**
  - Images: Allowlisted MIME (`image/jpeg`, `image/png`, `image/webp`), <= 10 MB, magic-byte file-signature verification, re-encoded via `sharp`, path-scoped Storage RLS (`{user_id}/...`).
  - Video Footage: Restricted to `STAFF`/`ADMIN`, `video/mp4` only, <= 100 MB, ISO BMFF `ftyp` magic-byte check, private `camera-footage` bucket, and short-lived 5-minute signed URLs for FastAPI video worker processing.

## API & AI Safety
- **Validation:** Every endpoint validates payloads with Zod (`src/lib/validation/schemas.ts`) or Pydantic (`services/video-worker/app/main.py`).
- **Rate Limiting:** Sliding-window rate limits protect uploads, report creation, verification attempts, and local session issuance (`src/lib/server/rate-limit.ts`).
- **Security Headers:** `next.config.ts` applies `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Strict-Transport-Security`, `Referrer-Policy`, and `Permissions-Policy`.
- **AI Prompt Injection Mitigation:** Gemini prompts explicitly classify user descriptions and embedded image text as untrusted data; structured JSON schemas enforce deterministic output shapes; AI never computes numerical match scores or approves ownership claims.
