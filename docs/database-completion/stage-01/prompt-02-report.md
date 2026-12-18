PROMPT 02/40 — COMPLETE

# Prompt 02/40 — Isolated Database Environment

- **Stage:** 01 — Database Foundation & Baseline
- **Objective:** Prepare and verify a safe, isolated local PostgreSQL environment.
- **Status:** COMPLETE
- **Production readiness:** NOT APPROVED.

## Executive summary

- The existing PostgreSQL 16.9 service is available only on local loopback
  `127.0.0.1:55432`.
- A new integration target, `campus_db_test_p02_20261125`, was created and
  verified separately from `education_platform_dev`.
- The canonical test-preparation chain created its local auth compatibility
  table, applied 47 existing migrations to the new target, and seeded only
  system roles and permissions (3 roles, 31 permissions, 58 mappings).
- The environment guard and environment-loading behavior passed focused checks.
- No development or production database, Supabase project, or external provider
  was contacted. No credentials were printed.
- Prompt 03 can run only with explicit local process overrides and the verified
  test target. Full test and production verification were not run.
- No user intervention is required.

## Starting state and Prompt 01 evidence

Prompt 01's report was read and its final lines were verified:

```text
PROMPT 01/40 — COMPLETE
READY FOR PROMPT 02/40 — ISOLATED DATABASE ENVIRONMENT
```

At Prompt 02 start:

| Item | State |
|---|---|
| Branch | `main` |
| HEAD | `8844a17e26e2acf755e3f685a670fce030a6557a` |
| Working tree | Clean; no staged, unstaged, or untracked changes |
| Remote tracking | `main` was ahead of `origin/main` by 115 commits; no fetch performed |
| Prior evidence | Prompt 01 baseline, checklist, findings, dependency, and progress records were present |

## Local PostgreSQL report

| Item | Historical observation | Actual current state |
|---|---|---|
| PostgreSQL version | 16.9 | Client and server both 16.9 |
| Host | `127.0.0.1` | `127.0.0.1` |
| Port | 55432 | 55432 accepts local connections; 5432 has no response |
| Development database | `education_platform_dev` | Present in the local database catalog; not connected to or modified |
| Historical test database | `campus_phase05_test_20261123` | Present, but not reused because its provenance was not re-established |
| Administrative role | `runner` | Login, superuser, CREATEDB, CREATEROLE, and BYPASSRLS attributes are present |
| Integration test target | Not recorded in the historical baseline | `campus_db_test_p02_20261125`, created and verified |
| Server availability | Historical only | `pg_isready` accepted connections on 55432 |

The running PostgreSQL process was bound to `127.0.0.1`, with its existing local
data directory. The current service was reused; no second server was started.

## Database environment matrix

| Environment | Database name or allocation strategy | Created now | Verified now | Remaining work |
|---|---|---:|---|---|
| Development | `education_platform_dev` | No | Catalog presence only; no business data query | Protect data and unknown migration fingerprint |
| Integration test | `campus_db_test_p02_20261125` | Yes | Local identity, target tables, 47 migrations, system seed | Use in Prompt 03 with explicit overrides |
| Fresh migration | New `campus_db_fresh_<identifier>` | No | Allocation method identified | Full fresh-install verification belongs to Prompt 07 |
| Upgrade rehearsal | New `campus_db_upgrade_<identifier>` from an audited starting state | No | Allocation method identified | Establish trustworthy history in Prompts 05/06 before Prompt 08 |
| Restricted security | Purpose-specific local disposable target | No | Role flags inspected for environment safety only | Role and RLS verification belongs to Stages 03/04 |
| Concurrency/performance | New synthetic-data target per workload | No | Database/API test files are serial | Workload and performance verification belongs to Stages 06/07 |
| Restore rehearsal | New `campus_db_restore_<identifier>` | No | Separate-target method identified | Restore verification belongs to Prompt 35 |
| Production | No target | No | Not contacted | Requires separate future authorization |

## Configuration and safety

The workspace-root `.env` loader fills only process variables that are absent;
process-level values win. The `.env` file's contents were not inspected or
printed and the file was not modified. Before preparation, all relevant
database variables and the required test confirmation were explicitly set to
local targets. The test preparation script then overrode both migration and
application database URLs to `TEST_DATABASE_URL` for migrations and system
seeding.

The tested guard requires `DB_TEST_CONFIRMATION=development`, a loopback
PostgreSQL test URL, a non-production/non-maintenance database name, and a
normalized database identity distinct from both the development and migration
targets. The root test database guard rejects missing confirmation, missing or
malformed targets, remote hosts, reserved names, and same-target configurations.
No remote URL was tested by attempting a connection.

| Command path | Effective target |
|---|---|
| `local:env:check` | Validates process-selected local development and test URLs; no DB connection |
| `test:prepare` | `local:test:prepare`, which selects `TEST_DATABASE_URL` for provisioning |
| `local:db:prepare` inside preparation | Explicit `--database=TEST_DATABASE_URL`; connects to the maintenance database derived from the test URL and creates only the test target |
| `db:migrate` | Preparation child process sets `DATABASE_URL` and `DATABASE_MIGRATION_URL` to `TEST_DATABASE_URL` |
| `db:seed:system` | Preparation child process sets `DATABASE_URL` to `TEST_DATABASE_URL` |
| Database integration helpers | `getTestDb()` requires and connects only to guarded `TEST_DATABASE_URL` |
| API integration tests | Vitest database client, global setup, and teardown use the guarded test URL |
| Test cleanup | Uses the same test database; API audit-trigger teardown targets that database |

The standalone `local:db:prepare` defaults to `DATABASE_URL`; do not invoke it
without `--database=TEST_DATABASE_URL` for disposable setup. The `test:prepare`
chain does not call the separate cluster-role preparation script.

## Local resource created

| Identifier | Purpose and creation | Isolation and current state | Cleanup |
|---|---|---|---|
| `campus_db_test_p02_20261125` | New integration test database created by the canonical `test:prepare` chain | Loopback PostgreSQL 16.9; distinct from development; `auth.users` exists; 47 migration journal rows; 3/31/58 system seed counts; no demo tenant seed | Retain for Prompt 03. Do not automatically drop or reset; verify synthetic-only contents and obtain authorization before later cleanup |

Existing development and historical test databases were not reused or modified.
The integration target was the only database created. Existing migrations were
executed only on this explicitly disposable target.

## Role and privilege report

The preparation role was `runner`, which is elevated. It was used only for
local disposable-target preparation. Its status does not establish least
privilege or RLS enforcement.

Read-only catalog inspection found existing `education_platform_*` roles with
non-privileged, non-login attribute flags. This was not a full ownership,
membership, grant, or RLS audit. Migration SQL contains no role-definition DDL.
The test-preparation chain seeds application-level roles and permissions in
tables but does not create PostgreSQL cluster roles. The separate
`local:db:prepare-rls-role` command was not run.

The repository's future RLS tests use per-database grants and a UUID-named
temporary role for probe testing, with cleanup in `finally`. PostgreSQL roles
are cluster-wide; a suite interruption could leave a temporary probe role, so
inspect the local role catalog before a repeat. Database test files are
configured to run serially. No PostgreSQL role was created, altered, granted,
or dropped during Prompt 02.

`Environment preparation using an elevated role does not prove effective RLS enforcement.`

## Verification matrix

| Verification | Result | Evidence |
|---|---|---|
| PostgreSQL availability | PASS | `pg_isready`: 55432 accepting; 5432 no response |
| Local connection | PASS | Read-only connection to local maintenance database and new target |
| Server identity | PASS | PostgreSQL 16.9, `127.0.0.1:55432`, loopback-bound process |
| Integration test isolation | PASS | New target created; direct target query confirmed expected database |
| Development separation | PASS | Test URL is distinct; preparation path uses the test URL for DDL/migrations/seeding |
| Environment override behavior | PASS | Source semantics and focused tests; `local:env:check` passed with process overrides |
| Test confirmation guards | PASS | 32 focused guard tests passed |
| Canonical preparation target | PASS | `test:prepare` selected `TEST_DATABASE_URL`; target identity verified |
| Migration connection safety | PASS | Custom runner uses migration URL; preparation explicitly overrides it to the test target |
| Provider isolation | SOURCE VERIFIED | Preparation invokes only local DB tools; test scan found fake provider URLs and no direct network API calls |
| Disposable resource strategy | PASS | Fresh/upgrade/security/performance/restore allocation plan documented |
| Documentation integrity | PASS | Environment document, report, checklist, progress, and plan updated |

## Commands and checks executed

| Command or check | Result | Effect |
|---|---|---|
| Read-only Git status and HEAD inspection | PASS | No mutation; captured branch, commit, and clean starting tree |
| `pg_isready` on local ports 5432 and 55432 | PASS for 55432; no response on 5432 | Read-only availability probes |
| `psql` catalog-only queries against local `postgres` | PASS | Read-only; server, role flags, and database names only |
| `local:env:check` with explicit local process overrides | PASS, 3 checks | Read-only; `.env` values were not displayed |
| Exact-file `vitest` run for `test-database-guard.db.test.ts` | PASS, 32 tests | Focused pure safety tests; no database connection |
| Exact-file `vitest` run for `root-env-resolution.db.test.ts` | PASS, 6 tests | Focused environment-resolution tests; no database connection |
| Root `pnpm run test:prepare` with explicit local process overrides | PASS | Mutating only on the new integration target; created target, auth table, 47 migration entries, and system seed |
| Read-only verification against `campus_db_test_p02_20261125` | PASS | Confirmed local identity, expected relations, migration count, and seed counts |
| Corepack nested-package-manager retry with networking disabled | BLOCKED before provisioning | Child could not reuse the pinned pnpm cache and refused a registry fetch; no fetch, package install, or database mutation occurred |

Two initial filtered `db:test` invocations used a `--` argument that Vitest
treated as a positional filter, so it discovered the default database test
collection instead of one focused file. The missing `TEST_DATABASE_URL` guard
stopped those suites before database connections; the run reported 29 failed
suites, 3 passed files, 426 skipped tests, and 42 passed tests, including one
cleanup error caused by a test client not being created. These results are not
counted as a suite baseline. The commands were corrected to direct exact-file
Vitest invocations; the two focused test files then passed. No database
connection or write occurred in the mis-scoped attempts.

No full repository suite, full database integration suite, fresh-install
verification, upgrade rehearsal, restricted-role test, load test, backup, or
restore was run; Prompt 02 does not authorize those checks.

## Toolchain and remaining limitations

| Component | Declared or pinned | Actual |
|---|---|---|
| Node.js | `.nvmrc` 24.16.0 | 24.22.3 |
| pnpm | `packageManager` 9.15.4 | Shell pnpm 10.26.1; top-level `corepack pnpm` reports 9.15.4 |
| Corepack | — | 0.36.0 |
| PostgreSQL | — | Client/server 16.9 |
| Drizzle ORM | `^0.45.4` | 0.45.4 |
| Drizzle Kit | `^0.31.11` | 0.31.11 |
| Driver | `^3.4.5` | `postgres` 3.4.9 |
| Vitest | `^5.0.5` | 5.0.5 |

The installed Node version satisfies the repository's declared Node engine.
The shell pnpm differs from the repository pin; the successful preparation
actually ran with shell pnpm 10.26.1. The nested Corepack retry was blocked
before any operation and did not change packages. No dependency or toolchain
updates were attempted. The already-proposed pinned-toolchain verification
remains applicable; this mismatch does not prevent Prompt 03 from using the
prepared local target and explicit test URL.

The Prompt 03 workflow must keep all database URLs process-overridden to
loopback, pass the confirmation guard, and run database test files serially.
The API suite's trigger setup/teardown and test cleanup target
`TEST_DATABASE_URL`. If a role-probe suite is interrupted, inspect for a
leftover temporary role before repeating it. Production data, external
providers, and production readiness remain unverified and are not prerequisites
for ordinary local database tests.

## Changes and safety

| Path or resource | Change | Safety impact |
|---|---|---|
| `docs/database-completion/baseline/isolated-database-environment.md` | Added environment matrix, target selection, safety boundaries, and future allocation strategy | Documentation only |
| `docs/database-completion/stage-01/prompt-02-report.md` | Added actual completion and verification report | Documentation only |
| `docs/database-completion/master-checklist.md` | Marked Prompt 02 complete with report evidence | Documentation only |
| `docs/database-completion/progress-tracker.md` | Recorded 2/40 progress and Prompt 03 as next | Documentation only |
| `docs/database-completion/master-plan.md` | Updated current program position | Documentation only |
| `docs/database-completion/README.md` | Updated current status and linked Prompt 02 records | Documentation only |
| `docs/database-completion/dependency-ledger.md` | Recorded environment-only evidence without closing any dependency | Documentation only |
| `.agents/memory/MEMORY.md` | Indexed the observed nested Corepack version-resolution lesson | Project memory only; no application behavior |
| `.agents/memory/corepack-subprocess-version-drift.md` | Recorded the non-obvious environment constraint for future local preparation | Project memory only; no application behavior |
| `campus_db_test_p02_20261125` | Created and prepared as described above | Authorized local database mutation |

| Safety check | Result |
|---|---|
| Frontend source modified | NO |
| Backend business logic modified | NO |
| Test-environment tooling modified | NO |
| Documentation modified | YES |
| Schema source modified | NO |
| Migration files modified | NO |
| Existing migrations executed on disposable database | YES |
| Disposable database created | YES — one |
| Synthetic fixture records created | NO; system seed only |
| Existing development database modified | NO |
| Existing database roles modified | NO |
| RLS policy source modified | NO |
| Remote database contacted | NO |
| Production data accessed | NO |
| Supabase contacted | NO |
| Real communications sent | NO |
| Live environment files modified | NO |
| Credentials exposed | NO |
| Deployment performed | NO |

## Prompt 02 completion criteria

| # | Criterion | Result |
|---:|---|---|
| 1 | Current repository state captured | PASS |
| 2 | Prompt 01 completion evidence verified | PASS |
| 3 | Local PostgreSQL availability verified | PASS |
| 4 | Local database server identity established | PASS |
| 5 | Isolated integration test target verified | PASS |
| 6 | Development and test targets distinct | PASS |
| 7 | Remote database access prevented | PASS |
| 8 | Actual environment override behavior established | PASS |
| 9 | Relevant test safety guards inspected | PASS |
| 10 | Unsafe default database configuration not used | PASS |
| 11 | Canonical test preparation targets identified | PASS |
| 12 | Fresh-install target allocation strategy established | PASS |
| 13 | Historical upgrade target strategy established | PASS |
| 14 | Restricted-role testing strategy established | PASS |
| 15 | Concurrency/performance strategy established | PASS |
| 16 | Restore target isolation strategy established | PASS |
| 17 | Shared-role and cluster-level risks identified | PASS |
| 18 | Minimal local connection verification passed | PASS |
| 19 | Provider and storage isolation requirements established | PASS |
| 20 | Existing development data preserved | PASS |
| 21 | No unauthorized schema or migration changes occurred | PASS |
| 22 | No unauthorized database-role changes occurred | PASS |
| 23 | No production database or provider contacted | PASS |
| 24 | No credentials exposed | PASS |
| 25 | Environment documentation saved | PASS |
| 26 | Master Checklist and progress tracker updated | PASS |
| 27 | Persistent Prompt 02 report saved | PASS |
| 28 | Prompt 03 can safely execute its verification workflow | PASS — with the explicit local-target, confirmation, and serial-test conditions documented above |

## Program progress and readiness

| Metric | Status |
|---|---|
| Completed prompts | 2/40 |
| Remaining prompts | 38/40 |
| Cumulative progress | 5% |
| Current stage | 01/10 |
| Completed stages | 0/10 |
| Next prompt | 03/40 — Database Test Baseline |
| Database implementation | IN PROGRESS |
| Production readiness | NOT APPROVED |

Prompt 03 and Stage 02 were not started. The Stage 01 gate remains incomplete
until Prompts 03–04 are authorized and verified.

## Git report

| Item | Initial | Final |
|---|---|---|
| Branch | `main` | `main` |
| HEAD | `8844a17e26e2acf755e3f685a670fce030a6557a` | `8844a17e26e2acf755e3f685a670fce030a6557a` |
| Working tree | Clean | Authorized Prompt 02 documentation and the environment-specific project-memory note |
| Git mutation | None | None |

No add, commit, push, tag, reset, clean, stash, checkout, or restore operation
was performed. No unexpected source changes occurred.

No Git mutation performed.

PROMPT 02/40 — COMPLETE

READY FOR PROMPT 03/40 — DATABASE TEST BASELINE
