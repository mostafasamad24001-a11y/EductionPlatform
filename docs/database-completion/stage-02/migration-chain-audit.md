# Migration Chain & Journal Audit — Prompt 05/40

**Audit date:** 2026-11-26 (Asia/Baghdad)
**Status:** COMPLETE — source and local ledger audit; findings remain open.
**Production readiness:** NOT APPROVED.
**Prompt 06 correction:** The 0041 hash and alias overlap below were recalculated
with the actual runner algorithm; see the Prompt 06 forensic report.
**Scope:** Read-only repository, Git history, local PostgreSQL migration metadata,
static migration integrity check and documentation. No migration or migration
test that mutates a database was run.

## Executive result

The current repository contains 47 canonical SQL migration files, 47 unique
journal entries and 35 snapshots. File/journal matching is one-to-one; there
are no duplicate tags/indexes or unregistered SQL files. The runner is custom
and uses journal-array order plus SHA-256 file-content identity, a dedicated
historical hash alias, a single reserved PostgreSQL session, a session
advisory lock and one transaction per migration including its ledger row.

The known timestamp irregularities are confirmed. They do not change the
custom runner's source order, because that runner iterates the journal array
without sorting. They remain a compatibility risk for timestamp-based Drizzle
tooling: the actual `db:check` output warns that a later-in-array migration may
be skipped if an earlier row with a greater timestamp is already applied.
Prompt 05 did not execute a migration or a historical upgrade.

The explicitly read-only local development ledger contains 48 unique rows:
47 current runner-hash matches and one unidentified hash. The declared 0041
alias equals the current runner hash; there is no distinct alias-only local
row. The unknown is not attributed to migration 0034. Source inspection
confirms the custom runner silently ignores unknown hashes when selecting
pending current migrations. This is a control gap, not proof that the unknown
row caused schema damage.

The 35 snapshot files have unique IDs, but two `prevId` values do not match any
current snapshot. This does not affect the custom SQL runner, which does not
read snapshots. Drizzle schema-generation behavior was not exercised because
generation may create or modify migration metadata.

No in-scope blocker prevented completion of the audit. The findings, risks,
limits and handoffs are recorded for Prompts 06–09. The audit is ready for
Prompt 06 only; it does not complete Stage 02 or approve production.

## 1. Verified entry requirements and repository state

Stage 01 reports were read from their persistent paths. Verified markers:

- `PROMPT 04/40 — COMPLETE`
- `STAGE 01/10 — DATABASE FOUNDATION & BASELINE — COMPLETE`
- `READY FOR STAGE 02 — MIGRATION INTEGRITY`
- `READY FOR PROMPT 05/40 — MIGRATION CHAIN & JOURNAL AUDIT`

The approved plan, checklist, progress tracker, findings and dependency
registers, architecture/environment contracts and fresh database test baseline
were also reviewed. The plan remains unchanged.

| State | Initial | Final |
|---|---|---|
| Repository root | `/home/runner/workspace` | Same |
| Branch | `main` | `main` |
| HEAD | `316aa31615a5a003418c472e478197bd714fcc4f` | Same |
| Working tree | Clean | Documentation changes only |
| Staged changes | None | None |
| Migration/product source changes | None | None |
| Prior Stage 01 report HEAD | `445b9e3271428efd55af4698a402d9490ccc6f59` | Current source was compared read-only |

Read-only `git diff` between the Prompt 04 starting HEAD and current HEAD found
no changes to migration SQL, the journal, snapshots, runner or alias module.
The intervening commit changed database-completion documentation only. No
fetch, branch change, staging or Git history mutation occurred.

## 2. Canonical sources and migration inventory

| Concern | Canonical source |
|---|---|
| SQL migrations | `packages/database/drizzle/*.sql` |
| Journal | `packages/database/drizzle/meta/_journal.json` |
| Snapshot metadata | `packages/database/drizzle/meta/*_snapshot.json` |
| Custom migration runner | `packages/database/migrate.mjs` |
| Historical hash aliases | `packages/database/migration-hash-aliases.mjs` |
| Static check | `corepack pnpm run db:check` → `drizzle-kit check` |
| Runner process/integration tests | `packages/database/tests/migrate-runner.db.test.ts` |
| Historical migration-state suites | `packages/database/tests/announcements-migration.db.test.ts`, `packages/database/tests/audit-migration.db.test.ts` |
| SQL ownership registry/test | `packages/database/src/security/tenant-ownership.ts`, `packages/database/src/security/tenant-ownership.test.ts` |

Journal metadata is version `"7"`, dialect `"postgresql"`, with 47 entries.
Each entry has `idx`, `version`, millisecond `when`, `tag`, and
`breakpoints=true`. All tags have exactly one corresponding SQL file. The
runner consumes `tag`, `when`, and array position; it does not validate or use
the journal `idx`, `version`, `dialect`, or `breakpoints` fields.

There is no `0034` SQL file or journal entry. Both the migration number and
journal index 34 are absent. Current entries otherwise have unique tags and
unique indices. The custom runner discovers migration files through journal
tags rather than scanning all SQL files; the independent static audit and
existing consistency test identify no orphan SQL files.

The complete 47-row purpose/object/risk and SHA-256 inventory is in
[`migration-catalog.md`](migration-catalog.md). The per-migration local
reconciliation is in [`migration-reconciliation-matrix.md`](migration-reconciliation-matrix.md).

## 3. Journal order and timestamp findings

The custom runner loops through `journal.entries` in array order. It does not
sort on `idx`, filename or timestamp. The SQL filename is derived from each
entry's `tag`. Array order is therefore the custom runner's execution order.
The numeric `idx` currently follows the tag except for the deliberate-looking
gap at 34, but the runner does not enforce contiguous numbering.

| Anomaly | Actual evidence | Custom runner impact | Drizzle tooling / upgrade risk | Future verification |
|---|---|---|---|---|
| Duplicate timestamp | 0029 and 0030 both use `1791661693863` | No reordering; array order runs 0029 then 0030 | `db:check` warns timestamps must increase. Its diagnostic says a migration can be skipped if the preceding entry is already applied. | Prompt 07 fresh install; Prompt 08 representative partially applied state; Prompt 09 choose a supported compatibility strategy. |
| Decrease at 0043 | 0042 is `1793000000000`; 0043 is `1792593122316` | Array order still runs 0042 then 0043 | Timestamp-based migrator may skip 0043 after a higher `created_at` entry. | Verify exact Drizzle behavior only in a disposable rehearsal; do not run the Drizzle migrator on an existing database. |
| Decrease at 0045 | 0044 is `1793200000000`; 0045 is `1792690221864` | Array order still runs 0044 then 0045 | Same timestamp-based skip concern; does not prove the custom runner failed. | Prompt 07/08 test ordered history and isolated upgrade; Prompt 09 document future standard-tool boundary. |
| Missing number/index 0034 | Journal indices go 33 → 35; filenames go 0033 → 0035 | Runner follows journal array and tags; no missing file is referenced. | Numbering alone does not show an omitted executable migration. | Prompt 06 examines local history/provenance; do not create or infer 0034. |

`corepack pnpm run db:check` exited 0 and emitted exactly these three timestamp
warnings, followed by “Everything's fine”. This confirms a non-failing static
check with warnings; it does not establish upgrade correctness, snapshot
integrity, or production compatibility.

## 4. Snapshot and schema-generation boundary

There are 35 version-7 PostgreSQL snapshots. All 35 snapshot IDs are unique.
Twelve journal entries have no same-numbered snapshot:
0003, 0030, 0033, 0035, 0036, 0037, 0038, 0039, 0044, 0045, 0046 and 0047.
Absence is compatible with SQL-only changes such as policy/function/check
updates, the explicit SQL-owned attendance tables, and the comment-only 0037,
but the repository does not label every migration's generated/handwritten
provenance. The 0038/0039 SQL-owned tables are explicitly exempted by the
tenant-ownership registry and its test; they must not be converted to Drizzle
just to fill snapshot counts.

| Snapshot | ID | `prevId` | Chain result |
|---|---|---|---|
| `0000_snapshot.json` | `4e75986b-ae44-4b79-b440-53ec9a6ba348` | `00000000-0000-0000-0000-000000000000` | Root |
| `0001_snapshot.json` | `48b2b0ac-69fc-4f9f-aaf9-f5f60a393c8c` | `4e75986b-ae44-4b79-b440-53ec9a6ba348` | predecessor present |
| `0002_snapshot.json` | `37f4a3f6-46b5-459d-adf3-df1fbca15e51` | `48b2b0ac-69fc-4f9f-aaf9-f5f60a393c8c` | predecessor present |
| `0004_snapshot.json` | `fce0238a-df9e-49f9-bfdb-1ee428228844` | `92889b9b-0942-40fc-a11b-c171ba04d68f` | **predecessor absent** |
| `0005_snapshot.json` | `c69dcbd5-1cff-4bc7-a404-9e122ed80522` | `fce0238a-df9e-49f9-bfdb-1ee428228844` | predecessor present |
| `0006_snapshot.json` | `ce59e32a-d162-465c-8d4c-61861a90267e` | `c69dcbd5-1cff-4bc7-a404-9e122ed80522` | predecessor present |
| `0007_snapshot.json` | `00725c7e-4b71-4e38-b7d0-ef2ac3b59843` | `ce59e32a-d162-465c-8d4c-61861a90267e` | predecessor present |
| `0008_snapshot.json` | `c80c86a0-7efd-4de0-b316-6a3547a7744c` | `00725c7e-4b71-4e38-b7d0-ef2ac3b59843` | predecessor present |
| `0009_snapshot.json` | `9fcea120-802e-49cc-8cf0-2e3ae963afe4` | `c80c86a0-7efd-4de0-b316-6a3547a7744c` | predecessor present |
| `0010_snapshot.json` | `dd31faf7-9860-4462-817c-c14a92dc48be` | `9fcea120-802e-49cc-8cf0-2e3ae963afe4` | predecessor present |
| `0011_snapshot.json` | `59cbd82c-1630-491c-9269-80b194314aa5` | `dd31faf7-9860-4462-817c-c14a92dc48be` | predecessor present |
| `0012_snapshot.json` | `a088c911-d889-4424-a8e9-e3c3ca34ab94` | `59cbd82c-1630-491c-9269-80b194314aa5` | predecessor present |
| `0013_snapshot.json` | `8d15847a-5fe1-4a0c-a376-3294d7617b9b` | `a088c911-d889-4424-a8e9-e3c3ca34ab94` | predecessor present |
| `0014_snapshot.json` | `dc6e715e-4989-4d88-9949-3eabcc57b1fc` | `8d15847a-5fe1-4a0c-a376-3294d7617b9b` | predecessor present |
| `0015_snapshot.json` | `2f973181-94e3-4b63-bc9c-eb8643d84a73` | `dc6e715e-4989-4d88-9949-3eabcc57b1fc` | predecessor present |
| `0016_snapshot.json` | `c59cee97-6b27-4a52-bf71-29b80f4e396e` | `2f973181-94e3-4b63-bc9c-eb8643d84a73` | predecessor present |
| `0017_snapshot.json` | `e2272aeb-9482-4704-9b8b-0ec312d391cf` | `c59cee97-6b27-4a52-bf71-29b80f4e396e` | predecessor present |
| `0018_snapshot.json` | `80854fb3-e06e-4b58-8326-6b773446caaa` | `e2272aeb-9482-4704-9b8b-0ec312d391cf` | predecessor present |
| `0019_snapshot.json` | `362d4ca1-8481-4dc8-8a20-b11b63b840c0` | `80854fb3-e06e-4b58-8326-6b773446caaa` | predecessor present |
| `0020_snapshot.json` | `6ba1d8ba-fbbd-4b8d-b80f-a15a061a11fc` | `362d4ca1-8481-4dc8-8a20-b11b63b840c0` | predecessor present |
| `0021_snapshot.json` | `a6fd4050-5e4a-482e-908c-76d7b83c9f73` | `6ba1d8ba-fbbd-4b8d-b80f-a15a061a11fc` | predecessor present |
| `0022_snapshot.json` | `ea9381b6-9afc-47be-9beb-10711e559e1c` | `a6fd4050-5e4a-482e-908c-76d7b83c9f73` | predecessor present |
| `0023_snapshot.json` | `b1f01404-c65f-41ff-8ba8-10de04775b8a` | `ea9381b6-9afc-47be-9beb-10711e559e1c` | predecessor present |
| `0024_snapshot.json` | `f5bdcd74-d653-4073-bca6-8a4ebbdfa8d4` | `b1f01404-c65f-41ff-8ba8-10de04775b8a` | predecessor present |
| `0025_snapshot.json` | `b9981f1d-cb73-4d87-9961-6ec478a833ed` | `f5bdcd74-d653-4073-bca6-8a4ebbdfa8d4` | predecessor present |
| `0026_snapshot.json` | `92079d29-744d-46fe-b9d9-eb8f5acdf8bd` | `b9981f1d-cb73-4d87-9961-6ec478a833ed` | predecessor present |
| `0027_snapshot.json` | `ac4dd39f-7b08-46de-b15a-e47586d3f022` | `92079d29-744d-46fe-b9d9-eb8f5acdf8bd` | predecessor present |
| `0028_snapshot.json` | `fd0fc368-6355-4380-8fad-8ff71242a534` | `ac4dd39f-7b08-46de-b15a-e47586d3f022` | predecessor present |
| `0029_snapshot.json` | `7712b1f0-5fdc-4ca6-ace9-c07e104d022b` | `fd0fc368-6355-4380-8fad-8ff71242a534` | predecessor present |
| `0031_snapshot.json` | `bce02c49-a21d-4ca4-97a0-483448affb0b` | `422226de-b37c-467d-a5ef-66e18899fdb5` | **predecessor absent** |
| `0032_snapshot.json` | `5a3baeae-a487-4aca-be66-281c13fc94b4` | `bce02c49-a21d-4ca4-97a0-483448affb0b` | predecessor present |
| `0040_snapshot.json` | `9e8644db-c7ab-45bd-9eef-70b458d4841d` | `5a3baeae-a487-4aca-be66-281c13fc94b4` | predecessor present |
| `0041_snapshot.json` | `49113a26-b489-4079-82f9-039aeecd4c9c` | `9e8644db-c7ab-45bd-9eef-70b458d4841d` | predecessor present |
| `0042_snapshot.json` | `84e31f97-bc60-451b-8711-fc77c2afa69a` | `49113a26-b489-4079-82f9-039aeecd4c9c` | predecessor present |
| `0043_snapshot.json` | `bb00364d-fa24-4915-997e-b23a705d9017` | `84e31f97-bc60-451b-8711-fc77c2afa69a` | predecessor present; latest snapshot file |

The two absent predecessor IDs are confirmed. Their origin is not established;
they must not be attributed to a particular omitted migration without
provenance. Snapshot chain repair or regeneration is out of scope.

## 5. SQL ownership and migration-to-schema coverage

Canonical migrations create the Drizzle-owned application schema and SQL-owned
security objects. Current ownership evidence identifies 60 Drizzle table
declarations and two intentional SQL-owned attendance tables:

- `attendance_risk_policies` — migration 0038.
- `attendance_alerts` — migration 0039.

The ownership registry/test explicitly classifies those two as the only
schemaless Phase 8 exceptions. Their SQL includes tenant constraints/FKs and
RLS policies; they were not converted or changed. Migration 0021 onward also
defines `app_security` functions, RLS policies, grants and triggers that are
not completely represented by Drizzle snapshots. The migration ledger is
created by runner initialization, not by one of the 47 application migrations.
Host-provided `auth.users` is external to this chain.

## 6. Custom runner and execution lifecycle

### Source-level flow

```mermaid
flowchart TD
  A[Read process environment; local dotenv fill-in only] --> B[Select migration URL]
  B --> C[Create postgres.js client: max 1, prepare false]
  C --> D[Reserve one backend session]
  D --> E[Acquire session advisory lock]
  E --> F[Ensure drizzle schema and migration ledger table]
  F --> G[Read hashes from ledger]
  G --> H[Load journal and iterate entries in array order]
  H --> I[Read tag SQL; compute SHA-256; compare current and tag aliases]
  I -->|current or alias hash present| H
  I -->|not present| J[BEGIN]
  J --> K[Execute full SQL text]
  K --> L[Insert hash and journal when]
  L --> M[COMMIT]
  M --> H
  K -->|error| N[ROLLBACK; stop at failing tag]
  L -->|error| N
  H --> O[Attempt unlock]
  N --> O
  O --> P[Release reserved session and close client]
```

### Configuration, identity and file processing

- Local execution uses `DATABASE_MIGRATION_URL` if set, otherwise
  `DATABASE_URL`. Production requires the dedicated
  `DATABASE_MIGRATION_URL`; source rejects loopback and `sslmode=disable`, and
  configures `ssl: 'verify-full'`. These are source rules, not verified hosted
  settings.
- The client uses `postgres.js`, `max: 1`, `prepare: false`, and a 10-second
  connect timeout. The runner calls `sql.reserve()` and uses that same
  connection for the session lock, ledger operations, migration SQL and
  ledger inserts. A transaction-mode pooler is incompatible with session
  advisory lock continuity; production design requires direct/session-mode
  migration connectivity.
- The runner reads `_journal.json` and walks its array. `idx` and `when` do
  not sort execution. `tag` determines `${tag}.sql`; unmatched files are not
  discovered by the runner itself.
- SHA-256 is computed with Node `crypto.createHash('sha256').update(sqlContent)`
  after reading the whole SQL file as a UTF-8 string. Invalid byte sequences
  are replaced with U+FFFD before hashing; there is no trimming or whitespace
  normalization. For 0041, the raw file-byte hash differs because of byte
  `0x97` in a comment; the exact runner hash is the declared alias value.
  Migration identity is the runner hash, not tag/index/timestamp.
- `LEGACY_MIGRATION_HASHES` has one alias for
  `0041_notification_retry_scheduling`, but that value equals the current
  runner hash of the available 0041 file. The local row is therefore an exact
  current-runner match, not an independently distinguishable alias-only state.
  The existing test hashes a raw Buffer and does not prove a distinct legacy
  digest. No alias is added for the unknown hash.
- Pending selection is per current entry: if the current hash or an alias
  scoped to that tag exists anywhere in the `Set` of applied hashes, the entry
  is skipped; otherwise it is applied. The runner neither verifies a contiguous
  applied prefix nor verifies that every existing ledger hash is recognized.
- The query uses `ORDER BY id`, then stores only a `Set` of hashes. Duplicate
  hashes are collapsed for selection; duplicate rows are not reported. The
  local ledger currently has 48 rows and 48 distinct hashes.

### Ledger schema and local record reconciliation

Runner source creates `drizzle.__drizzle_migrations` with:

| Column | Definition |
|---|---|
| `id` | `SERIAL PRIMARY KEY` |
| `hash` | `TEXT NOT NULL` |
| `created_at` | `BIGINT NOT NULL` |

The live local development ledger matches this shape. Read-only catalog
inspection found the primary key on `id`, no unique constraint on `hash`, and
`runner` as table owner. The local `runner` role has broad authority and is
superuser in the local cluster; this does not prove an acceptable production
migration role. The runner requires read and insert operations and does not
update/delete rows in its code, but the owner has broader rights.

The corrected source-to-ledger totals are **47 exact current runner hashes and
one unknown hash**, for 48 total rows. The one declared 0041 alias overlaps the
current runner digest; no distinct alias-only row exists. There are no
duplicate hashes and no current migration missing from the local ledger.
`created_at` stores the journal `when`, not the application time. The full
mapping, ledger ids, timestamps and unknown fingerprint are in the
reconciliation matrix.

### Unknown, duplicate and out-of-order states

- **Unknown hash:** source-inferred behavior is continue: the runner only asks
  whether each current hash or scoped alias is in the set. An extra hash is
  ignored without warning or error. This is observable in the current local
  database, but the runner was not executed against it.
- **Duplicate ledger rows:** selection uses a `Set`; duplicates would not stop
  or be reported. Current local observation has no duplicate hashes.
- **Missing earlier migration with later hash present:** source-inferred
  behavior is to apply the missing earlier entry when reached, then skip later
  entries already represented by hashes. There is no prefix/order consistency
  check. This state was not constructed.
- **Repeated run:** source-inferred behavior is skip all known current/alias
  entries. Existing runner tests cover a repeated run on an isolated scratch
  database; no such test was run during Prompt 05.

### Locking, transactions, failure and cleanup

- The advisory lock is the session-level `pg_advisory_lock` of
  `hashtextextended('education-template:drizzle-migrations', 0)`. It is scoped
  to the connected PostgreSQL database/cluster lock manager, not to all
  databases or clusters. It is acquired before ledger reads and held on the
  reserved session. The function waits; no runner-specific lock wait timeout
  is configured.
- Each migration starts `BEGIN`, sends its entire SQL file in one
  `connection.unsafe(sqlContent)` call, inserts `(hash, created_at)` in the
  same transaction, then commits. A caught SQL or insert error attempts
  `ROLLBACK`, logs a safe SQLSTATE/error type and failing tag, and stops before
  later journal entries. Earlier successfully committed migrations remain
  applied.
- All current SQL is transaction-compatible by static inspection: no
  `CREATE INDEX CONCURRENTLY`, explicit transaction-control command,
  `VACUUM` or other discovered transaction-exempt operation. Breakpoint
  markers are comments; the runner does not split on them. Function bodies and
  multi-statement files are sent as complete SQL text. Current Stage 01 fresh
  install evidence confirms the full chain ran on a disposable target, not
  this Prompt 05 verification.
- If the connection drops before commit, PostgreSQL transaction semantics
  normally roll back; if the client loses the commit response, the outcome can
  be ambiguous until a later ledger read. The code does not claim recovery
  certainty for every network/commit failure.
- `finally` attempts session unlock; if unlock fails, closing the reserved
  session is expected to release a session-scoped lock. It then releases the
  connection and calls `sql.end()`. Cleanup failures were not injected here.
- The runner's schema/table `CREATE ... IF NOT EXISTS` initialization occurs
  before journal ledger reconciliation and outside each migration transaction.
  No database-mutating invocation was made during this audit.

## 7. Transaction and locking matrix

| Scenario | Source behavior | Existing test evidence | Fresh Prompt 05 runtime evidence | Remaining requirement |
|---|---|---|---|---|
| Normal migration | Per-entry transaction; SQL and ledger insert commit together | `migrate-runner.db.test.ts` fresh apply case; Stage 01 aggregate DB suite passed, no case-level output retained | NOT RUN | Prompt 07 fresh empty target |
| Repeated execution | Hash/alias match skips; no writes expected for known complete history | Existing runner test has idempotent re-run case | NOT RUN | Prompt 07 execute twice on disposable target |
| Concurrent execution | Same session lock serializes read/selection/execution | Existing runner concurrency test uses two processes | NOT RUN | Prompt 07/09 bounded isolated concurrency test |
| SQL statement failure | Rollback current entry, report failed tag, stop subsequent entries | Existing injected-failure case; does not prove rollback after a prior successful statement in the same file | NOT RUN | Prompt 08 test multi-statement partial failure |
| Ledger insertion failure | Same transaction catch should roll back SQL before rollback is attempted | No dedicated case identified | NOT RUN | Prompt 09 inject insert failure on disposable target |
| Connection interruption | Open transaction/session closure should release transaction/lock; commit acknowledgment can be ambiguous | No interruption-injection case identified | NOT RUN | Prompt 09 isolated interruption/retry test |
| Unknown ledger hash | Ignored by source; no diagnostic | No dedicated unknown-row test identified | NOT RUN | Prompt 09 fail-closed test/behavior |
| Out-of-order applied state | No prefix validation; missing entry can be applied even if later hashes exist | No dedicated test identified | NOT RUN | Prompt 09 isolated state matrix |
| Lock release | Explicit unlock attempted; connection close is fallback | No forced-unlock-failure test identified | NOT RUN | Prompt 09 cleanup failure test |
| Connection cleanup | Reserved connection released and client ended in `finally` | No injected cleanup-failure case identified | NOT RUN | Prompt 09 targeted cleanup tests |

The existing migration runner test file contains seven cases. It is a
database-mutating integration suite: it creates scratch databases, applies
migrations, changes a test ledger hash and drops its scratch targets. It was
not run during Prompt 05 or Prompt 06 because both prompts prohibit
database-mutating integration tests. Prompt 06 source inspection found that
the alias case computes the raw Buffer hash for 0041, does not assert an update
count, and passes because the alias equals the current runner hash. It does not
exercise a distinct historical fingerprint.

## 8. Destructive and compatibility review

| Migration(s) | Operation / affected object | Existing-data impact or lock concern | Status / required preflight |
|---|---|---|---|
| 0001 | `application_users` index replacement and `preferred_language SET NOT NULL` | Null preferred languages prevent the constraint change; unique index semantics change. | Source-confirmed operation; synthetic existing-row preflight in Prompt 08. |
| 0003 | Status/language/slug CHECK constraints on four tables | Existing disallowed values reject constraint creation. | Unverified historical-data compatibility; preflight before rehearsal. |
| 0004 | Composite primary keys on `role_permissions`, `membership_roles` | Null or duplicate pairs reject the primary keys. | Unverified historical-data compatibility; synthetic duplicate/null checks. |
| 0029 | Drop/recreate `academic_years.lifecycle_status` and enum, date-based backfill | Existing lifecycle values are removed if replayed without recognized ledger history; derived value uses server date/time context; partial uniqueness can expose duplicates. | Confirmed destructive and data-transforming SQL; verify with synthetic upgrade data, never repair history in place. |
| 0031 / 0044 | Recreate audit allowed-action/target CHECKs | Legacy unsupported values can reject migration; constraint removal/recreation affects writes if separated across commits, while current runner keeps each file transactional. | Verify existing-data preflight and transaction behavior in isolated upgrade. |
| 0043 | Create two non-concurrent support-case indexes | Ordinary index builds may lock writes and consume I/O on larger tables. | No workload/production size evidence; measure in authorized staging. |
| 0022–0025, 0030–0032, 0038–0042, 0046–0047 | Security functions, grants, RLS and policy replacement | Actual effect depends on effective roles, claims, owner/BYPASSRLS and provider behavior. | No role/grant/policy mutation or hosted verification in Prompt 05; Stages 03–04. |

No executable `DROP TABLE`, `TRUNCATE`, `DELETE FROM`, `CREATE ROLE`,
`ALTER ROLE` or `DROP ROLE` was identified. Policy replacement `DROP POLICY`
statements are paired with their replacement definitions. The complete list of
other object effects is in the catalog.

## 9. Test inventory and verification results

### Existing coverage identified

`packages/database/tests/migrate-runner.db.test.ts` defines seven process-level
cases: fresh apply, repeat/idempotence, concurrent runners, production URL
guard, legacy alias, injected failing migration, and file/journal consistency.
`announcements-migration.db.test.ts` and `audit-migration.db.test.ts` exercise
historical schema checkpoints. The ownership registry unit test checks the two
SQL-owned table exceptions.

Stage 01 reports that the full integration suite passed 32 files / 489 tests
and that its Vitest configuration includes `tests/**/*.db.test.ts`; this is
prior aggregate evidence. No individual per-file result is retained in the
Prompt 04 report, so it is not presented as a fresh Prompt 05 test result.

| Area | Existing coverage | Fresh Prompt 05 result | Remaining gap |
|---|---|---|---|
| Journal/file parsing | Runner uses JSON entries/tags; file/journal consistency case | Static catalog check: 47/47 map; no focused test rerun | Malformed metadata and path/tag validation |
| Fingerprinting | Runner source SHA-256; alias test | Independent read-only hashes computed for all 47 | Newline/encoding mutation tests are not part of this audit |
| Historical aliases | One tag-scoped alias for 0041; test case does not independently exercise it | 0041 current runner hash equals declared alias; raw file-byte hash differs | Recover distinct legacy artifact if available; correct alias test in Prompt 09 |
| Pending selection | Source compares hash/alias membership | Inferred only | Unknown, duplicate, missing-middle and out-of-order isolated cases |
| Unknown ledger | No dedicated source test found; runner ignores extras | One unknown row read-only observed; runner not executed | Decide policy and add isolated test in Prompt 09 |
| Advisory locking | Source lock; existing concurrent test | No runtime test | Lock wait timeout and unlock/connection-failure handling |
| Transaction rollback | Source transaction; injected single failing statement case | No runtime test | Partial multi-statement rollback and failed ledger insert |
| Fresh installation | Existing migration runner test and Stage 01 fresh-target evidence | Not run in Prompt 05 | Prompt 07 full isolated verification, repeated run and sentinels |
| Existing upgrade | Historical-state tests for 0019/0020 | No upgrade run | Prompt 08 representative, evidence-backed source states |
| Schema ownership | `tenant-ownership.test.ts`; Phase 8 tables explicit | Source/test inspection; no new suite run | Effective live schema and grants under restricted role in later prompts |

### Safe checks actually executed

| Check | Result | Scope and limits |
|---|---|---|
| `corepack pnpm run db:check` | Exit 0; three timestamp warnings | Static Drizzle journal check; no migration execution or DB write |
| Read-only source integrity script | PASS: 47 SQL files, 47 journal entries, exact file/tag pairing, unique tags/indices except intentional missing idx 34, unique current hashes | Read-only files only; not a formal repository test target |
| Snapshot structural audit | 35 unique IDs; two missing `prevId` references | Does not exercise Drizzle Kit generation |
| Local development ledger query | PASS in read-only transaction; 48 rows/48 distinct hashes | Metadata only; did not query application/business tables |
| Focused migration runner tests | NOT RUN | Available test file creates databases, applies migration SQL, modifies a ledger row and drops scratch targets; prohibited by this prompt |
| Full repository suite | NOT RUN | Prompt 05 explicitly limits verification; Stage 01 aggregate baseline remains prior evidence |

## 10. Findings and dependency status

| ID | Prompt 05 disposition | Classification |
|---|---|---|
| DB-MIG-001 | OPEN; all three timestamp anomalies and missing 0034 index/number verified; custom array order understood | Confirmed source irregularities; compatibility risk not proven as custom-runner failure |
| DB-MIG-002 | OPEN; one unknown local hash remains without provenance; class F | Historical discrepancy; 0034 relationship unverifiable |
| DB-MIG-003 | OPEN; runner silently ignores unknown hashes | Confirmed behavior/control gap |
| DB-MIG-004 | OPEN; two snapshot predecessor references are unresolved | Confirmed metadata inconsistency; effect on generation unverified |
| DB-MIG-005 | OPEN; 0041 raw/runner digest differs and alias test is not independent | Confirmed LOW-severity test/evidence gap |
| DB-SCHEMA-001 | DOCUMENTED EXCEPTION; 0038/0039 and ownership test agree | Intentional SQL-owned architecture |
| DB-DEP-01 | OPEN; architecture understood, fresh/upgrade/production not complete | Source and local ledger evidence add to, but do not close, the dependency |

The detailed severity, evidence, impact and responsible future prompt are in
[`migration-risk-register.md`](migration-risk-register.md) and the canonical
[`../findings-register.md`](../findings-register.md).

## 11. Prompt 06–09 handoff

| Prompt | Required work | Evidence available | Prerequisites / limits |
|---|---|---|---|
| 06 — Unknown Migration Fingerprint Investigation | COMPLETE — exact current row/hash, available-history search, alias/hash correction, 0034 classification and upgrade restriction documented. | [`unknown-migration-fingerprint-investigation.md`](unknown-migration-fingerprint-investigation.md); unknown remains unresolved; 0041 alias equals current runner hash. | No Prompt 07 execution or historical repair. |
| 07 — Fresh Database Migration Verification | Use a new guarded local disposable DB, apply canonical custom runner, and verify schema/security/ledger sentinels and repeat behavior. | Prompt 04 fresh-target evidence; corrected runner fingerprint catalog; Prompt 06 confirms the unknown row is not part of a fresh target. | Do not reuse/copy/reset the affected development DB or invent migration history. |
| 08 — Existing Database Upgrade Verification | Rehearse representative synthetic schema/data checkpoints and failure/retry cases. | Source dependency boundaries: base identity, academic, grade, lifecycle 0029, audit checks, attendance SQL-owned objects, notifications and support. | These are test checkpoints, not claims about historical deployments. Use new disposable targets only after trustworthy history is established. |
| 09 — Migration Safety Hardening & Documentation | Address confirmed unknown-history handling and correct the 0041 hash/alias test evidence; verify journal and snapshot safeguards. | Open DB-MIG-001/003/004/005; unknown row preserved; 0041 digest discrepancy reproduced. | Forward-compatible corrections only; no rewriting applied SQL, alias fabrication or unknown-row deletion. |

## 12. Production verification requirements

No production or hosted service was contacted. Keep the production verification
ledger at **NOT VERIFIED**. Before an authorized migration/release, verify the
actual hosted migration history and unknown-hash reconciliation, dedicated
migration role/URL, TLS `verify-full`, direct/session-mode lock-compatible
connection, provider privileges, schema-generation boundary, existing-data
preflight for constraint/destructive migrations, migration-window locking,
backup/recovery prerequisites, and explicit production migration approval.
Local runner behavior and the local `runner` superuser do not establish hosted
role or provider compatibility.

## 13. Safety and Git report

| Item | Result |
|---|---|
| Frontend / backend product source | NOT MODIFIED |
| Migration runner, SQL, journal or snapshots | NOT MODIFIED |
| Migration ledger, schema, records, roles, grants, RLS, indexes or constraints | NOT MODIFIED |
| Migration execution | NO |
| Local read-only metadata inspection | YES — loopback development database; ledger/catalog only |
| Production database / Supabase / production records | NOT CONTACTED / NOT ACCESSED |
| Credentials exposed | NO |
| Documentation | MODIFIED — Prompt 05 audit deliverables and canonical trackers only |
| Deployment | NO |
| Git branch / HEAD | `main` / `316aa31615a5a003418c472e478197bd714fcc4f`, unchanged |
| Git mutation | None |

## 14. Persistent deliverables and readiness

- [`migration-chain-audit.md`](migration-chain-audit.md) — this source-backed
  audit, runner diagram, snapshot inventory, test coverage and handoffs.
- [`migration-catalog.md`](migration-catalog.md) — all 47 migrations and full
  current hashes.
- [`migration-reconciliation-matrix.md`](migration-reconciliation-matrix.md) —
  source-to-local-ledger mapping and the unresolved hash.
- [`migration-risk-register.md`](migration-risk-register.md) — confirmed
  findings and unverified upgrade/operational risks.
- [`prompt-05-report.md`](prompt-05-report.md) — completion decision.
- [`prompt-06-report.md`](prompt-06-report.md) — provenance investigation,
  compatibility boundary and fresh-database handoff.
- [`fingerprint-evidence-matrix.md`](fingerprint-evidence-matrix.md) and
  [`migration-provenance-timeline.md`](migration-provenance-timeline.md) —
  current/historical fingerprint comparison and local-history limits.
- [`migration-compatibility-matrix.md`](migration-compatibility-matrix.md) —
  target-specific upgrade eligibility.

Prompt 05 is complete as an audit. Unknown fingerprint provenance, the
timestamp compatibility strategy, snapshot-chain remediation, fresh install,
existing upgrade and production verification remain open. Stage 02 is **not
complete** and production is **not approved**.

PROMPT 05/40 — COMPLETE

READY FOR PROMPT 06/40 — UNKNOWN MIGRATION FINGERPRINT INVESTIGATION

Prompt 06 is now complete with unresolved provenance. Its investigation
corrected the 0041 runner-hash/alias classification and documented the
shallow-history limit. The affected historical database remains upgrade
blocked; a separate clean disposable Prompt 07 verification may proceed.
Stage 02 remains in progress and production remains not approved.

PROMPT 06/40 — COMPLETE

READY FOR PROMPT 07/40 — FRESH DATABASE MIGRATION VERIFICATION
