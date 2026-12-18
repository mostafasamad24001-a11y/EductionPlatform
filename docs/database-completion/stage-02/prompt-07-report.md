PROMPT 07/40 — COMPLETE

# Prompt 07/40 — Fresh Database Migration Verification

**Fresh migration execution:** PASS on an independent local disposable database.  
**Prompt 07 overall gate:** PASSED after separately authorized schema reconciliation and a fresh full comparison.
**Prompt 08 readiness:** READY; Prompt 08 was not started.
**Historical development database upgrade:** NOT APPROVED.  
**Production readiness:** NOT APPROVED; production verification remains 0/19.

## 1. Executive summary

The custom migration runner applied all 47 current journal entries to a new local PostgreSQL 16.9 database. All 47 ledger fingerprints matched under the runner's UTF-8 string hash contract, and the second run safely skipped all 47. The catalog contains the expected 62 application tables, 596 columns, 157 foreign keys, 165 validated CHECK constraints, 246 valid/ready indexes, 59 RLS-enabled tables, 225 policies, 16 functions, and 2 triggers. The two intentional SQL-owned attendance tables remain unchanged.

The first full comparison found that migration 0036's nullable `assessment_questions.question_version_id` column was missing from the Drizzle declaration. After the user separately authorized reconciliation, the Drizzle schema was updated without modifying migration history. A second, newly created fresh target then passed the full source-to-runtime comparison: 60 Drizzle tables and 569 Drizzle columns matched exactly, plus the two documented SQL-owned tables and their 27 columns. No missing or extra tables or columns remained.

The 32-file database integration suite passed all 490 tests after canonical system seeding. Database package tests passed 92 tests; all 11 focused assessment API files passed 111 tests; typechecks and lint passed. The earlier local application smoke test passed 25/25 before the schema/API correction; it was not rerun afterward. Prompt 07 is **COMPLETE**. Prompt 08 is **READY but not started**.

## 2. Entry gate, starting state, and safety

- Verified Prompt 06's exact `PROMPT 06/40 — COMPLETE` and `READY FOR PROMPT 07/40` markers and its unresolved-provenance restrictions. Prompt 05/06 readiness permits only an independent fresh target.
- Initial branch: `main`; initial HEAD: `cc722c05590ace74d2637f54a46b87cbb850623`; initial working tree: clean.
- Canonical source inventory before migration execution: 47 SQL migrations, 35 snapshots, journal and alias file (84 total).
- Local PostgreSQL was verified available at `127.0.0.1:55432`, version 16.9. No remote database, Supabase, production service, hosted storage, or provider was contacted.
- New disposable target: `campus_db_fresh_prompt07_20261126`. Existing local `runner` was the preparation/migration role and has superuser, createdb, createrole, and bypass-RLS attributes.
- Post-reconciliation verification target: `campus_db_prompt07_reconcile_20261126c`, created only after separate user authorization. The prior incomplete test target was removed after focused verification; the successful reconciliation target is preserved.
- Bootstrap: the canonical local prepare flow created the new database and `auth.users` compatibility objects. Before migrations, public had no application tables, functions, triggers, policies, or Drizzle ledger; `auth.users` was empty. No manual schema patch or extension was added.
- Reviewed executable migration/initialization paths for cluster-wide role changes. No role DDL was executed; the before/after cluster role/membership snapshots were identical.
- Existing `education_platform_dev` and its unknown history were not used, modified, or upgraded. Production was not accessed.
- No secrets were emitted or recorded. Provider integrations and outbound communications were disabled for local application verification.

## 3. Migration execution

Canonical command:

```sh
DATABASE_URL=<fresh-disposable-target> \
DATABASE_MIGRATION_URL=<same-fresh-disposable-target> \
pnpm --filter @education-template/database run db:migrate
```

| Metric | Expected | Actual | Status |
|---|---:|---:|---|
| Canonical SQL files | 47 | 47 | PASS |
| Journal entries | 47 | 47 | PASS |
| Initially applied | 0 | 0 | PASS |
| Pending | 47 | 47 | PASS |
| Applied on first execution | 47 | 47 | PASS |
| Failed | 0 | 0 | PASS |
| Skipped on first execution | 0 | 0 | PASS |
| Final ledger records | 47 | 47 | PASS |

First run: `Done: 47 applied, 0 skipped (already applied)`. No required migration was skipped and no SQL execution failure occurred.

The runner followed journal-array order. The 0033→0035 numeric gap remained a gap; no migration 0034 was created. Duplicate timestamps for 0029/0030 and decreasing timestamps for 0043/0045 did not disrupt the verified custom-runner execution. `db:check` exited 0 but emitted the three known timestamp warnings; the warning does not prove that timestamp-based tooling is compatible.

## 4. Ledger reconciliation

- Ledger location: `drizzle.__drizzle_migrations`.
- Current source/journal identities: 47.
- Observed rows: 47; distinct hashes: 47.
- Ordered runner hash matches: 47/47.
- Missing, duplicate, unknown, or extra hashes: 0.
- Migration 0041 matches the runner's UTF-8 string hash; its declared alias is the same hash in this checkout, so it adds no separate ledger identity.
- Fresh historical-unknown-hash count: 0. This clean new ledger does not explain the historical development database's unknown fingerprint and does not resolve DB-MIG-002.

See [`fresh-migration-ledger-reconciliation.md`](fresh-migration-ledger-reconciliation.md) for every migration's journal index and expected/observed digest.

## 5. Fresh schema and consistency gate

| Object | Historical observation | Current-source expectation | Fresh actual | Result |
|---|---:|---:|---:|---|
| Application tables | 62 | 60 Drizzle + 2 SQL-owned | 62 | PASS |
| Columns | 596 | 569 Drizzle + 27 SQL-owned = 596 | 596 | PASS |
| Primary keys | 62 | 62 | 62 | PASS |
| Foreign keys | 157 | 157 | 157 | PASS |
| Unique constraints | 9 | 9 | 9 | PASS |
| CHECK constraints | 165 | 165 | 165 | PASS; all validated |
| Indexes | 246 | 246 | 246 | PASS; all valid/ready |
| Unique indexes | 176 | 176 | 176 | PASS |
| RLS-enabled tables | 59 | 59 | 59 | PASS structurally; none forced |
| RLS policies | 225 | 225 | 225 | PASS structurally |
| Functions | 16 | 16 | 16 | PASS |
| Triggers | 2 | 2 | 2 | PASS |
| Public enum types | 1 | 1 | 1 | PASS |

There are 60 Drizzle-owned tables and exactly two additional, intentional SQL-owned tables: `attendance_alerts` and `attendance_risk_policies`. No application table is missing. The complete comparison found no missing or extra columns in any Drizzle-owned table; `assessment_questions.question_version_id` appears in both the source declaration and fresh database.

### DB-SCHEMA-002 — resolved locally

Migration `0036_prompt1_question_bank.sql` defines nullable UUID column `assessment_questions.question_version_id`, a foreign key to `question_versions(id)` with `ON DELETE SET NULL`, and its index. Following separate user authorization, the source declaration now models all three exactly. The API repository no longer aliases the assessment question's own ID as a question-version ID, and its insertion types now use the canonical schema type.

| Required classification | Result |
|---|---|
| Severity | MEDIUM |
| Fresh migration execution blocker | No; the canonical migration command succeeded |
| Prompt 07 completion blocker | **No; full source-to-runtime comparison passes** |
| Local implementation status | **RESOLVED** |
| Production verification | NOT VERIFIED; no production target was inspected |
| Migration history | Unchanged; no migration file, journal, or ledger row was edited |
| Verification | Fresh 47-migration target; 60 Drizzle tables/569 columns; zero table/column mismatches; live FK `ON DELETE SET NULL` test passed |

The normalized column inventory, all table names, SQL-owned definitions, security objects, and schema-only fingerprint are recorded in [`fresh-database-schema-catalog.md`](fresh-database-schema-catalog.md).

## 6. Security and structural objects

- Schemas: `app_security`, `auth`, `drizzle`, `public`.
- RLS: 59 public application tables enabled, no forced-RLS tables, 225 policies. Commands: 57 SELECT, 56 INSERT, 56 UPDATE, 56 DELETE. The zero-policy RLS tables are `institutions` and `platform_administrators`; the global tables without RLS are `permissions`, `role_permissions`, and `roles`.
- Functions: 15 `app_security` helpers and `public.audit_logs_append_only_fn`; all are owned by `runner`. Four helpers are SECURITY DEFINER and have `search_path=pg_catalog, pg_temp`.
- Triggers: enabled `audit_logs_append_only_trigger` and `institution_configs_default_year_current`.
- Public enum: `academic_year_lifecycle_status`. Extension: `plpgsql` only; no `pgcrypto`.
- SQL-owned attendance tables: both created, with expected columns, constraints, indexes, and four tenant policies each.

These are structural catalog checks. No final restricted runtime role was implemented, and no claim is made that normal API requests or production connections enforce these policies.

## 7. Repeat run and schema fingerprint

The canonical migration command was run a second time against the same target:

| Metric | First run | Second run | Result |
|---|---:|---:|---|
| Command exit | 0 | 0 | PASS |
| Newly applied migrations | 47 | 0 | PASS |
| Skipped as already applied | 0 | 47 | PASS |
| Ledger rows | 47 | 47 | PASS |
| Unexpected duplicate effects | 0 | 0 | PASS |
| Schema count changes | — | 0 | PASS |

All canonical migration source fingerprints remained unchanged. Pre/post raw migration-tree digest: `e3aabc20989c973f72c123fd5590eef1f68822aa4992f1b92e5a6b2a33e051c4`; runner SQL-tree digest: `7973caa5bc92396cf3c0eac536307533f6d4957f3fe64934dafd2c2282d5940c`.

A `pg_dump --schema-only --no-owner --no-privileges --no-comments` artifact had 6,761 lines and SHA-256 `8af3448991dba8623cb518ddfd11b60a5cd450a7e5ae75d859eef6c8a47bc96e`. The schema dump was temporary; the persistent catalog and reproduction instructions are checked in.

## 8. Initialization, tests, and application compatibility

### Seeds

- System seed passed: 3 roles, 31 permissions, 58 mappings.
- Synthetic local demo seed ran repeatedly with identical counts. The final seed after integration-test cleanup matched the original counts. It used no real user data.

### Current targeted tests

| Command/suite | Result |
|---|---|
| `pnpm --filter @education-template/database run test` | 5 files; 92 passed |
| `pnpm --filter @education-template/database run db:test` | 32 files; 490 passed |
| Focused assessment API suite | 11 files; 111 passed |
| Database and API typechecks | PASS |
| Database and API lint | PASS |
| `pnpm --filter @education-template/database run db:check` | Exit 0; three known journal timestamp warnings |
| Fresh source-to-runtime table/column comparison | 60 Drizzle tables and 569 columns; no missing/extra tables or columns |
| Combined new verification checks | 693 tests passed (92 package + 490 database + 111 assessment API); 0 failed |

All database integration targets were guarded local disposable targets. The full integration suite's system role/permission seed was applied only to the new disposable target. Test cleanup was verified by successful suite completion. The prior incomplete test target was removed; the successful fresh target remains available for reproduction.

### Local application smoke

The API and web app were started with the fresh database, local authentication and storage, notifications/email disabled, and no background notification worker. Liveness and readiness returned HTTP 200. The local smoke script passed 25 checks covering local admin/teacher/student personas, authentication/authorization, representative academic and assessment/assignment/grade/notification/announcement paths, and refresh/logout. The process was stopped and its test ports were confirmed released. The existing Replit workflow was not restarted.

An initial smoke command stopped before issuing requests because the shell invocation omitted `AUTH_MODE=local`; the correctly scoped rerun passed all 25 checks.

The full API repository suite exceeded the 180-second command limit and was stopped; the 11 assessment-specific test files passed. Restricted-role RLS and production RLS were not tested.

The unmodified ambient environment check did not pass its local-target gate because the configured development URL was not loopback-local and no test URL was configured. No migration/test command used that target: every migration and test command in this reconciliation run was scoped to explicit loopback-local URLs, and the canonical fail-closed test-target guard accepted the distinct disposable database. No remote connection was attempted.

## 9. Findings, warnings, and upgrade boundary

- **DB-SCHEMA-002 — MEDIUM, RESOLVED LOCALLY:** the Drizzle declaration now models the migration-defined `assessment_questions.question_version_id`, FK delete action, and index. A fresh full table/column comparison found no mismatch; a database integration test confirmed the stored reference and `ON DELETE SET NULL`. Production verification remains unperformed.
- **DB-MIG-001 — MEDIUM, OPEN:** fresh journal order passed; three timestamp warnings and the numbering gap remain; existing upgrade and timestamp-tool compatibility are not established.
- **DB-MIG-002 — MEDIUM, OPEN:** clean fresh ledger has no unknown hash, but the historical development database's unknown row remains unresolved. Keep that database upgrade-blocked.
- **DB-MIG-003 — MEDIUM, OPEN:** unknown ledger entry handling remains a runner control gap for later hardening.
- **DB-MIG-004 — MEDIUM, OPEN:** missing snapshot predecessor references remain unverified for schema generation.
- **DB-MIG-005 — LOW, OPEN:** focused migration tests pass, but the 0041 test still does not prove support for a distinct historical digest.
- **DB-SCHEMA-001 — DOCUMENTED EXCEPTION, verified locally:** the two SQL-owned attendance tables were created and structurally verified; do not convert them to Drizzle-owned tables.
- **Non-blocking tool warnings:** `db:check` exits 0 with the known timestamp-order warnings.

Fresh database installation success does not establish safe upgrades of existing databases. The affected historical upgrade remains NOT APPROVED. Hosted/production compatibility remains unverified.

## 10. Resource, safety, and Git report

| Question | Result |
|---|---|
| Disposable database created | YES — Prompt 07's original fresh target and one new post-reconciliation target; both preserved |
| Additional reconciliation database | YES — one temporary failed-test target, removed after confirming it was the disposable target created in this run |
| Additional migration-test scratch databases | YES — created/cleaned by the integration test suite |
| Separate PostgreSQL cluster created | NO |
| Existing migrations applied | YES — only to the named disposable target |
| Synthetic fixtures created | YES — local demo and isolated test fixtures |
| Existing development database modified | NO |
| Historical migration ledger changed | NO |
| Existing shared PostgreSQL roles changed | NO; before/after snapshot identical |
| Production/Supabase contacted | NO |
| Real notifications/email sent | NO |
| Frontend source modified | NO |
| Backend query source modified | YES — removed incorrect question-version ID alias |
| Drizzle schema source modified | YES — separate user authorization for column, FK, and index mapping |
| Migration SQL, journal, snapshots, or runner modified | NO |
| Database integration test modified | YES — checks reference persistence and `ON DELETE SET NULL` |
| Dependencies or environment secrets modified | NO |
| Documentation modified | YES |
| Deployment performed | NO |

Initial branch/HEAD were `main` / `cc722c05590ace74d2637f54a46b87cbb850623`. Final inspection reports branch `main` and HEAD `e0ce51ca72e46ccf7301038e5fd48698912a2a8a`, with `gitsafe-backup/main` aligned to that commit. The workspace records a Replit Agent commit titled “Refactor assessment repository logic and update documentation”; I did not run a Git command to create or change refs. Two final report-only edits remain uncommitted. An earlier local port-exposure step added `exposeLocalhost = true` under port 5357; it is not an uncommitted final change. No database target or provider value was recorded.

## 11. Persistent documents

- [`fresh-database-migration-verification.md`](fresh-database-migration-verification.md)
- [`fresh-database-schema-catalog.md`](fresh-database-schema-catalog.md)
- [`fresh-migration-ledger-reconciliation.md`](fresh-migration-ledger-reconciliation.md)
- [`fresh-database-reproduction.md`](fresh-database-reproduction.md)
- Updated `migration-risk-register.md`, `findings-register.md`, `dependency-ledger.md`, `production-verification-ledger.md`, `master-checklist.md`, `progress-tracker.md`, and `README.md`.

## 12. Program position and Prompt 08 handoff

Progress is **7/40 prompts (17.5%)**, with Stage 02 at **3/5 (60%)**. Prompt 07's fresh-installation and source-to-runtime gates pass. Prompt 08 is READY but remains not started; it requires its own user instruction. The historical development database remains upgrade-blocked because DB-MIG-002 is unresolved. Stage 02 remains incomplete, and production readiness remains NOT APPROVED.

PROMPT 07/40 — COMPLETE
FRESH DATABASE MIGRATION VERIFICATION — PASS
AFFECTED HISTORICAL DATABASE UPGRADE — NOT APPROVED
READY FOR PROMPT 08/40 — EXISTING DATABASE UPGRADE VERIFICATION
