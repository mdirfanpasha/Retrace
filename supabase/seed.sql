-- ============================================================================
-- RETRACE Synthetic Demonstration Seed (Nova Campus - DEMO DATA)
-- Idempotent seed script for Supabase PostgreSQL.
-- ============================================================================

INSERT INTO public.institutions (slug, name, description, location, settings)
VALUES (
  'nova-campus',
  'Nova Campus (DEMO DATA)',
  'Synthetic university demonstration campus for RETRACE multimodal lost & found intelligence.',
  '{"centerLat": 37.4281, "centerLng": -122.1684, "radiusMeters": 900}'::jsonb,
  '{"retentionDays": 30, "maxVerificationAttempts": 3, "requireStaffHandoverApproval": true}'::jsonb
)
ON CONFLICT (slug) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description;

WITH inst AS (
  SELECT id FROM public.institutions WHERE slug = 'nova-campus' LIMIT 1
)
INSERT INTO public.camera_registry (
  camera_code, institution_id, camera_name, location_label, latitude, longitude, coverage_description, authorized, retention_policy
)
SELECT v.camera_code, inst.id, v.camera_name, v.location_label, v.latitude, v.longitude, v.coverage_description, v.authorized, v.retention_policy
FROM inst,
(VALUES
  ('CAM-NOVA-A', 'Camera A — Main Library Entrance (DEMO)', 'North Library Plaza', 37.4275, -122.1697, 'Approximate 45m pedestrian plaza coverage outside library doors (DEMO DATA)', true, '30 days'),
  ('CAM-NOVA-B', 'Camera B — Academic Corridor (DEMO)', 'Science Hall Walkway', 37.4280, -122.1689, 'Approximate 40m covered corridor between Library & Cafeteria (DEMO DATA)', true, '30 days'),
  ('CAM-NOVA-C', 'Camera C — Central Cafeteria (DEMO)', 'Cafeteria Courtyard', 37.4285, -122.1682, 'Approximate 50m courtyard entrance zone (DEMO DATA)', true, '30 days'),
  ('CAM-NOVA-D', 'Camera D — East Gate Transit (DEMO)', 'East Transit Plaza', 37.4291, -122.1674, 'Approximate 55m bus stop & bike rack perimeter (DEMO DATA)', true, '30 days'),
  ('CAM-NOVA-E', 'Camera E — Security Lost & Found Desk (DEMO)', 'Main Security Lobby', 37.4270, -122.1676, 'Approximate indoor reception queue coverage (DEMO DATA)', true, '30 days')
) AS v(camera_code, camera_name, location_label, latitude, longitude, coverage_description, authorized, retention_policy)
ON CONFLICT (camera_code) DO NOTHING;
