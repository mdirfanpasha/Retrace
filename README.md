# RETRACE — AI-Powered Lost & Found Intelligence and Object Recovery Network

**"Every lost object has a trail. Find it."**  
*From lost reports to visual intelligence to verified recovery.*

- **Live Production App:** https://retrace-psi.vercel.app
- **Health Endpoint:** https://retrace-psi.vercel.app/api/v1/health
- **GitHub Repository:** https://github.com/mdirfanpasha/Retrace

RETRACE is a full-stack multimodal Lost & Found intelligence platform designed for educational campuses, transit hubs, and large public events. It unifies lost-item and found-item reports, extracts structured visual fingerprints via Gemini, computes deterministic multimodal match rankings with explicit contradiction penalties, reconstructs plausible trails from authorised prerecorded camera footage, enforces private ownership verification, and coordinates staff-approved recovery handovers.

---

## Core Pillars

1. **MATCH** — Connect lost and found reports using weighted image embeddings (35%), visual & description agreement (25%), Haversine location compatibility (20%), timestamp compatibility (10%), and distinctive features (10%), with contradiction penalties.
2. **INVESTIGATE** — Search authorised prerecorded institutional camera footage via a Python FastAPI + OpenCV/Video Intelligence worker, filter impossible transitions, and map an evidence-supported chronological trail.
3. **RECOVER** — Protect private ownership clues from public visibility, generate private verification challenges, dispatch privacy-safe notifications, and require authorised staff approval before handover.

---

## Technology Stack

- **Frontend:** Next.js 16 (App Router), React 19, TypeScript (strict mode), Tailwind CSS v4, Framer Motion, Lucide Icons, React Hook Form, Zod, TanStack Query, `leaflet` + `react-leaflet` (OpenStreetMap).
- **Backend & Database:** Next.js Route Handlers (`/api/v1/*`) with Next.js 16 `proxy.ts` session handling, Supabase Auth, Supabase PostgreSQL with Row Level Security (RLS), private Supabase Storage buckets (`item-images`, `camera-footage`, `sighting-evidence`, `avatars`), Supabase Realtime, and `sharp` image validation/resizing.
- **Video Processing Worker:** Python 3.12+ FastAPI microservice (`services/video-worker`), OpenCV, Pydantic, optional Google Cloud Video Intelligence API Object Tracking adapter.
- **Google AI & Cloud:** `@google/genai` (`gemini-3.8-flash`, `gemini-embedding-2` configurable via env), Cloud Run, Secret Manager.
- **Mapping:** Leaflet + OpenStreetMap raster tiles (no API key required; configurable tile URL).
- **Testing & QA:** Vitest, React Testing Library, `axe-core`, Playwright, Pytest, pgTAP RLS tests (`supabase/tests/`), ESLint, Prettier.

---

## Quick Start (Local Development)

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment & Supabase

Copy `.env.example` to `.env` and fill in your **Supabase**, **Gemini**, and optional Video Worker credentials. See [`SUPABASE_SETUP.md`](SUPABASE_SETUP.md) for step-by-step project creation, redirect URLs, PostgreSQL migrations, private Storage buckets, and RLS verification.

> **No Silent Mock Fallback in Production:** When Supabase credentials are configured, RETRACE uses Supabase Auth, PostgreSQL, Storage, and Realtime as its single source of truth. If Supabase is unconfigured in production, repository reads/writes fail explicitly with `SupabasePersistenceError` (HTTP `503`) rather than falling back silently to local JSON. Interactive OpenStreetMap mapping via Leaflet works immediately with no API key required.

### 3. Start the Web Application

```bash
npm run dev
```

Visit `http://localhost:3000`.

### 4. Start the Python Video Worker (Optional / Full Video Mode)

```bash
cd services/video-worker
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8001
```

---

## Project Structure

- `src/app/` — Public pages, authenticated user pages, staff pages, admin pages, and `/api/v1/*` routes.
- `src/lib/ai/` — `VisualEmbeddingProvider` (`gemini-embedding-2` + local 64-D pixel fallback) & Gemini `extractVisualFingerprint`.
- `src/lib/matching/` — Deterministic `calculateCandidateMatch` and `evaluateMatchingBenchmark`.
- `src/lib/agents/` — Six specialised AI agent workflows, event-driven orchestrator, trail consistency builder, and recovery service.
- `src/lib/supabase/` — Browser client, SSR cookie client, server admin client, Next.js 16 `proxy.ts` session updater, private Storage client, Realtime channel subscriptions, and row mappers.
- `src/lib/server/` — Verified Supabase SSR / Bearer authentication (`profiles.role`), rate limiter, `sharp` storage validation, PostgreSQL/RLS repository, and Nova Campus demo seed.
- `supabase/` — `config.toml`, SQL schema & RLS/Storage migrations (`supabase/migrations/`), `seed.sql`, and pgTAP RLS tests (`supabase/tests/rls_security.test.sql`).
- `services/video-worker/` — FastAPI + OpenCV + Video Intelligence worker (fetches footage via short-lived Supabase signed URLs) & Pytest suite.
- `tests/` — Vitest unit/integration/security/Supabase/accessibility tests & Playwright E2E journey.
