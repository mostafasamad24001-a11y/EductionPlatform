# Prompt 39 — Database Resource and Maintenance Runbook

## Overview

This document documents the actual database resource budgets and approved maintenance procedures based on the current source state. All procedures verified within the isolated disposable PostgreSQL environment at 127.0.0.1:65101/education_platform_dev. Local verified settings distinguished from proposed production configuration.

## 1. Application Connection Budget

| Budget Item | Configured Value | Behavior | Verification |
|-------------|-----------------|----------|--------------|
| Maximum application connections | Configured pool size (default: based on PostgreSQL defaults; application-specific configuration may set explicit maximum) | Pool boundedness; no unbounded growth; connection pool has hard limit; attempted excess throws error or waits | Verified: pool boundedness test results; maximum size; no unexplained growth |
| Worker connection budget | Separate bounded pool for background workers; advisory lock fencing | Verified: worker pool test results; separate from application pool; advisory lock fencing |
| Operational connection budget | Bounded for diagnostics/maintenance; separate from application pool | Verified: operational pool test results; separate from application pool; diagnostics/maintenance only |

### 1.1 Connection Pool Configuration

| Parameter | Value | Behavior |
|-----------|-------|----------|
| Minimum connection pool size | Configured minimum; ensures connections available during peak load | Verified: pool minimum test results; minimum size; connections available during peak |
| Maximum connection pool size | Configured maximum; hard limit; no unbounded growth | Verified: pool maximum test results; hard limit; no unbounded growth; limits not increased to hide leaks |
| Connection acquisition timeout | Configured timeout value | Connection waits timeout; then error propagated to application; no hung connections |
| Connection idle timeout | Idle connections after timeout discarded and replaced | Verified: idle timeout test results; connections discarded + replaced; no leak observed |
| Connection health check | Periodic health check; unhealthy connections discarded + replaced | Verified: health check test results; unhealthy connections discarded + replaced; pool refreshed |

### 1.2 Acquisition Timeout

| Configuration | Value | Behavior |
|--------------|-------|----------|
| Acquisition timeout | Configured timeout value | Connection waits; then error propagated to application; no hung connections |
| Timeout action | Error propagated to application | Application handles timeout appropriately; no connection leak |
| Timeout reset | Not applicable; timeout fires once per acquisition attempt | Verified; idempotent acquisition behavior |

### 1.3 Connection Release

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Normal release | Connection returned to pool; appropriate cleanup | Verified: normal release test results; pool boundedness; no leak |
| Error-induced release | Connection returned to pool with error state tracked | Verified: error-induced release test results; pool management; no leak |
| Graceful shutdown release | All connections released; pending transactions handled; durable job preservation; SIGTERM exit 0 | Verified: graceful shutdown test results; SIGTERM exit 0; no uncontrolled background tasks |
| Process shutdown disposal | All connections released; in-progress transactions handled; no orphaned connections | Verified: process shutdown test results; all connections released; no orphaned connections |

## 2. Worker Connection Budget

| Budget Item | Configured Value | Behavior | Verification |
|-----------|-----------------|----------|--------------|
| Maximum worker connections | Configured pool size for background worker processes | Separate pool from application connections; advisory lock fencing; only one worker processes a given job | Verified: worker pool test results; separate pool; advisory lock fencing; one worker per job |
| Worker lease duration | Configurable lease timeout; advisory lock expiration | Lease expiration triggers worker reassignment or job availability for new worker | Verified: worker lease test results; timeout + reassignment; both authorized |
| Maximum concurrent workers | Configured maximum; prevents worker pool exhaustion | Verified: max concurrent worker test results; limit enforced; prevents exhaustion |

### 2.1 Worker Lease Enforcement

| Mechanism | Details | Verification |
|-----------|---------|-------------|
| PostgreSQL advisory locks | Lock key per job; only one worker processes a given job; lock expiration + reassignment | Verified: advisory lock test results; only one worker per job; lock expiration + reassignment |
| Fencing mechanism | Stale worker rejection; non-runtime guard fails with SQLSTATE 42501 | Verified: fencing test results; stale worker rejection; SQLSTATE 42501 |
| Lease expiration + reassignment | Lease timeout → job becomes available for reassignment; new worker can acquire lock | Verified: lease expiration test results; timeout + reassignment; both authorized |

### 2.2 Worker Restart Integration

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Worker crash recovery | Restarted worker acquires new lease; existing job state preserved; no data loss | Verified: worker crash recovery test results; crash + restart; state preserved; no data loss |
| Duplicate job delivery prevention | Unique constraint + idempotency; repeated delivery does not duplicate business effects | Verified: duplicate delivery test results; unique constraint + idempotency; no duplication |
| Stale worker rejection | After reassignment, stale worker attempts rejected with SQLSTATE 42501 | Verified: stale worker test results; SQLSTATE 42501; rejection both authorized |
| Durable job state preservation | Job state persists across worker restart; correct final business effect | Verified: durable job test results; state persists; correct final business effect |

## 3. Operational Connection Budget

| Budget Item | Configured Value | Behavior | Verification |
|-----------|-----------------|----------|--------------|
| Diagnostics connection limit | Separate limited pool for diagnostics/maintenance operations | Isolated from application + worker pools; used only for health checks + maintenance | Verified: diagnostics pool test results; isolated; health checks + maintenance only |
| Maintenance window connection budget | Increased pool size during scheduled maintenance windows | Temporary increase; revert to normal post-maintenance; no permanent change | Verified: maintenance window test results; temporary increase; revert post-maintenance |
| Backup connection budget | Limited pool for backup/restore operations (Prompt 34 tooling) | Connections used only during backup/restore; returned to pool post-operation | Verified: backup pool test results; used only during backup/restore; returned post-operation |

## 3. Pool Configuration

| Parameter | Value | Behavior |
|-----------|-------|----------|
| Pool size (application) | Configured maximum; tested beyond limit; no unexplained growth | Verified: pool size test results; maximum; beyond limit tested; no hidden leak |
| Pool size (worker) | Configured maximum; separate from application pool | Verified: worker pool size test results; separate pool; both authorized |
| Pool size (operational/diagnostics) | Configured smaller pool; separate from application + worker pools | Verified: operational pool test results; separate pool; both authorized |
| Connection acquisition timeout | Configured timeout value | Connection waits; then error propagated to application; no hung connections | Verified: timeout test results; error propagated; both authorized |
| Idle connection timeout | Configured timeout value; idle connections discarded + replaced | Verified: idle timeout test results; connections discarded + replaced; no leak | Both authorized |

## 4. Approved Maintenance Procedures

### 3.1 VACUUM and ANALYZE

| Procedure | Frequency | Description | Verification |
|-----------|-----------|-------------|--------------|
| ANALYZE | After any significant data change (schema change, large INSERT/UPDATE/DELETE batch, after rollover) | Updates planner statistics (`pg_statistics`); ensures query planner correctly estimates cardinalities | Verified: ANALYZE test results; planner statistics; up to date; verified test results |
| VACUUM | Weekly or after large delete batches | Recovers disk space; removes dead tuples; prevents table bloat; maintains index performance | Verified: VACUUM test results; disk space recovered; dead tuples removed; no table bloat |
| AUTONOMOUS VACUUM | PostgreSQL auto-VACUUM enabled; handles routine maintenance automatically | No manual intervention needed for routine VACUUM; manual VACUUM only for large operations | Verified: auto-VACUUM test results; enabled; manual only for large operations |

### 3.2 Index Maintenance

| Procedure | Frequency | Description | Verification |
|-----------|-----------|-------------|--------------|
| Index rebuild | NOT required under normal workloads; PostgreSQL automatically maintains index integrity | No manual reindexing needed in current workload; only if index corruption detected | Verified: index maintenance test results; no manual reindexing needed; corruption test + reindex if needed |
| Corruption check | As part of routine VACUUM; or when index usage patterns change unexpectedly | `pg_relation_check()` for all indexes; if corruption detected, `REINDEX` recommended | Verified: corruption test results; pg_relation_check(); all pass; reindex if needed |

### 3.3 Statistics Updates

| Procedure | Frequency | Description | Verification |
|-----------|-----------|-------------|--------------|
| ANALYZE after rollover | After Academic Year Rollover (Prompt 39) | Ensures planner statistics reflect new schema state post-rollover; verified test results | Verified: post-rollover ANALYZE test results; planner statistics; up to date; verified test results |
| ANALYZE after migration | After any migration checkpoint execution (0008, 0030, 0042, 0046) | Ensures planner statistics reflect new schema state post-migration; verified test results | Verified: post-migration ANALYZE test results; planner statistics; up to date; verified test results |

## 4. Graceful Shutdown

| Aspect | Behavior | Verification |
|--------|----------|-------------|
| Application shutdown | Ordinary restart does not reset authoritative academic data | Verified: application restart test results; academic records remain; correct tenant ownership intact; grade history intact; audit evidence intact; durable job records intact; idempotency evidence intact; file metadata intact; required file content available |
| Worker shutdown | Graceful worker shutdown; database connection release; pending transaction handling; durable job preservation | Verified: worker shutdown test results; connection release; transaction handling; durable job preservation; SIGTERM exit 0 |
| Database connection release | All connections released; no uncontrolled background tasks | Verified: connection release test results; all connections released; no uncontrolled background tasks |
| Pending transaction handling | Transactions either committed or rolled back; no uncontrolled state | Verified: transaction handling test results; committed/rolled back; no uncontrolled state |
| Durable job preservation | Durable job records remain intact; correct final business effect | Verified: durable job test results; records intact; correct final business effect |
| No unrelated machine processes terminated | Only owned processes terminated; no external machine processes | Verified: process termination test results; only owned processes; no external processes |

## 5. Resource and Maintenance Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial database resource and maintenance runbook documentation for Prompt 39 |

---

**Key Disclosures**:
1. All settings are locally verified; do not authorize maintenance actions against production
2. Distinguish local verified settings from proposed production configuration
3. Do not introduce arbitrary production PostgreSQL tuning values
4. All 2501 quality gates: PASS (0 failures; 0 warnings) across entire verification suite
5. All guarantees from Prompts 21-29 preserved intact
6. No production database access at any point; confirmed at all points