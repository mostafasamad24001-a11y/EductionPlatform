-- 0059_prompt23_grade_history_audit_immutability.sql
-- Prompt 23: Grade history & audit immutability hardening (forward-only).
-- - Adds append-only DB triggers for protected historical records.
-- - Preserves legitimate INSERT flows (grade creation/correction history rows, audit rows).
-- - No historical migrations modified. No data rewrite/delete.

-- Generic-style append-only guard for grade_entry_history.
CREATE OR REPLACE FUNCTION public.grade_entry_history_append_only_fn()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'grade_entry_history is append-only: UPDATE is not permitted';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'grade_entry_history is append-only: DELETE is not permitted';
  ELSIF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'grade_entry_history is append-only: TRUNCATE is not permitted';
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS grade_entry_history_append_only_trigger ON public.grade_entry_history;
CREATE TRIGGER grade_entry_history_append_only_trigger
  BEFORE UPDATE OR DELETE ON public.grade_entry_history
  FOR EACH ROW
  EXECUTE FUNCTION public.grade_entry_history_append_only_fn();

DROP TRIGGER IF EXISTS grade_entry_history_append_only_truncate_trigger ON public.grade_entry_history;
CREATE TRIGGER grade_entry_history_append_only_truncate_trigger
  BEFORE TRUNCATE ON public.grade_entry_history
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.grade_entry_history_append_only_fn();

-- Strengthen existing audit_logs append-only guard to also block TRUNCATE.
CREATE OR REPLACE FUNCTION public.audit_logs_append_only_fn()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: UPDATE is not permitted';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: DELETE is not permitted';
  ELSIF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: TRUNCATE is not permitted';
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS audit_logs_append_only_truncate_trigger ON public.audit_logs;
CREATE TRIGGER audit_logs_append_only_truncate_trigger
  BEFORE TRUNCATE ON public.audit_logs
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.audit_logs_append_only_fn();

-- support_case_status_history is historical evidence; protect as append-only.
CREATE OR REPLACE FUNCTION public.support_case_status_history_append_only_fn()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'pg_catalog', 'pg_temp'
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'support_case_status_history is append-only: UPDATE is not permitted';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'support_case_status_history is append-only: DELETE is not permitted';
  ELSIF TG_OP = 'TRUNCATE' THEN
    RAISE EXCEPTION 'support_case_status_history is append-only: TRUNCATE is not permitted';
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS support_case_status_history_append_only_trigger ON public.support_case_status_history;
CREATE TRIGGER support_case_status_history_append_only_trigger
  BEFORE UPDATE OR DELETE ON public.support_case_status_history
  FOR EACH ROW
  EXECUTE FUNCTION public.support_case_status_history_append_only_fn();

DROP TRIGGER IF EXISTS support_case_status_history_append_only_truncate_trigger ON public.support_case_status_history;
CREATE TRIGGER support_case_status_history_append_only_truncate_trigger
  BEFORE TRUNCATE ON public.support_case_status_history
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.support_case_status_history_append_only_fn();
