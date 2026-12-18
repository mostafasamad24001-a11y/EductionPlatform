# Runtime Least-Privilege Contract — Prompt 11

**Status: IMPLEMENTED AND VERIFIED WITHIN THE ISOLATED DISPOSABLE SCOPE.**
This contract applies only to the explicitly marked disposable PostgreSQL cluster
`p10-role-arch-p11final`. It does not approve a shared, staging, provider-managed,
or production database. All counts below are catalog reads from
`education_platform_dev` and `education_platform_test` on that cluster.

## 1. Runtime identity responsibilities

| Identity | Responsibility | Boundary |
|---|---|---|
| `education_platform_owner` | Owns application-owned schemas, tables, functions and constraints. Does not log in. | No application runtime login uses this identity. |
| `education_platform_migrator` | Executes the forward-only migration runner through `DATABASE_MIGRATION_URL`. | One SET-only, non-inheritable membership in `education_platform_owner`; no runtime membership. |
| `education_platform_runtime` | Normal API and background-worker login. | LOGIN/NOINHERIT; no direct table or function grants; one SET-only membership in the restricted role. |
| `education_platform_restricted` | Permission boundary assumed inside application transactions with `SET LOCAL ROLE`. | NOLOGIN/INHERIT; receives explicit table and function grants. |
| `education_platform_authenticated` / `education_platform_anon` | Request-scoped PostgREST-compatible identities used only inside the verified claim bridge. | Never used as a login by the application pool. |
| `education_platform_rls_probe_role` | Verification-only probe role in database tests. | No application use. |
| `p10_cluster_admin` | Cluster administration only on the disposable cluster. | Not an application or migration identity. |

The worker shares the runtime login. Prompt 11 introduced `DeliveryScope.worker`
and `runPostCommitNotificationEffects(..., true)` so due-work materialization and
delivery use `withRestrictedWorkerContext` rather than direct unrestricted table
access.

## 2. Required runtime role attributes

- `LOGIN`, `NOINHERIT`.
- `CONNECT` on the application database.
- `USAGE` on schema `public`.
- One direct membership in `education_platform_restricted` with
  `admin_option=false`, `inherit_option=false`, `set_option=true`.
- No direct object grants: catalog shows 0 tables with SELECT/DML and 0
  `app_security` functions with EXECUTE for the runtime login.

Catalog evidence:

- runtime: `rolsuper=f`, `rolcreatedb=f`, `rolcreaterole=f`,
  `rolreplication=f`, `rolbypassrls=f`, `rolinherit=f`, `rolcanlogin=t`.
- `pg_auth_members`: runtime → restricted is SET-only and NOINHERIT;
  migrator → owner is SET-only and NOINHERIT. No other relevant memberships.
- `has_database_privilege(runtime, CONNECT)=true`, `CREATE=false`,
  `TEMPORARY=true` (the latter is a PostgreSQL PUBLIC default, not an application
  grant); `has_schema_privilege(runtime, public, USAGE)=true`, `CREATE=false`;
  `has_schema_privilege(runtime, drizzle, USAGE)=false`.

## 3. Forbidden runtime attributes and privileges

The runtime identity must not possess:

- SUPERUSER, CREATEDB, CREATEROLE, REPLICATION or BYPASSRLS.
- Any application-object ownership.
- Direct table SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER grants.
- Direct function EXECUTE grants.
- Owner or migrator membership, inherited privileged membership, or ADMIN OPTION.
- CREATE on the database or schema `public`; USAGE on schema `drizzle`;
  migration-ledger access; grant delegation; automatic role provisioning;
  automatic administrative connection fallback.

No forbidden attribute or direct grant was found in the verified catalog. PUBLIC
database CONNECT/TEMPORARY and PUBLIC schema `public` USAGE remain PostgreSQL
defaults and are recorded as Prompt 12 dependencies, not as Prompt 11 failures.

## 4. Required object privileges

- Database: `CONNECT`.
- Schema `public`: `USAGE`; no CREATE.
- Application tables: no direct runtime grant. Through the restricted role,
  57 tables have SELECT and 56 have INSERT/UPDATE/DELETE; `application_users` is
  SELECT-only. All 62 base tables are owned by `education_platform_owner` and
  59 have RLS enabled with 225 policies.
- Functions: no direct runtime EXECUTE. Through the restricted role, all 68
  `app_security` functions are executable. The catalog also shows EXECUTE for
  `anon`, `authenticated` and `owner` on all 68; there is no PUBLIC EXECUTE.
  Function ownership is `education_platform_owner`. The single `public`
  function (`audit_logs_append_only_fn`) has EXECUTE only for the owner and is
  invoked by its trigger.
- Search path: all 68 `app_security` functions and the one `public` function are
  pinned to `search_path=pg_catalog, pg_temp` (69 total).
- Sequences/views: there are no explicit `public` sequences and no views or
  materialized views in schema `public`; no sequence grant is required.
- Migration ledger: reserved exclusively for migrator/owner paths.

## 5. Ownership and membership boundaries

- All 62 `public` tables, 68 `app_security` functions and the one `public`
  function are owned by `education_platform_owner`.
- The migrator obtains owner authority only through a SET-only membership.
- The runtime obtains object privileges only through a SET-only membership in
  the restricted role; it cannot SET ROLE to owner or migrator.
- No identity is automatically provisioned during application startup.
- Provider-managed roles, Supabase cloud configuration and historical migrations
  were not modified.

## 6. Connection identity requirements

- `DATABASE_URL` is the runtime connection; verified local execution used
  `education_platform_runtime` on the disposable cluster.
- `DATABASE_MIGRATION_URL` is the migration connection and is explicitly
  supplied to the migration runner; `DATABASE_MIGRATION_OBJECT_ROLE` is
  `education_platform_owner` for migration execution.
- `TEST_DATABASE_URL` and `DB_TEST_CONFIRMATION=development` are required by the
  fail-closed test guard and resolve to a different local database.
- Restricted runtime connection failures are surfaced without secrets; no
  administrative credential or migration URL fallback exists in the verified
  configuration.
- Credentials are process-environment values only and are never written to
  logs, reports or the repository.

## 7. Worker identity requirements

Workers use the runtime login and enter the restricted role inside bounded
transactions. The 0055 functions (`due_work_materialize_reminder`,
`due_work_notification`, `due_work_recipients`, `due_work_ensure_intent`,
`due_work_delivery_snapshot`, `due_work_reserve_initial_attempt`,
`due_work_record_initial_result`) accept only fixed operation arguments, verify
`app_security.due_work_assert_worker_role()`, are owned by the owner role, have
pinned search paths, revoke PUBLIC and runtime EXECUTE, and grant EXECUTE only
to the restricted role. No arbitrary SQL, table name or client identity can be
passed to them.

## 8. Failure behavior and security invariants

- Missing or unsafe configuration fails closed before any query.
- No request/session-wide identity or tenant override; context is transaction-local.
- No inherited administrator authority, silent SET ROLE to owner, or privileged
  connection fallback.
- No RLS bypass or policy weakening.
- No runtime access to `drizzle` or the migration ledger.
- No automatic role provisioning or provider-role modification.
- Every prohibited operation must be rejected for the privilege/security reason
  with an expected SQLSTATE or equivalent structured error and no persistent change.

## 9. Known limitations and Prompt 12 dependencies

- Production and provider-managed behavior is **NOT VERIFIED**; production
  verification remains 0/19 and NOT APPROVED.
- PUBLIC database CONNECT/TEMPORARY and schema `public` USAGE remain. They are
  PostgreSQL defaults recorded for Prompt 12; no PUBLIC application-table or
  function privilege was found in the verified catalog.
- 57 SECURITY DEFINER functions, their bodies, exact signatures, owners and
  execution boundaries require the full Prompt 12 review. Prompt 11 did not
  rewrite or weaken them.
- The historical migration fingerprint remains provenance-unresolved and the
  affected historical database remains blocked.
- Prompt 12 was later attempted under explicit override and remains separate;
  this contract is not evidence that Prompt 12 or Prompt 13 passed.
