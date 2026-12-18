# Database Completion Program — Dependency Ledger

These six dependencies were inherited from the Backend Completion Program and
must remain tracked until resolved or explicitly assigned to a later,
authorized production verification stage. Implementation and production
verification are separate.

| ID | Description | Responsible stage |
|---|---|---|
| DB-DEP-01 | Migration integrity and upgrade safety | 02 |
| DB-DEP-02 | Runtime roles, least privilege and effective RLS | 03–04 |
| DB-DEP-03 | Identity, tenant context and connection isolation | 04 |
| DB-DEP-04 | Relational integrity, concurrency and academic history | 05–06 |
| DB-DEP-05 | Query performance, indexing and workload verification | 07 |
| DB-DEP-06 | Retention, orphan handling, backup and recovery | 06, 08 |

## Dependency evidence and closure

| Dependency | Origin | Associated findings | Required evidence | Local implementation | Local verification | Production verification | Closure requirements |
|---|---|---|---|---|---|---|---|
| DB-DEP-01 | Backend handoff and Database Discovery summary | DB-MIG-001–005, DB-SCHEMA-001–002 | Journal, source files, runner-exact hashes, alias/test behavior, transaction and locking behavior; snapshot chain, unknown-entry handling, fresh and representative upgrade evidence | COMPLETE WITHIN VERIFIED LOCAL SCOPE; historical provenance, snapshot generation, and production remain open | Prompts 04–06 audited the chain and local ledger; Prompt 07 verified the fresh schema; Prompt 08 verified broad synthetic data preservation across four canonical prefixes. Prompt 09 hardened source/ledger preflight, locking, transaction rollback, failure diagnostics and recovery boundaries. It passed the complete 411-file/6,165-test repository suite, a fresh 47-migration install and repeat, four reconstructed 9/31/42/46 prefixes, final schema convergence, synthetic foundation-row manifests, SQL/ledger-failure rollback, interruption/retry, and concurrent runner tests. The Prompt 09 recheck fixture was narrower than Prompt 08's full domain fixture and is explicitly reported; Prompt 08's broader evidence remains preserved. DB-MIG-002 remains unresolved and its affected database remains upgrade-blocked; DB-MIG-004 snapshot generation is unverified. | NOT VERIFIED | Local implementation is complete only in the tested custom-runner scope. Preserve the unknown historical database restriction; verify snapshots and production history/roles/connection/backup/recovery only in separately authorized stages. |
| DB-DEP-02 | Backend handoff and Database Discovery summary | DB-SEC-001, DB-SEC-002 | Actual role attributes, ownership, grants, inherited PUBLIC privileges, SECURITY DEFINER review, restricted-role tests | IN PROGRESS — Prompt 10 role architecture is complete within verified local scope; runtime activation and effective grants remain deferred | Fresh isolated role suite passed 10/10; role provisioning was repeated safely; migrations applied 47/47 and repeated 0/47; `pnpm local:verify` passed 42/42 using a dedicated temporary API server. The earlier shared-cluster metadata connection and unknown-target API reuse remain documented; the user reviewed the possible effects of the latter. Active least-privilege API runtime and effective PUBLIC/function privileges remain unverified | NOT VERIFIED | Prompts 11–13 must establish runtime object grants, inherited PUBLIC/function boundaries, and effective restricted-role privileges; production remains unverified |
| DB-DEP-03 | Backend handoff and Database Discovery summary | DB-SEC-001 | Verified identity mapping, institution context, transaction-local settings, pool reuse, request and worker call sites | NOT STARTED | Prompt 04 passed the full API and database-context test suites and documented the uninvoked Claim Bridge, shared API pool and worker wiring. The ordinary API still does not prove restricted-role request execution or pooled-context isolation | NOT VERIFIED | Prove context comes only from verified identity and cannot leak across requests or pooled connections |
| DB-DEP-04 | Backend handoff and Database Discovery summary | DB-INT-001, DB-INT-002 | Constraint matrix, composite tenant references, immutability, lifecycle and concurrency tests | NOT STARTED | Prompt 04 passed 489 isolated database integration tests; targeted audit of the three same-institution references and grade-history immutability was not performed | NOT VERIFIED | Enforce supported same-institution references and academic history semantics; verify concurrency with synthetic isolated data |
| DB-DEP-05 | Backend handoff and Database Discovery summary | DB-PERF-001 | Source-backed query inventory, representative data/workload, plans and measured before/after results, pooler capacity | NOT STARTED | No database workload benchmark, query-plan comparison, or pooler capacity test ran in Prompt 04. The web bundle warning is not database performance evidence | NOT VERIFIED | Optimize only demonstrated workloads; document pooler mode, statement behavior, and connection budget |
| DB-DEP-06 | Backend handoff and Database Discovery summary | DB-OPS-001, DB-OPS-002 | Retention decisions, orphan process, credential-safe backup, approved RPO/RTO, isolated database and storage restore evidence | NOT STARTED | Prompt 04 used only a new synthetic integration target and local/fake/disabled providers. No backup, restore, production storage, retention, or orphan-reconciliation operation ran | NOT VERIFIED | Demonstrate safe restoration and reconciliation; preserve academic, audit, support, and user-file data unless policy authorizes action |

## Current disposition

All **6/6** dependencies remain open for complete program closure because
production and later-stage evidence remain outstanding. DB-DEP-01's authorized
local implementation scope is complete: Prompt 09 rejected unsupported
histories, passed the final local verification pipeline, and documented its
historical exceptions. DB-MIG-002 provenance remains unresolved and the
affected historical development database remains upgrade-blocked. DB-MIG-004
snapshot generation remains unverified. The database work remains local-first;
future live production verification requires separate authorization.
