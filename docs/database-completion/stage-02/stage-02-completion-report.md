# Stage 02 — Migration Integrity & Upgrade Safety

**Final status:** COMPLETE WITHIN VERIFIED LOCAL SCOPE  
**Production status:** NOT APPROVED — 0/19 production requirements verified  
**Historical restriction:** DB-MIG-002 provenance remains unresolved; the
affected historical database is not approved for upgrade.

## Stage objectives

Stage 02 established the canonical migration chain, investigated the unknown
historical fingerprint, verified a clean install and representative synthetic
upgrades, then hardened the runner and documented its safe operating boundary.
It did not approve all historical databases or production. It made no role,
Claim Bridge, RLS, academic business-logic, frontend, or provider changes.

## Prompt evidence matrix

| Prompt | Objective and actual evidence | Final disposition |
|---|---|---|
| 05 — Migration Chain & Journal Audit | Audited the 47-entry custom journal, SQL-file mapping, runner hash behavior, timestamp/numbering irregularities, 35 snapshots, alias, local ledger, ownership exceptions, transactions, and advisory lock. Identified DB-MIG-001–004 and the SQL-owned attendance exception. No migrations were applied. | Complete as source/local audit. |
| 06 — Unknown Migration Fingerprint Investigation | Read-only evidence found 48 historical ledger rows against 47 canonical migrations: 47 current runner hashes and one unmatched fingerprint at id 67. The 0041 declared alias equals its current runner hash. No source evidence connects the unmatched hash to 0034; available Git history is shallow. The row was preserved and the affected database was blocked from upgrades. | Complete with provenance unresolved. |
| 07 — Fresh Database Migration Verification | A disposable target applied all 47 canonical migrations and safely skipped them on repeat. Complete source-to-runtime comparison passed after separate authorization for the question-version mapping. The 60 Drizzle-owned tables/569 columns and two SQL-owned attendance tables produced 62 application tables/596 columns. The 490-test database suite and 111 assessment API tests passed. | Complete locally; production not verified. |
| 08 — Existing Database Upgrade Verification | Four newly constructed synthetic prefixes (9, 31, 42, 46 entries) reached the 47-entry final schema. P08 preserved source rows/original columns across 20/48/63/63 populated tables, exercised migrations 0001/0003/0004 against incompatible legacy values, tested ledger failure, interruption/retry and actual concurrent runners. Unknown/duplicate histories were still accepted, triggering Prompt 09 hardening. | Complete as synthetic verification; hardening required. Exact data manifests and limits remain in `upgrade-data-preservation-matrix.md`. |
| 09 — Migration Safety Hardening & Documentation | Added fail-closed source/ledger checks, a reserved-session bounded lock, atomic SQL+ledger transactions, safe diagnostics, ambiguous-commit stop behavior, migration regression coverage, four reconstructed prefix runs, application smoke verification, and the full final quality pipeline. | Complete within verified local scope. See `prompt-09-report.md`. |

All predecessor reports were present and reviewed. Prompt 08's required exact
terminal readiness marker has been added to its existing report without
rewriting predecessor evidence.

## Consolidated migration architecture

- The canonical source is the version-7 PostgreSQL journal and exactly
  corresponding SQL files. Journal-array order is authoritative.
- The chain contains 47 migrations. No SQL file, journal entry, snapshot,
  alias definition, or migration identity was added, removed, or rewritten.
- Fingerprints remain SHA-256 of the UTF-8-decoded SQL source string, without
  normalization.
- Ledger identities must be known canonical or exact tag-scoped aliases and
  form an ordered contiguous prefix. Duplicate, unknown, malformed,
  out-of-order, and incomplete histories are rejected before pending SQL.
- The existing 0041 alias equals the current hash; it does not represent a
  distinct historical artifact.
- A clean target may initialize the ledger; an existing schema without a
  trustworthy ledger cannot be treated as a fresh install.
- One reserved PostgreSQL session owns the advisory lock and migration
  operations. The lock is bounded. Each transactional migration and its
  ledger insert commit or roll back together.
- Ambiguous commit outcomes stop for operator reconciliation. The runner does
  not automatically replay an uncertain migration.
- Existing timestamp exceptions remain narrowly allowlisted; new anomalies
  are rejected. Snapshots remain untouched and are not consumed by the custom
  runner.
- `attendance_alerts` and `attendance_risk_policies` remain SQL-owned.

## Final local verification

### Fresh installation

The fresh migration runner regression applied 47/47 migrations to a new
disposable database, verified 47 unique recognized ledger records, and
confirmed an idempotent repeat (0 applied, 47 skipped). The normalized
schema-only digest was:

`f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2`

All four P09 reconstructed upgrade targets had the same schema digest. A
read-only re-hash of all four preserved P08 final synthetic databases with the
same normalizer also matched this digest. The P08 report's earlier digest used
a different normalization procedure and is not compared directly.

### Supported synthetic upgrades and data preservation

| Prefix | Applied before | Pending applied | P09 manifest tables/rows | Repeat | Final schema |
|---|---:|---:|---:|---|---|
| `0008` | 9 | 38 | 6 / 7 | 0 applied, 47 skipped | Matches fresh |
| `0030` | 31 | 16 | 6 / 10 | 0 applied, 47 skipped | Matches fresh |
| `0042` | 42 | 5 | 6 / 10 | 0 applied, 47 skipped | Matches fresh |
| `0046` | 46 | 1 | 6 / 10 | 0 applied, 47 skipped | Matches fresh |

P09 reconstructed the exact P08 canonical cut points in new disposable
databases. The original P08 raw synthetic values were not retained as
executable fixtures; P09 used a smaller foundation-data set and reports that
limitation instead of claiming it repeated the broad P08 domain data.
P08's full preservation evidence remains available and was not reduced or
rewritten. No migration SQL changed between P08 and P09.

### Unsupported history, transactions, and concurrency

- Synthetic unknown hash, duplicate identity, missing-earlier/non-prefix
  history, malformed ledger, and application schema without a trustworthy
  ledger all fail before pending SQL; existing ledger/sentinels remain intact.
- Invalid journal metadata fails before a database connection.
- SQL failure and injected final-ledger insert failure roll back the failed
  migration. In the 0047 ledger-insert test, the ledger stayed at 46 and the
  migration's RLS/table effects were absent; retry applied the migration once.
- Controlled SIGTERM during an uncommitted migration left no marker or ledger
  row; retry then succeeded.
- A lock-timeout case created no ledger. Two concurrent real runner processes
  against one disposable target completed safely: one applied 47 and one
  skipped 47, leaving 47 unique rows.
- A network failure exactly at COMMIT was not simulated. The operator
  reconciliation rule is explicit; no exactly-once guarantee is claimed.

## Full final quality pipeline

The canonical repository test command executed test preparation plus every
configured API, database unit, database integration, and web suite.

| Suite | Files | Tests | Passed | Failed | Skipped |
|---|---:|---:|---:|---:|---:|
| API | 188 | 3,481 | 3,481 | 0 | 0 |
| Database unit | 6 | 100 | 100 | 0 | 0 |
| Database integration | 34 | 499 | 499 | 0 | 0 |
| Web | 183 | 2,085 | 2,085 | 0 | 0 |
| **Total** | **411** | **6,165** | **6,165** | **0** | **0** |

The current total is 3 files and 18 tests above the Stage 01 baseline of 408
files and 6,147 tests. Added migration regression tests are included once.

| Gate | Result |
|---|---|
| Test preparation | Pass. Explicit loopback disposable test target; seed counts 3 roles, 31 permissions, 58 role-permission links; no demo tenant. The final root-suite preparation repeated safely with 0 migrations applied and 47 skipped. |
| Typecheck | `pnpm run typecheck` — all four packages passed. |
| Lint | `pnpm run lint` — all four packages passed. |
| Full tests | `pnpm test` — 411 files, 6,165 tests passed; no excluded or unexecuted required suite. |
| Build | Development configuration build passed. Existing Rollup annotation and large-chunk warnings remain. |
| OpenAPI | Contract test 16/16 passed. Current 237 runtime routes = 237 operations: 227 v1, 10 v2, matching the Stage 01 baseline. |
| Database integrity | `pnpm run db:check` passed with three known timestamp-order warnings; no error. |
| Application startup | Separate local/test process initialized against the disposable database; liveness 200, readiness 200, local auth challenge 401, SIGTERM shutdown exit 0. Providers were local/fake/disabled. |

## Findings disposition

| Finding | Stage 02 final status | Remaining limitation |
|---|---|---|
| DB-MIG-001 | Verified historical exception for canonical custom runner. | Three `db:check` warnings remain; standard timestamp-driven tooling is unverified. Do not fill 0034. |
| DB-MIG-002 | Contained, not historically resolved. | Preserve unknown row and keep affected database upgrade-blocked. Production history also unverified. |
| DB-MIG-003 | Resolved locally for covered malformed/unsupported states. | Production ledger is unverified. |
| DB-MIG-004 | Open; not a custom-runner blocker established. | Broken snapshot predecessors and standard generation compatibility remain. |
| DB-MIG-005 | Raw-byte test discrepancy resolved locally. | No distinct authentic historical alias artifact was found. |
| DB-SCHEMA-001 | Documented SQL ownership exception, verified on fresh/upgraded schemas. | Restricted-role and production behavior remain future work. |
| DB-SCHEMA-002 | Resolved locally in Prompt 07. | Production schema remains unverified. |
| DB-SEC-001/002, DB-INT-001/002, DB-PERF-001, DB-OPS-001/002 | Remain open for their assigned stages. | No premature closure based on migration tests. |

DB-DEP-01's local implementation is complete within the tested custom-runner
scope. All six dependencies remain open for full program closure because
production and later-stage evidence is still required. Production Verification
Ledger remains 0/19 NOT VERIFIED.

## Stage 03 handoff — requirements only

The local PostgreSQL cluster has 19 roles and 3 role-membership edges; the
edges are the standard `pg_monitor` grants to `pg_read_all_settings`,
`pg_read_all_stats`, and `pg_stat_scan_tables`. No education-platform role
membership was found. The `runner` role is a superuser with CREATEROLE,
CREATEDB, and BYPASSRLS. The four `education_platform_*` roles are NOLOGIN
without those elevated attributes.

Four observed `SECURITY DEFINER` functions in `app_security` are owned by
`runner`: `ensure_default_year_is_current`, `owns_membership`,
`self_application_user_id`, and `validated_membership_institution`. All set
`search_path=pg_catalog, pg_temp`; the effective ACL has PUBLIC execute
(default ACL on the first, explicit on the other three). Migrations do not
create cluster roles. This elevated local runner does not prove a suitable
hosted migration identity.

Prompt 10 should verify and design:

- Database owner and controlled `SET ROLE` strategy.
- Minimum schema creation and existing-object DDL privileges.
- Exact `drizzle.__drizzle_migrations` create/read/insert permissions.
- Ownership, `search_path`, and PUBLIC execute grants for existing security
  functions.
- Role-related migration requirements and cluster-wide role isolation.
- Runtime versus migration connection identities and session-lock support.
- Restricted-role tests and how Stages 03–04 preserve effective RLS.

No role architecture, membership, grant, function, policy, or Claim Bridge work
was implemented. Stage 03 is ready as a handoff but has not started.

## Safety and final stage verdict

- No protected development database or production endpoint was accessed.
- No migration SQL, journal, snapshot, alias map, product source, API route,
  dependency, role, RLS policy, or production secret was changed.
- No provider was contacted; no real communication, deployment, or Git write
  operation occurred in the final verification pass.
- The disposable test database `p09_full_test_20261127` was dropped after
  verifying 47 unique migrations, seed counts 3/31/58, and zero active
  connections. Migration-runner scratch databases and temporary fixture
  directories were removed by test cleanup. The four pre-existing P08
  synthetic databases remain unchanged.
- Stage 02 is complete only within the verified local scope. The affected
  historical database is still blocked; production migration readiness is not
  approved.

## Final readiness

STAGE 02/10 — MIGRATION INTEGRITY & UPGRADE SAFETY — COMPLETE WITHIN VERIFIED LOCAL SCOPE

FRESH DATABASE MIGRATION VERIFICATION — PASS

SUPPORTED HISTORICAL DATABASE UPGRADE VERIFICATION — PASS

MIGRATION SAFETY HARDENING — VERIFIED

HISTORICAL MIGRATION FINGERPRINT — PROVENANCE UNRESOLVED

AFFECTED HISTORICAL DATABASE UPGRADE — NOT APPROVED

PRODUCTION DATABASE MIGRATION READINESS — NOT APPROVED

READY FOR STAGE 03 — DATABASE ROLES & PRIVILEGES

READY FOR PROMPT 10/40 — DATABASE ROLE ARCHITECTURE

STOP AFTER PROMPT 09. Prompt 10 has not started.
