-- 0060_prompt24_lifecycle_cascade_safety.sql
-- Prompt 24: lifecycle/cascade safety hardening (forward-only).
-- - Replaces Prompt 22 trigger-based nulling for calendar_events/holidays creator
--   membership with declarative FK ON DELETE SET NULL (created_by_membership_id).
--   PostgreSQL supports column-specific SET NULL for composite FKs; this preserves
--   the same behavior (membership delete -> creator becomes NULL, row preserved)
--   with simpler declarative enforcement and no trigger/function maintenance.
-- - Preserves tenant composite FK shape (institution_id, created_by_membership_id).
-- - No historical migrations modified. No data rewrite/delete.

-- calendar_events
ALTER TABLE public.calendar_events
  DROP CONSTRAINT IF EXISTS calendar_events_institution_created_by_fk;
ALTER TABLE public.calendar_events
  ADD CONSTRAINT calendar_events_institution_created_by_fk
  FOREIGN KEY (institution_id, created_by_membership_id)
  REFERENCES public.institution_memberships (institution_id, id)
  ON DELETE SET NULL (created_by_membership_id);

DROP TRIGGER IF EXISTS calendar_events_null_creator_on_membership_delete ON public.institution_memberships;
DROP FUNCTION IF EXISTS public.null_calendar_event_creator_on_membership_delete();

-- holidays
ALTER TABLE public.holidays
  DROP CONSTRAINT IF EXISTS holidays_institution_created_by_fk;
ALTER TABLE public.holidays
  ADD CONSTRAINT holidays_institution_created_by_fk
  FOREIGN KEY (institution_id, created_by_membership_id)
  REFERENCES public.institution_memberships (institution_id, id)
  ON DELETE SET NULL (created_by_membership_id);

DROP TRIGGER IF EXISTS holidays_null_creator_on_membership_delete ON public.institution_memberships;
DROP FUNCTION IF EXISTS public.null_holiday_creator_on_membership_delete();
