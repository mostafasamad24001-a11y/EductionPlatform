# PROMPT 08/40 — COMPLETE

**Stage:** 02 — Migration Integrity & Upgrade Safety  
**Objective:** Verify representative existing-schema upgrade paths, data
preservation, fresh-schema convergence, failure/retry behavior, and concurrent
migration execution without using the protected historical database.  
**Implementation disposition:** `MIGRATION SAFETY IMPLEMENTATION — HARDENING REQUIRED`

## Executive summary

- Prompt 07's completion evidence was reviewed: 47 migrations applied, safe
  repeat, fresh schema comparison, focused test results, and its report/checklist
  markers are present.
- **Authentic historical checkpoints:** 0. The available source history is
  shallow and does not include actual historical database snapshots or a
  distinct original 0041 SQL artifact.
- **Synthetic supported upgrade paths:** 4 of 4 passed. The starts were exact
  canonical journal prefixes of 9, 31, 42, and 46 applied entries; the current
  runner applied the expected 38, 16, 5, and 1 remaining migrations.
- **Failed positive paths:** 0. All four reached the exact 47-row canonical
  migration ledger; all four safely skipped all 47 on repeat.
- **Data preservation:** All original rows and original-column values in the
  20-, 48-, and 63-table starting manifests matched after upgrade. The
  source-defined academic-year lifecycle rewrite and expected permission/config
  additions are documented separately.
- **Schema convergence:** All four upgraded databases produced the same
  normalized schema-only dump as the Prompt 07 fresh reference. Catalog counts
  also matched: 62 public tables, 596 columns, 393 constraints, 246 indexes,
  59 RLS-enabled tables, 225 policies, 2 public triggers, and 16 routines.
- **Negative behavior:** The runner ignores an unknown migration hash, accepts
  duplicate ledger hashes, and does not preflight a missing earlier hash. These
  reproducible synthetic findings are recorded under DB-MIG-003 and must be
  hardened before an unsafe history may be upgraded.
- **Transaction and concurrency:** SQL failure, legacy constraint failure,
  ledger insertion failure, interruption/retry, and actual concurrent
  advisory-lock contention were exercised in isolated local databases.
- **Historical limitation:** The unidentified hash recorded under DB-MIG-002
  remains unresolved. Its database was not inspected or modified and remains
  explicitly upgrade-blocked. No synthetic success changes that restriction.
- **Production:** Not contacted or verified; the production verification
  ledger remains 0/19. No live provider, deployment, or secret value was used.
- **Prompt 09:** The exact safe acceptance tests are documented. Prompt 09 is
  ready for separate authorization and was not started.

## Starting and final repository state

- Starting branch: `main`.
- Starting HEAD: `78ff310ddbcfbd9d1d572a3fdc1a8a63c719111c`.
- Starting worktree: clean, confirmed before any documentation changes.
- The starting canonical-source fingerprint recorded for the migration
  directory, runner, and alias file was
  `8c81586aca53b0ef4fd891d5b06aaadc63cadc1523b9c56db6cd84f1fdf7e2cb`.
- The starting tree was clean at that HEAD. Final source-path diff verification
  confirmed the canonical migrations, journal, snapshots, runner, and alias
  file remain byte-for-byte equal to that starting HEAD.
- Final worktree contains only the verification-documentation changes listed
  below. No commit, branch switch, reset, stash, or other Git write operation
  was performed.

## Evidence and checkpoint report

The four positive states are synthetic canonical prefixes reconstructed from
the current migration SQL and journal. They are not represented as actual
historical deployments.

| Checkpoint | Classification | Starting applied | Final state | Result |
|---|---|---:|---:|---|
| `campus_upgrade_p08_prefix_0008` | Synthetic canonical prefix | 9 | 47 | PASS |
| `campus_upgrade_p08_prefix_0030` | Synthetic canonical prefix | 31 | 47 | PASS |
| `campus_upgrade_p08_prefix_0042` | Synthetic canonical prefix | 42 | 47 | PASS |
| `campus_upgrade_p08_prefix_0046` | Synthetic canonical prefix | 46 | 47 | PASS |
| Protected historical development database | Historical, fingerprint unresolved | Not read | Not run | BLOCKED; not accessed |

Starting ledger hashes were verified against the canonical prefixes, not
inferred from row counts. Final ledgers were checked in `id` order against all
47 canonical runner-text hashes and journal timestamps; each final ledger had
47 rows and 47 distinct hashes.

## Upgrade execution accounting

| Scenario | Initially applied | Expected pending | Actually applied | Final ledger | Result |
|---|---:|---:|---:|---:|---|
| Prefix 0008 | 9 | 38 | 38 | 47 rows / 47 unique | PASS |
| Prefix 0030 | 31 | 16 | 16 | 47 / 47 | PASS |
| Prefix 0042 | 42 | 5 | 5 | 47 / 47 | PASS |
| Prefix 0046 | 46 | 1 | 1 | 47 / 47 | PASS |
| Repeat on each positive target | 47 | 0 | 0; 47 skipped each | 47 / 47 | PASS |

The journal timestamp anomalies and numbering gap were crossed in canonical
journal-array order. `db:check` still reports the three known timestamp warnings
and passes; this does not establish timestamp-tool compatibility.

## Data preservation and expected transformations

See [`upgrade-data-preservation-matrix.md`](upgrade-data-preservation-matrix.md)
for baseline manifest hashes, business-category coverage, transformations,
and invalid-data failure fixtures.

- No original source rows or original columns were missing on any positive
  path.
- Prefix 0008 migrations added three expected permissions, two permission-role
  links, and two institution configuration rows.
- Migration 0029 rederived lifecycle status from the database date. The three
  synthetic academic years ended before 2026-11-27 and became `closed`;
  original identifiers and date fields remained unchanged.
- The SQL-owned attendance tables converged structurally to the fresh schema;
  no sample business rows were placed in them, so data preservation there is
  NOT APPLICABLE.
- Invalid-data fixtures confirmed that migrations 0001, 0003, and 0004 fail
  transactionally rather than rewriting or accepting the incompatible data.

## Fresh-versus-upgraded schema report

The normalized schema-only dump SHA-256 for the fresh reference and every
upgraded target was
`a0ac38da705f30b3712e803f8ef752526f29808b2b05a4f18d614395145b6b0f`.
There were no schema differences in tables, columns, types, defaults,
constraints, indexes, functions, triggers, policies, or SQL-owned tables. No
unvalidated constraint remained.

Catalog counts for all five databases: 62 public tables, 596 public columns,
62 primary keys, 157 foreign keys, 165 CHECK constraints, 9 unique constraints,
393 total constraints, 246 indexes, 59 RLS-enabled tables, 225 policies, 2
non-internal public triggers, and 16 routines in `public`, `app_security`, and
`auth`.

## Alias and malformed-history results

- The 0041 alias equals the current runner's text hash. The existing focused
  test exercises identity matching but does not prove recognition of a
  distinct historical hash. No authentic old SQL artifact was available.
- On a synthetic 0046 prefix with an unknown hash, the runner exited
  successfully, applied 0047, and retained the unknown entry.
- On a synthetic 0046 ledger with a duplicate 0046 hash, the runner exited
  successfully and applied 0047, leaving 48 rows but only 47 distinct hashes.
- With 0042 removed while 0043–0046 remained, the runner attempted 0042 and
  failed with SQLSTATE `42P07` because the relation already existed. It did
  not make a clear prefix-validation diagnosis.
- These scenarios update DB-MIG-003 only. They do not establish provenance for
  the separate historical unknown under DB-MIG-002.

## Failure, atomicity, interruption, and concurrency

The controlled SQL failure rolled back its test DDL and row, left no migration
ledger row, and did not run the following test migration. A ledger-insert
trigger proved that the migration SQL and ledger insert rolled back together;
after removing the trigger, retry succeeded. Three incompatible historical
data scenarios stopped with SQLSTATE `23502`, `23514`, and `23505`, preserving
the failing source data and prior ledger state.

A test-only migration interrupted during `pg_sleep` exited 143; its uncommitted
table and ledger row were absent, and a retry succeeded. Two actual runner
processes overlapped: PostgreSQL showed the second waiting on the advisory
lock while the first held it. The first applied once and the second skipped.
The runner has no dedicated lock-wait deadline, which remains an operational
hardening item.

The commit-response-loss window was not induced. Source-level classification:
a lost client response after successful database commit can appear as a
process failure, while the committed ledger hash allows a later run to skip.
No runtime claim is made for that ambiguous case.

## Targeted test report

Fresh Prompt 08 execution:

| Command/check | Scope | Outcome |
|---|---|---|
| `pnpm --filter @education-template/database exec vitest run --config vitest.config.db.ts tests/migrate-runner.db.test.ts` | Migration runner integration | 1 file, 7 tests passed |
| `pnpm --filter @education-template/api exec vitest run --config vitest.config.ts src/modules/attendance/attendance.service.integration.test.ts src/modules/assessments/assessment.concurrency.integration.test.ts src/modules/grades/grade.core.integration.test.ts` | Attendance, assessment concurrency, grades | 3 files, 33 tests passed |
| `pnpm --filter @education-template/database db:check` | Canonical static migration check | Exit 0; three previously documented timestamp warnings; no errors |
| `pnpm --filter @education-template/database local:env:check` | Local endpoint separation | Passed; explicit safe local targets were distinct |
| In-process Fastify `app.inject` smoke | Liveness, readiness, local login, academic years, cross-tenant denial | Liveness/readiness/login 200; one own-tenant year; cross-tenant request 403 |
| Positive-upgrade repeat | Four final synthetic targets | Each applied 0 and skipped 47 |

Earlier Prompt 07 test totals are historical evidence, not counted as fresh
Prompt 08 execution. Typecheck and lint were NOT RUN: no tracked application,
test, runner, or migration code changed; the full Stage 02 quality pipeline
remains assigned to Prompt 09.

## Findings and next prompt acceptance

| Finding | Prompt 08 evidence | Current disposition |
|---|---|---|
| DB-MIG-001 | All four paths followed journal order and handled irregular timestamps; `db:check` passes with three warnings | OPEN |
| DB-MIG-002 | No access to the affected database; unknown fingerprint remains unresolved | OPEN; affected database remains upgrade-blocked |
| DB-MIG-003 | Unknown and duplicate hashes were accepted; non-prefix history failed only at replayed DDL | OPEN; Prompt 09 must add fail-closed preflight and no-change tests |
| DB-MIG-004 | Snapshot metadata was not regenerated; migration execution does not consume snapshots | OPEN |
| DB-MIG-005 | Current alias equals current runner hash; distinct authentic alias remains unverified | OPEN |
| DB-SCHEMA-001 | Both SQL-owned attendance tables matched the fresh schema | Documented exception |
| DB-SCHEMA-002 | Prompt 07 mapping remains resolved locally; no change in Prompt 08 | Resolved locally |
| DB-DEP-01 | Positive upgrade, preservation, transaction and overlap evidence complete; unsafe-history handling remains | IN PROGRESS |

Prompt 09 handoff is recorded in
[`migration-failure-and-concurrency-verification.md`](migration-failure-and-concurrency-verification.md).
The priority tests are: reject unknown, duplicate, and non-prefix histories
before SQL; prove schema and ledger unchanged; keep the 0041 alias evidence-based;
retain the DB-MIG-002 block; and decide a safe lock-wait bound. No Prompt 09
implementation was started.

## Safety, implementation, and resources

- **DOCUMENTATION ONLY** in the tracked workspace. No canonical SQL, runner,
  alias, journal, snapshot, Drizzle schema, API behavior, test source, or
  business behavior changed.
- All work used the local disposable PostgreSQL service. The protected
  development database, production, Supabase, storage, and deployment were not
  contacted. No credential or secret value was read or displayed.
- No cluster role mutation was performed. The local cluster still reported 19
  roles and 3 memberships; migration SQL contains no cluster-wide role DDL.
- The four positive databases were retained as synthetic evidence. All
  test-only databases, negative clones, test schemas, fixture directories,
  manifests, and logs were removed after the persistent report was written.
  The migration test suite's generated `rh_migrate_*` databases were also
  absent after its own cleanup.
- The final captured migration-test invocation created and then dropped
  `rh_migrate_fail_mwy2tcng`, `rh_migrate_fresh_mwy2tcng`, and
  `rh_migrate_parallel_mwy2tcng`. An earlier invocation did not print its
  generated suffixes; its cleanup ran, and the final catalog check found no
  `rh_migrate_*` database remaining.
- Final progress at Prompt 08 close: **8/40 (20%)**; Stage 02 **4/5 (80%)**.
  Prompt 09 was next and had not started; production remained NOT APPROVED.
  See the Prompt 09 report for the current status.

## Changed files

Verification documentation:

- `docs/database-completion/stage-02/prompt-08-report.md`
- `docs/database-completion/stage-02/historical-checkpoint-matrix.md`
- `docs/database-completion/stage-02/upgrade-data-preservation-matrix.md`
- `docs/database-completion/stage-02/fresh-vs-upgraded-schema-matrix.md`
- `docs/database-completion/stage-02/migration-failure-and-concurrency-verification.md`
- `docs/database-completion/stage-02/migration-risk-register.md`
- `docs/database-completion/findings-register.md`
- `docs/database-completion/dependency-ledger.md`
- `docs/database-completion/production-verification-ledger.md`
- `docs/database-completion/master-checklist.md`
- `docs/database-completion/progress-tracker.md`
- `docs/database-completion/README.md`

No synthetic fixture or test-only tool was retained in the repository.

### Exact local database inventory

Retained positive synthetic evidence:

- `campus_upgrade_p08_prefix_0008`
- `campus_upgrade_p08_prefix_0030`
- `campus_upgrade_p08_prefix_0042`
- `campus_upgrade_p08_prefix_0046`

Prompt 08 disposable test databases, removed after evidence capture:

- `campus_upgrade_p08_negative_template_0046`
- `campus_upgrade_p08_negative_unknown`
- `campus_upgrade_p08_negative_duplicate`
- `campus_upgrade_p08_negative_missing_0042`
- `campus_upgrade_p08_ledger_insert_fail`
- `campus_upgrade_p08_atomicity`
- `campus_upgrade_p08_concurrency`
- `campus_upgrade_p08_interruption`
- `campus_upgrade_p08_api_test`
- `campus_upgrade_p08_negative_notnull_0001`
- `campus_upgrade_p08_negative_check_0003`
- `campus_upgrade_p08_negative_key_0004`

The migration-runner test file creates three timestamp-named `rh_migrate_*`
scratch databases and drops them in its cleanup hooks. The latest exact names
are recorded above; the first invocation's generated suffixes were not
captured, but a post-test catalog check found none remaining. Prompt 07
reference databases were pre-existing, used read-only, and were not created or
dropped by Prompt 08.

PROMPT 08/40 — COMPLETE
READY FOR PROMPT 09/40 — MIGRATION SAFETY HARDENING & DOCUMENTATION
