# Database Test Baseline — Prompt 03/40

**Verification run:** 2026-11-25 (Asia/Baghdad)  
**Report finalized:** 2026-11-26 (Asia/Baghdad)  
**Evidence class:** AUTOMATED TEST VERIFIED, LOCAL RUNTIME VERIFIED, RESTRICTED-ROLE VERIFIED, SOURCE VERIFIED.  
**Production readiness:** NOT APPROVED.

This is the first complete fresh repository test baseline in the database
completion program. Prompt 01 and Prompt 02 did not run the full suite. All
database tests and runtime smoke checks in this report used the isolated local
test database `campus_db_test_p02_20261125` on PostgreSQL 16.9 at
`127.0.0.1:55432`; no development or production database was used.

## Environment and toolchain

| Component | Declared or historical state | Actual Prompt 03 state |
|---|---|---|
| PostgreSQL | Historical local version 16.9 | Client/server 16.9 |
| Local database host/port | `127.0.0.1:55432` | `127.0.0.1:55432`; port 5432 did not respond |
| Integration database | Prompt 02 allocation | `campus_db_test_p02_20261125`, verified before and after tests |
| Preparation role | Historical `runner` | `runner`; local superuser used only against the disposable target |
| Node.js | `.nvmrc` 24.16.0 | 24.22.3; satisfies the declared engine, not the exact pin |
| pnpm | `packageManager` pin 9.15.4 | Shell pnpm 10.26.1; `corepack pnpm --version` reports 9.15.4 |
| Corepack | Not pinned | 0.36.0 |
| TypeScript | Workspace dependency | 5.9.3 |
| Fastify | API dependency | 5.12.6 |
| Drizzle ORM | `^0.45.4` | 0.45.4 |
| Drizzle Kit | `^0.31.11` | 0.31.11 |
| PostgreSQL driver | `postgres` | 3.4.9 |
| Vitest | `^5.0.5` | 5.0.5 |
| Vite | Workspace dependency | 6.4.5 |
| Zod | Workspace dependency | 4.6.7 |

The successful test, typecheck, lint, build, and database-check commands used the
available shell pnpm 10.26.1. No packages were installed or changed. The
package-manager pin discrepancy remains an environment reproducibility item;
the already proposed pinned-toolchain verification remains applicable.

## Isolated test preparation

- `pnpm run local:env:check` passed all 3 checks with explicit loopback/local
  process overrides. The checked development and migration guard targets were
  distinct from `TEST_DATABASE_URL`; no remote URL was attempted.
- `pnpm run test:prepare` exited 0 and selected only the Prompt 02 test target.
- Migration preparation reported **0 applied, 47 skipped as already applied**.
  The 47 journal rows were recognized and there were 0 pending migrations.
  Prompt 03 did not newly execute migration SQL.
- System seeding remained idempotent: 3 application roles, 31 permissions, and
  58 role-permission mappings.
- The standalone cluster-role preparation command did not run. Restricted-role
  database tests invoked `ensureRestrictedRole` on the isolated test database;
  this reconciles database-local grants for the existing restricted role.
  Selected role attributes were already safe and remained unchanged after the
  suite. The expected four `education_platform_*` roles remained
  non-superuser, non-login, and without `BYPASSRLS`; no UUID-named probe role
  remained, and no membership involving those roles was present. The separate
  `runner` role remained superuser. No other database target was granted or
  altered.
- Post-suite catalog inspection found the `audit_logs_append_only_trigger`
  enabled. The selected target still had 47 migration journal rows and the
  expected system-seed counts.
- For live local smoke checks, the authorized idempotent demo seed added only
  synthetic local personas and demo records to this same disposable test
  database. It created 8 local identity subjects, 8 application users, 8
  memberships, and 1 demo institution. Its deterministic inserts are
  conflict-safe; it also normalizes the demo academic-year/default-year fields.
  The test database was retained; it was not reset or dropped.

The `.env` file was not opened or printed. Relevant environment values were
overridden in each database-mutating process. The `local:verify` workflow was
not used because its source includes migration, demo-seed, and mutating
development lifecycle operations against `DATABASE_URL`.

## Complete automated test results

| Suite | Files | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|---:|
| API | 188 | 3,481 | 3,481 | 0 | 0 |
| Database unit | 5 | 92 | 92 | 0 | 0 |
| Database integration | 32 | 489 | 489 | 0 | 0 |
| Web | 183 | 2,085 | 2,085 | 0 | 0 |
| Other configured suites | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **408** | **6,147** | **6,147** | **0** | **0** |

The root `pnpm run test` workflow completed with exit code 0. It ran preparation,
then the complete API, database unit, database integration, and web suites. No
configured suite was silently omitted. The shared package has no test script or
separate test suite; it was included in typecheck, lint, and build.

## Quality gates

| Gate | Result | Evidence |
|---|---|---|
| Local environment safety | PASS | Environment guard: 3/3 checks; explicit local and test targets |
| Test preparation | PASS | Isolated target; 0 migrations applied, 47 recognized as already applied |
| Typecheck | PASS | Root command completed across the 4 configured workspace projects |
| Lint | PASS | Root command completed across the 4 configured workspace projects |
| Full API tests | PASS | 188 files, 3,481 tests |
| Database unit tests | PASS | 5 files, 92 tests |
| Database integration tests | PASS | 32 files, 489 tests |
| Web tests | PASS | 183 files, 2,085 tests |
| Full root test workflow | PASS | Exit 0; 408 files and 6,147 tests, no failures or skips |
| Build | PASS WITH WARNINGS | API, database, shared, and web build targets completed |
| OpenAPI | PASS | Contract test passed; 237 runtime-generated API operations |
| `db:check` | PASS WITH WARNINGS | Exit 0; three migration timestamp-order warnings |
| Local runtime smoke | PASS | 25/25 checks against local API/web servers and the test database |
| Source preservation | PASS | No application source, tests, migrations, or dependencies changed |

No shared-package test suite is configured. `local:verify`, production services,
live Supabase, production-like role integration, fresh-install migration
verification, upgrade rehearsals, load tests, backup, and restore were not run
as part of this baseline.

## Runtime smoke verification

`node scripts/local-dev.mjs` started separate local API and web servers on
temporary ports 3317 and 5357, with `AUTH_MODE=local`, local PostgreSQL, fake
notifications, disabled email, local storage, and the notification worker
disabled. `node scripts/local-smoke.mjs` passed all 25 checks, including:

- Liveness, readiness, unauthenticated API guard, and web root.
- Local admin, teacher, and student authentication.
- Identity, tenant discovery, authorization context, academic year, offerings,
  and timetable reads.
- Student assignments, grades, notifications, announcements, and platform
  administrator reads.
- Non-platform-admin denial, permission denial, disallowed persona rejection,
  invalid-token rejection, refresh, and logout.

The local servers were stopped after the checks. The application connected as
the elevated local `runner` role; this smoke verifies API behavior and
application authorization, not ordinary-runtime RLS enforcement. No email,
notification, storage, Supabase, or other external provider was contacted. A
temporary Replit port mapping created while the web smoke server was active was
removed through the validated workflow-configuration path; no mapping change
remains.

## OpenAPI baseline

An in-memory Fastify app was readied in test/local-auth mode and its generated
OpenAPI document and route inventory were inspected without listening on a
network port or issuing database queries:

| Measure | Current result |
|---|---:|
| OpenAPI version | 3.1.0 |
| Raw registered route entries | 380 |
| Application API route entries matched to documentation | 237 |
| Documented operations | 237 |
| API v1 operations | 227 |
| API v2 operations | 10 |
| Other documented operations | 0 |
| Unique operation IDs | 237 |
| Excluded generated/documentation route entries | 143 |

The 143 excluded entries are generated `HEAD`/`OPTIONS`, wildcard, and Swagger
UI routes. The API contract test also passed as part of the API suite; it checks
route/documentation coverage and unique operation IDs. No route/OpenAPI
mismatch was identified. The result matches the historical 237-operation
baseline; current verification is fresh.

## Build, schema-check, and non-blocking warnings

- `pnpm run build` exited 0 for the configured workspace targets.
- Vite warned that two third-party Zod comment annotations could not be
  interpreted by Rollup and were removed. The build completed.
- Vite warned that the largest minified JavaScript chunk was 1,120.99 kB
  (301.06 kB gzip), above its 500 kB advisory threshold. A repository report
  records a historical initial chunk of 827.23 kB (228.10 kB gzip). The exact
  historical build inputs are unavailable, so this is a material but not
  proven like-for-like size variance. No source-backed bundle budget exists;
  performance investigation remains in the approved later stages and this
  warning does not fail Prompt 03.
- `pnpm run db:check` exited 0 with three timestamp-order warnings:
  `0030_academic_year_rollover` shares a timestamp with `0029_kindly_aurora`;
  `0043_soft_quicksilver` sorts before `0042_support_requests`; and
  `0045_default_year_trigger_repair` sorts before `0044_audit_check_phase8`.
  The historical `0033` to `0035` numbering gap remains separately recorded.
  The check did not connect to a database or change migration files.
- Vitest emitted worker/environment performance advisories for per-file worker
  isolation and repeated web `jsdom` setup. All suites passed; these are not
  failed checks.
- The local build used development/local configuration and placeholder local
  provider settings. It is not a production bundle certification.

## Historical comparison

| Metric | Phase 0.5 | Final Backend Audit | Prompt 03 fresh |
|---|---:|---:|---:|
| Test files | 398 | 408 | 408 |
| Tests | 5,977 | 6,147 | 6,147 |
| Failed tests | 0 | 0 | 0 |
| Skipped tests | 0 | 0 | 0 |
| Typecheck | PASS | PASS | PASS |
| Lint | PASS | PASS | PASS |
| Build | PASS | PASS with warnings | PASS with warnings |
| `db:check` | PASS with warnings | PASS with warnings | PASS with warnings |
| OpenAPI operations | — | 237 | 237 |

Historical values remain historical. The current suite exactly matches the
Final Backend Audit's stated test count and has no failures or skipped tests.
The earlier Phase 0.5 count is 10 files and 170 tests lower. The larger-chunk
variance is reported above without treating the old and new build configurations
as identical.

## Database security classification

### Application-level authorization

The API suite passed all 3,481 tests; live local smoke also verified allowed
student reads, local role sign-in, unauthenticated access denial, permission
denial, platform-admin boundary, invalid persona, and token behavior. Examples
include `auth-pipeline.http.integration.test.ts`,
`tenant-pipeline.http.integration.test.ts`,
`platform-admin.http.integration.test.ts`, and the membership integration
tests. These checks establish application behavior on the local test setup.

### Direct database RLS and restricted-role tests

All 489 database integration tests passed. This includes
`direct-tenant-rls.db.test.ts`, `transitive-tenant-rls.db.test.ts`,
`database-security-context.db.test.ts`,
`global-identity-security.db.test.ts`, and
`postgrest-claim-compatibility.db.test.ts`. Their documented scope includes
restricted-role attributes and grants, tenant isolation, context lifecycle,
identity exposure boundaries, and claim compatibility on the isolated database.
These are local test-role results, not production evidence.

### Normal API runtime and production

The API integration and local runtime processes connected as elevated `runner`;
normal API execution with an actual restricted database runtime role was not
verified. Production role attributes, grants, RLS behavior, tenant propagation,
pooler behavior, hosted auth, and provider configuration remain unverified.

`Passing baseline tests do not independently prove effective RLS enforcement in normal API runtime execution.`

## Findings and dependencies

All **10/10 findings remain open** (the documented SQL-owned schema exception
remains documented, not re-audited against production). All **6/6 dependencies
remain open**. Fresh baseline tests do not close migration-integrity,
least-privilege, normal-runtime RLS, specific cross-tenant FK, grade-history
immutability, performance, backup/recovery, retention, or production findings.
See the Prompt 03 report for the per-finding and per-dependency disposition.

## Safety and limitations

- Only `campus_db_test_p02_20261125` was used for database writes. The development
  database was not connected to or modified.
- No migration was newly applied, and no schema source, migration, role
  definition, RLS policy, test, application source, dependency, or environment
  file was changed.
- Synthetic test fixtures and the local demo universe were written only to the
  disposable test database; no real learner/user records were accessed.
- No production database, Supabase, production storage, external provider,
  deployment, or real communication was accessed or triggered.
- No credentials or secret values were displayed. No Git mutation was
  performed.
- Production readiness remains **NOT APPROVED**.
