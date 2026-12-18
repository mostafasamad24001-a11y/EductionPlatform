-- 0045_default_year_trigger_repair.sql
-- Phase 8 closure (Prompt 10): repair app_security.ensure_default_year_is_current
--
-- Root cause (0029_kindly_aurora): the trigger function is SECURITY DEFINER with
-- SET search_path = pg_catalog, pg_temp (hardened — intentionally preserved here;
-- packages/database/tests/* pin this exact definer/search_path posture), but its
-- body referenced the UNQUALIFIED enum 'current'::academic_year_lifecycle_status.
-- With public absent from the function search_path, any row where
-- institution_configs.default_academic_year_id changes failed with
-- 42704 "type academic_year_lifecycle_status does not exist" — which blocked the
-- demo-seed default-year repair path (and therefore local:verify) and any
-- default-academic-year update at runtime.
--
-- Fix = fully qualify the type (public.academic_year_lifecycle_status). No
-- proconfig change, no behaviour change when the year IS current. This function
-- body change is only safe as a new migration: 0029 is recorded in every existing
-- ledger and its body contains non-idempotent DDL (DROP TYPE / CREATE UNIQUE
-- INDEX), so editing 0029 in place would corrupt re-apply on dev/test.
CREATE OR REPLACE FUNCTION "app_security"."ensure_default_year_is_current"()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
    IF NEW."default_academic_year_id" IS NOT NULL AND NEW."default_academic_year_id" IS DISTINCT FROM OLD."default_academic_year_id" THEN
        IF NOT EXISTS (
            SELECT 1 FROM "public"."academic_years"
            WHERE "id" = NEW."default_academic_year_id"
              AND "institution_id" = NEW."institution_id"
              AND "lifecycle_status" = 'current'::public.academic_year_lifecycle_status
        ) THEN
            RAISE EXCEPTION 'default_academic_year_id must reference a year with lifecycle_status = current';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
