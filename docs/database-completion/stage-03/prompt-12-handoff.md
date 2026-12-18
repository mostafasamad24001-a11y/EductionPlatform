# Prompt 12 Handoff — PUBLIC Grants & Privileged Functions

**Status: COMPLETE WITHIN VERIFIED LOCAL SCOPE.** This document began as the
Prompt 11 handoff and now records the completed Prompt 12 pass. Prompt 11 is
`COMPLETE WITHIN VERIFIED LOCAL SCOPE`, Prompt 12 is complete on the marked
disposable PostgreSQL 18.4 cluster, and Prompt 13 is ready as a separately
authorized next prompt. The earlier override `NOT COMPLETE` result was stale and
is superseded by the passing gates recorded in `prompt-12-report.md`.

## 1. Confirmed runtime identity architecture

- `education_platform_owner` owns application objects and does not log in.
- `education_platform_migrator` uses `DATABASE_MIGRATION_URL` and has one SET-only,
  non-inheritable membership in the owner role.
- `education_platform_runtime` is LOGIN/NOINHERIT with no SUPERUSER, CREATEDB,
  CREATEROLE, REPLICATION or BYPASSRLS.
- Runtime has one SET-only, non-inheritable membership in
  `education_platform_restricted`; no owner or migrator membership, no ADMIN
  OPTION, no grant option.
- No automatic role provisioning and no administrative credential fallback exist
  in the verified local configuration.
- Worker operations use the runtime identity with a restricted SET context and
  fixed 0055 functions.

## 2. Confirmed direct runtime privileges

- Catalog: 0 `public` tables with SELECT/INSERT/UPDATE/DELETE for runtime.
- Catalog: 0 `app_security` functions with direct EXECUTE for runtime.
- Database CONNECT=true; TEMPORARY=true only as a PostgreSQL PUBLIC default.
- Schema `public` USAGE=true; CREATE=false.
- Schema `drizzle` USAGE=false; migration ledger inaccessible to runtime.

## 3. Confirmed effective inherited privileges

- Restricted role: SELECT on 57 `public` tables and INSERT/UPDATE/DELETE on 56;
  `application_users` is SELECT-only.
- Restricted role: EXECUTE on all 68 `app_security` functions.
- `anon` and `authenticated`: EXECUTE on all 68 `app_security` functions; SELECT
  on 57 tables and DML on 56 tables for `authenticated`; SELECT on 4 tables for
  `anon`. These are existing request-role grants and must be reviewed, not
  silently broadened.
- PUBLIC: 0 function EXECUTE on inspected `app_security`/`public` functions;
  0 application-table privileges; 4 default ACL rows with 0 PUBLIC entries.

## 4. Remaining PUBLIC grants

| Scope | Final effective privilege | Source | Treatment |
|---|---|---|---|
| Database | CONNECT and TEMPORARY for PUBLIC on both disposable databases | PostgreSQL default | Reviewed and retained as infrastructure; object authorization remains enforced. |
| Schema `public` | USAGE for PUBLIC | PostgreSQL default | Reviewed and retained for PG18 schema visibility; CREATE remains denied. |
| Tables/views | 0 PUBLIC privileges on application-owned tables; 0 views/materialized views in inspected schemas | Catalog `has_table_privilege()` / `aclexplode()` | Verified; no remediation required. |
| Sequences | 0 explicit `public` sequences; the drizzle sequence has no explicit grants | Catalog | Verified; no PUBLIC privilege added. |
| Functions | 0 PUBLIC EXECUTE on 68 `app_security` functions and the one `public` function | Catalog | Exact signatures and future objects verified; 0 PUBLIC EXECUTE final. |
| Default ACLs | Four rows: migrator/owner function EXECUTE and type USAGE defaults | `pg_default_acl` | No-PUBLIC default policy installed for both creation identities; 0 PUBLIC entries. |

## 5. Existing SECURITY DEFINER functions

- 68 `app_security` functions: 57 SECURITY DEFINER, 11 SECURITY INVOKER.
- One `public` function (`audit_logs_append_only_fn`), SECURITY INVOKER,
  EXECUTE only for `education_platform_owner`.
- All 69 functions are owned by `education_platform_owner`.
- All 69 are pinned to `search_path=pg_catalog, pg_temp`.
- Families: 21 `due_work_*`, 30 `platform_*`, 6 `request_*`, 12 other
  `app_security` helpers, plus the `public` audit trigger function.
- Guard evidence: `due_work_assert_worker_role()` requires
  `session_user=education_platform_runtime` and
  `current_setting('role')=education_platform_restricted`; 0055 revokes PUBLIC
  and runtime EXECUTE from seven worker functions and grants them to restricted.

## 6. Function execution boundaries and escalation paths evaluated

- Ownership-derived authority from `education_platform_owner` verified; 0 wrong-owner functions.
- SET-only membership behavior verified; no ADMIN OPTION or INHERIT change introduced.
- SECURITY DEFINER bodies and caller-controlled arguments reviewed for all 57 definer functions.
- Caller `search_path` and temporary-schema shadowing rejected in
  `privileged-function-boundaries.db.test.ts`.
- Existing `anon`/`authenticated` EXECUTE on all 68 functions classified as 14 required and 54 overbroad residual.
- PUBLIC defaults at database/schema level and future migrations creating objects verified via `0055` replay and controlled future-object tests.
- Worker SET-context misuse and calls outside `due_work_assert_worker_role()` rejected by fail-closed guards.
- Provider-managed roles, `auth` schema, JWT material and pooler credentials remained untouched and were not inspected.

## 7. Positive and negative verification performed

1. Marked disposable cluster with 55 migrations through `0055_due_work_materialization_access`; repeat migration and ledger guards passed.
2. Catalog comparison of exact function signatures, owners, security modes, grants and search paths completed against the reviewed inventory.
3. Positive restricted-runtime, request-role and worker tests passed for approved function and table categories.
4. Negative PUBLIC and unprivileged-login probes used existing objects, valid SQL, positive controls, expected SQLSTATE (`42501`), and persistent-state assertions.
5. Trigger and append-only audit verification passed after the hardening migration; final trigger state `O`.
6. Confirmed catalog facts, source-derived expectations, unverified provider behavior and unresolved risks were explicitly separated.

## 8. Unresolved Prompt 11 dependencies and blockers

- Prompt 11's full regression/negative/migration gate results are recorded as
  passing in `prompt-11-report.md`; Prompt 12 must still verify its own scope and
  must not treat this handoff alone as Prompt 12 proof.
- The historical migration fingerprint remains provenance-unresolved; the
  affected historical database remains blocked.
- Production verification is 0/19 and NOT APPROVED; no production credentials or
  URLs were requested.
- Prompt 12's earlier execution under explicit override ended `NOT COMPLETE`; that
  result was stale and superseded by the current `COMPLETE WITHIN VERIFIED LOCAL
  SCOPE` gates in `prompt-12-report.md`. It is not evidence against Prompt 11 or
  Prompt 12 completion.

## 9. Readiness decision

**YES — Prompt 12 is complete within the verified local scope.** Prompt 13 is
ready as the next separately authorized prompt. This handoff records the exact
Prompt 12 scope and outcome; it does not declare Stage 03 complete or start
Stage 04. Production verification remains `0/19 — NOT APPROVED`.
