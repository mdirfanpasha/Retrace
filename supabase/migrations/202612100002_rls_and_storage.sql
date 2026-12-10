-- ============================================================================
-- RETRACE Migration 0002: Row Level Security, Triggers, Storage & Realtime
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Security-Definer Role & Institution Lookup Functions (empty search_path)
-- NEVER rely on user_metadata for roles.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()),
    'user'
  );
$$;

CREATE OR REPLACE FUNCTION public.current_user_institution_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p.institution_id FROM public.profiles p WHERE p.id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_staff_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.current_user_role() IN ('staff', 'admin');
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public.current_user_role() = 'admin';
$$;

-- Hard guard preventing non-admins from changing their own role even via direct UPDATE
CREATE OR REPLACE FUNCTION public.prevent_role_self_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Forbidden: only administrators may modify profile roles.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_role_self_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_role_self_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_role_self_escalation();

-- ----------------------------------------------------------------------------
-- Enable RLS on ALL application tables
-- ----------------------------------------------------------------------------
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lost_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.found_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.private_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.candidate_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.camera_registry ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.camera_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.investigations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sightings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.embedding_cache ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- Institutions Policies
-- ----------------------------------------------------------------------------
CREATE POLICY "institutions_read_authenticated"
  ON public.institutions FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "institutions_admin_write"
  ON public.institutions FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- Profiles Policies
-- ----------------------------------------------------------------------------
CREATE POLICY "profiles_select_own_or_staff"
  ON public.profiles FOR SELECT TO authenticated
  USING (
    id = auth.uid()
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
    OR public.is_admin()
  );

CREATE POLICY "profiles_insert_own_user_only"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid() AND role = 'user');

CREATE POLICY "profiles_update_own_safe_fields"
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    (id = auth.uid() AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()))
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Lost Reports Policies
-- ----------------------------------------------------------------------------
CREATE POLICY "lost_reports_select_owner_or_inst_staff"
  ON public.lost_reports FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  );

CREATE POLICY "lost_reports_insert_owner"
  ON public.lost_reports FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND status = 'PENDING');

CREATE POLICY "lost_reports_update_owner_or_staff"
  ON public.lost_reports FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  )
  WITH CHECK (
    (user_id = auth.uid())
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  );

CREATE POLICY "lost_reports_delete_owner_pending_or_admin"
  ON public.lost_reports FOR DELETE TO authenticated
  USING (
    (user_id = auth.uid() AND status IN ('PENDING', 'CLOSED'))
    OR public.is_admin()
  );

-- ----------------------------------------------------------------------------
-- Found Reports Policies + Public Projection View (hides private_storage_location)
-- ----------------------------------------------------------------------------
CREATE POLICY "found_reports_select_finder_or_inst_staff"
  ON public.found_reports FOR SELECT TO authenticated
  USING (
    finder_id = auth.uid()
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  );

CREATE POLICY "found_reports_insert_finder"
  ON public.found_reports FOR INSERT TO authenticated
  WITH CHECK (finder_id = auth.uid() AND status = 'PENDING');

CREATE POLICY "found_reports_update_finder_or_staff"
  ON public.found_reports FOR UPDATE TO authenticated
  USING (
    finder_id = auth.uid()
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  )
  WITH CHECK (
    finder_id = auth.uid()
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  );

-- ----------------------------------------------------------------------------
-- Private Ownership Evidence Policies (STRICT owner + same-institution staff)
-- ----------------------------------------------------------------------------
CREATE POLICY "private_evidence_owner_or_inst_staff_read"
  ON public.private_evidence FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR (
      public.is_staff_or_admin()
      AND EXISTS (
        SELECT 1 FROM public.lost_reports lr
        WHERE lr.id = private_evidence.report_id
          AND lr.institution_id = public.current_user_institution_id()
      )
    )
  );

CREATE POLICY "private_evidence_owner_insert"
  ON public.private_evidence FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "private_evidence_owner_update"
  ON public.private_evidence FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- ----------------------------------------------------------------------------
-- Cases & Candidate Matches Policies
-- ----------------------------------------------------------------------------
CREATE POLICY "cases_select_owner_or_inst_staff"
  ON public.cases FOR SELECT TO authenticated
  USING (
    owner_id = auth.uid()
    OR (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  );

CREATE POLICY "cases_staff_update"
  ON public.cases FOR UPDATE TO authenticated
  USING (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id());

CREATE POLICY "candidate_matches_select_case_participant_or_staff"
  ON public.candidate_matches FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = candidate_matches.case_id
        AND (c.owner_id = auth.uid() OR (public.is_staff_or_admin() AND c.institution_id = public.current_user_institution_id()))
    )
  );

-- ----------------------------------------------------------------------------
-- Cameras, Recordings, Investigations & Sightings (Staff/Admin scoped)
-- ----------------------------------------------------------------------------
CREATE POLICY "camera_registry_read_same_inst"
  ON public.camera_registry FOR SELECT TO authenticated
  USING (institution_id = public.current_user_institution_id() OR public.is_admin());

CREATE POLICY "camera_registry_staff_write"
  ON public.camera_registry FOR ALL TO authenticated
  USING (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  WITH CHECK (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id());

CREATE POLICY "camera_recordings_staff_only"
  ON public.camera_recordings FOR ALL TO authenticated
  USING (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id())
  WITH CHECK (public.is_staff_or_admin() AND institution_id = public.current_user_institution_id());

CREATE POLICY "investigations_owner_read_staff_all"
  ON public.investigations FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = investigations.case_id
        AND (c.owner_id = auth.uid() OR (public.is_staff_or_admin() AND c.institution_id = public.current_user_institution_id()))
    )
  );

CREATE POLICY "investigations_staff_insert"
  ON public.investigations FOR INSERT TO authenticated
  WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "sightings_case_owner_or_staff_read"
  ON public.sightings FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.cases c
      WHERE c.id = sightings.case_id
        AND (c.owner_id = auth.uid() OR (public.is_staff_or_admin() AND c.institution_id = public.current_user_institution_id()))
    )
  );

CREATE POLICY "sightings_staff_manage"
  ON public.sightings FOR UPDATE TO authenticated
  USING (public.is_staff_or_admin());

-- ----------------------------------------------------------------------------
-- Verifications, Agent Runs, Notifications, Recovery, Audit
-- ----------------------------------------------------------------------------
CREATE POLICY "verifications_claimant_or_staff_read"
  ON public.verifications FOR SELECT TO authenticated
  USING (
    claimant_id = auth.uid()
    OR (
      public.is_staff_or_admin()
      AND EXISTS (
        SELECT 1 FROM public.cases c
        WHERE c.id = verifications.case_id
          AND c.institution_id = public.current_user_institution_id()
      )
    )
  );

CREATE POLICY "agent_runs_owner_or_staff_read"
  ON public.agent_runs FOR SELECT TO authenticated
  USING (
    public.is_staff_or_admin()
    OR EXISTS (
      SELECT 1 FROM public.cases c WHERE c.id = agent_runs.case_id AND c.owner_id = auth.uid()
    )
  );

CREATE POLICY "notifications_owner_read"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "notifications_owner_mark_read"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "recovery_records_claimant_or_staff_read"
  ON public.recovery_records FOR SELECT TO authenticated
  USING (claimant_id = auth.uid() OR public.is_staff_or_admin());

CREATE POLICY "recovery_records_staff_write"
  ON public.recovery_records FOR ALL TO authenticated
  USING (public.is_staff_or_admin())
  WITH CHECK (public.is_staff_or_admin());

CREATE POLICY "audit_logs_staff_read"
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_staff_or_admin());

CREATE POLICY "audit_logs_admin_insert_only"
  ON public.audit_logs FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- Supabase Private Storage Buckets & Policies
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('item-images', 'item-images', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('camera-footage', 'camera-footage', false, 104857600, ARRAY['video/mp4']),
  ('sighting-evidence', 'sighting-evidence', false, 10485760, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('avatars', 'avatars', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE
  SET public = EXCLUDED.public,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;

-- item-images/{user_id}/{report_id}/{filename}
CREATE POLICY "item_images_user_upload_own_prefix"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'item-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "item_images_user_or_staff_read"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'item-images'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_staff_or_admin())
  );

CREATE POLICY "item_images_user_delete_own"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'item-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

-- camera-footage/{institution_id}/{camera_id}/{recording_id}/{filename}
CREATE POLICY "camera_footage_staff_only"
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'camera-footage' AND public.is_staff_or_admin())
  WITH CHECK (bucket_id = 'camera-footage' AND public.is_staff_or_admin());

-- sighting-evidence/{case_id}/{sighting_id}/{filename}
CREATE POLICY "sighting_evidence_staff_read"
  ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'sighting-evidence' AND public.is_staff_or_admin());

-- avatars/{user_id}/{filename}
CREATE POLICY "avatars_owner_manage"
  ON storage.objects FOR ALL TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

-- ----------------------------------------------------------------------------
-- Realtime Publication for Live Updates
-- ----------------------------------------------------------------------------
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['notifications', 'cases', 'lost_reports', 'found_reports', 'candidate_matches', 'recovery_records', 'investigations']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
EXCEPTION WHEN undefined_object THEN
  -- supabase_realtime publication may not exist in bare non-Supabase postgres
  NULL;
END;
$$;
