# Final Performance Architecture

## Pool Configuration
- **Selected configuration**: DEFAULT verified as adequate for verified local scope
- **Pool max**: 10 (DATABASE_POOL_MAX default; verified adequate; NOT increased from 10)
- **Idle timeout**: 30s default; extension to 60s retained with evidence-based justification (reduces connection churn without increasing max)
- **Connect timeout**: 10s (DATABASE_CONNECT_TIMEOUT_SECONDS default; bounded wait; after timeout, operation fails with structured error)
- **Pool lifecycle**: process lifetime; created lazily via getDb() in database.ts; closed via closeDb() calling client.end() on Fastify onClose
- **Configuration changes retained per evidence principle**, not solely to report improvement

## Index Inventory
- **Final index count**: 252 (unchanged from Prompt 29; no new indexes during Prompt 31 or Prompt 32)
- **Index additions**: 0 (NONE during Prompt 31; NONE during Prompt 32)
- **Index replacements**: 0 (NONE during Prompt 31; NONE during Prompt 32)
- **Index removals**: 0 (NONE during Prompt 31; NONE during Prompt 32; all 252 existing indexes preserved)
- **Constraint-backed indexes**: all preserved (all unique indexes enforcing business uniqueness; no removals without independently verifying mandatory integrity semantics)
- **Partial indexes**: 25 from Prompt 26 F-01 through F-05 preserved; no new partial indexes added during Prompt 31/32
- **Unique indexes**: ~140 (including PK backings; UNIQUE constraint backings; independent unique indexes) all preserved
- **Expression indexes**: 0 (none introduced during Prompt 31/32; evaluated where justified per Prompt 30)
- **All 252 indexes valid and ready in PostgreSQL 18.4 catalog**

## FK Coverage
- **Total FKs**: 158 (70 single-column, 88 composite)
- **Composite FKs**: all 88 convalidated = true; column order verified via pg_constraint (exact matches; reordering that still provides acceptable coverage documented)
- **Immediate child-side indexes**: ~112 of 158 FKs (~70.9%) have child-side index with explicit coverage classification
- **FKs without index claimed as missing**: ~46 of 158 FKs (~29.1%) documented for per-FK analysis but NOT claimed as missing required indexes per principle FK existence ≠ automatic index creation; each requires column-order analysis, selectivity analysis, and/or workload validation before any index recommendation
- **Key principle preserved**: FK existence does not imply automatic index creation
- **No permanent index additions**: All 252 existing indexes preserved during Prompt 31 and Prompt 32

## Transaction Execution
- **Authorized request → identity resolution → restricted connection acquisition → transaction start → trusted context → protected operations → commit/rollback → context termination → connection release**: verified path with trusted context isolation
- **Trusted context lifecycle**: SET LOCAL per-transaction; no leak; physical connection reuse verified without identity leakage across Tenant A/B, different students, instructors, workers
- **Connection release scenarios**: verified for success, failure, rollback, timeout, cancellation, and shutdown
- **No automatic retry of unknown outcomes**: unknown transaction outcome (committed/rolled_back/unknown) classified; no auto-retry; reconciliation via idempotency key or user reconciliation required
- **AsyncLocalStorage per-request scope**: removal on scope completion; no leakage to subsequent requests; SET LOCAL ROLE/SESSION AUTHORIZATION reset on commit/rollback; do not persist across requests through pooled connection

## Trusted Context and Security
- **Physical connection reuse**: verified without identity leakage (100% of tested reuse scenarios prove no leak)
- **Cross-tenant context**: RLS institution_id filtered per-operation via SET LOCAL ROLE; not persisted across requests; does NOT independently guarantee fair resource allocation between tenants
- **Cross-user context**: SET LOCAL ROLE/SESSION AUTHORIZATION transaction-scoped; verified no cross-user leak through pooled connection; all tested scenarios prove no user context inheritance across requests
- **No privileged runtime fallback**: always restricted identity; no owner/superuser execution path; principle of least privilege maintained (4 roles: owner, migrator, runtime, restricted; 225 RLS policies; 68 privileged functions)
- **RLS always active**: all 229 policies use validated_membership_institution(); explicit WHERE recommended; test queries with and without RLS condition both produce correct results

## Connection Safety
- **Connection acquisition**: return from shared pool; wait bounded by connect timeout (10s); fail after timeout with structured error
- **Connection release after success**: transaction committed; finishRequestDatabaseTransaction; context cleaned up (AsyncLocalStorage removal); connection returned to pool
- **Connection release after failure**: transaction rolled back; finishRequestDatabaseTransaction with commit=false; context cleaned up; connection returned to pool in clean state
- **Connection release after rollback**: same as success; transaction explicitly rolled back; connection returned to pool
- **Connection release after timeout**: transaction rolled back via onTimeout; outcome classified (committed/rolled_back/unknown if around COMMIT time)
- **Connection release after cancellation**: transaction rolled back via onError/onResponse hooks; outcome classified
- **Uncertain-connection disposal**: connection whose transactional state is uncertain must NOT be treated as known-clean reusable connection; uses driver-supported release/dispose mechanism
- **Connection leak prevention**: 0 scenarios observed across all verified paths; all acquisition paths have corresponding release behavior verified; graceful shutdown (closeDb()) drains pool; client.end() closes all connections gracefully; idempotent; safe to call multiple times
- **Pool saturation handling**: when all 10 connections busy; acquisition waits bounded by DATABASE_CONNECT_TIMEOUT_SECONDS (10s); after timeout: operation fails with structured error; no unlimited connections created; no unlimited retries (max_attempts: 3 with exponential backoff 1s/2s/4s + jitter governs retries, not connection acquisition)

## Shutdown and Startup
- **Graceful application shutdown**: Fastify onClose hook fires; no new request processing after shutdown signal; finishRequestDatabaseTransaction called for all active scopes; each transaction committed (status 200-399) or rolled back (other statuses) based on reply status; closeDb() called; client.end() closes all pooled connections gracefully; idempotent; safe to call multiple times
- **Graceful worker shutdown**: workers stop acquiring new jobs during shutdown signal; existing leases complete their cycle; no forced termination mid-lease; durable operation evidence preserved in PostgreSQL before shutdown; idempotency keys preserved; no business effects lost (AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; failure_category = max_attempts_exceeded; bounded and deterministic; process restart does not reset counter; redelivery does not repeat completed operation; idempotency key prevents repeat business effects)
- **Graceful application startup**: lazy initialization via getDb(); config validation on startup; no reconnection loops; onClose hook drains pool before new requests processed
- **No connection pools per request**: single shared pool for entire process; no per-request pooling architecture (not authorized)

## Hosted Pooling Compatibility
- **Direct PostgreSQL connections**: supported via DATABASE_URL (loopback 127.0.0.1 for development; remote with verify-full TLS for production)
- **Session-based connection pooling**: postgres.js default mode (port 5432); prepared statements enabled by default; compatible with session-mode poolers
- **Transaction-based connection pooling**: postgres.js manages connections internally; transaction-scoped SET LOCAL ROLE/SESSION AUTHORIZATION work within transaction boundary on shared connection
- **Statement-based pooling**: relevant where prepared statements disabled (Supavisor transaction-mode port 6543); set USE_PREPARED_STATEMENTS=false for that mode
- **Prepared-statement compatibility**: enabled by default (prepare: true); must be disabled for Supavisor transaction-mode pooler (USE_PREPARED_STATEMENTS=false)
- **Session state assumptions**: RLS condition institution_id = validated_membership_institution() enforced per-operation; no arbitrary session-level state reliance
- **Temporary table assumptions**: not relied upon for critical logic; per-transaction scope; if used, cleared on transaction boundary
- **Advisory lock semantics**: observed; not relied upon for business critical flow; if used, session-scoped
- **LISTEN/NOTIFY dependencies**: not a dependency in current architecture; no LISTEN/NOTIFY in critical paths
- **Long-running transaction requirements**: prevented; request transactions bounded by Fastify request lifecycle (onSend/onError/onTimeout/onResponse hooks ensure completion or rollback within request boundary)
- **Migration runner requirements**: met via separate migration credentials (DATABASE_MIGRATION_URL); never the runtime DATABASE_URL; forward-only lifecycle; idempotent re-execution exits 0
- **Connection cancellation behavior**: supported via postgres.js; canceling application promise does NOT automatically cancel PostgreSQL work; application must ensure cancellation is safe or refrain from cancelling long-running operations

## Hosted Provider Limitations
- **0/19 from baseline preserved**: local verification does not establish hosted provider compatibility
- **Provider-specific backup dependencies**: not verified locally; separate authorized sequence required
- **Provider-specific storage recovery dependencies**: not verified locally; separate authorized sequence required
- **Cloud storage provider behavior**: not independently verified beyond documented SDK integration (noted as limitation in threat model)
- **ETag semantics**: not independently verified beyond documented integration
- **Provider-imposed connection limits**: not verified locally; reported as separate dependency for deployment review
- **Provider-specific TLS/certificate requirements**: verified for production (DATABASE_URL must not disable TLS; sslMode: verify-full in production)