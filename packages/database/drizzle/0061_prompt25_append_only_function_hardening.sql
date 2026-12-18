-- 0061_prompt25_append_only_function_hardening.sql
-- Prompt 25 (scope-corrective, forward-only): harden Prompt 23 append-only
-- trigger functions to match project privilege hardening invariants.
-- No schema/data changes. No historical migration edits.

REVOKE ALL ON FUNCTION public.grade_entry_history_append_only_fn() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.support_case_status_history_append_only_fn() FROM PUBLIC;

ALTER FUNCTION public.grade_entry_history_append_only_fn() OWNER TO education_platform_owner;
ALTER FUNCTION public.support_case_status_history_append_only_fn() OWNER TO education_platform_owner;
-- audit_logs_append_only_fn was CREATE OR REPLACEd in 0059; ensure no PUBLIC execute.
REVOKE ALL ON FUNCTION public.audit_logs_append_only_fn() FROM PUBLIC;
ALTER FUNCTION public.audit_logs_append_only_fn() OWNER TO education_platform_owner;
