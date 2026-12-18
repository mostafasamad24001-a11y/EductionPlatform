-- 0058_prompt22_tenant_composite_fk_integrity.sql
-- Prompt 22: F-06/F-10 relational integrity hardening (forward-only).
-- - Adds missing tenant composite unique indexes (institution_id,id) required as
--   composite FK targets (F-06 prerequisite) where absent AND the table has an
--   `id` column.
-- - Replaces single-column tenant-to-tenant FKs with composite tenant-safe FKs
--   for the four Prompt 21 F-10 findings.
-- No historical migrations modified. No data rewrite/delete.
-- NOTE: tenant tables without an `id` column are excluded from (institution_id,id)
-- index creation (assessment_attempt_answer_choices, attendance_risk_policies,
-- institution_configs, support_case_number_counters). Residual F-06 limit recorded.

-- F-06: missing composite unique indexes on tenant tables that have `id` (idempotent).
CREATE UNIQUE INDEX IF NOT EXISTS academic_year_rollovers_institution_id_id_unique
  ON public.academic_year_rollovers (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS announcements_institution_id_id_unique
  ON public.announcements (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS assignment_attachments_institution_id_id_unique
  ON public.assignment_attachments (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_alerts_institution_id_id_unique
  ON public.attendance_alerts (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS audit_logs_institution_id_id_unique
  ON public.audit_logs (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS content_attachments_institution_id_id_unique
  ON public.content_attachments (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS content_items_institution_id_id_unique
  ON public.content_items (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS holidays_institution_id_id_unique
  ON public.holidays (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS notification_recipients_institution_id_id_unique
  ON public.notification_recipients (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS notification_reminder_schedules_institution_id_id_unique
  ON public.notification_reminder_schedules (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS questions_institution_id_id_unique
  ON public.questions (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS support_case_attachments_institution_id_id_unique
  ON public.support_case_attachments (institution_id, id);
CREATE UNIQUE INDEX IF NOT EXISTS support_case_status_history_institution_id_id_unique
  ON public.support_case_status_history (institution_id, id);

-- F-10: announcements.author_id must belong to same institution.
ALTER TABLE public.announcements
  DROP CONSTRAINT IF EXISTS announcements_author_fk;
ALTER TABLE public.announcements
  ADD CONSTRAINT announcements_institution_author_fk
  FOREIGN KEY (institution_id, author_id)
  REFERENCES public.institution_memberships (institution_id, id)
  ON DELETE RESTRICT;

-- F-10: assignment_attachments.assignment_id must belong to same institution.
-- Preserve existing DB delete behavior (RESTRICT).
ALTER TABLE public.assignment_attachments
  DROP CONSTRAINT IF EXISTS assignment_attachments_assignment_id_fk;
ALTER TABLE public.assignment_attachments
  ADD CONSTRAINT assignment_attachments_institution_assignment_fk
  FOREIGN KEY (institution_id, assignment_id)
  REFERENCES public.assignments (institution_id, id)
  ON DELETE RESTRICT;

-- F-10: calendar_events/holidays creator membership must belong to same institution.
-- Preserve existing nullable + "delete membership => creator becomes NULL" behavior.
-- Composite FK cannot SET NULL only the creator column while institution_id stays NOT NULL,
-- so null creator refs before membership delete, then enforce tenant-safe composite FK.
CREATE OR REPLACE FUNCTION public.null_calendar_event_creator_on_membership_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.calendar_events
     SET created_by_membership_id = NULL
   WHERE institution_id = OLD.institution_id
     AND created_by_membership_id = OLD.id;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION public.null_holiday_creator_on_membership_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE public.holidays
     SET created_by_membership_id = NULL
   WHERE institution_id = OLD.institution_id
     AND created_by_membership_id = OLD.id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS calendar_events_null_creator_on_membership_delete ON public.institution_memberships;
CREATE TRIGGER calendar_events_null_creator_on_membership_delete
BEFORE DELETE ON public.institution_memberships
FOR EACH ROW
EXECUTE FUNCTION public.null_calendar_event_creator_on_membership_delete();

DROP TRIGGER IF EXISTS holidays_null_creator_on_membership_delete ON public.institution_memberships;
CREATE TRIGGER holidays_null_creator_on_membership_delete
BEFORE DELETE ON public.institution_memberships
FOR EACH ROW
EXECUTE FUNCTION public.null_holiday_creator_on_membership_delete();

ALTER TABLE public.calendar_events
  DROP CONSTRAINT IF EXISTS calendar_events_created_by_fk;
ALTER TABLE public.calendar_events
  ADD CONSTRAINT calendar_events_institution_created_by_fk
  FOREIGN KEY (institution_id, created_by_membership_id)
  REFERENCES public.institution_memberships (institution_id, id)
  ON DELETE RESTRICT;

ALTER TABLE public.holidays
  DROP CONSTRAINT IF EXISTS holidays_created_by_fk;
ALTER TABLE public.holidays
  ADD CONSTRAINT holidays_institution_created_by_fk
  FOREIGN KEY (institution_id, created_by_membership_id)
  REFERENCES public.institution_memberships (institution_id, id)
  ON DELETE RESTRICT;
