PROMPT 03/40 — COMPLETE

# Prompt 03/40 — Database Test Baseline

**Stage:** 01 — Database Foundation & Baseline  
**Objective:** Establish a fresh, safe local test, build, OpenAPI, database-check,
and runtime baseline.  
**Status:** COMPLETE.  
**Report finalized:** 2026-11-26 (Asia/Baghdad).  
**Production readiness:** NOT APPROVED.

## Executive summary

- Prompt 02 completion evidence was verified; its isolated database target was
  retained and re-verified.
- The complete root test workflow passed: **408 files, 6,147 tests passed, 0
  failed, 0 skipped**.
- Typecheck, lint, build, OpenAPI contract verification, `db:check`, and 25
  local runtime smoke checks passed. `db:check` and build produced documented
  non-blocking warnings.
- Test preparation recognized all 47 existing migrations on the isolated test
  database; it applied **0 new migrations**. System seed remained 3 roles, 31
  permissions, and 58 mappings.
- The local smoke used only synthetic personas, the isolated test database, and
  local/fake/disabled providers.
- No product source, tests, migration files, schema definitions, dependencies,
  environment files, or existing development data changed.
- No baseline-blocking regression or failed test was identified. A build chunk
  size variance is recorded as non-blocking and not proven like-for-like.
- All 10 database findings and all 6 inherited dependencies remain open or
  documented; no finding or dependency was closed by passing baseline tests.
- No user intervention is required to complete Prompt 03. Prompt 04 is ready
  for separate authorization; it was not started.

## 1. Starting state and prior evidence

| Item | Prompt 03 starting state | Final state |
|---|---|---|
| Repository | `/home/runner/workspace` | Same |
| Branch | `main` | `main` |
| HEAD | `f112259eceba3aa813ce3e9d8055e5c71ba74e43` | Same |
| Working tree | Clean; no staged, unstaged, or untracked changes | Authorized program documentation only |
| Tracking state | `main...origin/main [ahead 116]`; no fetch | Same; no fetch |
| Prompt 02 | COMPLETE; its report and exact readiness ending verified | Preserved |
| Test target | `campus_db_test_p02_20261125` | Same target retained; synthetic test/demo fixtures present |
| Master plan | Approved 10-stage/40-prompt plan | Not changed |

Prompt 02 reported PostgreSQL 16.9 on loopback port 55432, a separate local
integration database, 47 migrations, and system seed counts of 3/31/58. Prompt
03 reconfirmed the target identity. Its starting database state had no demo
seed; the smoke-only demo universe was added after the full test suite passed.

## 2. Environment and toolchain

| Component | Historical or pinned state | Actual current state | Status |
|---|---|---|---|
| PostgreSQL | Historical 16.9 | Client/server 16.9 | VERIFIED |
| Local host | `127.0.0.1` | `127.0.0.1` | VERIFIED |
| Local port | 55432 | 55432 accepts connections; 5432 did not respond | VERIFIED |
| Integration database | Prompt 02 isolated target | `campus_db_test_p02_20261125` | VERIFIED |
| Preparation role | Historical `runner` | `runner`, local superuser | VERIFIED; elevated |
| Node.js | `.nvmrc` 24.16.0 | 24.22.3 | Engine-compatible; pin differs |
| pnpm | Workspace pin 9.15.4 | Shell 10.26.1; top-level Corepack reports 9.15.4 | Shell version used; pin differs |
| Corepack | Not pinned | 0.36.0 | VERIFIED |
| TypeScript | Workspace dependency | 5.9.3 | VERIFIED |
| Fastify | API dependency | 5.12.6 | VERIFIED |
| Drizzle ORM | `^0.45.4` | 0.45.4 | VERIFIED |
| Drizzle Kit | `^0.31.11` | 0.31.11 | VERIFIED |
| PostgreSQL driver | `postgres` | 3.4.9 | VERIFIED |
| Vitest | `^5.0.5` | 5.0.5 | VERIFIED |
| Vite / Zod | Workspace dependencies | 6.4.5 / 4.6.7 | VERIFIED |

The root commands actually ran with shell pnpm 10.26.1. The Node.js runtime is
newer than `.nvmrc` but satisfies the declared engine. No package manager,
runtime, or dependency was changed. The pinned-toolchain verification already
proposed in the project task list remains relevant, but the discrepancy did
not prevent this baseline from passing.

## 3. Test preparation

| Item | Actual result |
|---|---|
| Environment guard | `pnpm run local:env:check` passed 3/3 checks with process-level local/test overrides |
| Canonical preparation | `pnpm run test:prepare` exited 0; the root test workflow also ran preparation |
| Effective database | Only `campus_db_test_p02_20261125` for test migration/seeding |
| PostgreSQL identity | PostgreSQL 16.9, `127.0.0.1:55432`; database identity queried read-only |
| Recognized migrations | 47 |
| Pending migrations | 0 |
| Newly applied migrations in Prompt 03 | 0 |
| Preparation output | 0 applied, 47 skipped as already applied |
| System seed | 3 roles, 31 permissions, 58 role-permission mappings |
| Cluster-role preparation | Not run |
| Warnings/errors | No preparation warning or error |

The development guard URL was a local-only guard target and was not used for
database writes. Process overrides were set before database commands; `.env`
contents were not read or printed. The `local:verify` command was intentionally
not run because it performs migration, demo-seed, and lifecycle operations
against `DATABASE_URL`.

After the integration suite, read-only catalog checks found the four expected
`education_platform_*` roles still non-superuser, non-login, and without
`BYPASSRLS`; no UUID-named temporary probe role remained. No membership
involving those roles was present. The separate `runner` role remained
superuser. The test database retained 47 migration rows, and
`audit_logs_append_only_trigger` was enabled after the suite.

For local smoke only, `pnpm run db:seed:demo` added the documented synthetic
demo universe to the isolated test database. The seed reported 8 local identity
subjects, 8 application users, 8 memberships, and 1 institution. No real
learner/user record was used. Its deterministic inserts are conflict-safe; it
also normalizes the synthetic demo academic-year/default-year fields. This
database was not dropped, reset, or reassigned.

## 4. Complete test results

| Suite | Files | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|---:|
| API | 188 | 3,481 | 3,481 | 0 | 0 |
| Database unit | 5 | 92 | 92 | 0 | 0 |
| Database integration | 32 | 489 | 489 | 0 | 0 |
| Web | 183 | 2,085 | 2,085 | 0 | 0 |
| Other configured suites | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **408** | **6,147** | **6,147** | **0** | **0** |

The root command was `pnpm run test`. It completed with exit code 0 and invoked
test preparation, all API tests, database unit tests, database integration
tests, and web tests. The shared package has no test script and no separate
configured test suite; it was included in typecheck, lint, and build. No
configured test suite was silently excluded and no test was skipped.

## 5. Historical baseline comparison

| Metric | Phase 0.5 historical | Final Backend Audit historical | Prompt 03 fresh |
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

Prompt 03's fresh test totals match the stated Final Backend Audit totals; the
Phase 0.5 historical baseline has 10 fewer files and 170 fewer tests. The
historical reports were not rerun or treated as current evidence.

## 6. Quality gate report

| Quality gate | Result | Evidence |
|---|---|---|
| Local environment safety | PASS | Three environment checks; isolated loopback target |
| Test preparation | PASS | 47 recognized, 0 pending, 0 newly applied |
| Typecheck | PASS | Root command passed for all 4 configured workspace projects |
| Lint | PASS | Root command passed for all 4 configured workspace projects |
| Full API tests | PASS | 188 files, 3,481 tests |
| Database unit tests | PASS | 5 files, 92 tests |
| Database integration tests | PASS | 32 files, 489 tests |
| Web tests | PASS | 183 files, 2,085 tests |
| Full root test workflow | PASS | 408 files, 6,147 tests; 0 failed, 0 skipped |
| Build | PASS WITH WARNINGS | Workspace build exited 0 |
| OpenAPI | PASS | 237 operations; contract test passed |
| `db:check` | PASS WITH WARNINGS | Exit 0; three migration timestamp-order warnings |
| Runtime smoke verification | PASS | 25/25 local checks |
| Source preservation | PASS | No product source, test, migration, schema, or dependency edits |

## 7. Database security baseline

### Application-level authorization

The API suite passed 3,481 tests. The local runtime smoke passed authentication
and authorization checks for local admin, teacher, and student personas,
including unauthorized access, permission denial, non-platform-admin access,
disallowed persona, invalid token, refresh, and logout cases. Representative
test areas include auth pipeline, tenant pipeline, platform-admin, membership,
and authorization-context tests.

### Direct database RLS and restricted-role tests

The database integration suite passed all 489 tests. It includes
`direct-tenant-rls.db.test.ts`, `transitive-tenant-rls.db.test.ts`,
`database-security-context.db.test.ts`,
`global-identity-security.db.test.ts`, and
`postgrest-claim-compatibility.db.test.ts`. Their documented test scope includes
restricted-role grants/attributes, direct and transitive tenant isolation,
context lifecycle, identity exposure boundaries, and claim compatibility on
the isolated database. This is local restricted-role test evidence only.

### Normal API runtime RLS

The API test and local runtime processes connected as the elevated local
`runner` role. Prompt 03 did not verify ordinary API requests using an actual
restricted runtime database role. The successful local smoke establishes API
behavior and application authorization; it does not independently prove RLS
enforcement in ordinary API execution.

### Production role and RLS

Production role attributes, grants, ownership, effective RLS, tenant context,
pooler behavior, and production request paths remain NOT VERIFIED. No hosted
database or Supabase project was contacted.

`Passing baseline tests do not independently prove effective RLS enforcement in normal API runtime execution.`

## 8. OpenAPI report

The API contract test passed as part of the API suite. A separate in-memory
`buildApp()` inspection generated the OpenAPI document and route inventory in
test/local-auth mode; it did not listen on a network port or query a database.

| Measure | Result |
|---|---:|
| OpenAPI version | 3.1.0 |
| Raw route inventory entries | 380 |
| Application API route entries matched to documentation | 237 |
| Documented operations | 237 |
| API v1 operations | 227 |
| API v2 operations | 10 |
| Other documented operations | 0 |
| Unique operation IDs | 237 |
| Generated/documentation route entries excluded | 143 |

Excluded entries are generated `HEAD`/`OPTIONS`, wildcard, and Swagger UI
routes. No route/documentation mismatch was identified. The current result
matches the historical 237-operation count.

## 9. Build and warning report

- `pnpm run build` exited 0. Shared, database, API, and web build targets
  completed.
- Rollup removed two third-party Zod comment annotations it could not interpret.
  This was a dependency annotation warning; the build passed.
- Vite reported the largest minified JavaScript chunk at 1,120.99 kB (301.06 kB
  gzip), above its 500 kB advisory threshold. A historical repository report
  records an initial chunk at 827.23 kB (228.10 kB gzip). The exact prior build
  inputs are unavailable, so the difference is not proven like-for-like. No
  source-backed bundle budget exists. It is a non-blocking size observation for
  later performance work, not a Prompt 03 test or source regression.
- `pnpm run db:check` exited 0 and printed three timestamp-order warnings:
  `0030_academic_year_rollover` shares a timestamp with
  `0029_kindly_aurora`; `0043_soft_quicksilver` sorts before
  `0042_support_requests`; and `0045_default_year_trigger_repair` sorts before
  `0044_audit_check_phase8`. The `0033` to `0035` numbering gap remains a
  separate historical finding. No migration file was changed.
- Vitest printed non-failing worker startup and repeated `jsdom` setup
  performance advisories. They did not affect suite results.
- The local build used development/local configuration and local placeholder
  provider settings. It is not production build certification.

These warnings do not block Prompt 03. Migration ordering remains assigned to
Stage 02; database workload/index verification remains assigned to Stage 07.

## 10. Failure and regression register

| Area | Result |
|---|---|
| Required tests | No failed or skipped tests |
| Typecheck/lint/build | No command failure |
| OpenAPI | No mismatch identified |
| `db:check` | Exit 0; documented ordering warnings only |
| Baseline-blocking regression | None identified |

Three incidental read-only command attempts needed correction and had no
application or database mutation: an initial PostgreSQL probe omitted the
explicit local role and failed before connecting; one trigger-status query used
an ambiguous text/char concatenation and was rerun with an explicit cast; and a
route-count breakdown shell invocation had an `export` syntax error before Node
started. The corrected PostgreSQL queries and in-memory inventory command
succeeded. API test logs also include expected error-path fixtures; all
associated tests passed.

## 11. Actual command execution report

All database-mutating commands used explicit local process overrides. Full
connection strings, secrets, tokens, and environment-file values are omitted.

| Command/check | Exit/result | Scope and target category | Mutation |
|---|---|---|---|
| Read-only repository status, HEAD, and diff checks | PASS | Local repository | None |
| `pg_isready` for ports 5432 and 55432 | 55432 accepted; 5432 no response | Local PostgreSQL availability | None |
| `pnpm run local:env:check` | PASS, 3 checks | Explicit local guard/test targets | None |
| `pnpm run test:prepare` | PASS; 0 applied, 47 already applied | Isolated test database only | Idempotent local preparation/seed |
| Read-only `psql` target, migration, seed, role, membership, and trigger queries | PASS after correcting role selection and trigger-status output formatting | Local maintenance catalog and isolated test DB | None |
| `pnpm run typecheck` | PASS | Configured workspace | None |
| `pnpm run lint` | PASS | Configured workspace | None |
| `pnpm run test` | PASS; 408 files, 6,147 tests | Isolated test DB for API/database suites; web suite local | Test fixtures on test DB |
| `pnpm run build` | PASS with documented warnings | Local development-configured build | Ignored build output only |
| `pnpm run db:check` | PASS with three timestamp-order warnings | Migration journal/source check; no DB connection | None |
| In-memory API `buildApp()`/OpenAPI route inventory | PASS; 380 entries, 237 operations | Local process; no listener or database query | None |
| `pnpm run db:seed:demo` | PASS | Isolated test DB only | Synthetic local demo records |
| `node scripts/local-dev.mjs` | Started and stopped after smoke | Local API and web servers on temporary ports | No source/config change retained |
| `node scripts/local-smoke.mjs` | PASS, all 25 checks | Local API/web; isolated test DB; fake/disabled providers | Local authentication/session smoke only |
| Final read-only `ps`/port checks and `git diff --check` | PASS | Local process and repository state | None |
| Final read-only trigger-status query | PASS after adding an explicit output cast | Isolated test database | None |

The local runtime received SIGTERM after smoke completion as part of cleanup.
The local web child logged its expected signal-based shutdown. No runtime
failure remained, and no smoke server was left listening. Replit temporarily
added a port mapping while the smoke web server was active; the mapping was
removed through validated workflow configuration and is absent from the final
working tree.

`local:verify`, fresh-install migration verification, upgrade rehearsal,
production access, load/benchmark checks, backups, restores, and external
provider checks were not run.

## 12. Changed files and implementation

| Path | Change |
|---|---|
| `docs/database-completion/baseline/database-test-baseline.md` | Added fresh environment, test, build, OpenAPI, security, and warning baseline |
| `docs/database-completion/stage-01/prompt-03-report.md` | Added this actual execution and completion report |
| `docs/database-completion/README.md` | Updated current status and linked Prompt 03 evidence |
| `docs/database-completion/master-checklist.md` | Marked Prompt 03 complete with actual evidence |
| `docs/database-completion/progress-tracker.md` | Updated progress to 3/40 and Prompt 04 next |
| `docs/database-completion/findings-register.md` | Added fresh evidence while preserving all finding states |
| `docs/database-completion/dependency-ledger.md` | Added Prompt 03 evidence while preserving all six open dependencies |

No application product source, test, test tooling, database schema source,
migration, dependency manifest, lockfile, environment file, approved master
plan, or persistent memory file changed. Only the isolated local test database
received test fixtures and the explicitly seeded synthetic demo universe.

## 13. Safety report

| Check | Result |
|---|---|
| Frontend source modified? | NO |
| Backend business logic modified? | NO |
| Tests modified? | NO |
| Test-environment tooling modified? | NO |
| Documentation modified? | YES — seven program documents listed above |
| Database schema source modified? | NO |
| Migration files modified? | NO |
| Existing migrations newly executed in Prompt 03? | NO — 0 newly applied |
| Disposable test fixtures created? | YES — isolated test target only |
| Existing development database modified? | NO; not connected to |
| Existing shared PostgreSQL roles modified? | YES — the integration test helper reconciled database-local grants for the existing restricted role on the isolated test database; cluster-level attributes and memberships remained unchanged |
| RLS policies modified? | NO |
| Dependencies modified? | NO |
| Remote database contacted? | NO |
| Production data accessed? | NO |
| Supabase contacted? | NO |
| Production storage contacted? | NO |
| Real communications sent? | NO |
| Live environment files modified? | NO |
| Credentials exposed? | NO |
| Deployment performed? | NO |
| Git mutation performed? | NO |

The environment file was not opened. A process-provided local JWT secret was
ephemeral and was not printed or persisted.

## 14. Findings and dependencies

| Finding | Prompt 03 disposition |
|---|---|
| DB-SEC-001 — Runtime RLS integration | OPEN; isolated restricted-role tests pass, ordinary API runtime uses elevated `runner` |
| DB-SEC-002 — Effective TEMP privileges | OPEN; selected role flags checked, inherited `PUBLIC` TEMP not audited |
| DB-MIG-001 — Migration ordering and numbering gap | OPEN; `db:check` warnings recorded |
| DB-MIG-002 — Unknown migration fingerprint | OPEN; isolated test history does not reconcile development history |
| DB-INT-001 — Cross-tenant membership references | OPEN; no targeted schema audit/change for the three references |
| DB-INT-002 — Grade history immutability | OPEN; audit trigger status does not establish grade-history protection |
| DB-PERF-001 — Index candidates | OPEN; no database workload or query-plan benchmark |
| DB-OPS-001 — Backup and recovery | OPEN; no production backup/restore evidence |
| DB-OPS-002 — Retention and orphan reconciliation | OPEN; no production storage or retention operation |
| DB-SCHEMA-001 — SQL-owned schema exceptions | DOCUMENTED EXCEPTION; production schema not compared |

**Findings closed:** 0/10.  
**Dependencies closed:** 0/6; all six remain open.  
**Production facts verified:** 0.

## 15. Mandatory completion criteria

| # | Requirement | Result |
|---:|---|---|
| 1 | Prompt 02 completion evidence verified | PASS |
| 2 | Current repository state captured | PASS |
| 3 | Local PostgreSQL availability confirmed | PASS |
| 4 | Effective database targets verified | PASS |
| 5 | Development and test databases remain separate | PASS |
| 6 | Remote database access prevented | PASS |
| 7 | Canonical isolated test preparation succeeds | PASS |
| 8 | Migration preparation behavior recorded accurately | PASS — 47 recognized, 0 pending, 0 newly applied |
| 9 | Typecheck passes | PASS |
| 10 | Lint passes | PASS |
| 11 | Full API tests pass | PASS |
| 12 | Database unit tests pass | PASS |
| 13 | Database integration tests pass | PASS |
| 14 | Web tests pass | PASS |
| 15 | Other required configured suites pass | PASS — no other test suite is configured |
| 16 | Complete root test workflow passes | PASS |
| 17 | No required suite is silently excluded | PASS |
| 18 | No unexplained skipped tests introduced | PASS — zero skipped |
| 19 | Canonical build passes | PASS WITH DOCUMENTED WARNINGS |
| 20 | OpenAPI verification passes | PASS |
| 21 | `db:check` completes with documented warnings | PASS |
| 22 | Safe representative runtime behavior verified | PASS — 25/25 local checks |
| 23 | Current database security evidence classified accurately | PASS |
| 24 | Elevated-role limitations preserved | PASS |
| 25 | Historical and current results compared | PASS |
| 26 | No unresolved baseline-blocking regression remains | PASS — size variance is non-blocking and not proven comparable |
| 27 | No unauthorized product source changes occurred | PASS |
| 28 | No unauthorized database schema changes occurred | PASS — test-only setup was confined to the disposable target |
| 29 | No existing development data was modified | PASS |
| 30 | No production access occurred | PASS |
| 31 | No credentials were exposed | PASS |
| 32 | Persistent baseline document exists | PASS |
| 33 | Actual Prompt 03 report exists | PASS |
| 34 | Progress tracking is accurate | PASS |

All **34/34 mandatory requirements pass**. This is not a production-readiness
approval.

## 16. Program progress and readiness

| Metric | Status |
|---|---|
| Completed prompts | 3/40 |
| Remaining prompts | 37/40 |
| Cumulative progress | 7.5% |
| Current stage | 01/10 |
| Completed stages | 0/10 |
| Next prompt | 04/40 — Architecture & Environment Contract |
| Database implementation | IN PROGRESS |
| Production readiness | NOT APPROVED |
| User intervention required for Prompt 03 | NO |

Prompt 04 and Stage 02 were not started. Stage 01 remains incomplete until
Prompt 04 is separately authorized and verified. No production readiness claim
is made.

No Git mutation performed.

PROMPT 03/40 — COMPLETE

READY FOR PROMPT 04/40 — ARCHITECTURE & ENVIRONMENT CONTRACT
