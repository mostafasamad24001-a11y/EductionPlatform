-- 0054 — PUBLIC grant and privileged execution hardening (Prompt 12).
--
-- Forward-only. Historical migrations, fingerprints and ledger rows are not
-- modified. This migration only touches application-owned objects in the
-- `app_security` schema and the application-owned audit trigger function.
--
-- Baseline (verified on a fresh PostgreSQL 18.4 disposable cluster):
--   * app_security schema: explicit PUBLIC USAGE
--   * 61 app_security functions: PUBLIC EXECUTE (15 explicit, 46 implicit)
--   * public.audit_logs_append_only_fn(): implicit PUBLIC EXECUTE
--   * 0 application tables/views/sequences with PUBLIC DML/SELECT/usage
--   * 0 pg_default_acl rows (PostgreSQL built-in defaults applied)
--   * 50 SECURITY DEFINER functions, all already pinned to
--     search_path=pg_catalog, pg_temp; the trigger function was not pinned.

DO $p12_ownership_guard$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM pg_namespace AS n
     WHERE n.nspname = 'app_security'
       AND pg_get_userbyid(n.nspowner) <> 'education_platform_owner'
       AND EXISTS (
         SELECT 1 FROM pg_roles WHERE rolname = 'education_platform_owner'
       )
       AND current_user IN ('education_platform_owner', 'education_platform_migrator')
  ) THEN
    RAISE EXCEPTION
      'Prompt 12 refuses to harden app_security with an unexpected owner';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_proc AS p
      JOIN pg_namespace AS n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = 'audit_logs_append_only_fn'
       AND pg_get_userbyid(p.proowner) <> 'education_platform_owner'
       AND EXISTS (
         SELECT 1 FROM pg_roles WHERE rolname = 'education_platform_owner'
       )
       AND current_user IN ('education_platform_owner', 'education_platform_migrator')
  ) THEN
    RAISE EXCEPTION
      'Prompt 12 refuses to harden the audit trigger with an unexpected owner';
  END IF;
END
$p12_ownership_guard$;
--> statement-breakpoint

-- Category A: remove unauthorized application privileges from PUBLIC.
REVOKE USAGE ON SCHEMA "app_security" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA "app_security" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."audit_logs_append_only_fn"() FROM PUBLIC;
--> statement-breakpoint

-- Category B: pin the audit trigger function's object resolution. Its body,
-- signature, owner and trigger binding are preserved exactly; only the
-- function-level SET search_path is added.
CREATE OR REPLACE FUNCTION "public"."audit_logs_append_only_fn"()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: UPDATE is not permitted';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_logs is append-only: DELETE is not permitted';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Restore only the explicit, already-approved request/restricted role access.
-- Roles are cluster-level objects and may be provisioned after migrations in
-- a fresh cluster; the loop is therefore intentionally conditional.
DO $p12_restore_grants$
DECLARE
  target_role text;
BEGIN
  FOR target_role IN
    SELECT rolname
      FROM pg_roles
     WHERE rolname IN (
       'education_platform_restricted',
       'education_platform_authenticated',
       'education_platform_anon'
     )
  LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA "app_security" TO %I', target_role);
    EXECUTE format(
      'GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA "app_security" TO %I',
      target_role
    );
  END LOOP;
END
$p12_restore_grants$;
--> statement-breakpoint

-- Category D (default privileges): make the built-in PUBLIC defaults explicit
-- and deny them for every future object created by the current identity.
ALTER DEFAULT PRIVILEGES REVOKE ALL ON TABLES FROM PUBLIC;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES REVOKE ALL ON SEQUENCES FROM PUBLIC;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES REVOKE ALL ON FUNCTIONS FROM PUBLIC;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES REVOKE ALL ON TYPES FROM PUBLIC;
--> statement-breakpoint

-- The designated migration login assumes the non-login owner role, so default
-- ACLs must be installed for that real object-creation identity as well as for
-- the login itself. PostgreSQL applies default ACLs per creating role, so the
-- migrator's policy cannot be inherited from the owner's policy.
DO $p12_owner_default_acl$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'education_platform_owner') THEN
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_owner"
      REVOKE ALL ON TABLES FROM PUBLIC;
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_owner"
      REVOKE ALL ON SEQUENCES FROM PUBLIC;
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_owner"
      REVOKE ALL ON FUNCTIONS FROM PUBLIC;
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_owner"
      REVOKE ALL ON TYPES FROM PUBLIC;
  END IF;
END
$p12_owner_default_acl$;

-- This transaction temporarily returns to the authenticated migration login so
-- its own defaults can be set, then restores the assumed owner role before the
-- runner writes the ledger row. RESET/SET ROLE are transactional and the whole
-- change remains one atomic migration statement sequence.
DO $p12_migrator_default_acl$
DECLARE
  previous_role text := current_user;
BEGIN
  EXECUTE 'RESET ROLE';
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'education_platform_migrator') THEN
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_migrator"
      REVOKE ALL ON TABLES FROM PUBLIC;
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_migrator"
      REVOKE ALL ON SEQUENCES FROM PUBLIC;
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_migrator"
      REVOKE ALL ON FUNCTIONS FROM PUBLIC;
    ALTER DEFAULT PRIVILEGES FOR ROLE "education_platform_migrator"
      REVOKE ALL ON TYPES FROM PUBLIC;
  END IF;
  EXECUTE format('SET ROLE %I', previous_role);
END
$p12_migrator_default_acl$;
