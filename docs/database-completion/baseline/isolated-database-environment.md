# Isolated Database Environment

| Item | Value |
|---|---|
| Prepared | 2026-11-25 |
| Source | Prompt 02/40 — Isolated Database Environment |
**Scope:** Local PostgreSQL environment preparation only. This is not production
approval, a migration audit, an RLS verification, or a full test baseline.

## Current PostgreSQL service

| Item | Verified current state |
|---|---|
| Client and server | PostgreSQL 16.9 |
| Host and port | `127.0.0.1:55432` |
| Listener | PostgreSQL process bound to `127.0.0.1`; not publicly bound |
| Availability | `pg_isready` accepted connections on 55432; no response on 5432 |
| Maintenance database | `postgres` |
| Preparation role | `runner`; superuser, CREATEDB, CREATEROLE, BYPASSRLS, LOGIN |
| Development database | `education_platform_dev` exists in the local catalog; not connected to or changed |
| Historical test database | `campus_phase05_test_20261123` exists; provenance was not established and it was not reused |

The service already existed and was reused. No service was installed, restarted,
or replaced. The only database-identity checks used local loopback and catalog
metadata. No learner, institution, or other business records were read.

`runner` was used only for authorized disposable test-database preparation.
Its elevated attributes mean it is not evidence of runtime least privilege or
effective RLS enforcement.

## Environment matrix

| Environment | Database or allocation | Created now | Verified now | Remaining work |
|---|---|---:|---|---|
| Development | `education_platform_dev` | No | Catalog presence only; no connection or data query | Preserve its data and unknown migration history |
| Integration test | `campus_db_test_p02_20261125` | Yes | Loopback identity, target tables, 47 migration-journal rows, and system-seed counts | Prompt 03 may use it with explicit process overrides |
| Prompt 04 fresh integration test | `campus_db_stage01_final_20261126` | Yes | New empty local target; canonical preparation applied 47 migrations and system seed; complete root test suite passed | Retain as evidence target; do not drop/reset without separate authorization |
| Fresh migration | New `campus_db_fresh_<identifier>` on demand | No | Safe allocation path identified; no Prompt 07 verification performed | Prompt 07 owns full fresh-install verification |
| Upgrade rehearsal | New `campus_db_upgrade_<identifier>` for a source-backed starting state | No | Safe allocation plan only | Prompt 05/06 must establish trustworthy history before Prompt 08 |
| Restricted security | Dedicated security-purpose database on the verified local service | No | Existing shared-role attributes were inspected for environment safety only | Stage 03/04 owns role design and actual restricted-role verification |
| Concurrency/performance | New `campus_db_perf_<identifier>` or equivalent synthetic target | No | Serial test configuration inspected; no workload run | Stages 06/07 own concurrent and performance tests |
| Restore rehearsal | New `campus_db_restore_<identifier>` | No | Separate-target plan only | Prompt 35 owns restore verification |
| Production | No target | No | Not contacted | Separate future authorization and evidence are required |

Use a fresh, purpose-named database for each verification that needs a different
migration state or fixture set. Do not reuse an existing database because its
name contains “test.” Do not drop, truncate, reset, or restore over
`education_platform_dev` or any unverified database. The Prompt 02 target was
retained for Prompt 03 and was not reset for Prompt 04 because it already had
synthetic demo fixtures. Prompt 04 used the separate new target above; retain
both unless a separately authorized cleanup verifies contents and ownership.

For a future fresh migration target, allocate a new name through
`local:db:prepare --database=TEST_DATABASE_URL`, then run the migration command
against that target only when the relevant prompt authorizes it. For an upgrade
target, first establish a trustworthy starting state from audited migration
history; do not clone or modify the development database, fabricate history, or
use the unknown migration fingerprint as a baseline. Restore tests must always
restore into a separately named target, never the source.

## Integration target prepared

The canonical `test:prepare` chain created
`campus_db_test_p02_20261125` on the verified local server. It created the local
`auth` schema and `auth.users` compatibility table, applied the repository's
47 existing migrations to this new target, and ran only the idempotent system
seed. The system seed reported 3 roles, 31 permissions, and 58
role-permission mappings. No demo tenant or learner data was seeded.

A read-only query against the new database confirmed:

- `current_database()` is `campus_db_test_p02_20261125`;
- the server address and port are `127.0.0.1:55432`;
- PostgreSQL is 16.9;
- the session was read-only during the identity check;
- `public.roles`, `public.permissions`, `auth.users`, and the Drizzle journal
  exist;
- the migration journal contains 47 rows; and
- the system-seed counts remain 3 / 31 / 58.

This was environment preparation, not a correctness audit of the migrations,
schema, role grants, or test results. The integration target is distinct from
the development target. The preparation script derives its database-creation
connection to the local `postgres` maintenance database from
`TEST_DATABASE_URL`; it does not connect to `DATABASE_URL` to create or migrate
the development database.

## Prompt 04 fresh final-test target

To avoid reusing Prompt 03's retained database, which already contained
synthetic demo fixtures, Prompt 04 provisioned a distinct local target named
`campus_db_stage01_final_20261126` through the canonical
`test:prepare` → `local:db:prepare --database=TEST_DATABASE_URL` path. The
environment guard passed 3/3 checks. This empty target received all 47 existing
migrations and system seed counts of 3 roles, 31 permissions and 58 mappings;
it received no demo-tenant seed. The complete root test workflow then passed
408 files and 6,147 tests. The database was not reset or dropped.

## Configuration, guards, and effective targets

Database CLI environment loading uses the workspace-root `.env` as a
fill-in-only source: an already exported process variable wins. The API and
database test helpers also preserve process-level values. This behavior was
verified by source inspection, the focused root-environment test, and a
successful `local:env:check` with explicit local process overrides. The `.env`
contents were not inspected or printed, and the file was not modified.

Use explicit process-level values for every preparation or test command. The
following is a template, not a credential:

```sh
DATABASE_URL='postgresql://<local-role>@127.0.0.1:<local-port>/education_platform_dev' \
DATABASE_MIGRATION_URL='postgresql://<local-role>@127.0.0.1:<local-port>/education_platform_dev' \
TEST_DATABASE_URL='postgresql://<local-role>@127.0.0.1:<local-port>/campus_db_test_<identifier>' \
DB_TEST_CONFIRMATION=development \
pnpm run test:prepare
```

The target must remain loopback-local and distinct from both development and
migration URLs. Never place a password or a live connection string in project
documentation. Do not run the default `local:db:prepare` target: without
`--database=TEST_DATABASE_URL`, that script selects `DATABASE_URL`.

| Operation | Effective target and safety boundary |
|---|---|
| `local:env:check` | Validates the process-selected `DATABASE_URL` and `TEST_DATABASE_URL`; does not connect |
| Root `test:prepare` | Calls `local:test:prepare`; fails closed on an invalid split-target contract |
| Database creation and `auth.users` setup | `local:db:prepare --database=TEST_DATABASE_URL`; connects to local maintenance database and creates only the named test target |
| Migration preparation | The preparation script sets both `DATABASE_URL` and `DATABASE_MIGRATION_URL` to `TEST_DATABASE_URL` for `db:migrate` |
| System seed | `DATABASE_URL` is overridden to `TEST_DATABASE_URL`; the seed writes system roles, permissions, and mappings only |
| Database integration tests | `getTestDb()` requires `TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION=development`, and a distinct local target |
| API integration tests | Under Vitest, `getDb()` selects `TEST_DATABASE_URL`; API global setup and teardown use that same target for the audit-trigger toggle |
| Cleanup and teardown | Test helpers and API global teardown use the test URL; database test files are configured to run one at a time |

The fail-closed guard rejects missing confirmation, malformed or non-PostgreSQL
URLs, non-loopback hosts, production or maintenance database names, and targets
that normalize to the same database as `DATABASE_URL` or
`DATABASE_MIGRATION_URL`. No unsafe remote URL was tested by attempting a
connection.

## Roles, grants, and provider boundaries

The `runner` role is elevated and must not be treated as a restricted runtime
role. Existing `education_platform_*` role attributes were read from PostgreSQL
catalogs; the listed role flags were non-privileged and non-login. This was only
a safety inventory: ownership, complete grants, memberships, and RLS behavior
were not audited.

The migration files contain no `CREATE ROLE`, `ALTER ROLE`, or `DROP ROLE`
statements. The root test-preparation chain does not call
`local:db:prepare-rls-role`; system-seed rows in application tables are not
PostgreSQL cluster roles. That separate role-preparation script can create or
reconcile cluster-wide roles, so it was not run.

Future database RLS tests call role-provisioning helpers. The existing fixed
roles are currently present with safe attribute flags; grants performed by
those helpers are scoped to the current database. A role-provisioning test also
uses a UUID-named probe role and attempts cleanup in `finally`; if a suite is
interrupted, inspect for a leftover probe role before repeating it. Run the
database files serially as configured, and never point these tests at the
development database. No role was created, altered, granted, or dropped in
Prompt 02.

The Prompt 02 preparation chain runs only local database creation, existing
migrations, and system seeding; it does not invoke email, notification, storage,
Supabase, or other external providers. The test source reviewed for API
integration uses test-only provider URLs and fixtures; no direct `fetch`,
`axios`, or `http.request` call was found in those test files. This source review
is not a runtime network test. Production services and data remain outside
scope.

## Toolchain and known limitations

| Component | Declared or pinned | Observed |
|---|---|---|
| Node.js | `.nvmrc` 24.16.0; package engine allows Node 20+ | 24.22.3 |
| pnpm | `packageManager` pins 9.15.4 | Shell `pnpm` is 10.26.1; `corepack pnpm --version` reports 9.15.4 at the top level |
| Corepack | — | 0.36.0 |
| PostgreSQL client/server | — | 16.9 / 16.9 |
| Drizzle ORM | `^0.45.4` | 0.45.4 installed |
| Drizzle Kit | `^0.31.11` | 0.31.11 installed |
| PostgreSQL driver | `^3.4.5` | `postgres` 3.4.9 installed |
| Vitest | `^5.0.5` | 5.0.5 installed |

No package, lockfile, or system version was changed. The canonical preparation
completed with the shell-resolved pnpm 10.26.1. A separate attempt to force
Corepack 9.15.4 into nested preparation processes with networking disabled
stopped before provisioning because the child could not reuse the cached pnpm
package and refused a registry fetch. No fetch or package installation
occurred. The prepared database remains valid; strict pinned-Node and
nested-pnpm verification remain follow-up work and are not production
verification.

Prompt 02 did not run the full repository suite, full migration audit,
restricted-role tests, performance workload, backup, restore, or any production
operation. Those remain assigned to later prompts. The prepared local test
target and explicit-target workflow are ready for Prompt 03.
