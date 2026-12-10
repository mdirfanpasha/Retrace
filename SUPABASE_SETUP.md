# RETRACE — Supabase Setup Guide

Complete guide to provisioning RETRACE on **Supabase** (Authentication, PostgreSQL + RLS, private Storage buckets, and Realtime).

---

## 1. Creating a Supabase Project

1. Sign in to the [Supabase Dashboard](https://supabase.com/dashboard).
2. Click **New project**, select your organization, enter project name **`retrace`**, set a strong database password, and select a region close to your users (e.g. `us-east-1` or `ap-south-1`).
3. Wait ~1–2 minutes for PostgreSQL, Auth, Storage, and Realtime services to finish provisioning.

---

## 2. Finding Your Project URL

1. Open your Supabase project.
2. Navigate to **Settings → API** (or click **Connect** in the top bar).
3. Copy the **Project URL** (`https://<project-ref>.supabase.co`).
4. Set in `.env` / deployment secrets:
   ```bash
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   ```

---

## 3. Finding Your Publishable Key

1. Under **Settings → API Keys**, locate the **Publishable key** (`sb_publishable_...`).
2. This key is safe for browser initialization when paired with strict PostgreSQL Row Level Security (RLS):
   ```bash
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
   ```

---

## 4. Finding Your Secret Key

1. Under **Settings → API Keys**, reveal and copy the **Secret key** (`sb_secret_...`).
2. **CRITICAL:** Never prefix this key with `NEXT_PUBLIC_`, never commit it to Git, and never use it in client components. It bypasses RLS and is used exclusively by trusted server routes after independent authentication, role, and institution checks:
   ```bash
   SUPABASE_SECRET_KEY=sb_secret_...
   ```

---

## 5. Configuring Email Authentication

1. Open **Authentication → Providers → Email**.
2. Ensure **Email** provider is enabled.
3. For immediate testing without waiting for an inbox link, you may temporarily disable **Confirm email**, or configure a custom SMTP provider under **Authentication → Email** for production verification emails.
4. Keep **Allow new users to sign up** enabled. Note that RETRACE's `handle_new_auth_user()` trigger forces `role = 'user'` on all new signups — `staff` and `admin` roles can never be self-assigned.
5. *(Optional)* Google OAuth is NOT required. Only enable `NEXT_PUBLIC_SUPABASE_GOOGLE_AUTH_ENABLED=true` if you configure Google Client ID & Secret under **Authentication → Providers → Google**.

---

## 6. Setting Redirect URLs

Open **Authentication → URL Configuration**:

1. Set **Site URL**:
   - Local development: `http://localhost:3000`
   - Production (Vercel): `https://your-retrace-domain.vercel.app`
2. Add **Redirect URLs**:
   - `http://localhost:3000/auth/callback`
   - `http://localhost:3000/auth/reset-password`
   - `https://your-retrace-domain.vercel.app/auth/callback`
   - `https://your-retrace-domain.vercel.app/auth/reset-password`

RETRACE handles PKCE code exchanges (`?code=...`) in [`src/app/auth/callback/route.ts`](src/app/auth/callback/route.ts) and password recovery updates in [`src/app/auth/reset-password/page.tsx`](src/app/auth/reset-password/page.tsx).

---

## 7. Applying Database Migrations

Version-controlled SQL migrations live in [`supabase/migrations/`](supabase/migrations/):

- `202612100001_retrace_schema.sql` — 17 tables (`institutions`, `profiles`, `lost_reports`, `found_reports`, `private_evidence`, `cases`, `candidate_matches`, `camera_registry`, `camera_recordings`, `investigations`, `sightings`, `verifications`, `agent_runs`, `notifications`, `recovery_records`, `audit_logs`, `embedding_cache`), constraints, indexes, and auth-signup trigger.
- `202612100002_rls_and_storage.sql` — Security-definer role helpers (`SET search_path = ''`), anti-role-escalation trigger, granular RLS policies across all tables, private Storage buckets & Storage RLS policies, and Realtime publication setup.
- `supabase/seed.sql` — Synthetic **Nova Campus** institution and 5 `(DEMO)` cameras.

### Option A: Using Supabase CLI (Recommended)

```bash
# 1. Authenticate Supabase CLI
npx supabase login

# 2. Link to your remote project
npx supabase link --project-ref <your-project-ref>

# 3. Push migrations cleanly to remote PostgreSQL (non-destructive)
npx supabase db push

# 4. Seed Nova Campus demo institution & camera registry
psql "$DATABASE_URL" -f supabase/seed.sql

# 5. Regenerate TypeScript database types from your live schema
npx supabase gen types typescript --linked > src/types/database.ts
```

### Option B: Local Supabase Development Stack (Docker)

```bash
npx supabase start
npx supabase db reset
npx supabase test db
```

---

## 8. Setting Up Storage Buckets

Migration `202612100002_rls_and_storage.sql` automatically provisions four buckets (`public = false` for the three sensitive buckets):

| Bucket ID | Visibility | Max File Size | Path Convention |
|---|---|---|---|
| `item-images` | Private | 10 MB | `{user_id}/{report_id}/{filename}` |
| `camera-footage` | Private | 100 MB | `{institution_id}/{camera_id}/{recording_id}/{filename}` |
| `sighting-evidence` | Private | 10 MB | `{case_id}/{sighting_id}/{filename}` |
| `avatars` | Private | 5 MB | `{user_id}/{filename}` |

Original CCTV videos in `camera-footage` are never public; staff uploads require verified `staff`/`admin` profiles and FastAPI worker access uses 5-minute signed URLs (`createSignedUrl`).

---

## 9. Verifying RLS Policies

Run the included pgTAP security test suite against a local Supabase Docker instance or test database:

```bash
npx supabase test db
```

[`supabase/tests/rls_security.test.sql`](supabase/tests/rls_security.test.sql) verifies:
- Users can read/create/update their own reports and private evidence.
- Cross-user reads/writes to `private_evidence` and `lost_reports` are denied.
- Self-escalation from `role = 'user'` to `role = 'admin'` raises an exception via `trg_prevent_role_self_escalation`.
- Staff access is institution-scoped; non-staff cannot access `camera_registry` or `camera-footage` objects.
- Ordinary users cannot tamper with `audit_logs`.

After signing in to the Next.js app, open **`/settings`** and click **Run Supabase Connectivity Check** to verify live `auth.getUser()`, `profiles` lookup, RLS round-trip (`notifications`), and Storage access.

---

## 10. Running the Application & Migrating Legacy Data

1. Install dependencies & configure `.env`:
   ```bash
   cp .env.example .env
   npm install
   ```
   Fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `GEMINI_API_KEY`.

2. Start Next.js (and optionally the FastAPI OpenCV video worker):
   ```bash
   npm run dev
   ```
   Optional video worker (`services/video-worker`):
   ```bash
   uvicorn app.main:app --port 8001
   ```

3. *(Optional)* Import legacy `.retrace-local` demo records saved during migration (`migration-backup/retrace-local-store.backup.json`):
   ```bash
   npx tsx scripts/import-local-to-supabase.ts
   ```
   > **Note on user accounts:** Legacy Firebase / demo credentials cannot be transferred to Supabase Auth. Existing users should register fresh accounts at `/sign-in` or use `--create-users` followed by **Forgot Password**.

4. Promote an initial staff or admin account from Supabase SQL Editor (never from the browser):
   ```sql
   UPDATE public.profiles
   SET role = 'admin'
   WHERE email = 'your-admin@example.com';
   ```
   Also grant `app_metadata` if desired, or use `/admin/users` once signed in as the first Admin.
