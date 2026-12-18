PROMPT 09/40 — COMPLETE

# Prompt 09 — Migration Safety Hardening & Documentation

## Decision

**COMPLETE WITHIN VERIFIED LOCAL SCOPE.** The canonical custom runner now
rejects unsupported source and ledger histories before pending migration SQL.
Fresh installation, four reconstructed synthetic prefixes, transaction
failure/retry, interruption, concurrency, application startup, and the complete
repository quality pipeline passed against local disposable resources.

This does not resolve the unknown historical fingerprint, authorize an upgrade
of its database, verify standard Drizzle snapshot generation, or approve a
production migration.

## Starting state and predecessor evidence

- Prompt 05–08 reports, migration audit, unknown-fingerprint investigation,
  upgrade matrices, finding/dependency ledgers, and current program trackers
  were reviewed. Prompt 08's body identified the hardening handoff but lacked
  the required exact terminal readiness marker; the marker was appended to
  that report without changing its evidence.
- The prior Prompt 09 handoff recorded `main` at `bdcee05` with a clean tree.
  The live repository history at this final pass shows `main` at
  `6347621807bf5af14e3805e17c8131fe8d9a3854`
  (`Refactor migration script and add validation module`), with Prompt 09
  implementation changes present. That HEAD remained unchanged during this
  final pass. No staging, commit, push, reset, stash, checkout, or other Git
  write command was run in this pass.
- The starting canonical chain had 47 SQL files and 47 journal entries. Final
  count remains 47. A read-only comparison found no differences in
  `packages/database/drizzle/` or `migration-hash-aliases.mjs` against the
  live starting HEAD. No applied SQL, existing journal entry, snapshot, or
  alias definition was changed.
- The 0041 runner-text SHA-256 remains
  `67473a891076d807503498d644f096a219870dbe81fc5b3970ae66a07f220ddd`.
  Its declared alias equals this canonical hash; no distinct historical
  fingerprint is claimed.
- PostgreSQL 16.9 was available on the established local loopback service.
  The protected historical database, hosted databases, Supabase, storage
  providers, and production data were not accessed.

## Implementation change matrix

| Finding | Previous behavior | Implemented correction | Acceptance evidence | Final status |
|---|---|---|---|---|
| DB-MIG-001 | Journal order was used but malformed structure and new timestamp anomalies were not comprehensively checked. | Validate journal version, entry shape, tags, indices, exact file mapping, unique identities, and timestamps; preserve only the three evidenced timestamp exceptions and the `0034` gap. | Source tests, full suite, fresh chain, four synthetic prefix upgrades, and `db:check`. | Verified exception for the custom runner; timestamp-tool compatibility remains unverified. |
| DB-MIG-002 | An unknown ledger fingerprint could be silently ignored. | Reject unknown fingerprints before pending SQL; keep the affected historical database outside the test scope. | Synthetic unknown-ledger PostgreSQL test confirms no pending migration and unchanged ledger/schema sentinel. | Contained, not historically resolved; affected database remains upgrade-blocked. |
| DB-MIG-003 | Unknown, duplicate, and non-prefix ledger history could continue or fail incidentally during DDL replay. | Validate ledger structure, recognized identities, metadata, ordered prefix, and application-schema/ledger consistency under the advisory lock. | Isolated PostgreSQL rejection tests for unknown, duplicate, missing-earlier, malformed ledger, and app schema without trusted history. | Resolved locally for covered states. |
| DB-MIG-004 | Snapshot predecessor IDs are missing; generation behavior was not established. | Document that the custom runner consumes journal and SQL, not snapshots; preserve snapshot files. | Snapshot files unchanged; generation compatibility explicitly remains unverified. | Open; no custom-runner blocker established. |
| DB-MIG-005 | Alias test hashed raw bytes, did not assert a useful update, and overstated historical coverage. | Test the runner's UTF-8 text hash, alias equality, unique matching identity, and repeat behavior without altering the ledger. | Unit and database tests pass; historical alias count is zero distinct fingerprints. | Test-input discrepancy resolved locally; distinct authentic alias remains unverified. |
| DB-SCHEMA-001 | Attendance tables were intentionally SQL-owned but needed continued schema compatibility checks. | Preserve SQL ownership; do not add duplicate Drizzle declarations. | Fresh and four reconstructed final schema dumps include both tables; P08 broad tests also retained them. | Documented exception, locally verified. |
| DB-SCHEMA-002 | Assessment question-version mapping mismatch. | No Prompt 09 change; retain the separately authorized Prompt 07 resolution. | Prior fresh schema and API/database tests remain documented in Prompt 07. | Resolved locally; production remains unverified. |

## Migration runner safety matrix

| Requirement | Final behavior | Verification |
|---|---|---|
| Canonical order | Journal array order only; not filenames, filesystem enumeration, ledger timestamps, or timestamp sorting. | Source/unit checks and all fresh/prefix runs. |
| Journal validation | Version 7/PostgreSQL, typed fields, exact indices/tags, supported timestamp history, non-empty source. | Invalid journal fails before connection; unit tests pass. |
| SQL inventory | Every journal tag maps to one regular, non-empty SQL file; orphan SQL and duplicate content hashes are rejected. | Source-validation tests. |
| Fingerprint | SHA-256 of the UTF-8-decoded SQL string, without normalization. | 0041 runner hash comparison and focused tests. |
| Alias validation | Tag-scoped, unique, valid SHA-256; conflicts rejected. Existing 0041 same-hash entry is a no-op, not distinct historical support. | Unit and runner database tests. |
| Unknown history | Unsupported hashes fail closed before pending SQL; no row is deleted or rewritten. | Synthetic unknown-ledger PostgreSQL test. |
| Duplicate/non-prefix history | Repeated or out-of-order identity and missing-earlier history fail preflight. | Duplicate and non-prefix PostgreSQL tests. |
| Ledger shape | Existing malformed ledger is refused, never rebuilt. | Malformed-ledger regression. |
| Bootstrap | New ledger only on a clean target or supported minimal local `auth.users` shim; existing app schema without trusted ledger is refused. | Fresh install and no-ledger application-schema test. |
| Locking | Reserved backend session owns session advisory lock; bounded polling defaults to 30 seconds and accepts 50–300,000 ms. | Lock-timeout, concurrent process, interruption/retry tests. |
| Atomicity | Migration SQL and matching ledger insert share one transaction. | Injected SQL failure and injected ledger-insert failure. |
| Rollback and retry | Failed SQL/insert and interrupted transaction do not record the failed migration; retry reconciles and applies once. | SQL/ledger failure, termination, and retry tests. |
| Ambiguous commit | Stop and require schema/ledger reconciliation; no automatic replay. | Source-reviewed contract; network loss at the precise COMMIT boundary was not simulated. |
| Diagnostics | Safe category, tag/phase, SQLSTATE/error type; no SQL values, business rows, or connection URL. | Negative tests assert safe diagnostics and absence of full unknown hash. |
| Lock/connection cleanup | Unlock is attempted; closing the reserved backend releases session lock if explicit unlock fails. | Lock timeout, process overlap, and controlled interruption tests; no production pooler claim. |
| Retry boundary | Retry only after confirmed rollback/reconciliation; no indefinite automatic retry. | Injected failures and interruption/retry tests. |

## Fresh installation

The canonical migration runner's disposable fresh-install regression applied
all 47 migrations, created 47 unique recognized ledger identities, and
completed with no failed or unknown entries. A second execution applied zero
and skipped all 47. The root test preparation command also safely repeated
against its explicit disposable test target and reported `0 applied, 47
skipped`; system seed counts were 3 roles, 31 permissions, and 58
role-permission links, with no demo tenant data.

The normalized schema-only SHA-256 for the P09 fresh reference and all four
P09 upgrades is
`f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2`.
Using the same normalizer against the four preserved P08 final databases also
produced this hash for each, confirming the prior and P09 final schemas
converge under the same comparison method. P08's reported digest is not
compared directly because the normalization procedure differs; no structural
difference was observed under the shared P09 normalization.

## Supported synthetic-prefix upgrades

These were newly constructed disposable canonical prefixes, not recovered
production or authentic deployment checkpoints. For each state, the test
verified the prefix ledger, populated source-table manifest, expected pending
count, final ordered ledger, original-row preservation, schema equivalence,
and a repeat with zero applied.

| Checkpoint | Starting ledger | Pending applied | Populated source tables / rows | Source manifest SHA-256 | Final schema SHA-256 | Repeat |
|---|---:|---:|---:|---|---|---|
| Prefix `0008` | 9 | 38 | 6 / 7 | `c87b63e18c42ec294c18c8e0b479840dfa0d8ca458f76220d4dda3da49ca1c48` | `f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2` | 0 applied, 47 skipped |
| Prefix `0030` | 31 | 16 | 6 / 10 | `f3fe1a62f026d25bfc023d7b931e398f6fc03c6addfcd99fd07207e829985112` | same | 0 applied, 47 skipped |
| Prefix `0042` | 42 | 5 | 6 / 10 | `9653e726b4df931609152ab77f4516276cb8ffe3b20bf94644d0c0aa3b72880d` | same | 0 applied, 47 skipped |
| Prefix `0046` | 46 | 1 | 6 / 10 | `68be32001eda4b915b314bcde00c01095af18baef225c6758c37742d9cd58792` | same | 0 applied, 47 skipped |

**Coverage limitation:** Prompt 08 had broader synthetic domain coverage (20,
48, 63, and 63 populated tables, including attendance, assignments, grades,
assessment attempts, notifications, and support records); its complete
manifest hashes remain in `upgrade-data-preservation-matrix.md`. The raw P08
fixtures were not retained as executable seed data. Prompt 09 therefore
reconstructed the same migration cut points using a smaller, explicit
foundation-data fixture instead of claiming to replay unavailable P08
business-record values. P08's broader row-level preservation evidence remains
intact; P09's additional confirmation is narrower and is not represented as a
replacement for that coverage. No migration SQL changed between those checks.

## Failure, unsupported history, and concurrency

| Scenario | Observed result |
|---|---|
| Unknown fingerprint | Exit failure before pending migration; ledger and schema sentinel unchanged. |
| Duplicate canonical identity | Rejected before pending SQL; existing ledger unchanged. |
| Missing earlier migration / non-prefix | Rejected in preflight; no DDL replay and sentinel unchanged. |
| Malformed journal | Rejected before opening the configured database connection. |
| Malformed ledger | Refused without rebuilding or changing its rows/columns. |
| App schema without trusted ledger | Refused; app data remains. |
| SQL failure | Failed tag and phase reported; failed migration is not followed by the next migration. |
| Ledger insertion failure | The `0047` SQL transaction rolled back; ledger remained at 46, attachment table/RLS effects were absent, and retry applied the migration once. |
| Controlled termination | Process received SIGTERM during an uncommitted test migration; marker/table and ledger row were absent; retry succeeded once. |
| Lock timeout | Second process exited within its configured bound; no ledger was initialized. |
| Concurrent runners | Two real processes overlapped on one disposable database; one applied all 47, the other skipped all 47; final ledger had 47 unique records. |
| Ambiguous COMMIT network loss | Not simulated; operator reconciliation requirement is documented, and automatic replay is disabled. |

## Application and API compatibility

- A separate API server process used the disposable local test database,
  `AUTH_MODE=local`, local storage, fake notifications, disabled email, and a
  disabled background worker.
- Liveness returned HTTP 200; readiness returned HTTP 200 after its database
  query; unauthenticated local identity returned HTTP 401; SIGTERM shutdown
  exited with code 0. The process and its temporary storage were removed.
- API request/response, academic, authorization, tenant, assessment,
  attendance, notification, and file behavior were not changed.
- The OpenAPI contract suite passed 16/16 tests. Current inventory is 237
  runtime routes and 237 OpenAPI operations: 227 v1 and 10 v2, matching the
  Stage 01 baseline.
- One exploratory direct `tsx -e` inventory command failed because workspace
  package exports do not expose a source-only database subpath. It was replaced
  with a temporary Vitest probe using the repository's canonical aliases; the
  counts above were confirmed. The probe file was deleted and is not part of
  the final diff.
- Migration verification does not prove restricted runtime RLS enforcement;
  the local migration role is elevated. That work remains in Stages 03–04.

## Full Stage 02 quality pipeline

The final canonical root test command ran test preparation followed by API,
database unit, database integration, and web suites. All required suites ran;
none were excluded or skipped.

| Suite | Files | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|---:|
| API | 188 | 3,481 | 3,481 | 0 | 0 |
| Database unit | 6 | 100 | 100 | 0 | 0 |
| Database integration | 34 | 499 | 499 | 0 | 0 |
| Web | 183 | 2,085 | 2,085 | 0 | 0 |
| **Total** | **411** | **6,165** | **6,165** | **0** | **0** |

The total is 3 files and 18 tests above the Stage 01 baseline of 408 files and
6,147 tests. The added migration validation, safety, and reconstructed-upgrade
coverage is included once in the totals; focused and OpenAPI reruns are listed
separately and are not double-counted.

| Gate | Command/result |
|---|---|
| Test preparation | `pnpm test:prepare`; explicit loopback test target; migrations recognized; seed 3/31/58; no demo data. Root pipeline repeat: 0 applied, 47 skipped. |
| Typecheck | `pnpm run typecheck`; API, web, database, shared; exit 0, no errors. |
| Lint | `pnpm run lint`; API, web, database, shared; exit 0, no errors. |
| Full tests | `pnpm test`; 411 files / 6,165 tests pass, 0 failed, 0 skipped. |
| Build | `VITE_AUTH_MODE=local VITE_BUILD_TARGET=development VITE_API_BASE_URL=/api/v1 pnpm run build`; exit 0. Rollup reported existing annotation warnings in Zod and a >500 kB chunk warning; no build failure. |
| OpenAPI | `pnpm --filter @education-template/api exec vitest run src/openapi/openapi-contract.test.ts`; 16/16 pass; route counts match Stage 01. |
| Database integrity | `pnpm run db:check`; exit 0. Three preserved timestamp-order warnings (0029/0030 equal, 0043 after 0042, 0045 after 0044) remain; no error. |
| Migration regressions | Included in full DB tests; fresh install, source/ledger rejection, four upgrades, failure rollback, retry, interruption, and concurrent runners passed. |

## Findings and restrictions

- **DB-MIG-001:** verified historical exception for this journal-ordered custom
  runner. The three `db:check` warnings and numbering gap remain; standard
  timestamp-driven Drizzle tooling is not approved.
- **DB-MIG-002:** provenance unresolved. Preserve the original historical row;
  the affected database remains upgrade-blocked and was not accessed.
- **DB-MIG-003:** resolved locally for tested unsupported ledger states.
- **DB-MIG-004:** snapshot predecessor references remain; schema generation is
  unverified. No snapshot was generated or changed.
- **DB-MIG-005:** raw-byte test discrepancy corrected; no distinct authentic
  historical alias artifact exists.
- **DB-SCHEMA-001:** the two SQL-owned attendance tables remain SQL-owned and
  were present in fresh and upgraded schemas.
- **DB-SCHEMA-002:** remains resolved locally from Prompt 07.
- Production verification remains **0/19 NOT VERIFIED**. Production
  migration readiness is **NOT APPROVED**.

## Stage 03 handoff (not started)

Read-only local cluster inventory contains 19 roles and 3 membership edges
(the standard `pg_monitor` grants to `pg_read_all_settings`,
`pg_read_all_stats`, and `pg_stat_scan_tables`; no education-platform role
membership was found).
The four `education_platform_*` roles are NOLOGIN and have no superuser,
CREATEROLE, CREATEDB, or BYPASSRLS attributes. Local `runner` is a superuser
with CREATEROLE, CREATEDB, and BYPASSRLS; this is a verification administrator,
not an acceptable production runtime identity. Four `SECURITY DEFINER`
functions in `app_security` were observed owned by `runner` in a preserved P08
synthetic database: `ensure_default_year_is_current`, `owns_membership`,
`self_application_user_id`, and `validated_membership_institution`. All have
`search_path=pg_catalog, pg_temp`; the effective ACL shows PUBLIC execute
(default ACL on the first, explicit on the other three). Existing migrations
do not create cluster roles.

Prompt 10 should design database ownership, schema-creation privileges, exact
ledger read/insert privileges, security-function ownership, `search_path`, and
PUBLIC execute grants; role-related migration privileges, cluster-wide
isolation, and separation between runtime `DATABASE_URL` and migration
`DATABASE_MIGRATION_URL`. Verify with restricted roles on a disposable target.
DB-SEC-001/002 and effective RLS remain open. No role, grant, membership,
function, or policy was changed here.

## Changed files

| Path | Category and purpose | Finding / evidence |
|---|---|---|
| `packages/database/migrate.mjs` | Runner hardening: reserved lock session, preflight, atomic writes, safe errors, cleanup and commit-ambiguity stop. | DB-MIG-001/003/005; full database suites. |
| `packages/database/migration-validation.mjs` | Canonical journal/file/hash/alias/ledger validation. | DB-MIG-001/003/005; source tests and PostgreSQL regressions. |
| `packages/database/migration-validation.d.mts` | Type declaration for validation helpers. | Typecheck passed. |
| `packages/database/migration-hash-aliases.d.mts` | Type declaration for the unchanged alias map. | Typecheck passed. |
| `packages/database/src/migration-validation.test.ts` | Source and ledger unit regressions. | Included in 100 database unit tests. |
| `packages/database/tests/migrate-runner.db.test.ts` | Correct runner-text alias assertions; fresh, repeat and concurrent process coverage. | Included in 499 database integration tests. |
| `packages/database/tests/migrate-runner-safety.db.test.ts` | Unknown/malformed state, lock timeout, interruption and retry. | Included in 499 database integration tests. |
| `packages/database/tests/migration-upgrade-recheck.db.test.ts` | Fresh and four reconstructed-prefix data/schema manifests; ledger-failure rollback. | Included in 499 database integration tests. |
| `docs/database-completion/stage-02/migration-safety-contract.md` | Actual runner contract and limits. | Operational documentation. |
| `docs/database-completion/stage-02/migration-operations-runbook.md` | Safe local, failed migration, unsupported history, and future production prerequisites. | Operational documentation. |
| `docs/database-completion/stage-02/future-migration-authoring-guide.md` | Source ownership, forward-only authoring, compatibility and required tests. | Operational documentation. |
| `docs/database-completion/stage-02/historical-exception-register.md` | Timestamps, numbering, alias, unknown hash, snapshots, SQL-owned tables. | DB-MIG-001/002/004/005 and DB-SCHEMA-001. |
| `docs/database-completion/stage-02/migration-compatibility-matrix.md` | Final fresh, synthetic-prefix, unsupported and production dispositions. | Compatibility evidence. |
| `docs/database-completion/stage-02/migration-risk-register.md` | Prompt 09 findings and residual risks. | DB-MIG-001–005 and schema exception. |
| `docs/database-completion/stage-02/prompt-08-report.md` | Adds the required exact Prompt 08 closure/readiness marker. | Predecessor handoff completeness. |
| `docs/database-completion/findings-register.md` | Records local resolution, containment, and open limitations. | All relevant migration findings. |
| `docs/database-completion/dependency-ledger.md` | Marks DB-DEP-01 implementation complete only within verified local scope. | Historical/production work remains open. |
| `docs/database-completion/production-verification-ledger.md` | Confirms all production requirements remain unverified. | 0/19 production verification. |
| `docs/database-completion/README.md` | Updates the live program position and links to Prompt 09 and Stage 02 evidence. | Current status. |
| `docs/database-completion/master-checklist.md` | Prompt 09 and Stage 02 final status. | Updated after all gates. |
| `docs/database-completion/progress-tracker.md` | Cumulative prompt/stage progress. | Updated only after successful gates. |
| `docs/database-completion/stage-02/prompt-09-report.md` | This evidence report. | Prompt 09. |
| `docs/database-completion/stage-02/stage-02-completion-report.md` | Consolidated Prompts 05–09 and Stage 03 handoff. | Stage 02. |
| `.agents/memory/MEMORY.md` | Adds an index pointer for the user's prior explicit schema-alignment approval. | Agent context only; no application behavior. |
| `.agents/memory/assessment-question-version-alignment.md` | Records the user's prior approval to keep the ORM mapping aligned with the migration-backed field. | Prompt 07 decision continuity; not new Prompt 09 scope. |

No frontend source, backend business logic, API contract, dependency manifest,
lockfile, historical migration SQL, journal, snapshot, alias definition,
forward migration, database role, RLS policy, or live environment file was
changed.

## Resource and Git report

- The existing local PostgreSQL cluster was used; no new cluster was created.
- The disposable test database `p09_full_test_20261127` was created and used
  for test preparation, the full repository suite, and the API smoke test.
  Before cleanup it contained 47 unique migration rows and system seed counts
  of 3 roles, 31 permissions, and 58 role-permission links, with no active
  connections. It was dropped after this evidence was recorded.
- All migration-runner scratch databases and temporary fixture directories
  were removed by test cleanup. Four pre-existing Prompt 08 synthetic final
  databases were used read-only for schema-hash comparison and remain intact.
- The final local catalog check found no Prompt 09 test database or runner
  scratch database remaining; the four Prompt 08 databases remain.
- No protected development database, production database, Supabase, external
  provider, or production data was contacted.
- Role inventory remained 19 roles / 3 memberships. No shared role was
  changed. No credentials were requested, read, or exposed; smoke-test
  signing strings were synthetic.
- No deployment or real communication occurred.
- Observed branch and HEAD remained `main` /
  `6347621807bf5af14e3805e17c8131fe8d9a3854`; the working tree contains the
  authorized P09 changes listed above. No Git write operation was performed
  in this final verification pass.

## Stage 02 completion matrix

| Prompt | Objective | Status | Persistent evidence |
|---|---|---|---|
| 05 | Migration Chain & Journal Audit | Complete | `prompt-05-report.md`, chain audit, catalog and risk register |
| 06 | Unknown Migration Fingerprint Investigation | Complete with provenance unresolved | `prompt-06-report.md`, investigation and evidence matrix |
| 07 | Fresh Migration Verification | Complete | `prompt-07-report.md`, fresh schema and ledger evidence |
| 08 | Existing Database Upgrade Verification | Complete, synthetic-only | `prompt-08-report.md`, data/schema/failure/concurrency matrices |
| 09 | Migration Safety Hardening | Complete within verified local scope | This report and Stage 02 completion report |

PROMPT 09/40 — COMPLETE
STAGE 02/10 — MIGRATION INTEGRITY & UPGRADE SAFETY — COMPLETE WITHIN VERIFIED LOCAL SCOPE
FRESH DATABASE MIGRATION VERIFICATION — PASS
SUPPORTED HISTORICAL DATABASE UPGRADE VERIFICATION — PASS
MIGRATION SAFETY HARDENING — VERIFIED
HISTORICAL MIGRATION FINGERPRINT — PROVENANCE UNRESOLVED
AFFECTED HISTORICAL DATABASE UPGRADE — NOT APPROVED
PRODUCTION DATABASE MIGRATION READINESS — NOT APPROVED
READY FOR STAGE 03 — DATABASE ROLES & PRIVILEGES
READY FOR PROMPT 10/40 — DATABASE ROLE ARCHITECTURE

Prompt 10 and Stage 03 were not started.
