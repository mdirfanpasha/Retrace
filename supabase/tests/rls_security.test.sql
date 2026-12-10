-- ============================================================================
-- RETRACE pgTAP Row Level Security & Storage Policy Verification Suite
-- Run with: supabase test db
-- ============================================================================
BEGIN;
SELECT plan(10);

-- 1. Verify RLS is enabled on critical tables
SELECT ok(
  (SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'profiles'),
  'RLS is enabled on public.profiles'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'private_evidence'),
  'RLS is enabled on public.private_evidence'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'found_reports'),
  'RLS is enabled on public.found_reports'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relname = 'camera_recordings'),
  'RLS is enabled on public.camera_recordings'
);

-- 2. Verify private Storage buckets are NOT public
SELECT is(
  (SELECT COUNT(*)::int FROM storage.buckets WHERE id IN ('item-images', 'camera-footage', 'sighting-evidence') AND public = false),
  3,
  'All 3 sensitive Storage buckets are private'
);

-- 3. Create isolated test users via auth.users and test profile auto-creation
INSERT INTO auth.users (id, email, raw_user_meta_data)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'alice.rls@novacampus.edu', '{"full_name":"Alice RLS","role":"admin"}'::jsonb),
  ('22222222-2222-2222-2222-222222222222', 'bob.rls@novacampus.edu', '{"full_name":"Bob RLS"}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- Even if raw_user_meta_data passed role=admin, trigger MUST enforce role='user'
SELECT is(
  (SELECT role FROM public.profiles WHERE id = '11111111-1111-1111-1111-111111111111'),
  'user',
  'Signup trigger prevents role self-escalation from client user_metadata'
);

-- 4. Test authenticated user cannot self-update role to admin
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

SELECT throws_ok(
  $$UPDATE public.profiles SET role = 'admin' WHERE id = '11111111-1111-1111-1111-111111111111'$$,
  NULL,
  'Ordinary authenticated user cannot update own role to admin'
);

-- 5. Alice creates lost report + private evidence; Bob cannot read Alice private_evidence
RESET ROLE;
INSERT INTO public.lost_reports (id, report_code, user_id, institution_id, item_name, category, primary_color, description, last_seen_location, latitude, longitude, last_seen_at)
SELECT
  'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'LOST-RLS-001',
  '11111111-1111-1111-1111-111111111111',
  id,
  'Black Backpack',
  'Backpacks',
  'black',
  'Test lost backpack for RLS verification',
  'Library',
  37.4275,
  -122.1696,
  timezone('utc', now())
FROM public.institutions WHERE slug = 'nova-campus' LIMIT 1;

INSERT INTO public.private_evidence (report_id, owner_id, ownership_clues)
VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', '["Secret blue pin inside"]'::jsonb);

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);

SELECT is(
  (SELECT COUNT(*)::int FROM public.private_evidence WHERE owner_id = '11111111-1111-1111-1111-111111111111'),
  0,
  'User B cannot read User A private_evidence rows'
);

SELECT is(
  (SELECT COUNT(*)::int FROM public.lost_reports WHERE id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),
  0,
  'User B cannot read User A lost_reports rows'
);

-- 6. Ordinary user cannot insert into audit_logs
SELECT throws_ok(
  $$INSERT INTO public.audit_logs (audit_code, actor_id, actor_role, action, entity_type, entity_id, result) VALUES ('AUD-FORGE', '2222', 'user', 'FORGE', 'case', '1', 'SUCCESS')$$,
  NULL,
  'Ordinary user cannot forge audit_logs entries'
);

SELECT * FROM finish();
ROLLBACK;
