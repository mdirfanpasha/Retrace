-- ============================================================================
-- RETRACE Migration 0003: Campus Locations & GPS Location Metadata
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Campus Locations (Smart Landmark Identification)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.campus_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES public.institutions(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude >= -90 AND latitude <= 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude >= -180 AND longitude <= 180),
  radius_meters DOUBLE PRECISION NOT NULL DEFAULT 90 CHECK (radius_meters > 0),
  category TEXT NOT NULL DEFAULT 'campus_landmark',
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  UNIQUE (institution_id, name)
);

CREATE INDEX IF NOT EXISTS idx_campus_locations_institution
  ON public.campus_locations(institution_id);

ALTER TABLE public.campus_locations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "campus_locations_select_authenticated" ON public.campus_locations;
CREATE POLICY "campus_locations_select_authenticated"
  ON public.campus_locations FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "campus_locations_admin_write" ON public.campus_locations;
CREATE POLICY "campus_locations_admin_write"
  ON public.campus_locations FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Seed synthetic Nova Campus landmarks
INSERT INTO public.campus_locations (institution_id, name, description, latitude, longitude, radius_meters, category)
SELECT
  i.id,
  v.name,
  v.description,
  v.latitude,
  v.longitude,
  v.radius_meters,
  v.category
FROM public.institutions i
CROSS JOIN (
  VALUES
    ('Main Library Entrance', 'Main revolving doors & outdoor book drop plaza (DEMO)', 37.4275, -122.1697, 90.0, 'library'),
    ('Academic Hall Room 204', 'Central lecture wing & second-floor study atrium (DEMO)', 37.4281, -122.1688, 85.0, 'academic'),
    ('Campus Cafeteria', 'Dining commons patio & main food court entrance (DEMO)', 37.4286, -122.1681, 85.0, 'dining'),
    ('East Transit Gate', 'Bus loop shelter & east campus turnstile gate (DEMO)', 37.4292, -122.1672, 90.0, 'transit'),
    ('Student Union Plaza', 'Central quad amphitheatre & bike rack perimeter (DEMO)', 37.4270, -122.1685, 90.0, 'plaza')
) AS v(name, description, latitude, longitude, radius_meters, category)
WHERE i.slug = 'nova-campus'
ON CONFLICT (institution_id, name) DO UPDATE SET
  description = EXCLUDED.description,
  latitude = EXCLUDED.latitude,
  longitude = EXCLUDED.longitude,
  radius_meters = EXCLUDED.radius_meters,
  category = EXCLUDED.category;

-- ----------------------------------------------------------------------------
-- 2. Location Metadata Columns on lost_reports & found_reports
-- ----------------------------------------------------------------------------
ALTER TABLE public.lost_reports
  ADD COLUMN IF NOT EXISTS location_label TEXT,
  ADD COLUMN IF NOT EXISTS accuracy_meters DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_source TEXT NOT NULL DEFAULT 'campus_landmark'
    CHECK (location_source IN ('gps', 'map_pin', 'campus_landmark')),
  ADD COLUMN IF NOT EXISTS is_approximate BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS confirmed_by_user BOOLEAN NOT NULL DEFAULT true;

UPDATE public.lost_reports
SET location_label = last_seen_location
WHERE location_label IS NULL;

ALTER TABLE public.found_reports
  ADD COLUMN IF NOT EXISTS location_label TEXT,
  ADD COLUMN IF NOT EXISTS accuracy_meters DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS location_source TEXT NOT NULL DEFAULT 'campus_landmark'
    CHECK (location_source IN ('gps', 'map_pin', 'campus_landmark')),
  ADD COLUMN IF NOT EXISTS is_approximate BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS confirmed_by_user BOOLEAN NOT NULL DEFAULT true;

UPDATE public.found_reports
SET location_label = found_location
WHERE location_label IS NULL;
