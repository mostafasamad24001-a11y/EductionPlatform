-- Migration 0025: PostgREST / Supabase claim compatibility (Phase 1, Prompt 5)
--
-- Scope (claim compatibility only - functions and grants, nothing else):
--   * app_security.request_role()        - the request role claimed by the
--     JWT (`role` claim: 'authenticated' | 'anon'). Raw trimmed text or NULL;
--     unknown values are preserved verbatim and fail closed at every
--     consumer. NULL when no JWT source exists or the claim is absent.
--   * app_security.session_request_role()- the request role the session is
--     currently running as, derived from the SET LOCAL ROLE name suffix
--     (`..._authenticated` / `..._anon`). NULL for backend sessions
--     (role = 'none', postgres, education_platform_restricted, ...) and for
--     any other session role. Read through current_setting('role'), so the
--     value survives the SECURITY DEFINER boundary used by policy helpers.
--   * app_security.jwt_claims()          - refined with a 16384-byte cap: an
--     oversized source is malformed and resolves to NULL claims (the source
--     still wins - no fall-through to the local plane).
--   * app_security.auth_subject()        - the JWT plane yields `sub` only
--     when request_role() is exactly 'authenticated' and the session request
--     role agrees (NULL backend sessions are trusted gateway writers).
--   * app_security.institution_id() / app_security.membership_id() - the JWT
--     plane yields the transaction-local tenant scope only when it was marked
--     'validated' by the trusted claim bridge (app_security.tenant_source),
--     for an 'authenticated' request with agreeing session role. Unmarked
--     local leftovers under a JWT source still resolve NULL (Prompt 1/4
--     contract preserved).
--   * Re-grant EXECUTE on every function in the schema (idempotent).
--
-- This migration contains NO tables, NO columns, NO permissions, NO role
-- mappings, NO database roles, NO policies, NO RLS changes and NO storage
-- objects. Tables stay 45, permissions 29, mappings 55, RLS tables 42 and
-- policies 157; the namespaced request roles are provisioned by repository
-- tooling (pnpm local:db:prepare-rls-role), never by a migration.
--
-- TRUST BOUNDARY (permanent): the database never verifies JWT signatures.
-- Signature / issuer / audience / expiry verification belongs to the trusted
-- gateway or backend (Supabase Auth, PostgREST, or the local API verifier);
-- `request.jwt.claims` is a trusted-claims channel written only after that
-- verification - it is not authentication by itself. The helpers below
-- interpret claims an already-verified writer has placed there. There is no
-- auth.uid() / auth.users usage here: subject mapping goes through
-- application_users.auth_user_id (migration 0021).
--
-- Request role semantics (fail closed): the `role` claim is database request
-- semantics only ('authenticated' or 'anon') - never application RBAC
-- (student/teacher/admin stays an application-layer decision, and
-- user_metadata / app_role / institution_id claims are never authority).
-- Missing, malformed or unknown roles ('service_role', 'admin', '') resolve
-- to NULL and therefore to no identity and no tenant scope. Session/claims
-- agreement is enforced: a session running as `..._anon` cannot resolve an
-- 'authenticated' identity (and vice versa), including inside SECURITY
-- DEFINER policy helpers - the trusted bridge pairs claims with the DB role
-- by construction, so a mismatch can never occur through it.
--
-- Precedence (unchanged): verified JWT claims (request.jwt.claims first, then
-- app_security.jwt_claims) remain authoritative over local app_security.*
-- session variables; the local plane applies only when no JWT source exists.
-- Transaction-local only: settings are written with set_config(..., true).
--
-- Every function is SECURITY INVOKER, STABLE, pins search_path and reads only
-- settings plus catalog/identity tables.
--> statement-breakpoint
-- Request role as claimed by the JWT `role` claim, or NULL when there is no
-- JWT source, the claim is missing/non-string, or the claims are unusable.
-- Raw text on purpose: consumers compare against the exact allowed values and
-- fail closed on anything else.
CREATE OR REPLACE FUNCTION "app_security"."request_role"() RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is null then null
    when jsonb_typeof("app_security"."jwt_claims"() -> 'role') = 'string'
      then nullif(btrim("app_security"."jwt_claims"() ->> 'role'), '')
    else null
  end;
$$;
--> statement-breakpoint
-- Request role the current session is running as, derived from the SET LOCAL
-- ROLE name suffix used by the namespaced simulation roles
-- (education_platform_authenticated / education_platform_anon). NULL for a
-- backend session (default role 'none', postgres, education_platform_restricted
-- or any other non-request role): those sessions are trusted gateway writers.
-- current_setting('role') tracks SET LOCAL ROLE and keeps its value inside
-- SECURITY DEFINER functions, so policy helpers see the querying request role.
CREATE OR REPLACE FUNCTION "app_security"."session_request_role"() RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when right(coalesce(current_setting('role', true), ''), 14) = '_authenticated'
      then 'authenticated'
    when right(coalesce(current_setting('role', true), ''), 5) = '_anon'
      then 'anon'
    else null
  end;
$$;
--> statement-breakpoint
-- Verified JWT claims as jsonb, or NULL when there is no source, the source
-- cannot be parsed as a JSON object, or the source exceeds 16384 bytes (an
-- oversized payload is malformed by policy and fails closed to NULL claims;
-- the source still wins - there is no fall-through to the local plane).
CREATE OR REPLACE FUNCTION "app_security"."jwt_claims"() RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when octet_length("src") <= 16384 then "app_security"."parse_claims"("src")
    else null
  end
  from (
    select case "app_security"."jwt_source"()
      when 'request.jwt.claims' then current_setting('request.jwt.claims', true)
      when 'app_security.jwt_claims' then current_setting('app_security.jwt_claims', true)
      else null
    end as "src"
  ) as "sources";
$$;
--> statement-breakpoint
-- External authentication subject ("sub"). Local plane first (transaction-
-- local app_security.auth_subject GUC, unchanged). JWT plane: requires the
-- request role to be exactly 'authenticated' and the session request role to
-- agree (NULL = trusted backend gateway session, otherwise the suffix must
-- match), then yields a non-blank string `sub`. Every other shape - anon,
-- unknown or missing role, session/claims mismatch, non-string or blank sub,
-- unusable claims - resolves to NULL: no identity, no tenant, no platform
-- admin (0021/0024 helpers all build on this).
CREATE OR REPLACE FUNCTION "app_security"."auth_subject"() RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is null then
      nullif(btrim(current_setting('app_security.auth_subject', true)), '')
    when "app_security"."request_role"() is distinct from 'authenticated' then null
    when "app_security"."session_request_role"() is not null
      and "app_security"."session_request_role"() is distinct from "app_security"."request_role"() then null
    when jsonb_typeof("app_security"."jwt_claims"() -> 'sub') = 'string' then
      nullif(btrim("app_security"."jwt_claims"() ->> 'sub'), '')
    else null
  end;
$$;
--> statement-breakpoint
-- Tenant scope of the acting membership. Local plane: the transaction-local
-- GUC, as before. JWT plane: only when the request role is 'authenticated',
-- the session request role agrees, and the tenant scope was written by the
-- trusted claim bridge with the explicit marker
-- app_security.tenant_source = 'validated'. A JWT alone (or a spoofed local
-- leftover under a JWT source) never grants tenant access.
CREATE OR REPLACE FUNCTION "app_security"."institution_id"() RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is null then
      "app_security"."safe_uuid"(
        nullif(btrim(current_setting('app_security.institution_id', true)), '')
      )
    when "app_security"."request_role"() is distinct from 'authenticated' then null
    when "app_security"."session_request_role"() is not null
      and "app_security"."session_request_role"() is distinct from "app_security"."request_role"() then null
    when nullif(btrim(current_setting('app_security.tenant_source', true)), '') is distinct from 'validated' then null
    else "app_security"."safe_uuid"(
      nullif(btrim(current_setting('app_security.institution_id', true)), '')
    )
  end;
$$;
--> statement-breakpoint
-- Membership scope counterpart of institution_id(): same three gates under a
-- JWT source (authenticated request role, agreeing session role, explicit
-- 'validated' marker from the trusted claim bridge).
CREATE OR REPLACE FUNCTION "app_security"."membership_id"() RETURNS uuid
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
  select case
    when "app_security"."jwt_source"() is null then
      "app_security"."safe_uuid"(
        nullif(btrim(current_setting('app_security.membership_id', true)), '')
      )
    when "app_security"."request_role"() is distinct from 'authenticated' then null
    when "app_security"."session_request_role"() is not null
      and "app_security"."session_request_role"() is distinct from "app_security"."request_role"() then null
    when nullif(btrim(current_setting('app_security.tenant_source', true)), '') is distinct from 'validated' then null
    else "app_security"."safe_uuid"(
      nullif(btrim(current_setting('app_security.membership_id', true)), '')
    )
  end;
$$;
--> statement-breakpoint
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA "app_security" TO PUBLIC;
