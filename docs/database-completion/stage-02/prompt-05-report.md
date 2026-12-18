PROMPT 05/40 — COMPLETE

# Prompt 05/40 — Migration Chain & Journal Audit

**Stage:** 02 — Migration Integrity & Upgrade Safety
**Execution date:** 2026-11-26 (Asia/Baghdad)
**Status:** COMPLETE — audit and reporting only
**Production readiness:** NOT APPROVED
**Scope:** Source inspection, read-only local ledger/catalog inspection, static
integrity checking, and persistent reporting. Prompt 06 was not started.

> **Prompt 06 erratum:** Prompt 05's 0041 comparison used the raw file-byte
> digest instead of reproducing the runner's UTF-8-string input. The correct
> current runner hash is `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd`;
> it is identical to the declared 0041 alias. The correct local ledger
> reconciliation is **47 current runner-hash matches + 1 unknown**, with **0
> distinct alias-only rows**. See the Prompt 06 forensic report and corrected
> catalog/matrix. No migration or ledger was changed.
>
> The progress and readiness table later in this report is the snapshot taken
> at Prompt 05 closure; the current program position is in the database
> completion README and progress tracker.

## 1. Executive summary

- Stage 01's completion evidence and all four readiness markers were verified.
- The current repository has 47 SQL migrations, 47 journal entries and 35
  snapshots. Every journal tag maps to one SQL file; no orphan SQL file,
  duplicate tag or duplicate journal index was found. Index 34 and migration
  0034 are absent.
- Execution order in the custom runner is journal array order. It does not sort
  by filename, index or timestamp. The three known timestamp warnings are
  confirmed; the `db:check` diagnostic warns of skip behavior for
  timestamp-based Drizzle migration tooling, not for the custom runner's
  array-order selection.
- The read-only local `education_platform_dev` ledger has 48 entries and 48
  distinct hashes: 47 exact current runner hashes and one unknown hash. The
  declared 0041 alias equals that migration's current runner hash; it is not a
  distinct alias-only match. The unknown's provenance remains unresolved and
  is not attributed to 0034.
- The runner ignores unrecognized ledger hashes instead of failing or warning.
  This is a confirmed source-level control gap. The runner was not executed
  against the development database.
- Snapshot IDs are unique, but `0004_snapshot.json` and
  `0031_snapshot.json` each reference a predecessor ID absent from the current
  snapshot set. Custom SQL migration execution does not use snapshots;
  generation impact remains unverified.
- Existing migration runner tests were inspected but not rerun because they
  create/drop scratch databases and execute migration SQL. Prompt 05's
  safe checks were a read-only source consistency analysis, read-only local
  ledger/catalog queries, and `db:check`.
- The confirmed findings do not prevent completing this audit. DB-MIG-001,
  DB-MIG-002 and DB-SCHEMA-001 remain tracked; new findings DB-MIG-003 and
  DB-MIG-004 are added. DB-DEP-01 remains open.
- No user intervention was required. Prompt 06 is ready but was not started.

## 2. Migration inventory statistics

| Item | Historical count | Actual current count | Status |
|---|---:|---:|---|
| SQL migration files | 47 | 47 | SOURCE VERIFIED |
| Journal entries | 47 | 47 | SOURCE VERIFIED |
| Snapshots | 35 | 35 | SOURCE VERIFIED |
| Exact current runner-hash matches | 47 | 47 | LOCAL RUNTIME VERIFIED |
| Unidentified local ledger entries | 1 | 1 | LOCAL RUNTIME VERIFIED |
| Total local ledger entries | 48 | 48 | LOCAL RUNTIME VERIFIED |
| Declared historical aliases | 1 | 1 | SOURCE VERIFIED; 0041 value overlaps its current runner hash |
| Distinct alias-only local entries | Not reported | 0 | LOCAL RUNTIME VERIFIED |
| Duplicate current file hashes | Not reported | 0 | SOURCE VERIFIED |
| Duplicate observed ledger hashes | Not reported | 0 | LOCAL RUNTIME VERIFIED |

The complete migration list, purposes, principal affected objects, dependencies,
compatibility notes and all 47 current runner SHA-256 fingerprints are in
[`migration-catalog.md`](migration-catalog.md). File-to-ledger mapping is in
[`migration-reconciliation-matrix.md`](migration-reconciliation-matrix.md).

## 3. Journal anomalies

| Anomaly | Actual evidence | Runner impact | Upgrade risk | Required future verification |
|---|---|---|---|---|
| Duplicate timestamp | 0029 and 0030 both use `1791661693863`. | Custom runner uses array order, so 0029 precedes 0030. | Standard timestamp-based tooling may skip an entry if the previous recorded time is greater or equal; `db:check` emits this warning. No custom-runner failure was observed. | Prompt 07 fresh install and Prompt 08 isolated partial/history states; Prompt 09 document supported tooling. |
| 0043 timestamp decrease | 0042: `1793000000000`; 0043: `1792593122316`. | Custom runner still processes 0042 then 0043. | Drizzle Kit warns a lower timestamp can be skipped after a higher applied time. | Verify only on an authorized disposable rehearsal. |
| 0045 timestamp decrease | 0044: `1793200000000`; 0045: `1792690221864`. | Custom runner still processes 0044 then 0045. | Same timestamp-tooling concern; it does not establish custom-runner failure. | Verify future isolated installation/upgrade. |
| Missing migration 0034 | Journal index 34 and SQL number 0034 are absent; 0033 proceeds to 0035. | Runner follows present journal entries and files. | A numbering gap alone is not evidence of a missing executable migration. | Prompt 06 may inspect provenance; do not create or infer 0034. |
| Other file/journal mismatch | None found: 47/47 one-to-one mapping; unique tags and indices. | No current mismatch identified. | No risk demonstrated from this check. | Retain static consistency check in future gates. |

`corepack pnpm run db:check` exited **0** and emitted exactly the three
timestamp warnings above, then “Everything's fine”. It is a static check, not a
runtime migration or upgrade verification.

## 4. Snapshot report

- Current snapshot count: **35**, all version 7 / PostgreSQL; IDs are unique.
- There are **12** journal entries without a same-numbered snapshot:
  0003, 0030, 0033, 0035, 0036, 0037, 0038, 0039, 0044, 0045, 0046 and 0047.
  No provenance marker exists for every migration to distinguish generated
  from handwritten metadata. SQL-only policy/function/check work and the
  documented SQL-owned tables explain some absences; migration 0037 contains
  comments only.
- `0004_snapshot.json` ID `fce0238a-df9e-49f9-bfdb-1ee428228844` references
  missing predecessor `92889b9b-0942-40fc-a11b-c171ba04d68f`.
- `0031_snapshot.json` ID `bce02c49-a21d-4ca4-97a0-483448affb0b` references
  missing predecessor `422226de-b37c-467d-a5ef-66e18899fdb5`.
- No current snapshot has either missing ID. Their origin is not established.
- The latest snapshot file is `0043_snapshot.json`. No snapshots are present
  for later SQL-only policy/check/function migrations.
- `attendance_risk_policies` (0038) and `attendance_alerts` (0039) are the
  intentional SQL-owned exceptions. The ownership registry and test explicitly
  preserve them outside Drizzle table declarations. They must not be converted
  to Drizzle simply to equalize snapshot counts.
- No `db:generate` or snapshot regeneration was run. Whether the broken
  predecessor links affect future schema generation is NOT VERIFIED.

The full snapshot ID and predecessor inventory is in
[`migration-chain-audit.md`](migration-chain-audit.md#4-snapshot-and-schema-generation-boundary).

## 5. Runner and ledger report

### Runner

Canonical entry point: `packages/database/migrate.mjs`; package command:
`pnpm --filter @education-template/database run db:migrate`.

- Local URL precedence is `DATABASE_MIGRATION_URL`, then `DATABASE_URL`.
  Production requires the separate migration URL, rejects local targets and
  `sslmode=disable`, and configures TLS `verify-full`. No production endpoint
  was used or inspected.
- The `postgres.js` client uses one connection, disables prepared statements,
  reserves one backend session, and acquires a session advisory lock with
  `hashtextextended('education-template:drizzle-migrations', 0)`.
- It ensures the `drizzle` schema and `drizzle.__drizzle_migrations` table,
  reads ledger hashes, then iterates the journal array. The tag selects the
  SQL file. The index/timestamp do not control custom runner order.
- The current hash is SHA-256 over the string returned by reading the SQL file
  as UTF-8; Node replaces invalid byte sequences with U+FFFD. There is no
  whitespace/newline normalization. Current runner hashes are unique. Migration
  0041's raw-byte digest differs from its runner digest; Prompt 06 corrected
  the Prompt 05 catalog and documented the exact byte evidence.
- Applied identity is a current file hash or a tag-scoped accepted alias. One
  alias is declared for 0041, but its value equals the current runner hash.
  The local development row is an exact current runner-hash match; it is not a
  separate alias-only state.
- Pending selection checks hashes individually. Unknown hashes, duplicate
  ledger rows, malformed or non-contiguous journal indices, and out-of-order
  histories are not diagnosed. A missing earlier hash can be applied even if
  later hashes exist; this is source-inferred, not runtime tested in Prompt 05.
- Each migration's full SQL text and its ledger insert run in one transaction.
  On failure the runner tries to roll back the current transaction, reports a
  sanitized SQLSTATE/error type and tag, and stops before later entries.
  Earlier committed entries remain applied.
- The runner currently has no SQL splitter. It sends a migration file as one
  `unsafe` SQL string; the current set has no discovered non-transactional
  DDL, explicit transaction control, `VACUUM` or `CREATE INDEX CONCURRENTLY`.
- Session unlock is attempted in `finally`; closing the reserved connection is
  the fallback for a session lock. There is no runner-level lock wait timeout.
  Connection interruption, commit ambiguity and cleanup failure were not
  injected.

The custom-runner source flow is documented in the Mermaid diagram in
[`migration-chain-audit.md`](migration-chain-audit.md#6-custom-runner-and-execution-lifecycle).

### Local ledger

Read-only local PostgreSQL inspection used explicit loopback `127.0.0.1:55432`,
database `education_platform_dev`, and `BEGIN TRANSACTION READ ONLY`. It
confirmed `transaction_read_only=on`, PostgreSQL 16.9, current role `runner`,
and inspected only `drizzle.__drizzle_migrations` plus its catalog metadata.
No application tables or business records were read.

| Reconciliation | Count |
|---|---:|
| Exact current runner-hash matches | 47 |
| Distinct alias-only matches | 0 |
| Current migrations with no matching local row | 0 |
| Unknown entries | 1 |
| Total rows / distinct hashes | 48 / 48 |

Unknown entry:
`5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b`,
ledger id `67`, `created_at=1792857426383`. The runner writes the journal
`when` into `created_at`; it is not an applied-at timestamp and does not prove
identity or execution chronology. The entry is not presumed to be migration
0034.

The source ledger schema is `id SERIAL PRIMARY KEY`, `hash TEXT NOT NULL`,
`created_at BIGINT NOT NULL`; there is no unique constraint on hash. Read-only
catalog inspection confirmed this shape in the local development DB and showed
`runner` as table owner. `runner` is locally privileged; this is not evidence
of production migration-role isolation.

## 6. Transaction, locking and compatibility matrix

| Scenario | Current source behavior | Existing test evidence | Fresh Prompt 05 runtime evidence | Remaining requirement |
|---|---|---|---|---|
| Normal execution | One migration per transaction; SQL and hash/time row commit together | Runner process test has fresh-apply case | NOT RUN | Prompt 07 new empty disposable DB |
| Repeated execution | Recognized current/alias hash causes skip | Runner process test has idempotence case | NOT RUN | Prompt 07 run twice |
| Concurrent execution | Same session advisory lock serializes runner work | Runner process test starts two processes | NOT RUN | Isolated lock test and bounded operational behavior |
| SQL failure | Roll back current migration, stop later entries | Injected failing single-statement case | NOT RUN | Multi-statement partial rollback and retry |
| Ledger insert failure | Source catch attempts transaction rollback | No dedicated failure-injection case found | NOT RUN | Prompt 09 test on disposable target |
| Connection interruption | Open transaction/session should close; commit acknowledgment may be ambiguous | No failure-injection case found | NOT RUN | Prompt 09 interrupt/retry test |
| Unknown ledger entry | Ignore extra hash and continue | No dedicated test found | NOT RUN; source only | Prompt 06 identify; Prompt 09 test and safe behavior |
| Out-of-order state | No applied-prefix validation; missing earlier hash can still apply | No dedicated test found | NOT RUN | Prompt 09 isolated state matrix |
| Lock release | Explicit unlock; session closure fallback | No unlock-failure test found | NOT RUN | Prompt 09 cleanup test |
| Connection cleanup | Reserved connection release and client close in `finally` | No forced cleanup-error test found | NOT RUN | Prompt 09 cleanup test |

## 7. Destructive and existing-data compatibility report

No executable `DROP TABLE`, `TRUNCATE`, `DELETE FROM`, role creation/removal,
or explicit transaction-control statements were identified. `DROP POLICY`
statements are paired with replacement policy definitions.

| Migration | Operation and affected objects | Potential impact / lock | Preflight or upgrade test |
|---|---|---|---|
| 0001 | Replace email index; `application_users.preferred_language SET NOT NULL` | Existing nulls reject the constraint change; uniqueness semantics change. | Synthetic null/index compatibility cases. |
| 0003 | Add status/language/slug checks on identity/institution tables | Existing invalid values reject the new checks. | Synthetic invalid-value preflight. |
| 0004 | Add composite keys on role and membership mappings | Existing null/duplicate pairs reject primary keys. | Synthetic null/duplicate cases. |
| 0029 | Drop/recreate lifecycle column and enum; date-based update; partial unique index; trigger/check | Replaying without a recognized ledger hash can erase lifecycle state; current-date backfill and uniqueness may conflict. | Representative synthetic upgrade state; never rewrite applied history. |
| 0031 / 0044 | Replace audit action/target checks | Existing audit values outside accepted sets can prevent re-adding constraints. | Synthetic legacy-value preflight; current runner makes each migration atomic. |
| 0043 | Build two ordinary support-case indexes | Index creation can hold locks and add I/O/write load; no production workload/size evidence. | Authorized staging measurement only. |
| 0022–0025, 0030–0032, 0038–0042, 0046–0047 | Functions, grants, RLS/policy changes and SQL-owned objects | Effective behavior depends on actual role, ownership, claim context and provider behavior. | Stages 03–04 restricted-role/API verification. |

These are source-based compatibility candidates. No destructive statement was
executed, and production or real business data was not inspected.

## 8. Test coverage and static verification

The identified migration-runner integration file has seven cases: fresh apply,
repeat, concurrency, production URL guard, legacy alias, injected failure, and
journal/directory consistency. It creates and drops scratch databases, applies
migrations and changes a scratch ledger hash; therefore it was not run during
Prompt 05.

Stage 01's prior full integration baseline reports 32 files / 489 passing
database tests. The configured test include covers this file, but no
per-file result was retained in the Prompt 04 report. It is cited as prior
aggregate evidence only, not as a fresh Prompt 05 test run.

| Verification | Result | Scope |
|---|---|---|
| Stage 01 completion gate | PASS; markers verified | Prior report evidence; does not close migration implementation |
| File/journal/hash static analysis | PASS: 47/47 files/entries; unique current hashes; no tag/index duplicates | Read-only source analysis |
| Snapshot structure | 35 unique IDs; 2 unresolved predecessor refs | Did not run Drizzle generation |
| Local ledger/catalog | PASS, read-only transaction; 48 unique hashes | Metadata only; no business records |
| `corepack pnpm run db:check` | Exit 0 with 3 warnings | Static check only |
| Focused migration tests in Prompt 05 | NOT RUN | Available tests mutate scratch databases and apply SQL |
| Full repository suite in Prompt 05 | NOT RUN | Not required by this audit prompt |
| Fresh install/upgrade | NOT RUN | Assigned to Prompts 07 and 08 |

## 9. Findings and dependency status

| Finding | Prompt 05 result | Classification |
|---|---|---|
| DB-MIG-001 | OPEN — three timestamp anomalies and 0034 gap verified; custom order is understood | Confirmed source irregularity; custom-runner failure not demonstrated |
| DB-MIG-002 | OPEN — one local unknown hash observed; origin unresolved | Historical discrepancy; no 0034 attribution |
| DB-MIG-003 | OPEN — unknown ledger hashes are silently ignored by runner | Confirmed source behavior/control gap |
| DB-MIG-004 | OPEN — two snapshot predecessors are absent from current set | Confirmed metadata inconsistency; generation impact unverified |
| DB-SCHEMA-001 | DOCUMENTED EXCEPTION — two SQL-owned attendance tables reconfirmed | Intentional architectural exception |
| DB-DEP-01 | OPEN — source audit and local reconciliation complete; fresh, upgrade and production requirements remain | Not closed |

No finding was marked resolved. The dependency remains open until fresh
installation, representative existing-database upgrade and other required
verification are complete. All 19 production verification items remain
NOT VERIFIED.

## 10. Prompt 06–09 handoff

| Prompt | Required work | Evidence available | Prerequisites |
|---|---|---|---|
| 06 — Unknown Migration Fingerprint Investigation | COMPLETE — trace hash/time, review alias and available local history, preserve the unresolved row. | [`prompt-06-report.md`](prompt-06-report.md); 47 current runner-hash matches, one unknown; 0041 alias equals current runner hash; shallow history; 0034 relationship UNVERIFIABLE. | The affected historical database remains upgrade-blocked; independent Prompt 07 verification may proceed on a new disposable target. |
| 07 — Fresh Database Migration Verification | Apply all migrations to a newly allocated, guarded disposable local DB; verify sentinels and repeated run. | Runner contract, complete catalog, Prompt 04 prior fresh install. | Do not reuse or reset existing development/test DBs. |
| 08 — Existing Database Upgrade Verification | Test source-backed synthetic checkpoints, preflights, transaction failure/retry and repeat behavior. | Migration dependency/object map and compatibility candidates above. | Checkpoints are test scenarios, not claimed historical deployments; new disposable DBs only. |
| 09 — Migration Safety Hardening & Documentation | Address confirmed defects and evidence-backed validation/test gaps, forward-only. | DB-MIG-001, DB-MIG-003 and DB-MIG-004 evidence; unknown-hash handoff. | Preserve already-applied history; full Stage 02 quality pipeline remains for Prompt 09. |

## 11. Documentation deliverables

| Deliverable | Status |
|---|---|
| Migration chain audit and runner diagram | Created: `docs/database-completion/stage-02/migration-chain-audit.md` |
| Complete migration catalog | Created: `docs/database-completion/stage-02/migration-catalog.md` |
| Migration reconciliation matrix | Created: `docs/database-completion/stage-02/migration-reconciliation-matrix.md` |
| Migration risk register | Created: `docs/database-completion/stage-02/migration-risk-register.md` |
| Findings register | Updated; DB-MIG-001/002/DB-SCHEMA-001 retained, DB-MIG-003/004 added |
| Dependency ledger | Updated; DB-DEP-01 remains open |
| Production verification ledger | Updated with migration connection/history/preflight prerequisites; all items remain NOT VERIFIED |
| Master checklist | Updated for Prompt 05 only; Prompts 06–09 and Stage 02 remain incomplete |
| Progress tracker | Updated only after audit verification |
| Prompt 05 completion report | Created: `docs/database-completion/stage-02/prompt-05-report.md` |

## 12. Safety report

| Item | Modified, accessed or executed? |
|---|---|
| Frontend source | NO |
| Backend business logic | NO |
| Migration runner | NO |
| Migration SQL files | NO |
| Migration journal | NO |
| Snapshots | NO |
| Migration ledger | NO — read-only query only |
| Database schema | NO |
| Database records | NO |
| Database roles | NO |
| Database grants | NO |
| RLS policies | NO |
| Indexes | NO |
| Constraints | NO |
| Migrations executed | NO |
| Local read-only metadata inspected | YES — loopback development ledger/catalog only |
| Production database contacted | NO |
| Supabase contacted | NO |
| Production data accessed | NO |
| Credential values exposed or recorded | NO |
| Documentation modified | YES — authorized Prompt 05 deliverables and program records |
| Deployment performed | NO |

## 13. Git report

| Item | Initial | Final |
|---|---|---|
| Branch | `main` | `main` |
| HEAD | `316aa31615a5a003418c472e478197bd714fcc4f` | Same |
| Working tree | Clean | Authorized documentation changes only |
| Staged changes | None | None |
| Unexpected product/migration changes | None | None |

**No Git mutation performed.**

## 14. Program progress and readiness

| Metric | Status |
|---|---|
| Completed prompts | 5/40 |
| Remaining prompts | 35/40 |
| Cumulative progress | 12.5% |
| Completed stages | 1/10 |
| Current stage | 02/10 |
| Stage 02 progress | 1/5 — 20% |
| Next prompt | 06/40 — Unknown Migration Fingerprint Investigation |
| Migration integrity | IN PROGRESS |
| Database implementation | IN PROGRESS |
| Production readiness | NOT APPROVED |

ملخص بالعربية:

- وثّقت 47 ترحيلًا وفحصت ترتيبها وبصماتها وسجلها المحلي.
- سجّلت بصمة مجهولة واحدة ورابطين مفقودين في بيانات اللقطات، دون تعديل قاعدة البيانات أو ملفات الترحيل.
- أضفت تقارير المخاطر والمطابقة، وأبقيت التحقق من الترقية والإنتاج للخطوات المصرّح بها لاحقًا.

PROMPT 05/40 — COMPLETE
READY FOR PROMPT 06/40 — UNKNOWN MIGRATION FINGERPRINT INVESTIGATION
