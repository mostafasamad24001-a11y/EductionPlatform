STAGE 01/10 — COMPLETE

# Stage 01 — Database Foundation & Baseline

**Stage:** 01 of 10  
**Prompt range:** 01–04  
**Completion date:** 2026-11-26 (Asia/Baghdad)  
**Final status:** COMPLETE  
**Production readiness:** NOT APPROVED  
**Stage 02:** READY; not started

## Executive result

Stage 01 passed its completion gate. Four prompt reports establish repository
and evidence provenance, safe local database preparation, a fresh full
automated-test baseline, and source-backed architecture/environment contracts.
The final Stage 01 quality pipeline passed typecheck, lint, the complete root
test workflow, build, OpenAPI contract verification and `db:check`. The new
full-suite target was an empty, disposable local PostgreSQL database; all 47
current migrations applied and no demo tenant was seeded.

This is a local foundation and evidence milestone only. It does not complete
the approved database program, close inherited implementation findings, verify
production, or approve a deployment.

## 1. Stage objectives and evidence

| Prompt | Objective | Verified completion evidence | Remaining limitation |
|---|---|---|---|
| 01 | Database Evidence & Repository Baseline | [`prompt-01-report.md`](prompt-01-report.md): repository baseline, evidence index, approved plan, all 10 findings, all 6 dependencies, canonical records | Some original historical reports were unavailable; their absence is recorded, not reconstructed |
| 02 | Isolated Database Environment | [`prompt-02-report.md`](prompt-02-report.md): PostgreSQL 16.9 loopback service; guarded separate integration database; 47 migration rows; 3/31/58 seed counts; local env safety | Local `runner` role is elevated; production was not contacted |
| 03 | Fresh Test Baseline | [`prompt-03-report.md`](prompt-03-report.md) and [`../baseline/database-test-baseline.md`](../baseline/database-test-baseline.md): 408 files, 6,147 tests, build, OpenAPI, schema check and 25/25 local smoke checks | Ordinary API RLS and production privileges were not established |
| 04 | Architecture & Environment Contract | [`prompt-04-report.md`](prompt-04-report.md): architecture/environment contracts, three diagrams, fresh 408-file / 6,147-test final run, all quality gates passed | Later migration, role, RLS, integrity, performance and recovery implementation remains |

## 2. Stage foundation deliverables

| Deliverable | State | Evidence |
|---|---|---|
| Repository and historical evidence baseline | COMPLETE | `baseline/repository-baseline.md`, `baseline/historical-evidence-index.md` |
| Database discovery baseline and ten findings | COMPLETE | `baseline/database-discovery-baseline.md`, `findings-register.md` |
| Approved 10-stage/40-prompt plan | COMPLETE; preserved unchanged | `master-plan.md` |
| Prompt checklist and progress tracking | COMPLETE; Prompt 04 recorded after verification | `master-checklist.md`, `progress-tracker.md` |
| Six inherited backend database dependencies | COMPLETE as tracked items; all remain open | `dependency-ledger.md` |
| Production verification inventory | COMPLETE as a tracker; 19/19 remain not verified | `production-verification-ledger.md` |
| Isolated local PostgreSQL test environment | VERIFIED | `baseline/isolated-database-environment.md`; two purpose-named test targets retained |
| Fresh full automated-test baseline | PASSED | Prompt 03 and fresh Prompt 04 root suite |
| Database architecture contract | COMPLETE | `baseline/database-architecture-contract.md` |
| Environment contract | COMPLETE | `baseline/database-environment-contract.md` |
| Architecture decision register | COMPLETE | `baseline/architecture-decision-register.md` |
| Architecture diagrams | COMPLETE | Current, proposed secure runtime and environment separation diagrams in architecture contract |
| Stage 01 final completion report | COMPLETE | This report |

## 3. Final fresh test evidence

The final full suite ran with explicit local process overrides and
`DB_TEST_CONFIRMATION=development`. The environment guard passed 3/3 checks.
The canonical preparation chain created
`campus_db_stage01_final_20261126` on `127.0.0.1:55432` (PostgreSQL 16.9), made
the local `auth.users` compatibility table, applied the 47 current migrations,
and seeded 3 roles, 31 permissions and 58 role-permission mappings. It did not
seed demo-tenant data.

| Suite | Files | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|---:|
| API | 188 | 3,481 | 3,481 | 0 | 0 |
| Database unit | 5 | 92 | 92 | 0 | 0 |
| Database integration | 32 | 489 | 489 | 0 | 0 |
| Web | 183 | 2,085 | 2,085 | 0 | 0 |
| Other configured suites | 0 | 0 | 0 | 0 | 0 |
| **TOTAL** | **408** | **6,147** | **6,147** | **0** | **0** |

The full root test workflow exited 0. It included the current API OpenAPI
contract tests. The Prompt 03 OpenAPI inventory records 237 operations; the
Prompt 04 full suite did not independently regenerate a separate route-count
report.

Read-only checks of the fresh target found 62 public tables, 59 RLS-enabled
tables, 225 RLS policies, one public-schema function, two public-schema
non-internal triggers, and 47 of 47 distinct migration rows/hashes. The four
named `education_platform_*` roles were non-login, had none of SUPERUSER,
CREATEDB, CREATEROLE, BYPASSRLS or REPLICATION, had no mutual membership edges,
and owned no user relations in that target. `runner` remained elevated and
owned prepared objects; its use does not prove normal API runtime RLS.

An initial Prompt 04 full-suite attempt against the retained Prompt 02 database
failed one platform-admin concurrency test due to an external active
administrator fixture. That database had the synthetic demo data recorded in
Prompt 03. It was not reset or cleaned. A new isolated target was provisioned,
and the complete root suite passed there. Both test targets were retained.

## 4. Final quality gates

| Gate | Final result | Evidence and limits |
|---|---|---|
| Environment safety | PASS | Guard passed 3/3; explicit local targets and distinct test database |
| Test preparation | PASS | Empty disposable target; 47 migrations applied; system seed only |
| Typecheck | PASS | All four configured workspace projects |
| Lint | PASS | All four configured workspace projects |
| API tests | PASS | 188 files / 3,481 tests |
| Database unit tests | PASS | 5 files / 92 tests |
| Database integration tests | PASS | 32 files / 489 tests |
| Web tests | PASS | 183 files / 2,085 tests |
| Full root test workflow | PASS | 408 files / 6,147 tests; no failures or skips |
| Build | PASS WITH WARNINGS | Supported local-auth development build; two dependency annotation warnings and one >500 kB chunk advisory |
| OpenAPI | PASS | Fresh API suite included passing OpenAPI contract tests; 237-operation inventory is carried from Prompt 03 |
| `db:check` | PASS WITH WARNINGS | Exit 0; same three migration timestamp-order warnings |
| Production/hosted verification | NOT VERIFIED | No remote database, Supabase, production data or production configuration contacted |

The plain build without an explicit web auth mode was rejected by the
production build guard. The documented native local-auth development build
(`VITE_AUTH_MODE=local VITE_BUILD_TARGET=development`) passed. The largest
reported JavaScript chunk was 818.62 kB (235.04 kB gzip); no like-for-like
comparison to Prompt 03's different build environment is claimed.

The `db:check` timestamp warnings involve 0030/0029, 0043/0042 and 0045/0044.
They are non-blocking for this gate and remain assigned to Stage 02. No
migration history was repaired.

## 5. Findings and dependencies carried forward

All **10/10** findings remain open or documented; Stage 01 completion resolves
none of them:

| Finding | Status after Stage 01 | Future assignment |
|---|---|---|
| DB-SEC-001 | OPEN — ordinary API Claim Bridge/RLS integration unproven | Stages 03–04 |
| DB-SEC-002 | OPEN — inherited PUBLIC TEMP and privileged grants need audit | Stage 03 |
| DB-MIG-001 | OPEN — timestamp warnings and numbering gap | Stage 02 |
| DB-MIG-002 | OPEN — unidentified historical development fingerprint | Stage 02 |
| DB-INT-001 | OPEN — three institution-matching relationships | Stage 05 |
| DB-INT-002 | OPEN — grade-history immutability | Stage 05 |
| DB-PERF-001 | OPEN — historical FK index candidates need measurement | Stage 07 |
| DB-OPS-001 | OPEN — production backup/recovery assurance | Stage 08 |
| DB-OPS-002 | OPEN — retention and orphan reconciliation | Stages 06 and 08 |
| DB-SCHEMA-001 | DOCUMENTED EXCEPTION — two SQL-owned tables | Stages 01–02 |

All **6/6** dependencies remain open. Nineteen production verification
requirements remain **NOT VERIFIED**. Local tests and source documentation do
not close production, provider, role, backup or recovery requirements.

## 6. Stage 02 prerequisites

Prompt 05 can safely begin with the following bounded handoff:

- Current SQL source: `packages/database/drizzle/`.
- Migration runner: `packages/database/migrate.mjs`.
- Journal and snapshots: `packages/database/drizzle/meta/_journal.json` and
  `packages/database/drizzle/meta/`.
- Legacy hash alias source: `packages/database/migration-hash-aliases.mjs`;
  one current alias is mapped to `0041_notification_retry_scheduling`.
- Current source inventory: 47 SQL files, 47 journal entries, 35 snapshots.
- `db:check` warnings: timestamp-order warnings for 0030, 0043 and 0045.
- Numbering gap: 0033 to 0035; do not infer an intended migration 0034.
- Historical development fingerprint: unresolved and not inspected during
  Prompt 04; do not guess its identity.
- Fresh local verification path: guarded, explicit loopback-only
  `test:prepare` flow; the new test target has a verified fresh 47-migration
  installation.
- Required next evidence: journal order/hash/alias behavior, fresh-install
  sentinels, representative historical upgrade and existing-data compatibility.
- Safety boundary: do not edit applied migrations, modify development history,
  contact production, create a migration, or run Stage 02 repair before Prompt
  05 is separately authorized.

No Stage 02 investigation or migration implementation was started.

## 7. Safety and Git

- Frontend source, backend business logic, schema sources, migrations, roles,
  RLS policies, constraints, indexes and dependencies were not changed.
- Existing migration files ran only against the new disposable local target.
- The existing development database was not connected to or modified.
- No cluster-level role definitions, attributes or memberships were changed;
  role metadata was read-only checked. Database test fixtures remained scoped
  to the disposable target.
- No remote database, production data, Supabase project, storage provider,
  email provider or real communication was contacted.
- No environment secrets were changed or exposed; no deployment occurred.
- Initial and final branch: `main`.
- Initial and final HEAD:
  `445b9e3271428efd55af4698a402d9490ccc6f59`.
- Initial working tree was clean; final changes are authorized documentation
  only. No staged changes or unexpected modifications remain.
- No Git mutation was performed.

## 8. Final progress and readiness

| Metric | Status |
|---|---|
| Completed prompts | 4/40 |
| Remaining prompts | 36/40 |
| Cumulative progress | 10% |
| Completed stages | 1/10 |
| Remaining stages | 9/10 |
| Stage 01 | COMPLETE |
| Stage 02 | READY; NOT STARTED |
| Next prompt | 05/40 — Migration Chain & Journal Audit |
| Database implementation | IN PROGRESS |
| Production readiness | NOT APPROVED |

STAGE 01/10 — DATABASE FOUNDATION & BASELINE — COMPLETE

READY FOR STAGE 02 — MIGRATION INTEGRITY

READY FOR PROMPT 05/40 — MIGRATION CHAIN & JOURNAL AUDIT
