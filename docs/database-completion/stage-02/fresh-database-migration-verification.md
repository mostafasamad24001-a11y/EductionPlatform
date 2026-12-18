# Fresh Database Migration Verification — Prompt 07/40

**Prompt status:** COMPLETE. The fresh migration and source-to-runtime consistency gates passed after separately authorized schema reconciliation.
**Fresh migration execution:** PASS on the isolated local target.  
**Prompt 08 readiness:** READY; not started.
**Date:** 2026-11-26.

## Executive result

The repository's existing custom runner applied all 47 current journal entries to a new local PostgreSQL 16.9 database. Its 47 ledger hashes matched the source and the repeat run skipped all 47. Initial catalog comparison found DB-SCHEMA-002: the migration-defined `assessment_questions.question_version_id` was absent from Drizzle source.

After separate user authorization, the Drizzle schema and API query mapping were reconciled without changing migration history. A second fresh local target then passed a full source-to-runtime comparison: all 60 Drizzle tables and 569 Drizzle columns matched, with the two SQL-owned tables adding the expected 27 columns. No missing or extra tables or columns remained. The 32-file database suite passed 490 tests, and all 11 focused assessment API test files passed 111 tests.

The affected historical development database remains prohibited from upgrades. A clean fresh ledger does not resolve its unknown migration fingerprint. No production database, Supabase project, or remote provider was contacted.

## Environment and target

| Item | Verified result |
|---|---|
| PostgreSQL | 16.9 |
| Server | Local loopback, `127.0.0.1:55432` |
| Disposable database | `campus_db_fresh_prompt07_20261126` |
| Database owner | Existing local role `runner` |
| Preparation/migration role | Existing local `runner`; superuser, createdb, createrole, and bypass-RLS attributes |
| Creation | New target created by the canonical guarded local preparation command on 2026-11-26; exact creation time was not retained |
| Starting application schema | No public application tables, app functions, app triggers, app RLS policies, or Drizzle migration ledger before the canonical bootstrap |
| Bootstrap prerequisite | Existing local preparation created `auth` schema and empty `auth.users`; no extension or PostgreSQL role was created |
| Protected development database | Not used as a migration, seed, or test target |
| Production and hosted access | Not attempted |
| Cluster-wide role safety | No executable role DDL in the migration/initialization paths reviewed; before/after role and membership snapshots were identical |
| Cleanup | Fresh evidence database preserved for later authorized work; no database dropped |

The canonical environment guard verified distinct local targets before mutation. The complete connection values are intentionally not recorded.

## Migration execution and ordering

| Metric | Expected | Actual | Result |
|---|---:|---:|---|
| Canonical SQL migration files | 47 | 47 | PASS |
| Journal entries | 47 | 47 | PASS |
| Initially applied | 0 | 0 | PASS |
| Pending before run | 47 | 47 | PASS |
| Successfully applied on first run | 47 | 47 | PASS |
| Failed migrations | 0 | 0 | PASS |
| First-run skips | 0 | 0 | PASS |
| Final ledger records | 47 | 47 | PASS |
| Unknown/duplicate/missing ledger hashes | 0 | 0 | PASS |

Canonical command:

```sh
DATABASE_URL=<fresh-disposable-target> \
DATABASE_MIGRATION_URL=<same-fresh-disposable-target> \
pnpm --filter @education-template/database run db:migrate
```

The actual command reported `Done: 47 applied, 0 skipped (already applied)`. The second execution reported `Done: 0 applied, 47 skipped (already applied)`. The detailed per-migration expected/observed hashes are in [`fresh-migration-ledger-reconciliation.md`](fresh-migration-ledger-reconciliation.md).

The custom runner followed journal-array order. Duplicate timestamps at 0029/0030, decreasing timestamps at 0043 and 0045, and the missing 0034 number did not stop this fresh execution. The missing number remains a numbering gap; no 0034 file was created. `db:check` exited 0 with the three known timestamp warnings. DB-MIG-001 remains open for compatibility and upgrade verification.

The fresh ledger contains 47 current recognized hashes, including 0041's runner UTF-8 string hash. No separate alias row was added. The unidentified hash in the historical development ledger did not appear here; this does not resolve DB-MIG-002 or approve an upgrade of that database.

## Resulting objects and consistency

The complete actual column-name inventory and counts are in [`fresh-database-schema-catalog.md`](fresh-database-schema-catalog.md).

| Category | Expected from current source | Fresh actual | Result |
|---|---:|---:|---|
| Application tables | 60 Drizzle + 2 intentional SQL-owned | 62 | PASS |
| Columns | 569 Drizzle + 27 SQL-owned = 596 | 596 | PASS |
| Primary keys | 62 | 62 | PASS |
| Foreign keys | 157 | 157 | PASS |
| Unique constraints | 9 | 9 | PASS |
| CHECK constraints | 165 | 165 | PASS; all validated |
| Indexes | 246 | 246 | PASS; all valid and ready |
| Unique indexes | 176 | 176 | PASS |
| RLS-enabled application tables | 59 | 59 | PASS structurally; none forced |
| RLS policies | 225 | 225 | PASS structurally |
| Functions | 16 | 16 | PASS |
| Triggers | 2 | 2 | PASS |
| Public enum types | 1 | 1 | PASS |

### DB-SCHEMA-002 resolution

- **Severity:** MEDIUM; resolved locally, production verification not performed.
- **Evidence:** Migration 0036 defines nullable `question_version_id`, its foreign key to `question_versions(id)` with `ON DELETE SET NULL`, and its index. The Drizzle declaration now models these objects. The fresh comparison reports 569 source columns and 569 actual columns across 60 Drizzle tables; no column or table differences remain after excluding the two documented SQL-owned tables.
- **Application mapping:** The assessment-question repository now returns the actual stored version reference rather than aliasing the assessment question ID as `question_version_id`.
- **Verification:** Fresh migrations on a new disposable target; live database test confirmed reference persistence and that deleting the referenced version sets the column to NULL.
- **Authorization:** Source changes were made only after separate user authorization. No migration SQL, journal, ledger, or runner was changed.

The only intentionally SQL-owned application tables remain `attendance_alerts` and `attendance_risk_policies`; both were created and structurally verified. No other missing or unexpected application table was observed.

## Security objects and limitations

- 59 public application tables have RLS enabled; none has FORCE RLS.
- 225 live policies were observed: 57 SELECT, 56 INSERT, 56 UPDATE, and 56 DELETE. The no-policy RLS tables are `institutions` and `platform_administrators`; `permissions`, `role_permissions`, and `roles` are the three no-RLS global reference tables.
- 15 helper functions are in `app_security`; the sixteenth is `public.audit_logs_append_only_fn`. Four helpers are `SECURITY DEFINER` and have `search_path=pg_catalog, pg_temp`. All 16 are owned by local `runner`.
- Both expected triggers exist and are enabled: the audit append-only trigger and the institution default-year trigger.
- The catalog proves object installation only. It does not prove restricted-role behavior, ordinary API runtime RLS, or production RLS. The Claim Bridge and restricted runtime work remain assigned to their later stages.
- The installed extension is `plpgsql`; no `pgcrypto` extension was installed. PostgreSQL 16 provides `gen_random_uuid()` as a built-in.

## Initialization and application compatibility

- Canonical system seed succeeded: 3 system roles, 31 permissions, and 58 role-permission mappings.
- The canonical local demo seed was run repeatedly; counts were identical. It created synthetic local users and domain fixtures only. The final test cleanup was followed by another seed run; the final counts matched the first run, including 8 application/auth users and 4 audit rows.
- The application started against this fresh database with local authentication and storage, while external email and notification providers and the worker were disabled.
- The bounded local smoke suite passed all 25 checks: liveness, readiness, unauthorized guard, web root, three local personas, identity/tenant behavior, representative academic and assessment/assignment/grade/notification/announcement queries, platform-admin paths, negative authorization cases, token validation, refresh, and logout.
- The health endpoint returned HTTP 200 and readiness returned HTTP 200. The local process was stopped; ports 3317 and 5357 were confirmed released. The existing Replit “Start application” workflow was not restarted or stopped.
- One initial smoke invocation stopped before issuing requests because `AUTH_MODE=local` was not passed into that shell. It was corrected and the full 25-check run passed.

## Checks, warnings, and scope

| Check | Result |
|---|---|
| `pnpm --filter @education-template/database run local:env:check` | Original Prompt 07 run passed. In the reconciliation shell, the unmodified ambient environment failed local-target validation (development URL was not loopback-local; test URL absent); all verification commands used explicit, command-scoped loopback targets and passed the fail-closed test-target guard. |
| `pnpm --filter @education-template/database run db:migrate` | PASS; 47 applied |
| Same migration command a second time | PASS; 47 skipped, 0 applied |
| `pnpm --filter @education-template/database run db:check` | Exit 0; three existing timestamp warnings |
| `pnpm --filter @education-template/database run test` | PASS; 5 files, 92 tests |
| `pnpm --filter @education-template/database run db:test` | PASS; 32 files, 490 tests |
| Focused assessment API tests | PASS; 11 files, 111 tests |
| Database and API typechecks | PASS |
| Database and API lint | PASS |
| Fresh source-to-runtime table/column comparison | PASS; 60 Drizzle tables, 569 Drizzle columns, no missing/extra tables or columns |
| Existing local application smoke | PASS; 25 checks before reconciliation; not rerun after the source change |
| Test fixture cleanup | PASS; complete database integration suite finished successfully |

Across the new verification runs, **693 tests passed and 0 failed** (92 database package, 490 database integration, 111 assessment API). The full API repository suite exceeded a 180-second limit and was stopped; all 11 assessment-specific test files passed. The local database integration role was privileged and is not restricted-role security evidence.

`db:check` warned about duplicate timestamps for 0029/0030 and decreasing timestamps for 0043 and 0045. The checked-in custom runner's journal-array execution was verified; compatibility with timestamp-based migration tooling and existing-database upgrade behavior remains open.

## Schema fingerprint and migration-source preservation

- Schema-only dump: 6,761 lines; SHA-256 `8af3448991dba8623cb518ddfd11b60a5cd450a7e5ae75d859eef6c8a47bc96e`.
- Canonical migration source inventory: 47 SQL files, 35 snapshots, journal and alias file; 84 files total.
- Pre/post raw source-tree SHA-256: `e3aabc20989c973f72c123fd5590eef1f68822aa4992f1b92e5a6b2a33e051c4`.
- Pre/post runner SQL-tree SHA-256: `7973caa5bc92396cf3c0eac536307533f6d4957f3fe64934dafd2c2282d5940c`.
- No migration SQL, journal, snapshot, migration runner, or dependency was changed. The Drizzle schema declaration was updated under separate authorization; migration-source fingerprints remain unchanged.

## Safety, resources, and remaining approvals

- The original Prompt 07 target and the new post-reconciliation target `campus_db_prompt07_reconcile_20261126c` are preserved local evidence databases; neither is production or the existing development database.
- The failed unseeded reconciliation test target was removed after verifying its disposable identity. Migration-runner tests created and cleaned their own scratch databases.
- No shared PostgreSQL roles or memberships changed; the captured before/after snapshot matched.
- The protected development database and its historical ledger were not used or modified. Production, Supabase, remote storage, and real notification/email providers were not contacted.
- No credentials were recorded. No Git command was run to change refs, index, or history; no deployment or production action occurred.
- Initial Git state was clean on `main`, HEAD `cc722c05590ace74d2637f54a46b87cbb850623`. Final inspection reports `main` at HEAD `e0ce51ca72e46ccf7301038e5fd48698912a2a8a`, with `gitsafe-backup/main` aligned. The workspace records a Replit Agent commit titled “Refactor assessment repository logic and update documentation”; I did not run a Git command to create it. Two final report-only edits remain uncommitted. An earlier local port-exposure step added `exposeLocalhost = true` under port 5357; it is not an uncommitted final change.
- The original and post-reconciliation evidence databases are preserved; the temporary failed-test target was removed after confirming its disposable identity. The reproducible procedure and safe cleanup boundary are in [`fresh-database-reproduction.md`](fresh-database-reproduction.md).

## Prompt 08 and 09 handoff

**Prompt 08 is READY but remains unstarted.** The separate source reconciliation and full fresh source-to-runtime comparison are complete. Prompt 08 must preserve the historical development database restriction and unknown fingerprint, use only new or approved synthetic targets, rehearse representative migration states and failure/retry/locking behavior, and test unknown/duplicate/out-of-order ledger cases. Do not infer that a clean fresh ledger resolves the historical unknown.

Prompt 09 should retain the evidence-backed work for timestamp-tool compatibility (DB-MIG-001), unknown-entry handling (DB-MIG-003), snapshot-chain behavior (DB-MIG-004), the 0041 alias test gap (DB-MIG-005), and any separately authorized source reconciliation. Do not implement these changes in this report.

## Program status

| Metric | Status |
|---|---|
| Completed prompts | 7/40 |
| Remaining prompts | 33/40 |
| Cumulative progress | 17.5% |
| Stage 02 progress | 3/5 prompts complete (60%) |
| Current prompt | 08/40 — ready; not started |
| Prompt 07 | COMPLETE |
| Prompt 08 | READY; not started |
| Existing database upgrade | NOT APPROVED |
| Production verification | 0/19; NOT APPROVED |

The original Prompt 07 report recorded the mismatch; a separately authorized schema reconciliation and fresh full comparison resolved it locally. Production verification remains separate. See [`prompt-07-report.md`](prompt-07-report.md) for the completion decision.
