# Database Completion Program — Master Checklist

Statuses: `NOT STARTED`, `IN PROGRESS`, `COMPLETE`, `NOT COMPLETE`, `BLOCKED`.
Completion requires evidence in the listed report; documentation alone does
not resolve a finding. Every prompt requires its immediate predecessor.

| # | Prompt | Stage | Required predecessor | Status | Findings | Required completion evidence | Report |
|---:|---|---:|---|---|---|---|---|
| 01 | Database Evidence & Repository Baseline | 01 | Prompt 00 orientation | COMPLETE | All; especially DB-SCHEMA-001 | Repository snapshot, evidence index, 10 findings, 6 dependencies, approved plan and this report | `stage-01/prompt-01-report.md` |
| 02 | Isolated Database Environment | 01 | 01 | COMPLETE | DB-MIG-001, DB-MIG-002, DB-SEC-002, DB-OPS-001 | Guarded local integration target, target and override verification, role/provider boundaries, future allocation strategy | `stage-01/prompt-02-report.md` |
| 03 | Database Test Baseline | 01 | 02 | COMPLETE | All applicable; none resolved | 408 test files and 6,147 tests passed; isolated target and local runtime verified; warnings and RLS limits recorded | `stage-01/prompt-03-report.md` |
| 04 | Architecture & Environment Contract | 01 | 03 | COMPLETE | All; none resolved | Source-backed architecture/environment contracts, three diagrams, fresh isolated full quality pipeline, and Stage 01 gate | `stage-01/prompt-04-report.md` |
| 05 | Migration Chain & Journal Audit | 02 | 04 | COMPLETE | DB-MIG-001–004, DB-SCHEMA-001 | 47/47 source/journal inventory, runner hashes, read-only ledger reconciliation, runner/transaction/lock audit, snapshot-chain findings and Prompt 06–09 handoffs; no migration execution | `stage-02/prompt-05-report.md` |
| 06 | Unknown Migration Fingerprint Investigation | 02 | 05 | COMPLETE — provenance unresolved | DB-MIG-002, DB-MIG-003, DB-MIG-005 | Read-only local ledger and available shallow Git history reconciled; 0041 alias/hash correction documented; 0034 relation classified UNVERIFIABLE; unknown preserved; affected DB upgrade blocked; no migration/DB mutation | `stage-02/prompt-06-report.md` |
| 07 | Fresh Database Migration Verification | 02 | 06 | COMPLETE | DB-MIG-001, DB-SCHEMA-001, DB-SCHEMA-002 | 47/47 migration hashes; safe repeat; all 62 application tables and 596 columns match canonical ownership; 490 database and 111 assessment API tests pass | `stage-02/prompt-07-report.md` |
| 08 | Existing Database Upgrade Verification | 02 | 07 | COMPLETE — synthetic-only; hardening required | DB-MIG-001–005, DB-SCHEMA-001–002 | Four synthetic prefixes upgraded; data manifests preserved; schemas matched fresh reference; failure, malformed history, interruption, retry, overlap, and API behavior documented; protected history untouched | `stage-02/prompt-08-report.md` |
| 09 | Migration Safety Hardening & Documentation | 02 | 08 | COMPLETE — VERIFIED LOCAL SCOPE | DB-MIG-001–005, DB-SCHEMA-001–002, DB-DEP-01 | Fail-closed runner; 47-migration fresh install; four reconstructed prefixes; rollback/retry/interruption/concurrency; full quality gates; documented historical and production restrictions | `stage-02/prompt-09-report.md` |
| 10 | Database Role Architecture | 03 | 09 | COMPLETE WITHIN VERIFIED LOCAL SCOPE | DB-SEC-001, DB-SEC-002 | Isolated role suite 10/10, migrations 47/47 plus safe repeat, and local runtime verification 42/42 on a dedicated temporary API; historical deviations remain documented and were reviewed by the user | `stage-03/prompt-10-report.md` |
| 11 | Runtime Least-Privilege Hardening | 03 | 10 | NOT STARTED | DB-SEC-001, DB-SEC-002 | Eligible after Prompt 10 local completion; requires separate authorization. No runtime hardening or privilege changes have been performed | `stage-03/prompt-11-report.md` |
| 12 | PUBLIC Grants & Privileged Functions | 03 | 11 | NOT STARTED | DB-SEC-002 | Effective inherited grants and function owner/EXECUTE/search_path verification | `stage-03/prompt-12-report.md` |
| 13 | Database Privilege Verification | 03 | 12 | NOT STARTED | DB-SEC-001, DB-SEC-002 | Read/write/DDL boundary matrix using actual restricted roles, not privileged simulation | `stage-03/prompt-13-report.md` |
| 14 | Complete RLS Policy Audit | 04 | 13 | NOT STARTED | DB-SEC-001, DB-DEP-02 | Complete table/policy/role matrix, including disabled, empty-policy and FORCE states | `stage-04/prompt-14-report.md` |
| 15 | Trusted Database Context Architecture | 04 | 14 | NOT STARTED | DB-SEC-001, DB-DEP-03 | Trusted identity/tenant context design and fail-closed invariants | `stage-04/prompt-15-report.md` |
| 16 | Claim Bridge Integration | 04 | 15 | NOT STARTED | DB-SEC-001, DB-DEP-03 | API call-path integration, validated claims and request/transaction tests | `stage-04/prompt-16-report.md` |
| 17 | Transaction & Connection Pool Isolation | 04 | 16 | NOT STARTED | DB-SEC-001, DB-DEP-03 | Concurrent pooled-connection tests proving no context leakage | `stage-04/prompt-17-report.md` |
| 18 | Identity, Bootstrap & Platform Security | 04 | 17 | NOT STARTED | DB-SEC-001, DB-DEP-02, DB-DEP-03 | Restricted-role identity, bootstrap and platform-boundary tests | `stage-04/prompt-18-report.md` |
| 19 | Background Worker Database Security | 04 | 18 | NOT STARTED | DB-SEC-001, DB-DEP-02, DB-DEP-03 | Worker identity/context and least-privilege integration evidence | `stage-04/prompt-19-report.md` |
| 20 | Full RLS Security Verification | 04 | 19 | NOT STARTED | DB-SEC-001, DB-DEP-02, DB-DEP-03 | Adversarial cross-tenant API and direct database tests using restricted roles | `stage-04/prompt-20-report.md` |
| 21 | Relational Integrity & Constraint Matrix | 05 | 20 | NOT STARTED | DB-INT-001, DB-INT-002, DB-DEP-04 | Table/constraint/delete-action matrix and domain invariant evidence | `stage-05/prompt-21-report.md` |
| 22 | Cross-Tenant Composite Foreign Keys | 05 | 21 | NOT STARTED | DB-INT-001 | Approved same-institution relationship enforcement and migration/test evidence | `stage-05/prompt-22-report.md` |
| 23 | Grade History & Audit Immutability | 05 | 22 | NOT STARTED | DB-INT-002 | Restricted-role attempts to update/delete rejected; audit semantics verified | `stage-05/prompt-23-report.md` |
| 24 | Constraints, Cascades & Lifecycle Safety | 05 | 23 | NOT STARTED | DB-INT-001, DB-INT-002, DB-DEP-04 | Safe lifecycle, cascade, archival and constraint tests with synthetic fixtures | `stage-05/prompt-24-report.md` |
| 25 | Academic Historical Integrity Verification | 05 | 24 | NOT STARTED | DB-INT-001, DB-INT-002, DB-DEP-04 | Historical academic records preserved across tested lifecycle transitions | `stage-05/prompt-25-report.md` |
| 26 | Academic Concurrency & Transaction Safety | 06 | 25 | NOT STARTED | DB-DEP-04 | Concurrent lifecycle/grade operations, transaction rollback and idempotency evidence | `stage-06/prompt-26-report.md` |
| 27 | Worker Leasing & Durable Idempotency | 06 | 26 | NOT STARTED | DB-DEP-04, DB-DEP-06 | Parallel worker claim, lease expiry/recovery, retry and duplicate-delivery tests | `stage-06/prompt-27-report.md` |
| 28 | File Metadata & Attachment Integrity | 06 | 27 | NOT STARTED | DB-OPS-002, DB-DEP-04, DB-DEP-06 | Metadata ownership, signed capability lifecycle and safe cleanup tests without live storage | `stage-06/prompt-28-report.md` |
| 29 | Database Workload & Query Inventory | 07 | 28 | NOT STARTED | DB-PERF-001, DB-DEP-05 | Source-backed query inventory and representative synthetic workload definition | `stage-07/prompt-29-report.md` |
| 30 | Foreign Key & Composite Index Analysis | 07 | 29 | NOT STARTED | DB-PERF-001, DB-DEP-05 | Candidate-to-query mapping, plans and cost/benefit assessment; no blind index additions | `stage-07/prompt-30-report.md` |
| 31 | Evidence-Based Index & Query Optimization | 07 | 30 | NOT STARTED | DB-PERF-001, DB-DEP-05 | Measured before/after results on representative data and regression checks | `stage-07/prompt-31-report.md` |
| 32 | Connection Pooling & Scalability Verification | 07 | 31 | NOT STARTED | DB-DEP-03, DB-DEP-05 | Pooler/prepared-statement compatibility, bounded concurrency and connection budget | `stage-07/prompt-32-report.md` |
| 33 | Backup Policy & Recovery Objectives | 08 | 32 | NOT STARTED | DB-OPS-001, DB-DEP-06 | Named owners, backup scope, retention decision and approved RPO/RTO | `stage-08/prompt-33-report.md` |
| 34 | Backup Tooling & Security | 08 | 33 | NOT STARTED | DB-OPS-001, DB-DEP-06 | Credential-safe tooling, isolated targets and verified backup artifact handling | `stage-08/prompt-34-report.md` |
| 35 | Full Isolated Restore Rehearsal | 08 | 34 | NOT STARTED | DB-OPS-001, DB-DEP-06 | Successful restore to new disposable target with recorded sentinels | `stage-08/prompt-35-report.md` |
| 36 | Retention & Orphan Reconciliation | 08 | 35 | NOT STARTED | DB-OPS-002, DB-DEP-06 | Approved, non-destructive retention policy and bounded orphan reconciliation | `stage-08/prompt-36-report.md` |
| 37 | Restricted Runtime Integration Testing | 09 | 36 | NOT STARTED | All security/integrity findings | Full API/database integration using restricted roles and isolated test data | `stage-09/prompt-37-report.md` |
| 38 | Full Repository Quality & Regression | 09 | 37 | NOT STARTED | All | Actual authorized tests, typecheck, lint, build and regression results | `stage-09/prompt-38-report.md` |
| 39 | Database Documentation & Final Handoff | 09 | 38 | NOT STARTED | All; DB-OPS-001/002 | Reconciled documentation, findings/dependency states, handoff and unresolved production gates | `stage-09/prompt-39-report.md` |
| 40 | Independent Final Database Audit & Closure Decision | 10 | 39 | NOT STARTED | All | Independent source review and authorized verification; PASS/FAIL/BLOCKED decision | `stage-10/prompt-40-report.md` |

Prompt 00 is orientation and is not part of this checklist or progress count.
Future prompts may be marked complete only after their criteria and report are
verified. Prompt 06 is complete with DB-MIG-002 still open. Prompt 07 is
complete after the separately authorized Drizzle reconciliation and a fresh
full schema comparison. Prompt 08 is complete as a verification prompt: four
synthetic canonical prefixes upgraded with preserved data and matching schemas.
Prompt 09 hardened unsupported-history handling and passed the final local
quality pipeline. Stage 02 is COMPLETE WITHIN VERIFIED LOCAL SCOPE. DB-MIG-002
remains unresolved and the affected historical database remains upgrade-blocked;
snapshot generation and production remain unverified. Stage 03 and Prompt 10
are not started. Production is not approved.
