# Database Completion Program — Findings Register

The first ten findings below are carried forward from the supplied Database
Discovery summary and approved Prompt 00 plan. Prompts 05–06 added DB-MIG-003,
DB-MIG-004 and DB-MIG-005 from source and historical-artifact evidence.
Prompt 07 added DB-SCHEMA-002 from a fresh local source-to-runtime comparison;
the mapping was resolved locally after separate user authorization.
Documentation and audit evidence do not by themselves remediate or close an
implementation finding. Priorities and ownership stages are preserved for
inherited items; new findings are assigned to Stage 02.

**Status meanings:** `OPEN — DOCUMENTED ONLY` means no implementation closure
has been demonstrated. `HISTORICAL AUDIT EVIDENCE` is not fresh verification.
Production status remains separate.

| ID | Priority | Original description | Assigned stage |
|---|---|---|---|
| DB-SEC-001 | High | Effective RLS integration in ordinary API execution not established | 03–04 |
| DB-SEC-002 | Medium | TEMP privilege inherited through PUBLIC | 03 |
| DB-MIG-001 | Medium | Migration timestamp warnings and numbering gap | 02 |
| DB-MIG-002 | Medium | Additional unidentified migration fingerprint | 02 |
| DB-MIG-003 | Medium | Custom runner ignores unidentified migration ledger hashes | 02 |
| DB-MIG-004 | Medium | Snapshot metadata contains missing predecessor references | 02 |
| DB-MIG-005 | Low | Migration 0041 alias and test do not distinguish runner from raw-byte hashes | 02 |
| DB-INT-001 | Medium | Three membership references lack database-enforced institution matching | 05 |
| DB-INT-002 | Medium | Grade history immutability is not fully enforced at database level | 05 |
| DB-PERF-001 | Medium | 60 foreign-key index candidates require measurement | 07 |
| DB-OPS-001 | High | Production backup and recovery assurance unavailable | 08 |
| DB-OPS-002 | Medium | Retention and orphan reconciliation requirements incomplete | 06, 08 |
| DB-SCHEMA-001 | Low | Documented SQL-owned schema exceptions | 01–02 |
| DB-SCHEMA-002 | Medium | Migration-defined assessment column is absent from Drizzle source | 02 |

## Finding details

### Prompt 03 fresh baseline disposition

| ID | Prompt 03 evidence | Current status |
|---|---|---|
| DB-SEC-001 | API authorization and local smoke passed; restricted-role database tests passed. Normal API runtime still used elevated `runner` | OPEN |
| DB-SEC-002 | Selected role attributes and test-role cleanup were checked; effective inherited `PUBLIC` TEMP was not audited | OPEN |
| DB-MIG-001 | `db:check` passed with three timestamp-order warnings; numbering gap remains | OPEN |
| DB-MIG-002 | Isolated test target has 47 recognized migration rows; historical development fingerprint was not reconciled | OPEN |
| DB-INT-001 | Database integration suite passed; the specific three relationships were not audited or changed in Prompt 03 | OPEN |
| DB-INT-002 | Audit-log append-only trigger was enabled after tests; grade-history immutability remains unverified | OPEN |
| DB-PERF-001 | No database workload or index benchmark ran | OPEN |
| DB-OPS-001 | No production backup, recovery target, or restore was verified | OPEN |
| DB-OPS-002 | No production storage retention or orphan reconciliation was run | OPEN |
| DB-SCHEMA-001 | Existing integration coverage passed; no fresh complete production schema comparison was performed | DOCUMENTED EXCEPTION |

### DB-SEC-001 — RLS integration

- **Evidence:** `packages/database/src/security/claim-bridge.ts` exports the
  trusted transaction context bridge; `apps/api/src/lib/db/database.ts`
  exposes the ordinary API database singleton. Prompt 01 source inspection
  again found no ordinary API call site for the bridge, while historical
  discovery reported an elevated local connection.
- **Limitation:** This does not establish a production vulnerability or data
  leak. The deployed role and request path were not inspected.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** SOURCE VERIFIED for bridge/export and API singleton;
  HISTORICAL AUDIT EVIDENCE for local elevated-role observation and test
  coverage; Prompt 03 AUTOMATED TEST VERIFIED for API authorization, local
  smoke, and isolated restricted-role database tests. Normal API runtime still
  used elevated `runner`, so ordinary-runtime RLS remains unverified.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Do not claim effective database-level RLS for normal
  API requests until the actual request context and restricted runtime role
  are tested together.

### DB-SEC-002 — inherited PUBLIC TEMP privilege

- **Evidence:** Historical discovery found TEMP granted through PUBLIC and
  reported a role-level revoke that did not remove the inherited privilege.
  Relevant source is `packages/database/src/security/restricted-role.ts`.
- **Limitation:** Prompt 01 did not connect to a database or recheck effective
  privileges.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** HISTORICAL AUDIT EVIDENCE; Prompt 03 rechecked
  selected role attributes and post-test cleanup, but did not audit effective
  inherited `PUBLIC` TEMP privileges.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Verify inherited privileges and any SECURITY DEFINER
  ownership, grants, and search paths under the approved local role model;
  never change production grants automatically.

### DB-MIG-001 — migration timestamps and numbering

- **Evidence:** Source journal is
  `packages/database/drizzle/meta/_journal.json`; the supplied audit records
  timestamp warnings involving `0030_academic_year_rollover`,
  `0043_soft_quicksilver`, and `0045_default_year_trigger_repair`, and a journal
  transition from `0033_assignment_attachments` to `0035_teacher_feedback`.
- **Limitation:** The custom runner uses journal order and hashes; irregular
  timestamps do not alone prove incorrect execution. No migrations or database
  checks were run in Prompt 01.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** SOURCE VERIFIED for current journal filenames and
  count; Prompt 03 `db:check` passed with the three timestamp-order warnings;
  HISTORICAL AUDIT EVIDENCE for the numbering gap.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Establish execution semantics and compatibility
  before any migration upgrade; do not rewrite applied migrations merely to
  silence warnings.
- **Prompt 05 evidence:** The current journal has 47 entries; the array is the
  custom runner's execution order. It confirms duplicate `when` for 0029/0030,
  decreases at 0043 and 0045, and missing index/filename 0034. Prompt 06
  recalculated all fingerprints with the runner algorithm: all 47 current
  migrations match; the 0041 alias overlaps its current runner hash. `db:check`
  exited 0 with three warnings. This proves source ordering and one local
  ledger reconciliation, not compatibility with standard timestamp-based
  tooling or representative upgrades.
- **Prompt 07 evidence:** A fresh local target applied all 47 entries in
  journal order, and the second run skipped all 47. `db:check` exited 0 with
  the existing timestamp warnings; the 0033→0035 numbering gap remains.
- **Prompt 09 evidence:** The hardened runner preserves journal-array execution,
  accepts only the three documented timestamp pairs, and requires future
  timestamps to advance beyond the historical maximum. New source and
  PostgreSQL regressions passed; a fresh chain and reconstructed 9/31/42/46
  prefixes crossed the irregularities and converged to the same schema.
  `db:check` still reports all three timestamp warnings and exits successfully.
- **Current status:** VERIFIED HISTORICAL EXCEPTION for the current custom
  runner. Standard timestamp-driven Drizzle execution/generation remains
  unverified; do not rewrite timestamps or fill the 0034 gap.

### DB-MIG-002 — unidentified migration fingerprint

- **Evidence:** Historical local discovery reported 48 ledger entries against
  47 recognized current migrations, with one unidentified fingerprint.
- **Limitation:** Prompt 01 did not connect to any database. The fingerprint
  must not be assumed to be migration 0034.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** HISTORICAL AUDIT EVIDENCE for the development
  fingerprint; Prompt 07's separate fresh target had exactly 47 recognized
  hashes and no unknown entries. This does not reconcile the protected
  development history.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Trace provenance and compatibility before applying
  migrations to any affected database; do not delete history or fabricate a
  replacement migration.
- **Prompt 05 evidence and Prompt 06 correction:** The read-only local
  `education_platform_dev` ledger has 48 rows and 48 distinct hashes. The
  correct runner-algorithm reconciliation is 47 current hashes plus one
  unmatched value at id 67:
  `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b`,
  `created_at=1792857426383`. Prompt 05 initially misclassified the 0041 row
  by hashing raw bytes; Prompt 06 established that the declared alias equals
  the current runner hash. `created_at` copies journal `when`, not application
  time.
- **Provenance classification:** F — UNRESOLVED UNKNOWN FINGERPRINT.
- **Migration 0034 relationship:** UNVERIFIABLE. No evidence connects the hash
  to 0034, but the local Git repository is shallow and pre-import history is
  unavailable.
- **Prompt 09 containment:** The hardened runner rejects unsupported
  fingerprints before pending SQL, verified on an isolated synthetic ledger.
  The affected historical database was not accessed and its original row was
  not changed.
- **Current status:** CONTAINED, NOT HISTORICALLY RESOLVED — preserve the row
  and block upgrades of the affected database. Fresh and supported synthetic
  tests do not establish provenance for this historical row.

### DB-MIG-003 — unknown and malformed ledger history is not rejected

- **Evidence:** `packages/database/migrate.mjs` loads ledger hashes into a set,
  then checks only the current migration hash or aliases scoped by the current
  tag. It does not reject or report remaining unknown hashes. On a disposable
  canonical prefix 0046 plus an unknown hash, the runner exited successfully,
  applied 0047, and retained the unknown row. On a duplicate 0046 hash it also
  exited successfully and applied 0047, leaving 48 rows but only 47 distinct
  hashes. With 0042 missing while 0043–0046 remained, it attempted replay and
  failed at existing DDL with SQLSTATE `42P07` rather than reporting a
  non-prefix ledger during preflight.
- **Classification:** CONFIRMED RUNNER BEHAVIOR / CONTROL GAP.
- **Severity:** MEDIUM. The runner can continue without surfacing an
  unexplained history entry. This does not prove the observed row caused
  schema damage.
- **Verification status:** SOURCE VERIFIED and LOCAL RUNTIME VERIFIED for the
  three synthetic malformed-ledger scenarios. These tests did not use or
  explain the protected historical unknown row.
- **Prompt 09 implementation:** Static journal/file/fingerprint validation now
  precedes connection; under the reserved-session lock, ledger structure,
  hashes, order, prefix, and journal metadata are validated before selecting
  pending SQL. Unknown, duplicate, non-prefix, malformed, and application
  schema without trusted ledger states fail before pending SQL.
- **Prompt 09 acceptance:** Isolated PostgreSQL tests preserved both ledger
  rows and schema sentinels for rejected states; invalid journal input failed
  before connection. Fresh install, four positive prefixes, SQL/ledger
  rollback, retry, interruption, lock timeout, and concurrent runner tests
  passed.
- **Recommended action:** Preserve fail-closed behavior; do not mutate or
  automatically repair the observed historical row.
- **Blocks fresh installation:** No, based on current evidence.
- **Blocks historical upgrade:** YES until the unknown history is explained;
  local malformed-history handling is now hardened but does not reconcile it.
- **Blocks production approval:** YES; production migration history and
  unknown-entry handling are not verified.

### DB-MIG-004 — missing snapshot predecessor references

- **Evidence:** The current 35 version-7 snapshots have unique IDs.
  `0004_snapshot.json` references predecessor
  `92889b9b-0942-40fc-a11b-c171ba04d68f`, and `0031_snapshot.json` references
  predecessor `422226de-b37c-467d-a5ef-66e18899fdb5`; neither ID occurs in the
  current snapshot set.
- **Classification:** CONFIRMED METADATA INCONSISTENCY; generation impact is
  UNVERIFIED.
- **Severity:** MEDIUM. The custom SQL runner does not read snapshots, but the
  complete Drizzle schema-generation chain has not been established.
- **Verification status:** SOURCE VERIFIED. No snapshot was regenerated and
  no `db:generate` command was run.
- **Prompt 09 disposition:** The custom runner's source boundary is documented:
  it reads the canonical journal and SQL files, not snapshots. No snapshot was
  regenerated or edited. Standard Drizzle generation compatibility was not
  run and remains open.
- **Recommended action:** Resolve snapshot lineage and schema-generation
  behavior in a separately authorized scope. Do not fabricate snapshots or
  rewrite applied migration history.
- **Blocks fresh custom-runner installation:** No, based on current evidence.
- **Blocks existing upgrade:** Not established for the custom runner.
- **Blocks production approval:** YES; production generation/release process
  has not been verified.

### DB-MIG-005 — 0041 alias fingerprint and test discrepancy

- **Evidence:** `0041_notification_retry_scheduling.sql` contains invalid
  UTF-8 byte `0x97` in a SQL comment. Raw file bytes hash to
  `8dd4e6dbc30ff7de7c803d77739284a67aba5d892b8c95df63600fc37834ffef`; the
  actual runner reads UTF-8 text, replaces the invalid byte with U+FFFD, and
  hashes the result as
  `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd`. That
  runner hash equals the declared 0041 alias and the local ledger row.
- **Test gap:** `migrate-runner.db.test.ts` hashes a raw `Buffer`, attempts to
  update rows matching the raw digest, does not assert the affected-row count,
  then passes because a fresh run already inserted the alias/current digest.
  The test does not independently prove handling of a distinct historical
  content hash.
- **Classification:** CONFIRMED HASH-INPUT / TEST-COVERAGE GAP.
- **Severity:** LOW. No current migration execution failure is proven; the
  issue limits confidence in historical alias evidence and caused Prompt 05's
  catalog to misclassify one row.
- **Verification status:** SOURCE VERIFIED. Prompt 09 tests the exact UTF-8
  runner-text digest, the equality of the declared alias to that digest, and
  one unique matching identity without modifying the ledger.
- **Prompt 09 disposition:** The raw-Buffer test discrepancy is corrected.
  No authentic distinct historical digest exists in available evidence, so a
  separate alias-only historical state remains unverified.
- **Recommended action:** Preserve current SQL and alias. Add support for a
  distinct historical digest only when an authentic artifact and equivalent
  effects are evidenced.
- **Blocks clean fresh installation:** No based on current evidence.
- **Blocks affected historical upgrade:** Alias-specific support is not
  independently verified; the separate DB-MIG-002 unknown still blocks this
  database.
- **Blocks production approval:** YES; migration fingerprint compatibility and
  production history remain unverified.

### DB-INT-001 — cross-tenant membership references

- **Evidence:** The three references are `announcements.author_id`,
  `calendar_events.created_by_membership_id`, and
  `holidays.created_by_membership_id`.
- **Limitation:** Application-level validation exists; this finding is about
  the missing database-enforced institution match in those relationships.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** HISTORICAL AUDIT EVIDENCE; Prompt 03 database
  integration tests passed, but no targeted audit or source change for these
  three references was performed.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Decide and verify same-institution constraints
  without breaking legitimate records.

### DB-INT-002 — grade history immutability

- **Evidence:** The `grade_entry_history` table is documented as historical and
  not to be updated or deleted, while the audit reported application-role
  UPDATE/DELETE grants and policies without a corresponding immutability
  trigger.
- **Limitation:** Prompt 01 did not inspect live permissions or run a
  restricted-role test.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** HISTORICAL AUDIT EVIDENCE; Prompt 03 observed the
  audit-log append-only trigger enabled after tests, but did not verify
  `grade_entry_history` immutability under restricted application roles.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Verify protection under actual restricted
  application roles and separately verify audit-log immutability. Do not claim
  protection against every PostgreSQL superuser or authorized maintenance
  operation.

### DB-PERF-001 — foreign-key index candidates

- **Evidence:** Historical structural audit: 157 foreign keys, 97 with suitable
  B-tree index coverage and 60 candidates without suitable leading-column
  coverage.
- **Limitation:** No production workload, representative production statistics,
  or benchmark was available; Prompt 01 ran none.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** HISTORICAL AUDIT EVIDENCE only; Prompt 03 did not run
  a database workload, index, or query-plan benchmark.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Measure query patterns and plans before any index
  change. The 60 candidates are not an approved list of new indexes.

### DB-OPS-001 — production backup and recovery

- **Evidence:** `docs/database-backup-restore.md` documents provider-neutral
  procedures and historical local synthetic restore exercises.
- **Limitation:** The document states provider schedule, storage, and retention
  are plan inputs; it does not prove a production backup, production restore,
  RPO, or RTO.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** DOCUMENTATION ONLY for runbook; HISTORICAL AUDIT
  EVIDENCE for local synthetic restore exercises. Prompt 03 ran no backup or
  restore operation.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Production recoverability cannot be approved until
  provider-backed backup and isolated restore evidence exists.

### DB-OPS-002 — retention and orphan reconciliation

- **Evidence:** `docs/production-storage.md` describes a dry-run-first cleanup
  for expired, database-tracked pending uploads and says broader
  bucket-wide discovery and automatic retention purge are not configured.
- **Limitation:** No live storage project or bucket was accessed; full
  institutional data-retention rules are not established here.
- **Implementation status:** OPEN — DOCUMENTED ONLY.
- **Verification status:** SOURCE VERIFIED for documentation boundary;
  production behavior NOT VERIFIED. Prompt 03 used local storage only and ran
  no retention or orphan-reconciliation operation.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Define safe retention and orphan reconciliation
  before deletion workflows; do not automatically purge academic or audit
  history.

### DB-SCHEMA-001 — SQL-owned tables

- **Evidence:** `packages/database/src/security/tenant-ownership.ts` registers
  `attendance_alerts` and `attendance_risk_policies`; the ownership test names
  them as the only schemaless Phase 8 exceptions. Current source count is 60
  Drizzle `pgTable` declarations plus 2 documented SQL-owned tables.
- **Limitation:** This is source-level ownership evidence, not a fresh live
  schema comparison.
- **Implementation status:** DOCUMENTED EXCEPTION; no remediation needed in
  Prompt 01.
- **Verification status:** SOURCE VERIFIED. Prompts 07 and 09 created and
  structurally verified both SQL-owned tables on fresh local targets; Prompt 09
  also verified both in each reconstructed supported upgrade schema. This does
  not make them Drizzle-owned or close restricted-role/production questions.
- **Production verification:** NOT VERIFIED.
- **Closure implication:** Preserve the explicit exceptions and verify their
  migration and role compatibility in the assigned stages.
- **Prompt 05 evidence:** Migrations 0038 and 0039 define
  `attendance_risk_policies` and `attendance_alerts`; the current ownership
  registry and test still declare exactly those two SQL-owned exceptions.
  Prompt 05 made no conversion or schema change.
- **Current status:** DOCUMENTED EXCEPTION; fresh and synthetic upgrade schema
  compatibility verified locally. Restricted-role and production verification
  remain future work.

### DB-SCHEMA-002 — migration-defined assessment question version column

- **Evidence:** Migration
  `packages/database/drizzle/0036_prompt1_question_bank.sql` adds nullable
  `assessment_questions.question_version_id uuid`, references
  `question_versions(id)` with `ON DELETE SET NULL`, and creates
  `assessment_questions_question_version_id_idx`. On Prompt 07's fresh
  initial Prompt 07 target, `assessment_questions` had 12 columns while the
  then-current Drizzle declaration had 11. This was the only extra column
  across the 60 Drizzle-owned tables; all 62 application tables were present.
- **Classification:** CONFIRMED SOURCE-TO-RUNTIME SCHEMA MISMATCH.
- **Severity:** MEDIUM.
- **Component:** Assessment-question persistence and its Drizzle schema
  declaration.
- **Reproduction:** Apply the canonical migrations to a new local disposable
  database and compare the `assessment_questions` catalog columns with the
  current Drizzle table declaration.
- **Impact when identified:** The database contained a nullable
  question-version reference that the then-current ORM schema did not model.
  The API query also aliased the assessment question ID as the version ID.
  Those inconsistencies have since been corrected locally.
- **Implementation status:** RESOLVED LOCALLY after separate user
  authorization; existing migration history was not rewritten.
- **Verification status:** FRESH LOCAL DATABASE VERIFIED for migration 0036,
  column, foreign key and index; SOURCE VERIFIED for the Drizzle declaration.
  A new fresh target matched all 60 Drizzle tables and 569 Drizzle columns;
  the database integration test verified reference persistence and
  `ON DELETE SET NULL`.
- **Production verification:** NOT VERIFIED; no production database was
  inspected.
- **Prompt 07 closure:** COMPLETE; the source-to-runtime table/column gate
  passes.
- **Prompt 08 disposition:** COMPLETE as synthetic verification; no source
  changes. The local mapping remains intact and production compatibility is
  still NOT VERIFIED.

## Prompt 01 disposition

- Findings recorded: **10/10**.
- Findings resolved by Prompt 01: **0**.
- Findings omitted: **0**.
- Production findings verified: **0**.

## Prompt 03 disposition

- Findings reviewed against fresh baseline evidence: **10/10**.
- Findings resolved by Prompt 03: **0**.
- Findings remaining open or documented: **10/10**.
- Production findings verified: **0**.
- See [`stage-01/prompt-03-report.md`](stage-01/prompt-03-report.md) for the
  exact security classification and limitations.

## Prompt 04 disposition

| ID | Prompt 04 evidence | Current status |
|---|---|---|
| DB-SEC-001 | Full API and database suites passed on a fresh target; API runtime still uses its shared `getDb()` pool, and no ordinary API Claim Bridge call site was found | OPEN |
| DB-SEC-002 | Restricted-role suites passed and the four named roles' selected attributes/membership edges were read-only checked; effective inherited `PUBLIC` TEMP and privileged-function grants were not audited | OPEN |
| DB-MIG-001 | 47 current migrations applied to a newly provisioned isolated target; `db:check` passed with the same three timestamp-order warnings and the 0033→0035 numbering gap remains | OPEN |
| DB-MIG-002 | Fresh target contains 47 recognized migration rows/hashes; the historical development fingerprint was not inspected or reconciled | OPEN |
| DB-INT-001 | Full database tests passed; the three same-institution relationships were not specifically audited or changed | OPEN |
| DB-INT-002 | Full database tests passed; grade-history immutability was not specifically verified under restricted application roles | OPEN |
| DB-PERF-001 | No representative workload, query-plan comparison, index measurement or pooler capacity test ran | OPEN |
| DB-OPS-001 | Architecture contract reviewed the provider-neutral runbook; no backup or restore rehearsal ran and no production recovery facts were verified | OPEN |
| DB-OPS-002 | Storage boundary was documented; no retention or orphan-reconciliation action ran | OPEN |
| DB-SCHEMA-001 | Source tests reconfirmed 60 Drizzle tables and two intentional SQL-owned exceptions; complete production schema comparison remains absent | DOCUMENTED EXCEPTION |

Prompt 04 resolved **0/10** findings. All ten remain open or documented as an
intentional exception; production verification remains **0/19**. See
[`stage-01/prompt-04-report.md`](stage-01/prompt-04-report.md) for exact quality
results, limits, and migration handoff.

## Prompt 05 disposition

Prompt 05 added two evidence-based Stage 02 findings. It resolved **0/12**
currently tracked findings; DB-SCHEMA-001 remains an intentional documented
exception. The local source/ledger audit is complete, but migration
implementation and verification remain open. Production verification remains
**0/19**.

| ID | Prompt 05 evidence | Current status |
|---|---|---|
| DB-MIG-001 | 47/47 file-journal mappings; three timestamp warnings; missing index/number 0034; custom order is journal-array order | OPEN |
| DB-MIG-002 | Local ledger correction: 47 current runner-hash matches and one unknown; the 0041 alias overlaps its current runner hash | OPEN — provenance investigation continued in Prompt 06 |
| DB-MIG-003 | Source ignores unknown ledger hashes; current local DB has one unknown row | OPEN — Prompt 09 hardening candidate |
| DB-MIG-004 | Two snapshot predecessor IDs are absent; generation impact was not exercised | OPEN — Prompt 09 verification |
| DB-SCHEMA-001 | Migrations 0038/0039 and ownership test confirm the two SQL-owned attendance tables | DOCUMENTED EXCEPTION |

See [`stage-02/prompt-05-report.md`](stage-02/prompt-05-report.md),
[`stage-02/migration-chain-audit.md`](stage-02/migration-chain-audit.md), and
[`stage-02/migration-risk-register.md`](stage-02/migration-risk-register.md)
for the evidence and limits.

## Prompt 06 disposition

Prompt 06 completed the focused investigation but did not resolve DB-MIG-002.
The finding remains MEDIUM, class F — UNRESOLVED UNKNOWN FINGERPRINT; the
relationship to migration 0034 is UNVERIFIABLE. Prompt 06 added DB-MIG-005 for
the confirmed 0041 raw-byte/runner-hash and alias-test discrepancy. At the
Prompt 06 checkpoint, **0/13 tracked findings were resolved**; DB-SCHEMA-001
remained a documented exception. Production verification was **0/19**.

| ID | Prompt 06 evidence | Current status |
|---|---|---|
| DB-MIG-001 | No evidence the timestamp irregularities caused the unknown row; the local runner iterates journal array order | OPEN |
| DB-MIG-002 | Unknown row id 67 re-observed; current and available historical searches found no match; shallow history prevents complete provenance | OPEN — MEDIUM; affected DB upgrade blocked |
| DB-MIG-003 | Runner silently ignores unknown hashes | OPEN — Prompt 09 hardening |
| DB-MIG-004 | Two snapshot predecessors remain absent; no generation was run | OPEN — Prompt 09 verification |
| DB-MIG-005 | 0041 runner digest equals declared alias; test hashes raw Buffer and does not assert its update | OPEN — LOW; Prompt 09 test correction |
| DB-SCHEMA-001 | 0038/0039 ownership exceptions preserved | DOCUMENTED EXCEPTION |

See [`stage-02/unknown-migration-fingerprint-investigation.md`](stage-02/unknown-migration-fingerprint-investigation.md),
[`stage-02/fingerprint-evidence-matrix.md`](stage-02/fingerprint-evidence-matrix.md),
and [`stage-02/migration-provenance-timeline.md`](stage-02/migration-provenance-timeline.md).

## Prompt 07 disposition — status at Prompt 07 close

Prompt 07 added DB-SCHEMA-002 after a fresh source-to-runtime comparison.
Following separate authorization, its Drizzle mapping was reconciled and a
second fresh target passed the complete table/column comparison. The 490-test
database integration suite and 111 focused assessment API tests passed.
Across the program, **1/14 tracked findings is resolved locally**
(DB-SCHEMA-002); DB-SCHEMA-001 remains a documented exception and other
findings remain open. Production verification remains **0/19**. At Prompt 07
close, Prompt 08 was complete and Prompt 09 had not started.

| ID | Prompt 07 evidence | Status at Prompt 07 close |
|---|---|---|
| DB-MIG-001 | 47 migrations applied in journal order and safely skipped on repeat; `db:check` exits 0 with the three timestamp warnings and the numbering gap remains | OPEN |
| DB-MIG-002 | Fresh target has 47 recognized hashes and no unknown entries; the historical development fingerprint remains unresolved and its database remains upgrade-blocked | OPEN |
| DB-MIG-003 | Fresh-runner path passed, but synthetic unknown and duplicate hashes were accepted; missing 0042 failed only at replayed DDL | OPEN — Prompt 09 hardening |
| DB-MIG-004 | Prompt 07 did not regenerate or repair snapshot metadata | OPEN |
| DB-MIG-005 | Focused migration-runner tests passed; distinct historical digest coverage remains absent | OPEN |
| DB-SCHEMA-001 | Both documented SQL-owned attendance tables were created and structurally verified | DOCUMENTED EXCEPTION |
| DB-SCHEMA-002 | Separate user-authorized mapping and repository correction; fresh comparison reports 60 Drizzle tables/569 columns with no differences | RESOLVED LOCALLY |

See [`stage-02/prompt-07-report.md`](stage-02/prompt-07-report.md) and
[`stage-02/fresh-database-migration-verification.md`](stage-02/fresh-database-migration-verification.md)
for the exact evidence, limitations, and recovery boundary.

## Prompt 08 disposition

Prompt 08 is **COMPLETE** as a verification and defect-discovery prompt.
Four synthetic canonical prefixes upgraded to the exact 47-entry current
ledger; before-upgrade row manifests and final schema definitions matched the
fresh reference. Invalid legacy values in migrations 0001, 0003, and 0004
failed transactionally. Controlled SQL/ledger failure, interruption/retry,
actual concurrent runner overlap, API compatibility, and focused tests were
verified. No authentic historical checkpoint was available; DB-MIG-002 remains
unresolved, and its database remains upgrade-blocked. DB-MIG-003 requires
fail-closed hardening in Prompt 09. Production remains **0/19 NOT VERIFIED**.

| ID | Prompt 08 evidence | Current status |
|---|---|---|
| DB-MIG-001 | Four prefixes crossed journal irregularities in array order; each reached 47/47 and skipped 47/47 on repeat; `db:check` passed with three warnings | OPEN — timestamp-tool compatibility remains |
| DB-MIG-002 | Protected historical database was not accessed; unknown fingerprint provenance remains unresolved | OPEN — affected database remains upgrade-blocked |
| DB-MIG-003 | Unknown and duplicate hashes were accepted; missing 0042 failed on replayed DDL without preflight validation | OPEN — Prompt 09 hardening |
| DB-MIG-004 | No snapshot files were regenerated; existing predecessor references remain | OPEN |
| DB-MIG-005 | Current 0041 alias equals current runner-text hash; no authentic distinct old artifact exists | OPEN — authentic alias support unverified |
| DB-SCHEMA-001 | SQL-owned attendance tables match the fresh schema in all four upgraded targets | DOCUMENTED EXCEPTION |
| DB-SCHEMA-002 | Prompt 07 local mapping remains resolved; no Prompt 08 source changes | RESOLVED LOCALLY |

See [`stage-02/prompt-08-report.md`](stage-02/prompt-08-report.md) and its
checkpoint, data-preservation, schema, and failure/concurrency matrices for
exact counts and safety boundaries.

## Prompt 09 disposition

Prompt 09 completed the authorized local migration hardening and documentation
scope after its full quality pipeline passed. DB-MIG-003 is **RESOLVED LOCALLY**;
DB-MIG-001 is a **VERIFIED HISTORICAL EXCEPTION** for the canonical custom
runner, while standard timestamp-based tooling remains unverified. DB-MIG-005's
test-input discrepancy is **RESOLVED LOCALLY**, but a distinct historical
alias is not established. DB-MIG-002 remains **CONTAINED, NOT HISTORICALLY
RESOLVED**; the affected database remains upgrade-blocked. DB-MIG-004's
snapshot-generation boundary remains open. DB-SCHEMA-001 remains a documented
SQL ownership exception with fresh and synthetic-upgrade schema verification.

The final full repository run passed 411 test files and 6,165 tests. Fresh
migration, four reconstructed prefixes, failure safety, interruption, retry,
and concurrent runner behavior passed on disposable local PostgreSQL.
Production verification remains **0/19 NOT VERIFIED**. See
[`stage-02/prompt-09-report.md`](stage-02/prompt-09-report.md) and
[`stage-02/stage-02-completion-report.md`](stage-02/stage-02-completion-report.md)
for the evidence and restrictions.

## Prompt 10 disposition

Prompt 10 implemented and locally verified the owner, migrator, and reserved
runtime role architecture on disposable PostgreSQL clusters. The active API
runtime was not switched to the new runtime identity; effective runtime grants,
RLS enforcement, inherited PUBLIC TEMP, and SECURITY DEFINER ACLs remain open.

| ID | Prompt 10 evidence | Current status |
|---|---|---|
| DB-SEC-001 | Owner/migrator/runtime identities and migration-only role assumption passed isolated tests; ordinary API runtime still uses its existing `DATABASE_URL`, and effective request-context RLS was not established | OPEN |
| DB-SEC-002 | Membership and administrative attributes were verified on isolated roles; effective inherited PUBLIC TEMP and privileged-function grants were not audited | OPEN |

Prompt 10 is **COMPLETE WITHIN VERIFIED LOCAL SCOPE**. The earlier attempt's
metadata-only connection to the prohibited shared local cluster and a later
retry's reuse of an API on port 3001 remain documented. The user reviewed the
possible effects of that API run and authorized a new isolated verification.
The new run used a fresh marked PostgreSQL cluster and a dedicated API port
confirmed unbound before startup; its temporary API started and stopped within
the verifier, which passed 42/42 checks. A fresh-cluster role suite passed
10/10, and the full suite passed 412 files / 6,185 tests. The retry does not
retroactively establish the earlier API target or effects. Runtime privilege
activation, effective grants, RLS enforcement, inherited PUBLIC TEMP, and
SECURITY DEFINER ACLs remain open for later prompts. Prompt 11 is eligible but
unstarted. Full evidence is in
[`stage-03/prompt-10-report.md`](stage-03/prompt-10-report.md).
