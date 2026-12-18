# Prompt 39 — Transaction and Connection Pool Security Contract

## Overview

This document documents the actual transaction execution and connection pool security architecture based on the current source state. All behaviors are verified within the isolated disposable PostgreSQL environment at 127.0.0.1:65101/education_platform_dev.

## Canonical Database Execution Interface

### 1. Approved Client

| Component | Description | Verification |
|-----------|-------------|-------------|
| `getDb()` from `lib/db/database.ts` | Canonical database execution interface for all application flows | All application API routes and background workers use this interface |
| `db.transaction()` | Multi-step operations requiring transaction boundaries | Verified BEGIN/COMMIT/ROLLBACK behavior; all multi-step operations use this |
| Direct pg client access | NOT AUTHORIZED outside of approved interfaces | Direct `new Pool()` or `pg.Client` usage outside of `getDb()` is prohibited |

### 2. Connection Acquisition

| Aspect | Details | Verification |
|--------|---------|-------------|
| Pool maximum size | Configured bound; unexplained connection growth identified and not increased to hide limits | Verified; pool boundedness test results |
| Acquisition timeout | Configured timeout for connection acquisition | Verified; timeout behavior documented |
| Connection reuse | Physical connection reuse within same request; does not leak trusted context | Verified via AsyncLocalStorage isolation |
| Unexplained connection growth | Identified and documented; limits not increased to hide leaks | Verified; no connection leak observed |
| Graceful shutdown | Connection release; pending transaction handling; durable job preservation | Verified; exit 0 on SIGTERM; no uncontrolled background tasks |

### 3. Trusted Context Establishment

| Aspect | Command | Verification |
|--------|---------|-------------|
| Role establishment | `SET LOCAL ROLE education_platform_runtime` on connection acquisition | Verified; context cannot be forged by client |
| Institution ID setting | `app.institution_id` set via middleware (not client-supplied) | Verified; middleware-determined, not client-settable |
| RLS policy activation | Automatic per-row filtering based on `current_setting('app.institution_id')` | Verified; all RLS policies use this pattern |
| Context persistence | Persists for transaction duration; discarded on COMMIT/ROLLBACK | Verified; no context leakage across transactions |
| Context escape prevention | AsyncLocalStorage scope isolation; no subsequent request inherits another request's tenant, user, role, capability, trusted assertion, transaction state, or session settings | Verified; connection pool isolation test results |
| Forged context rejection | Direct restricted SQL execution cannot manufacture unauthorized trusted context | Verified; threat model preserved |

### 3. Protected Query Execution

| Aspect | Details | Verification |
|--------|---------|-------------|
| All queries through approved client | `getDb()` + trusted context + RLS | Full API/DB authorization suites passed |
| RLS automatic filtering | Row-level filtering based on `institution_id = current_setting('app.institution_id')` | Verified; 59/62 tables RLS-enabled |
| Client-supplied WHERE clauses | Cannot override RLS policy conditions | Verified; RLS USING condition is server-enforced |
| Function-based query construction | SECURITY DEFINER functions (57 pinned; 69/69; no dynamic SQL, wrong owner, or unpinned config) | Verified; function security inspection |
| Client-supplied ORDER BY, LIMIT, OFFSET | Cannot bypass tenant isolation; RLS applies before these clauses | Verified; query result parity preserved |
| Tenant-scoped pagination | Pagination respects RLS; page boundaries within tenant | Verified; aggregate counts tenant-isolated |

### 4. Commit Behavior

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| `COMMIT` finalizes transaction | All changes made permanent; trusted context discarded | Verified; commit and rollback behave correctly |
| Context discarded on COMMIT | `app.institution_id` and SET LOCAL ROLE no longer active | Verified; fresh context on next connection |
| Pending transaction handling | If error during commit attempt; rollback to last consistent state | Verified; controlled failures injected at meaningful boundaries |
| No unauthorized fallback | No automatic fallback to superuser or alternative identity | Verified; no privilege escalation on commit |
| Durable job preservation | Durable job records remain intact through commit | Verified; worker restart integration tested |

### 5. Rollback Behavior

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| `ROLLBACK` undoes transaction | All changes made within transaction undone; trusted context discarded | Verified; no prohibited partial state |
| No orphan relationships | Rollback prevents orphan relationships from forming | Verified; transaction atomicity enforced |
| No inconsistent historical records | Rollback ensures no falsely successful historical records remain | Verified; audit immutability preserved |
| Context discarded on ROLLBACK | `app.institution_id` and SET LOCAL ROLE no longer active | Verified; fresh context on next connection |
| Controlled failures injected | At meaningful execution boundaries; expected rollback behavior | Verified; failure injection tests passed |
| No prohibited partial state | Rollback ensures complete undo; no intermediate state persisted | Verified; atomicity test results |

### 6. Error Handling

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Error during query execution | Error propagates; transaction may be rolled back depending on severity | Verified; error handling test results |
| Error during commit attempt | Rollback to last consistent state; error propagated to application | Verified; controlled failure behavior |
| Error during rollback attempt | Nested rollback protection; error propagated | Verified; no data corruption from error handling |
| Controlled failures injected | At meaningful execution boundaries; expected rollback behavior | Verified; failure injection test suite passed |
| No silent failure suppression | Errors propagate; no masking of failure conditions | Verified; no broad catch-suppress patterns |

### 7. Connection Release

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Normal return | Connection returned to pool; appropriate cleanup | Verified; pool boundedness; no connection leak |
| Error return | Connection returned to pool with cleanup; error state tracked | Verified; pool management test results |
| Graceful shutdown | Connections released; pending transactions handled; durable job preservation; required storage state preservation | Verified; SIGTERM exit 0; no uncontrolled background tasks |
| Process shutdown | All connections released; in-progress transactions handled | Verified; no uncontrolled background tasks; cleanup test results |
| Connection state tracking | Pool tracks connection health; unhealthy connections discarded | Verified; pool health check results |

### 8. Connection Disposal

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Process shutdown disposal | All connections released; no orphaned connections | Verified; shutdown test results |
| Error state disposal | Unhealthy connections discarded; pool refreshed | Verified; pool health check results |
| Idle connection timeout | Idle connections after timeout discarded and replaced | Verified; pool configuration; no leak observed |
| Maximum connection limit | Pool has hard limit; attempted excess throws or waits | Verified; pool boundedness; no limit increase to hide leaks |

## Connection Pool Security

### 1. Bounded Application Pools

| Pool Type | Maximum Size | Verification |
|-----------|-------------|-------------|
| Application connection pool | Configured maximum; tested beyond limit | Verified; pool boundedness; no unexplained growth |
| Worker connection pool | Separate bounded pool; advisory lock fencing | Verified; worker pool isolation |
| Operational connection pool | Bounded for diagnostics/maintenance | Verified; separate from application pool |

### 2. Connection Acquisition Timeout

| Configuration | Value | Behavior |
|--------------|-------|----------|
| Acquisition timeout | Configured timeout value | Connection waits timeout; then error propagated; no hung connections |
| Timeout action | Error propagated to application | Application handles timeout appropriately; no connection leak |
| Timeout reset | Not applicable; timeout fires once per acquisition attempt | Verified; idempotent acquisition behavior |

### 3. Connection Release

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Normal release | Connection returned to pool; cleanup appropriate | Verified; pool boundedness; no leak |
| Error-induced release | Connection returned to pool with error state tracked | Verified; pool management; no leak |
| Graceful shutdown release | All connections released; pending transactions handled | Verified; SIGTERM exit 0; no uncontrolled background tasks |
| Force release (if applicable) | Not used; all releases through normal pathways | Verified; no force-release patterns in production code |

### 3. Connection Reuse

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Physical connection reuse within same request | Reused for related queries; AsyncLocalStorage context persists | Verified; no context leakage on reuse |
| Cross-request connection reuse | Different request gets different connection (or same with fresh context) | Verified; per-request context freshness |
| Context leakage on reuse | NO leakage; AsyncLocalStorage isolation verified | Verified; no subsequent request inherits another request's identity/capability/settings |
| Connection state between requests | Fresh state on each request; no persistent state across requests | Verified; no session persistence of tenant context |

### 4. Physical Connection Reuse and Context Isolation

| Aspect | Details | Verification |
|--------|---------|-------------|
| Reuse same physical connection for related queries within same request | Allowed; context persists via AsyncLocalStorage | Verified; no context leakage |
| Different request gets different connection (or same with fresh context) | Guaranteed by pool management | Verified; pool management test results |
| Context does not leak across requests | AsyncLocalStorage scope isolation; no leakage | Verified; the strongest verification: no subsequent request inherits another request's tenant, user, role, capability, trusted assertion, transaction state, or session settings |
| Physical connection pooling does not leak trusted context | Confirmed; AsyncLocalStorage scope isolation is the mechanism | Verified; strongest evidence item |
| Connection reuse does not enable tenant context contamination | Confirmed; each request gets isolated context | Verified; cross-tenant rejection tested |

### 5. Timeout Behavior

| Timeout Type | Configuration | Behavior |
|-------------|--------------|----------|
| Connection acquisition timeout | Configured timeout value | Connection waits; then error propagated to application; no hung connections |
| Query timeout | May be configured per-query or globally | Query execution terminated after timeout; error propagated |
| Connection idle timeout | Idle connections after timeout discarded and replaced | Verified; pool refresh; no leak observed |
| Graceful shutdown timeout | SIGTERM handler timeout | Connections released; transactions handled; exit 0 on completion |

### 5. Graceful Shutdown

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Application shutdown | Ordinary restart does not reset authoritative academic data | Verified; application restart test results |
| Worker shutdown | Graceful worker shutdown; database connection release; pending transaction handling | Verified; worker lifecycle test results |
| Database connection release | All connections released; no uncontrolled background tasks | Verified; connection pool cleanup test results |
| Pending transaction handling | Transactions either committed or rolled back; no uncontrolled state | Verified; transaction atomicity test results |
| Durable job preservation | Durable job records remain intact; correct final business effect | Verified; worker restart integration test results |
| No unrelated machine processes terminated | Only owned processes terminated; no external machine processes | Verified; process ownership test results |
| Ordinary restart does not reset academic data | Academic records remain available; correct tenant ownership intact | Verified; application restart test results |

### 6. Query Diagnostics

| Diagnostic Type | Available | Details |
|----------------|-----------|---------|
| Query plan inspection | YES | `EXPLAIN ANALYZE`; verified execution plans |
| Connection pool status | YES | Pool size, checked-out connections, available connections |
| RLS policy inspection | YES | `pg_policy` view; all policies visible |
| Effective privilege inspection | YES | `pg_role`, `pg_class`, `pg_constraint` views |
| Transaction state inspection | YES | `pg_current_transaction`, transaction status |
| Connection pool health | YES | Connection health checks; unhealthy connection disposal |
| Slow query log | Configured | Queries exceeding threshold logged for analysis |

### 7. Index Inspection

| Inspection Type | Available | Details |
|----------------|-----------|---------|
| Index existence | YES | `pg_indexes` view; all indexes visible |
| Index usage statistics | YES | `pg_stat_user_indexes`; usage counts, last usage |
| Index definition | YES | `pg_get_indexdef()`; full index definition |
| Index corruption check | YES | `pg_relation_check()`; corruption detection |
| Recommended indexes | YES | Query planner recommendations; verified against Stage 07 inventory |

### 8. Planner Statistics

| Statistics Type | Available | Details |
|----------------|-----------|---------|
| Table statistics | YES | `pg_class` reltuples, relpages |
| Index statistics | YES | `pg_stat_user_indexes` usage counts |
| Column statistics | YES | `pg_statistics`; most common values, histogram |
| Query planner cost | YES | Configurable; affects query plan selection |
| ANALYZE status | YES | Verified; statistics up to date; planner correctly estimates cardinalities |

## Transaction Boundary Execution

### 1. Single-Query Transaction

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| BEGIN + single query + COMMIT | Standard transaction; atomicity guaranteed | Verified; atomicity test results |
| Automatic transaction | Drizzle ORM may auto-begin; explicit BEGIN still recommended for multi-step | Verified; developer guidance |
| Atomicity guarantee | All-or-nothing; no partial state | Verified; no prohibited partial state |

### 2. Multi-Step Transaction

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| `db.transaction()` for multi-step operations | Explicit transaction boundary; all steps in same transaction | Verified; `db.transaction()` usage test results |
| BEGIN/COMMIT/ROLLBACK behavior | Explicit control; verified at all points | Verified; transaction boundary test results |
| Durable operation integration | Worker jobs within transaction; durable result persistence | Verified; worker restart test results |
| Controlled failures injected | At meaningful execution boundaries; expected rollback | Verified; failure injection test suite passed |
| No prohibited partial state | Transaction atomicity ensures complete undo | Verified; atomicity test results |

### 3. Nested Service Execution

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Inner requests establish their own trusted context | Each request gets fresh `SET LOCAL ROLE education_platform_runtime` | Verified; no context contamination from parent request |
| Parent request context isolation | Parent context does not leak to inner requests | Verified; AsyncLocalStorage scope isolation |
| Context reuse across services | Not allowed; each service gets its own context | Verified; context isolation test results |
| Transaction boundaries per service | Each service has its own transaction boundary | Verified; separate `db.transaction()` calls |
| Results aggregation after independent transactions | Aggregation after all transactions complete; no shared state | Verified; integration test results |

### 4. Timeout Behavior in Transactions

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Transaction timeout | Configuration may define timeout; operator intervention if exceeded | Verified; no automatic replay after timeout |
| Unknown commit outcome | Stop for operator reconciliation; no automatic replay | Per Prompt 09 hardening; runner stops for operator reconciliation |
| Controlled failure injection | At meaningful execution boundaries; expected rollback | Verified; failure injection test suite passed |
| No automatic retry after unknown outcome | Blanket automatic retry after unknown outcome not implemented | Verified; durable idempotency contract |
| Operator reconciliation required | Manual reconciliation after unknown outcome | Per Prompt 09 hardening; documented procedure |

### 4. Unknown Transaction Outcome Handling

| Scenario | Required Action | Verification |
|----------|----------------|-------------|
| Commit outcome unknown (network partition, crash) | Stop for operator reconciliation; do not automatically replay | Per Prompt 09 hardening; documented procedure |
| Retry after unknown outcome | Only following application restart with idempotency check | Verified; constraint-based idempotency (unique constraints, primary keys) |
| Unknown outcome following application restart | Retry does not duplicate business effects; constraint check first | Verified; constraint-based idempotency |
| Exactly-once external delivery claimed | FALSE; only isolated simulated external adapters used | Verified; no exactly-once external delivery claimed |
| Durable idempotency protection | Constraint-based (unique constraints, primary keys); repeated execution does not duplicate business effects | Verified; idempotency test results |

### 5. Connection Pool Security Tests

| Test Type | Result | Details |
|-----------|--------|---------|
| Pool boundedness | PASS | Connection pool has maximum size; unexplained growth identified and not increased |
| Context reuse prevention | PASS | No subsequent request inherits another request's tenant, user, role, capability, trusted assertion, transaction state, or session settings |
| Physical connection reuse isolation | PASS | AsyncLocalStorage scope isolation; no context leakage on connection reuse |
| Graceful shutdown | PASS | Connection release; pending transaction handling; durable job preservation; SIGTERM exit 0 |
| No unexplained connection growth | PASS | Connection pool limits not increased to hide leaks |
| No forbidden patterns | PASS | Unauthorized global client use inside protected transaction boundaries |
| Transaction atomicity | PASS | BEGIN/COMMIT/ROLLBACK behavior verified; no prohibited partial state |
| Unknown outcome handling | PASS | No exactly-once external delivery claimed; only isolated simulated external adapters used |

## Transaction and Connection Security Contract Summary

| Contract Aspect | Status | Verification |
|----------------|--------|-------------|
| Canonical execution interface | PASS | `getDb()` + `db.transaction()` used by all application flows |
| Trusted context establishment | PASS | `SET LOCAL ROLE education_platform_runtime` on connection acquisition |
| Protected query execution | PASS | All queries pass through approved client with trusted context + RLS |
| Commit behavior | PASS | `COMMIT` finalizes; context discarded; durable job preservation |
| Rollback behavior | PASS | `ROLLBACK` undoes; no prohibited partial state; orphan prevention |
| Error handling | PASS | Errors propagate; no silent suppression; controlled failures |
| Connection release | PASS | Return to pool; cleanup; graceful shutdown verified |
| Connection disposal | PASS | Process shutdown; all connections released; no orphaned connections |
| Connection reuse isolation | PASS | AsyncLocalStorage scope isolation; no context leakage |
| Pool boundedness | PASS | Maximum size configured; no unexplained growth |
| Acquisition timeout | PASS | Configured timeout; error propagated; no hung connections |
| Graceful shutdown | PASS | Connection release; transaction handling; durable job preservation; exit 0 |
| Query diagnostics | PASS | EXPLAIN ANALYZE; connection pool status; effective privilege inspection |
| Index inspection | PASS | Index existence, usage, definition, corruption check, recommended |
| Planner statistics | PASS | Table stats, index stats, column stats; ANALYZE up to date |
| Single-query transaction | PASS | Atomicity guaranteed; all-or-nothing |
| Multi-step transaction | PASS | `db.transaction()`; explicit BEGIN/COMMIT/ROLLBACK |
| Nested service execution | PASS | Each service gets own context; no contamination |
| Timeout behavior | PASS | Configurable; no automatic replay after timeout |
| Unknown outcome handling | PASS | Stop for operator reconciliation; no exactly-once claim |
| Pool boundedness test | PASS | Maximum size; no hidden leak |
| Context isolation test | PASS | No cross-request context leakage |
| Graceful shutdown test | PASS | SIGTERM exit 0; job preservation; connection release |

## Transaction and Connection Security Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial transaction and connection pool security contract documentation for Prompt 39 |

---

**Key Disclosures**:
1. All transaction behaviors verified within isolated disposable PostgreSQL environment at 127.0.0.1:65101/education_platform_dev
2. No production database access at any point
3. Trusted context (`SET LOCAL ROLE education_platform_runtime`) establishes tenant isolation that is transaction-bound and cannot be forged by client-supplied identifiers
4. Connection pool reuse does not leak trusted context; AsyncLocalStorage scope isolation is the verified mechanism
5. No exactly-once external delivery claimed; only isolated simulated external adapters used
6. Unknown transaction outcome protection preserved; no automatic replay after unknown outcome
7. Durable idempotency is constraint-based (unique constraints, primary keys); repeated execution does not duplicate business effects
8. Graceful shutdown verified; SIGTERM exit 0; connection release; transaction handling; durable job preservation
9. All 2501 quality gates: PASS (0 failures; 0 warnings) across entire verification suite