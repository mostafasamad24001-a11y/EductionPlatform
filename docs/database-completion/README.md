# Database Completion Program V1

This directory is the persistent record for the approved 10-stage, 40-prompt
Database Completion Program. Its authoritative plan is based on the supplied
Prompt 00 orientation and Prompt 01 instructions; it does not replace source
code, migration files, operator runbooks, or production evidence.

## Current status

- Prompt 01/40 — **COMPLETE** (repository and documentation baseline only).
- Prompt 02/40 — **COMPLETE** (isolated local database environment prepared).
- Prompt 03/40 — **COMPLETE** (full local test, build, OpenAPI, schema-check, and runtime baseline).
- Prompt 04/40 — **COMPLETE** (source-backed architecture and environment contracts; final Stage 01 quality gates passed).
- Prompt 05/40 — **COMPLETE** (migration chain, journal, snapshots, runner, and read-only local ledger audit; no migration execution).
- Prompt 06/40 — **COMPLETE** (local hash/Git provenance investigation; unknown remains unresolved; affected historical database is upgrade-blocked).
- Prompt 07/40 — **COMPLETE** (fresh migrations, safe repeat, and full source-to-runtime comparison passed after separately authorized schema reconciliation).
- Prompt 08/40 — **COMPLETE** (four synthetic prefix upgrades, row preservation and schema equivalence passed).
- Prompt 09/40 — **COMPLETE WITHIN VERIFIED LOCAL SCOPE** (fail-closed runner validation, fresh install, four reconstructed prefixes, full quality pipeline, and documented historical restrictions).
- Prompt 10/40 — **COMPLETE WITHIN VERIFIED LOCAL SCOPE** (role tests, migrations, and all 42 local verification checks passed on fresh isolated PostgreSQL and a dedicated temporary API server).
- Completed prompts: **10/40**; remaining: **30/40**; cumulative progress: **25%**.
- Current stage: **03/10 — IN PROGRESS; Prompt 10 complete locally**; completed stages: **2/10**.
- Stage 02 progress: **5/5 prompts complete**; historical provenance and production verification remain open.
- Current prompt: **Prompt 10/40 — COMPLETE WITHIN VERIFIED LOCAL SCOPE**; Prompt 11 is next but has not started.
- Stage 03 progress: **1/4 prompts complete (25%)**; runtime least-privilege hardening and effective privilege checks remain.
- Database implementation: **IN PROGRESS**.
- Production readiness: **NOT APPROVED**.

Prompt 01 recorded the repository and evidence baseline. Prompt 02 prepared and
verified an isolated local integration target. Prompt 03 established the local
automated-test and runtime baseline. Prompt 04 documented current architecture,
environment separation, and future implementation boundaries, then passed the
final Stage 01 quality gates on a fresh disposable local target. Prompt 05
cataloged all 47 migrations and reconciled the local read-only ledger. Prompt
06 searched available local history and corrected the 0041 runner-hash/alias
classification; one unknown local fingerprint remains unresolved. Its
affected database remains blocked from upgrades, while independent fresh
verification may proceed. Prompt 07 applied all 47 current migrations to a
new local target and verified repeat execution and the fresh ledger. A first
source comparison found migration 0036's `assessment_questions.question_version_id`
missing from Drizzle. After separate user authorization, the source mapping
and API query were reconciled; a second fresh target passed the full
source-to-runtime comparison. The database suite passed 490 tests and focused
assessment API tests passed 111. Prompt 08 upgraded four synthetic canonical
prefixes to the 47-entry current ledger, preserved original data, matched the
fresh schema, and verified failures, retries, interruption, overlap, and
application compatibility. Prompt 09 hardened the runner against unsupported
histories, verified a fresh install and four reconstructed prefixes, and passed
the full repository suite (411 files, 6,165 tests), typecheck, lint, build,
OpenAPI, and database checks. Stage 02 is complete within verified local
scope. The separate historical unknown remains unresolved and its database
remains upgrade-blocked. Snapshot generation and all production requirements
remain unverified; production is not approved. Prompt 10 established and
locally verified the proposed owner, migrator, and runtime roles on disposable
PostgreSQL clusters, added a guarded provisioning tool and migration-role
option, and passed the 412-file/6,185-test suite plus local quality gates.
Historical boundary deviations remain documented: an earlier attempt made a
metadata-only connection to the prohibited shared local cluster, and a later
retry reused an API on port 3001 with an unverified database target. The user
reviewed the possible effects and authorized a fresh isolated verification.
That verification used a new marked PostgreSQL cluster and a dedicated API
port confirmed unbound before startup; the temporary API started and stopped
within the run, and `pnpm local:verify` passed 42/42 checks. A fresh-cluster
role suite passed 10/10 tests, migrations applied 47/47 and safely repeated
0/47, and all temporary clusters were removed. Prompt 10 is now **COMPLETE
WITHIN VERIFIED LOCAL SCOPE**, cumulative progress is 10/40 (25%), and Prompt
11 is eligible but has not started. Historical production restrictions remain:
production is not approved and verification is 0/19.

## Canonical records

| Record | Purpose |
|---|---|
| [Master plan](master-plan.md) | Approved stage sequence, all 40 prompt titles, objectives, gates, dependencies, and boundaries |
| [Master checklist](master-checklist.md) | One status and evidence entry for each numbered prompt |
| [Progress tracker](progress-tracker.md) | Prompt count, cumulative percentage, stage status, and progress rules |
| [Findings register](findings-register.md) | Inherited and newly confirmed database findings with separate implementation and verification states |
| [Dependency ledger](dependency-ledger.md) | Six inherited backend database dependencies |
| [Production verification ledger](production-verification-ledger.md) | Production facts that remain unverified and must not be inferred from local work |
| [Report standard](report-standard.md) | Required content and evidence labels for future prompt reports |
| [Repository baseline](baseline/repository-baseline.md) | Read-only repository, Git, and source architecture snapshot |
| [Historical evidence index](baseline/historical-evidence-index.md) | Available reports, supplied evidence, source records, and missing original reports |
| [Database discovery baseline](baseline/database-discovery-baseline.md) | Historical audit summary, counts, findings, limits, and local safety notes |
| [Isolated database environment](baseline/isolated-database-environment.md) | Verified local PostgreSQL target, test command routing, and future database allocation strategy |
| [Database test baseline](baseline/database-test-baseline.md) | Fresh test, build, OpenAPI, database-check, and local runtime evidence |
| [Database architecture contract](baseline/database-architecture-contract.md) | Current repository/database architecture, ownership, security boundaries, proposed target, diagrams, and stage responsibilities |
| [Database environment contract](baseline/database-environment-contract.md) | Environment separation, supported configuration, precedence, connection safety, and production boundary |
| [Architecture decision register](baseline/architecture-decision-register.md) | Existing architecture, program requirements, later verification decisions, and approval boundaries |
| [Prompt 01 report](stage-01/prompt-01-report.md) | Actual completion record for this prompt |
| [Prompt 02 report](stage-01/prompt-02-report.md) | Actual isolated-environment setup, safety, and readiness evidence |
| [Prompt 03 report](stage-01/prompt-03-report.md) | Actual full-suite, toolchain, security-classification, and readiness evidence |
| [Prompt 04 report](stage-01/prompt-04-report.md) | Actual architecture/environment contract, fresh quality-gate results, and Stage 01 readiness |
| [Stage 01 completion report](stage-01/stage-01-completion-report.md) | Evidence and final gate for the completed foundation stage |
| [Prompt 05 report](stage-02/prompt-05-report.md) | Migration audit result, local ledger evidence, findings and Prompt 06–09 handoffs |
| [Prompt 06 report](stage-02/prompt-06-report.md) | Unknown fingerprint provenance result, safety limits, open DB-MIG-002/005, and Prompt 07 readiness |
| [Migration chain audit](stage-02/migration-chain-audit.md) | Runner behavior, journal/snapshot analysis, transaction and locking evidence |
| [Unknown fingerprint investigation](stage-02/unknown-migration-fingerprint-investigation.md) | Evidence, provenance classification, affected-database restriction, and next-step boundaries |
| [Fingerprint evidence matrix](stage-02/fingerprint-evidence-matrix.md) | Current/historical SQL, alias, journal, encoding and ledger comparison |
| [Migration provenance timeline](stage-02/migration-provenance-timeline.md) | Confirmed local history and shallow-repository limits |
| [Migration compatibility matrix](stage-02/migration-compatibility-matrix.md) | Fresh, affected-local, synthetic and production authorization boundaries |
| [Migration catalog](stage-02/migration-catalog.md) | All 47 migration files, runner SHA-256 fingerprints, objects and compatibility notes |
| [Migration reconciliation matrix](stage-02/migration-reconciliation-matrix.md) | Source-to-local-ledger mapping, corrected 0041 alias overlap and unknown hash |
| [Migration risk register](stage-02/migration-risk-register.md) | Confirmed migration findings and unverified upgrade/operational risks |
| [Fresh migration verification](stage-02/fresh-database-migration-verification.md) | Prompt 07 execution result, fresh ledger, source reconciliation, schema/security evidence, repeat run, tests, and limitations |
| [Fresh schema catalog](stage-02/fresh-database-schema-catalog.md) | Actual table/column inventory, object counts, RLS/function/trigger inventory, and verified source match |
| [Fresh migration ledger](stage-02/fresh-migration-ledger-reconciliation.md) | All 47 expected and observed runner fingerprints with journal order and repeat result |
| [Fresh database reproduction](stage-02/fresh-database-reproduction.md) | Secret-free local procedure, isolation requirements, verification steps, and cleanup boundary |
| [Prompt 07 report](stage-02/prompt-07-report.md) | Actual Prompt 07 completion decision, evidence, and Prompt 08 readiness |
| [Prompt 08 report](stage-02/prompt-08-report.md) | Synthetic prefix upgrades, data/schema matrices, migration failure and concurrency evidence, and Prompt 09 handoff |
| [Prompt 09 report](stage-02/prompt-09-report.md) | Runner safety hardening, fresh install, reconstructed prefixes, full quality gates, restrictions, and Stage 03 handoff |
| [Stage 02 completion report](stage-02/stage-02-completion-report.md) | Consolidated Prompts 05–09, final evidence, unresolved history, production boundary, and Stage 03 readiness |
| [Database role architecture](stage-03/database-role-architecture.md) | Current and target identities, membership hierarchy, ownership, connection boundaries, and deferred work |
| [Database role matrix](stage-03/database-role-matrix.md) | Existing, target, locally implemented, and unverified identities and permissions |
| [Local role provisioning runbook](stage-03/local-role-provisioning-runbook.md) | Guarded disposable-cluster role setup, verification, failure handling, and cleanup |
| [Prompt 10 report](stage-03/prompt-10-report.md) | Role implementation, isolated local verification, historical boundary deviations, and Prompt 11 handoff |
| [Migration safety contract](stage-02/migration-safety-contract.md) | Supported runner input, ledger validation, transaction, lock, retry, and diagnostic behavior |
| [Migration operations runbook](stage-02/migration-operations-runbook.md) | Safe local preparation, failure response, unsupported-history handling, and production prerequisites |
| [Future migration authoring guide](stage-02/future-migration-authoring-guide.md) | Source ownership, forward-only changes, timestamp rules, review, and required verification |
| [Historical exception register](stage-02/historical-exception-register.md) | Explicit timestamp, numbering, alias, unknown fingerprint, snapshot, and SQL-ownership exceptions |
| [Historical checkpoint matrix](stage-02/historical-checkpoint-matrix.md) | Clear separation of synthetic canonical prefixes from unavailable authentic historical deployments |
| [Upgrade data preservation matrix](stage-02/upgrade-data-preservation-matrix.md) | Per-checkpoint data manifests, business-record coverage, lifecycle transformation, and invalid legacy-data failures |
| [Fresh vs upgraded schema matrix](stage-02/fresh-vs-upgraded-schema-matrix.md) | Normalized schema dump and catalog comparison for four upgrades against the Prompt 07 fresh reference |
| [Migration failure and concurrency verification](stage-02/migration-failure-and-concurrency-verification.md) | Transaction, malformed-history, interruption/retry, overlap, and Prompt 09 acceptance tests |

## Evidence and status rules

- Historical claims remain labeled historical; they are not fresh verification.
- A prompt or plan is not a completion report.
- Documentation of a finding does not resolve it.
- Local implementation and production verification are separate states.
- Prompt 00 is orientation and does not count toward the 40-prompt progress.
- Only a successfully completed numbered prompt contributes 2.5%.
- Recovery prompts do not increase planned progress automatically.
- Prompts execute sequentially. Do not begin the next prompt until it is
  separately authorized.
- The approved master plan remains unchanged during prompt execution; this
  README and the progress tracker hold the live program position.
- The local-first program does not require live Supabase access. Production
  verification and approval remain separate future decisions.

Evidence labels: `SOURCE VERIFIED`, `HISTORICAL AUDIT EVIDENCE`,
`SUPPLIED REPORT EVIDENCE`, `LOCAL RUNTIME VERIFIED`, `AUTOMATED TEST VERIFIED`,
`RESTRICTED-ROLE VERIFIED`, `DOCUMENTATION ONLY`, `NOT VERIFIED`,
`NOT APPLICABLE`, and `BLOCKED`.

## Safety boundaries

Prompt 01 changed documentation only. It did not connect to a database or
Supabase, inspect environment-file values, run tests, install packages, modify
source, alter Git history, or deploy. Future prompts must follow their own
authorization and must never use an unverified default database target for
mutating verification.
