# Runtime Connection Identity Runbook — Prompt 11

**Status: LOCAL DISPOSABLE VERIFICATION ONLY.** This is not a production
cutover procedure and contains no credentials.

## 1. Environment conventions

| Variable | Purpose | Verified local value shape |
|---|---|---|
| `DATABASE_URL` | Normal API/worker runtime connection. | `education_platform_runtime` on the isolated cluster. |
| `DATABASE_MIGRATION_URL` | Explicit migrator connection. | `education_platform_migrator` on the same isolated cluster, different database/identity from runtime. |
| `DATABASE_MIGRATION_OBJECT_ROLE` | Owner role used by the migration runner on a reserved session. | `education_platform_owner`. |
| `TEST_DATABASE_URL` | Guarded disposable integration-test target. | Isolated test database; distinct from `DATABASE_URL` and `DATABASE_MIGRATION_URL`. |
| `DB_TEST_CONFIRMATION` | Fail-closed test acknowledgement. | Exactly `development`. |
| `AUTH_MODE` | API test/provider mode. | `supabase`, with local JWKS fixture in tests. |
| `VITE_*` build values | Public production-build contract only. | Non-secret placeholders were used solely to exercise the build gate; no real provider values were requested or stored. |

The root `.env` was not read or dumped. The forbidden historical local URL
`127.0.0.1:55432` was not used.

## 2. Prerequisites

1. An explicitly marked disposable PostgreSQL cluster with a marker file. The
   cluster used here was `p10-role-arch-p11final`, PostgreSQL 18.4, loopback port
   64642, admin login `p10_cluster_admin`.
2. Fresh `education_platform_dev` and `education_platform_test` databases owned
   by `education_platform_owner`.
3. Synthetic `auth.users` fixture only; no production or historical data.
4. Guarded Prompt 10 role provisioning: owner, migrator, runtime, restricted,
   request roles and probe role with SET-only memberships.
5. Full forward-only migration chain through
   `0055_due_work_materialization_access` (55 entries).
6. System seed and restricted-role grant reconciliation in both databases.

## 3. Restricted application startup

```powershell
$env:NODE_ENV='test'
$env:DATABASE_URL='postgresql://education_platform_runtime@127.0.0.1:<port>/education_platform_dev'
$env:AUTH_MODE='supabase'
pnpm --filter @education-template/api run build
node apps/api/dist/server.js
```

Startup must not provision roles or fall back to `DATABASE_MIGRATION_URL`. The
API resolves `getDb()` from `DATABASE_URL` outside tests; under Vitest it uses the
guarded `TEST_DATABASE_URL` while leaving `DATABASE_URL` available to the guard.

## 4. Migration connection separation

```powershell
$env:DATABASE_MIGRATION_URL='postgresql://education_platform_migrator@127.0.0.1:<port>/education_platform_dev'
$env:DATABASE_MIGRATION_OBJECT_ROLE='education_platform_owner'
pnpm db:migrate
```

The migrator has only a SET-only owner membership. Runtime credentials cannot
apply migrations or write `drizzle.__drizzle_migrations`. Repeated migration
execution reported `0 applied, 55 skipped (already applied)`.

## 5. Worker connection handling

Workers use the same runtime login, not a separate privileged identity. For
due-work processing, the worker sets `DeliveryScope.worker` and calls
`runPostCommitNotificationEffects(..., true)`. Materialization, recipient reads,
intent creation, delivery snapshots, attempt reservation, and initial result
recording go through the restricted SET context and fixed 0055 functions. No
worker role has owner or migrator membership.

## 6. Identity verification

On the disposable database only, verify from the application connection:

- `current_database()`
- `session_user`
- `current_user`
- `inet_server_port()`
- `pg_has_role(current_user, 'education_platform_migrator', 'MEMBER')`
- `has_schema_privilege(current_user, 'drizzle', 'USAGE')`

Expected runtime evidence: `session_user = education_platform_runtime`,
`current_user = education_platform_runtime` before a SET context,
`current_user = education_platform_restricted` inside bounded transactions,
migrator membership false, drizzle USAGE false, zero direct runtime table
privileges and zero direct runtime `app_security` EXECUTE grants. Health/readiness
HTTP 200 alone is not identity proof.

## 7. Failure and recovery

1. Stop the process; do not retry with an administrative URL.
2. Confirm the failing URL resolves only to the marked disposable cluster.
3. Check role attributes and SET-only memberships from `pg_roles` /
   `pg_auth_members`.
4. Re-run guarded provisioning and the migration chain on a fresh disposable
   database if the grant baseline is uncertain.
5. Re-run focused least-privilege tests before restarting the application.
6. Never change provider roles, shared local databases, or production to clear
   a local verification failure.

## 8. Credential handling

Use ephemeral process environment values only. Do not write credentials into
reports, logs, shell history committed to the repository, `.env` files, or test
fixtures. Connection errors must be sanitized; no connection string appears in
the evidence in this document.

## 9. Compatibility limitations

- Production, staging, provider-managed, shared and historically affected
  databases were not contacted.
- Production connection/configuration was not activated or verified.
- The historical migration fingerprint remains unresolved; the affected
  historical database remains blocked.
- Prompt 12 and Prompt 13 verification remain separate.
