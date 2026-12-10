-- Allow fine-grained application recovery statuses alongside existing values
-- Note: application repository layer already normalizes writes to
-- ('NOT_STARTED', 'APPROVED', 'COMPLETED') for compatibility with 202612100001.

ALTER TABLE public.cases
  DROP CONSTRAINT IF EXISTS cases_recovery_status_check;

ALTER TABLE public.cases
  ADD CONSTRAINT cases_recovery_status_check
  CHECK (
    recovery_status IN (
      'NOT_STARTED',
      'AWAITING_VERIFICATION',
      'STAFF_REVIEW',
      'APPROVED',
      'SCHEDULED',
      'HANDED_OVER',
      'COMPLETED',
      'CLOSED'
    )
  );
