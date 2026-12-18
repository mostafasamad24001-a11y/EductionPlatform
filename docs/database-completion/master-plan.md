# Database Completion Program — Master Plan V1

**Status:** Approved sequence recorded from the supplied Prompt 00 orientation
and Prompt 01/40 instructions.  
**Program size:** 10 stages, 40 sequential prompts.  
**Current position:** Prompt 02/40 complete; Prompt 03 is next.
**Production readiness:** NOT APPROVED.

## Program objective

Complete the local database implementation and verification program while
preserving the closed Frontend and Backend Application Layer scopes. Address
the ten inherited findings and six database dependencies with evidence-backed,
forward-only changes. Keep production verification separate; local success
does not prove production security, capacity, recovery, or release readiness.

## Approved sequence

### Stage 01 — Database Foundation & Baseline (Prompts 01–04; 10%)

1. **Database Evidence & Repository Baseline** — capture repository state,
   historical evidence, findings, dependencies, and reporting.
2. **Isolated Database Environment** — prepare separately guarded local
   databases for tests, migration, security, concurrency, and restore work.
3. **Database Test Baseline** — execute the authorized pre-change quality
   pipeline against the safe test target.
4. **Architecture & Environment Contract** — document actual database,
   connection, role, environment, and production boundaries.

**Gate:** `READY FOR STAGE 02 — MIGRATION INTEGRITY`

### Stage 02 — Migration Integrity & Upgrade Safety (Prompts 05–09; 22.5%)

5. **Migration Chain & Journal Audit** — establish the actual execution source
   of truth, history, hashes, aliases, transaction behavior, and ordering.
6. **Unknown Migration Fingerprint Investigation** — determine the provenance
   and compatibility implications of the unidentified ledger entry.
7. **Fresh Database Migration Verification** — verify the full chain on a new,
   isolated database.
8. **Existing Database Upgrade Verification** — verify representative
   historical states and failure/retry behavior in isolated databases.
9. **Migration Safety Hardening & Documentation** — correct confirmed defects
   with forward-only, compatibility-safe changes and record the procedure.

**Addresses:** DB-MIG-001, DB-MIG-002, DB-SCHEMA-001, DB-DEP-01.  
**Gate:** `READY FOR STAGE 03 — DATABASE ROLES & PRIVILEGES`

### Stage 03 — Database Roles & Least Privilege (Prompts 10–13; 32.5%)

10. **Database Role Architecture** — define separated migration, runtime,
    restricted, bootstrap, platform, worker, maintenance, and test roles.
11. **Runtime Least-Privilege Hardening** — verify and enforce minimum runtime
    permissions in the approved local environment.
12. **PUBLIC Grants & Privileged Functions** — review inherited grants,
    SECURITY DEFINER ownership, execute grants, and search paths.
13. **Database Privilege Verification** — demonstrate effective privileges
    with actual restricted roles, without silently bypassing enforcement.

**Addresses:** DB-SEC-001, DB-SEC-002, DB-DEP-02.  
**Gate:** `READY FOR STAGE 04 — RLS & API INTEGRATION`

### Stage 04 — RLS, Tenant Isolation & API Integration (Prompts 14–20; 50%)

14. **Complete RLS Policy Audit** — verify policy coverage, commands, tenant
    ownership, role targeting, and fail-closed behavior.
15. **Trusted Database Context Architecture** — define verified identity and
    institution context inside each transaction.
16. **Claim Bridge Integration** — integrate the existing bridge into authorized
    API request execution paths.
17. **Transaction & Connection Pool Isolation** — prove context is transaction
    local and does not leak across pooled connections.
18. **Identity, Bootstrap & Platform Security** — protect identity linking,
    onboarding, and platform-only operations.
19. **Background Worker Database Security** — secure worker roles and contexts.
20. **Full RLS Security Verification** — test API paths and database policies
    with actual restricted roles and adversarial tenant fixtures.

**Addresses:** DB-SEC-001, DB-DEP-02, DB-DEP-03.  
**Gate:** `READY FOR STAGE 05 — RELATIONAL & HISTORICAL INTEGRITY`

### Stage 05 — Relational & Historical Integrity (Prompts 21–25; 62.5%)

21. **Relational Integrity & Constraint Matrix** — map keys, constraints,
    delete behavior, nullability, and ownership.
22. **Cross-Tenant Composite Foreign Keys** — enforce institution matching for
    cross-table references where supported by the domain.
23. **Grade History & Audit Immutability** — enforce intended append-only
    behavior under restricted application roles.
24. **Constraints, Cascades & Lifecycle Safety** — verify checks, cascades,
    soft-delete and archival semantics.
25. **Academic Historical Integrity Verification** — test historical records
    and lifecycle transitions with isolated synthetic data.

**Addresses:** DB-INT-001, DB-INT-002, DB-DEP-04.  
**Gate:** `READY FOR STAGE 06 — CONCURRENCY & PERSISTENCE`

### Stage 06 — Concurrency & Durable Persistence (Prompts 26–28; 70%)

26. **Academic Concurrency & Transaction Safety** — test transactions, locking,
    idempotency, and academic lifecycle races.
27. **Worker Leasing & Durable Idempotency** — verify concurrent worker claims,
    retries, and external-delivery reconciliation.
28. **File Metadata & Attachment Integrity** — verify tenant ownership,
    capability lifecycle, cleanup, and database/object consistency without
    contacting live storage.

**Addresses:** DB-DEP-04 and persistence aspects of DB-DEP-06.  
**Gate:** `READY FOR STAGE 07 — PERFORMANCE & INDEXING`

### Stage 07 — Database Performance & Indexing (Prompts 29–32; 80%)

29. **Database Workload & Query Inventory** — identify real application query
    patterns and representative workloads.
30. **Foreign Key & Composite Index Analysis** — assess uncovered keys and
    overlapping indexes using workload evidence.
31. **Evidence-Based Index & Query Optimization** — implement only justified
    changes and measure their effect.
32. **Connection Pooling & Scalability Verification** — verify pooler mode,
    prepared statements, budgets, and bounded concurrency.

**Addresses:** DB-PERF-001, DB-DEP-05.  
**Gate:** `READY FOR STAGE 08 — BACKUP, RECOVERY & RETENTION`

### Stage 08 — Backup, Disaster Recovery & Retention (Prompts 33–36; 90%)

33. **Backup Policy & Recovery Objectives** — define owners, backup cadence,
    retention, and approved recovery targets.
34. **Backup Tooling & Security** — create safe tooling without exposing
    credentials or enabling automatic production restore.
35. **Full Isolated Restore Rehearsal** — rehearse recovery only into a new,
    disposable, non-production target.
36. **Retention & Orphan Reconciliation** — define non-destructive retention and
    controlled orphan discovery; do not delete academic or audit history
    automatically.

**Addresses:** DB-OPS-001, DB-OPS-002, DB-DEP-06.  
**Gate:** `READY FOR STAGE 09 — DATABASE INTEGRATION & QUALITY`

### Stage 09 — Database Integration & Final Quality Gates (Prompts 37–39; 97.5%)

37. **Restricted Runtime Integration Testing** — verify full application
    integration on restricted roles.
38. **Full Repository Quality & Regression** — run the authorized full quality
    pipeline and regressions.
39. **Database Documentation & Final Handoff** — reconcile source, runbooks,
    findings, dependencies, and verification evidence for independent review.

**Gate:** `READY FOR FINAL DATABASE AUDIT`

### Stage 10 — Independent Final Database Audit (Prompt 40; 100%)

40. **Independent Final Database Audit & Closure Decision** — conduct a
    read-only challenge of implementation evidence and authorized verification.
    Allowed audit verdicts are `FINAL DATABASE AUDIT — PASS`, `FINAL DATABASE
    AUDIT — FAIL`, and `FINAL DATABASE AUDIT — BLOCKED`. Implementation-layer
    closure does not prove production readiness.

## Dependency order

Prompts are sequential; each numbered prompt requires the preceding numbered
prompt to be completed. Stage gates are additional requirements before starting
the next stage. Do not skip a prompt or start a future prompt without its
separate authorization. Database implementation is Prompts 01–39; Prompt 40 is
the independent final audit.

## Program invariants

- Use local, isolated PostgreSQL environments for implementation and
  verification. Do not assume any configured remote target is safe.
- Do not require live Supabase activation for the local program.
- Never expose credentials or use an unverified default database target for
  mutating verification.
- Preserve Frontend and Backend closure; future API changes require specific
  database authorization and must not reopen unrelated product scope.
- Do not add unsupported product features or unnecessary infrastructure.
- Security and data integrity precede performance work.
- Never rewrite applied migrations without a separately approved and verified
  compatibility strategy; prefer safe forward fixes.
- Do not automatically delete grades, attendance, assessment history, audit
  history, support records, or user files.
- Report actual actions and verification only; label historical and
  documentation-only evidence.
- Production database verification remains a separate authorized sequence:
  `PROD-DB-01` metadata/configuration, `PROD-DB-02` staging migration and
  restricted-role checks, `PROD-DB-03` provider backup/recovery, and
  `PROD-DB-04` final production readiness.

## Closure boundary

The implementation layer requires verified schema and migrations, restricted
roles and effective RLS, normal API integration, isolated tenant context,
relational and academic-history integrity, concurrency, measured performance,
isolated restore, retention documentation, and passing regressions. Even after
implementation closure, production database security, live providers,
production workloads, production backup recovery, full-system integration,
native-device readiness, deployment, and release approval remain separate.
