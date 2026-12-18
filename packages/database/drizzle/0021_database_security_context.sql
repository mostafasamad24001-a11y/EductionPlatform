-- Security context foundation (Phase 1 — database security context).
--
-- Scope is deliberately minimal. This migration contains ONLY:
--   * the app_security helper schema
--   * the helper SQL functions that resolve the canonical security context
--   * the schema/function grants
-- It contains NO tables, NO columns, NO Row-Level Security policies,
-- NO database roles and NO application permission or role-mapping changes.
-- The application remains at 45 public tables and every table keeps
-- isRLSEnabled = false.
--
-- Context resolution (fail closed and deterministic; the TypeScript contract
-- lives in packages/database/src/security/security-context.ts):
--   1. JWT plane — the first non-empty claims source, in order
--      'request.jwt.claims' then 'app_security.jwt_claims', is authoritative
--      for identity. Malformed JSON, a non-object payload, a missing "sub"
--      or a non-string "sub" resolve to a fully unauthenticated context and
--      never fall back to session variables. Under a JWT source the tenant
--      scope and the platform-admin flag resolve to NULL / false: a token
--      alone never grants tenant access.
--   2. Local plane (no JWT source) — the transaction-local app_security.*
--      GUCs written by setTransactionSecurityContext().
--   3. Otherwise NULL / false (unauthenticated, no tenant).
--
-- Every function is SECURITY INVOKER, pins search_path, reads only settings
-- and public application identity, and never writes to a table.

CREATE SCHEMA IF NOT EXISTS "app_security";
--> statement-breakpoint
-- Text -> uuid that never raises: NULL for NULL, empty or malformed input.
CREATE OR REPLACE FUNCTION "app_security"."safe_uuid"("p_value" text) RETURNS uuid
LANGUAGE plpgsql
IMMUTABLE
STRICT
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
begin
  return btrim("p_value")::uuid;
exception
  when others then
    return null;
end;
$$;
--> statement-breakpoint
-- Parse JWT claims defensively: NULL for absent, malformed or non-object input.
CREATE OR REPLACE FUNCTION "app_security"."parse_claims"("p_claims" text) RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
STRICT
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
declare
  parsed jsonb;
begin
  begin
    parsed := btrim("p_claims")::jsonb;
  exception
    when others then
      return null;
  end;
  if "parsed" is null or jsonb_typeof("parsed") <> 'object' then
    return null;
  end if;
  return "parsed";
end;
$$;
--> statement-breakpoint
-- Name of the JWT claims source in effect, or NULL when no source is set.
-- A source that is set but malformed still wins: it resolves to NULL claims
-- instead of falling through to the local plane.
CREATE OR REPLACE FUNCTION "app_security"."jwt_source"() RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when nullif(btrim(current_setting('request.jwt.claims', true)), '') is not null
      then 'request.jwt.claims'
    when nullif(btrim(current_setting('app_security.jwt_claims', true)), '') is not null
      then 'app_security.jwt_claims'
    else null
  end;
$$;
--> statement-breakpoint
-- Verified JWT claims as jsonb, or NULL when there is no source or the
-- source cannot be parsed as a JSON object.
CREATE OR REPLACE FUNCTION "app_security"."jwt_claims"() RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select "app_security"."parse_claims"(
    case "app_security"."jwt_source"()
      when 'request.jwt.claims' then current_setting('request.jwt.claims', true)
      when 'app_security.jwt_claims' then current_setting('app_security.jwt_claims', true)
      else null
    end
  );
$$;
--> statement-breakpoint
-- External authentication subject ("sub"). JWT plane first, otherwise the
-- transaction-local app_security.auth_subject GUC. A non-string or blank "sub"
-- and an absent source both resolve to NULL.
CREATE OR REPLACE FUNCTION "app_security"."auth_subject"() RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is null then
      nullif(btrim(current_setting('app_security.auth_subject', true)), '')
    when jsonb_typeof("app_security"."jwt_claims"() -> 'sub') = 'string' then
      nullif(btrim("app_security"."jwt_claims"() ->> 'sub'), '')
    else null
  end;
$$;
--> statement-breakpoint
-- Application-domain identity (public.application_users.id).
-- JWT plane: derived through application_users.auth_user_id = safe_uuid(sub);
-- local plane: explicit app_security.application_user_id GUC first, otherwise
-- the same lookup on the local auth subject. Unmapped or malformed input
-- resolves to NULL — never to another tenant's identity.
CREATE OR REPLACE FUNCTION "app_security"."application_user_id"() RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select coalesce(
    case
      when "app_security"."jwt_source"() is null then
        "app_security"."safe_uuid"(
          nullif(btrim(current_setting('app_security.application_user_id', true)), '')
        )
      else null
    end,
    (
      select "users"."id"
      from "public"."application_users" as "users"
      where "users"."auth_user_id" = "app_security"."safe_uuid"("app_security"."auth_subject"())
      limit 1
    )
  );
$$;
--> statement-breakpoint
-- Tenant scope of the acting membership. Only the local plane carries it:
-- a JWT alone never grants tenant access, so JWT mode resolves NULL.
CREATE OR REPLACE FUNCTION "app_security"."institution_id"() RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is not null then null
    else "app_security"."safe_uuid"(
      nullif(btrim(current_setting('app_security.institution_id', true)), '')
    )
  end;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "app_security"."membership_id"() RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is not null then null
    else "app_security"."safe_uuid"(
      nullif(btrim(current_setting('app_security.membership_id', true)), '')
    )
  end;
$$;
--> statement-breakpoint
-- Platform authorization plane flag. Deliberately separate from tenant scope
-- and false under a JWT source: platform administration never widens tenant
-- access.
CREATE OR REPLACE FUNCTION "app_security"."is_platform_admin"() RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is not null then false
    else coalesce(
      lower(btrim(current_setting('app_security.platform_admin', true))) = 'true',
      false
    )
  end;
$$;
--> statement-breakpoint
REVOKE ALL ON SCHEMA "app_security" FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA "app_security" TO PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA "app_security" TO PUBLIC;
