-- ============================================================================
-- RETRACE Migration 0001: Complete Relational PostgreSQL Schema & Auth Trigger
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Institutions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.institutions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  location JSONB NOT NULL DEFAULT '{"centerLat":37.4281,"centerLng":-122.1684,"radiusMeters":900}'::jsonb,
  settings JSONB NOT NULL DEFAULT '{"retentionDays":30,"maxVerificationAttempts":3,"requireStaffHandoverApproval":true}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- Ensure default Nova Campus institution exists for auth trigger linkage
INSERT INTO public.institutions (slug, name, description)
VALUES (
  'nova-campus',
  'Nova Campus',
  'Synthetic university demonstration campus for RETRACE multimodal lost & found intelligence.'
)
ON CONFLICT (slug) DO NOTHING;

-- ----------------------------------------------------------------------------
-- Profiles (linked 1:1 with auth.users; role strictly server/admin controlled)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'RETRACE User',
  email TEXT NOT NULL,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'staff', 'admin')),
  institution_id UUID REFERENCES public.institutions(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_profiles_institution ON public.profiles(institution_id);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);

-- ----------------------------------------------------------------------------
-- Lost Reports
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lost_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  institution_id UUID NOT NULL REFERENCES public.institutions(id),
  item_name TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT 'Unknown',
  model TEXT NOT NULL DEFAULT 'Unknown',
  primary_color TEXT NOT NULL,
  secondary_color TEXT NOT NULL DEFAULT 'None',
  description TEXT NOT NULL,
  visual_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  embedding_vector DOUBLE PRECISION[],
  embedding_status TEXT NOT NULL DEFAULT 'degraded',
  image_path TEXT,
  thumbnail_path TEXT,
  last_seen_location TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  approximate_location BOOLEAN NOT NULL DEFAULT false,
  last_seen_at TIMESTAMPTZ NOT NULL,
  contact_preference TEXT NOT NULL DEFAULT 'in_app' CHECK (contact_preference IN ('in_app', 'institutional_desk', 'email')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'POTENTIAL_MATCH', 'VERIFICATION_REQUIRED', 'VERIFIED', 'REJECTED', 'RECOVERED', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_lost_reports_user_created ON public.lost_reports(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lost_reports_inst_cat ON public.lost_reports(institution_id, category, created_at DESC);

-- ----------------------------------------------------------------------------
-- Found Reports (private_storage_location strictly hidden from other users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.found_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT NOT NULL UNIQUE,
  finder_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  institution_id UUID NOT NULL REFERENCES public.institutions(id),
  item_name TEXT NOT NULL,
  category TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT 'Unknown',
  model TEXT NOT NULL DEFAULT 'Unknown',
  primary_color TEXT NOT NULL,
  secondary_color TEXT NOT NULL DEFAULT 'None',
  description TEXT NOT NULL,
  visual_attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  image_path TEXT,
  thumbnail_path TEXT,
  found_location TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  found_at TIMESTAMPTZ NOT NULL,
  private_storage_location TEXT NOT NULL,
  staff_reference TEXT,
  contact_preference TEXT NOT NULL DEFAULT 'institutional_desk' CHECK (contact_preference IN ('in_app', 'institutional_desk', 'email')),
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'POTENTIAL_MATCH', 'VERIFICATION_REQUIRED', 'VERIFIED', 'REJECTED', 'RECOVERED', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_found_reports_finder ON public.found_reports(finder_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_found_reports_inst_cat ON public.found_reports(institution_id, category, created_at DESC);

-- ----------------------------------------------------------------------------
-- Private Ownership Evidence (strict owner + staff RLS only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.private_evidence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL UNIQUE REFERENCES public.lost_reports(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  ownership_clues JSONB NOT NULL DEFAULT '[]'::jsonb,
  verification_reference TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- Cases
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_code TEXT NOT NULL UNIQUE,
  institution_id UUID NOT NULL REFERENCES public.institutions(id),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  lost_report_id UUID NOT NULL UNIQUE REFERENCES public.lost_reports(id) ON DELETE CASCADE,
  found_report_id UUID REFERENCES public.found_reports(id) ON DELETE SET NULL,
  assigned_staff_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'POTENTIAL_MATCH', 'VERIFICATION_REQUIRED', 'VERIFIED', 'REJECTED', 'RECOVERED', 'CLOSED')),
  workflow_stage TEXT NOT NULL DEFAULT 'LOST_REPORT_CREATED',
  recovery_status TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (recovery_status IN ('NOT_STARTED', 'APPROVED', 'COMPLETED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_cases_owner_updated ON public.cases(owner_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_cases_inst_updated ON public.cases(institution_id, updated_at DESC);

-- ----------------------------------------------------------------------------
-- Candidate Matches
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.candidate_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_code TEXT NOT NULL UNIQUE,
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  lost_report_id UUID NOT NULL REFERENCES public.lost_reports(id) ON DELETE CASCADE,
  found_report_id UUID NOT NULL REFERENCES public.found_reports(id) ON DELETE CASCADE,
  image_similarity DOUBLE PRECISION NOT NULL DEFAULT 0,
  attribute_similarity DOUBLE PRECISION NOT NULL DEFAULT 0,
  description_similarity DOUBLE PRECISION NOT NULL DEFAULT 0,
  location_compatibility DOUBLE PRECISION NOT NULL DEFAULT 0,
  time_compatibility DOUBLE PRECISION NOT NULL DEFAULT 0,
  distinctive_feature_agreement DOUBLE PRECISION NOT NULL DEFAULT 0,
  ranking_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  ranking_label TEXT NOT NULL DEFAULT 'Weak Candidate',
  recommended_action TEXT NOT NULL DEFAULT 'HOLD_FOR_MORE_INFO',
  degraded_visual_mode BOOLEAN NOT NULL DEFAULT false,
  supporting_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  contradictions JSONB NOT NULL DEFAULT '[]'::jsonb,
  missing_information JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'POTENTIAL_MATCH', 'VERIFICATION_REQUIRED', 'VERIFIED', 'REJECTED', 'RECOVERED', 'CLOSED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (lost_report_id, found_report_id)
);

CREATE INDEX IF NOT EXISTS idx_candidate_matches_case_score ON public.candidate_matches(case_id, ranking_score DESC);

-- ----------------------------------------------------------------------------
-- Camera Registry & Recordings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.camera_registry (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  camera_code TEXT NOT NULL UNIQUE,
  institution_id UUID NOT NULL REFERENCES public.institutions(id),
  camera_name TEXT NOT NULL,
  location_label TEXT NOT NULL,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  coverage_description TEXT NOT NULL,
  authorized BOOLEAN NOT NULL DEFAULT true,
  retention_policy TEXT NOT NULL DEFAULT '30 days',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.camera_recordings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recording_code TEXT NOT NULL UNIQUE,
  camera_id UUID NOT NULL REFERENCES public.camera_registry(id) ON DELETE CASCADE,
  institution_id UUID NOT NULL REFERENCES public.institutions(id),
  uploaded_by UUID NOT NULL REFERENCES public.profiles(id),
  storage_path TEXT NOT NULL,
  label TEXT,
  recording_start TIMESTAMPTZ NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 60 CHECK (duration_seconds > 0),
  processing_status TEXT NOT NULL DEFAULT 'UPLOADED' CHECK (processing_status IN ('UPLOADED', 'PROCESSING', 'COMPLETED', 'FAILED')),
  synthetic_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- Investigations & Sightings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.investigations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  target_report_id UUID NOT NULL REFERENCES public.lost_reports(id) ON DELETE CASCADE,
  initiated_by UUID REFERENCES public.profiles(id),
  status TEXT NOT NULL DEFAULT 'QUEUED' CHECK (status IN ('QUEUED', 'PROCESSING', 'COMPLETED', 'PARTIAL', 'FAILED')),
  search_started_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  search_completed_at TIMESTAMPTZ,
  result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.sightings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sighting_code TEXT NOT NULL UNIQUE,
  investigation_id UUID NOT NULL REFERENCES public.investigations(id) ON DELETE CASCADE,
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  recording_id UUID REFERENCES public.camera_recordings(id) ON DELETE SET NULL,
  camera_id UUID REFERENCES public.camera_registry(id) ON DELETE SET NULL,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL,
  timestamp_offset DOUBLE PRECISION NOT NULL DEFAULT 0,
  bounding_box JSONB NOT NULL DEFAULT '{}'::jsonb,
  candidate_object_path TEXT,
  similarity_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  similarity_evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  review_status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (review_status IN ('PENDING_REVIEW', 'CONFIRMED_CANDIDATE', 'REJECTED')),
  synthetic_demo BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_sightings_case_time ON public.sightings(case_id, observed_at ASC);

-- ----------------------------------------------------------------------------
-- Ownership Verifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  verification_code TEXT NOT NULL UNIQUE,
  case_id UUID NOT NULL REFERENCES public.cases(id) ON DELETE CASCADE,
  match_id UUID NOT NULL REFERENCES public.candidate_matches(id) ON DELETE CASCADE,
  claimant_id UUID NOT NULL REFERENCES public.profiles(id),
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  submitted_answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'VERIFIED', 'VERIFICATION_FAILED', 'MORE_INFORMATION_REQUIRED', 'MANUAL_REVIEW_REQUIRED')),
  evaluation_notes JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- Agent Runs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_code TEXT NOT NULL UNIQUE,
  case_id UUID REFERENCES public.cases(id) ON DELETE SET NULL,
  case_ref TEXT,
  agent_name TEXT NOT NULL,
  operation TEXT NOT NULL,
  input_reference TEXT NOT NULL,
  structured_output JSONB NOT NULL DEFAULT '{}'::jsonb,
  execution_status TEXT NOT NULL CHECK (execution_status IN ('SUCCESS', 'DEGRADED', 'FAILED')),
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_case ON public.agent_runs(case_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- Notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  notification_code TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  case_id UUID REFERENCES public.cases(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- Recovery Records
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.recovery_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recovery_code TEXT NOT NULL UNIQUE,
  case_id UUID NOT NULL UNIQUE REFERENCES public.cases(id) ON DELETE CASCADE,
  claimant_id UUID NOT NULL REFERENCES public.profiles(id),
  approved_by UUID NOT NULL REFERENCES public.profiles(id),
  collection_location TEXT NOT NULL,
  collection_time TIMESTAMPTZ,
  handover_status TEXT NOT NULL DEFAULT 'approved' CHECK (handover_status IN ('approved', 'completed', 'cancelled')),
  handover_notes TEXT,
  handover_completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- Audit Logs & Embedding Cache
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  audit_code TEXT NOT NULL UNIQUE,
  actor_id TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('SUCCESS', 'DENIED', 'FAILURE')),
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS public.embedding_cache (
  sha256 TEXT PRIMARY KEY,
  vector DOUBLE PRECISION[] NOT NULL,
  model_identifier TEXT NOT NULL,
  embedding_version TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

-- ----------------------------------------------------------------------------
-- Updated-At Trigger
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := timezone('utc', now());
  RETURN NEW;
END;
$$;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['institutions', 'profiles', 'lost_reports', 'found_reports', 'private_evidence', 'cases', 'candidate_matches', 'verifications']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%s;', t, t);
    EXECUTE format('CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%s FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();', t, t);
  END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- Profile Auto-Provisioning Trigger on auth.users (NEVER accepts client role!)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  default_inst_id UUID;
  meta_inst_slug TEXT;
  resolved_name TEXT;
BEGIN
  meta_inst_slug := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data->>'institution_slug', 'nova-campus')), '');

  SELECT id INTO default_inst_id
  FROM public.institutions
  WHERE slug = COALESCE(meta_inst_slug, 'nova-campus')
  LIMIT 1;

  IF default_inst_id IS NULL THEN
    SELECT id INTO default_inst_id FROM public.institutions ORDER BY created_at ASC LIMIT 1;
  END IF;

  resolved_name := COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data->>'name'), ''),
    split_part(COALESCE(NEW.email, 'user'), '@', 1)
  );

  INSERT INTO public.profiles (id, full_name, email, avatar_url, role, institution_id)
  VALUES (
    NEW.id,
    resolved_name,
    COALESCE(NEW.email, ''),
    NULLIF(NEW.raw_user_meta_data->>'avatar_url', ''),
    'user',
    default_inst_id
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(NULLIF(public.profiles.full_name, ''), EXCLUDED.full_name);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
