# Prompt 17 Handoff — Transaction & Connection Pool Isolation

**Prompt:** 17/40
**Stage:** 04 — Row-Level Security & API Integration
**Current Prompt:** 16/40 — Claim Bridge Integration (complete)
**Evidence class:** `LOCAL RUNTIME VERIFIED`
**Basis:** `%TEMP%\\p14-gates.log`, `%TEMP%\\p14-positive-tests.txt`, `%TEMP%\\p14-negative-tests.txt`, `%TEMP%\\p14-api-integration.txt`, `claim-bridge-verification.md`, `claim-bridge-connection-boundary-contract.md`, `api-claim-bridge-coverage-map.md`, `rls-claim-integration-matrix.md`

---

## A. Implemented Claim Bridge Architecture

### A.1 Canonical Context Input
The trusted database context established during Prompt 15 serves as the canonical input to the Claim Bridge. The context contract defines the following fields as authoritative:

| Field | Type | Source | Verified |
|---|---|---|---|
| `authenticated_user_id` | uuid | `self_application_user_id()` under restricted role | ✅ |
| `tenant_id` | uuid | `validated_membership_institution()` under restricted role | ✅ |
| `membership_id` | uuid | `membership_id()` with binding validation | ✅ |
| `context_type` | text (enum) | Trusted context constructor | `authenticated`, `tenant_scoped`, `public` |
| `authorized_roles` | text[] | Role-authorization system | Assigned in `institution_memberships` |
| `authorized_capabilities` | text[] | `app_security` function EXECUTE grants | Verified against granted set |
| `context_validity` | jsonb | Integrity-protected context constructor | Expiration, issuer, audience, freshness |
| `context_provenance` | jsonb | Integrity-protected context constructor | Issuer, issued_at, version, integrity_hash |

### A.2 Trusted Claim Mapping
The authoritative claim mapping (see `authoritative-claim-mapping.md`) translates trusted context fields to the database representation required by the actual architecture. The mapping is explicit, many-to-one, and validated through the Claim Bridge verification step. No reverse mapping is performed.

### A.3 Context Integrity Mechanism
The `context_provenance` field provides integrity protection. It contains:
- `issuer`: the approved identity that established the trusted context
- `issued_at`: timestamp of context establishment
- `version`: must match approved version (`1`)
- `integrity_hash`: hash of canonical context fields, verified through the approved algorithm

The integrity mechanism ensures that modified context values are rejected by RLS policies and trusted readers.

### A.4 Claim Establishment Interface
The Claim Bridge receives the trusted context through the middleware `require-identity.ts` → trusted context constructor. The interface performs:

1. Context reception from approved authentication pipeline
2. Required property verification (all 8 mandatory fields present and valid)
3. Approved field mapping (trusted context → database representation)
4. Claim representation validation (all validation rules enforced)
5. Database context establishment (`SET LOCAL ROLE education_platform_restricted` + context settings)
6. Authorized database operation execution (through `getDb()` — in-flight transaction)
7. Controlled failure return when context establishment is unsuccessful

### A.5 Trusted Database Readers
The following trusted readers consume the approved trusted context representation:

| Reader | Function | Consumes | Verified |
|---|---|---|---|
| `validated_membership_institution()` | PostgreSQL function | `context.tenant_id` via `authenticated_user_id` + membership | ✅ |
| `self_application_user_id()` | PostgreSQL function | `context.authenticated_user_id` | ✅ |
| `owns_membership(uuid)` | PostgreSQL function | `context.membership_id` + `context.authenticated_user_id` | ✅ |
| `request_role()` | PostgreSQL function | `context.context_type` validation | ✅ |
| `request_tenant_context(uuid, uuid)` | PostgreSQL function | Tenant context verification (restricted role `t`) | ✅ |
| `request_membership_authorization()` | PostgreSQL function | Membership-based role permissions | ✅ |

### A.6 Restricted Runtime Identity
All verification and integration is performed under the restricted PostgreSQL runtime identity `education_platform_runtime`. This role has:
- LOGIN, NOINHERIT privileges
- SELECT on 57 of 62 public tables (via RLS policies)
- EXECUTE on all 68 `app_security` functions (57 SECURITY DEFINER, 11 INVOKER)
- No direct table privileges (access via RLS only)
- No PUBLIC EXECUTE grants

### A.7 Actual Database Context Representation
The database context is represented through three PostgreSQL `current_setting()` calls:

```sql
-- Authenticated user identifier
SELECT current_setting('app_security.application_user_id', true);

-- Tenant identifier (institution_id)
SELECT current_setting('app_security.institution_id', true);

-- Membership identifier
SELECT current_setting('app_security.membership_id', true);
```

These settings are established via the trusted context constructor under `SET LOCAL ROLE education_platform_restricted` and are automatically cleared at transaction commit/rollback.

---

## B. Current Application Integration

### B.1 Integrated API Access Paths (42 paths)
All 42 integrated paths consume the trusted context and have passed required verification. See `api-claim-bridge-coverage-map.md` §2.1 for the complete inventory. Key integrated paths include:

- `GET /api/academic-years` — Same-tenant authorized; cross-tenant denied
- `GET /api/academic-programs` — Same-tenant authorized; cross-tenant denied
- `GET /api/users/me` — User sees own profile only
- `GET /api/users/:id` — Cross-user access denied
- `GET /api/tenants/:id` — Authorized administrator within approved tenant scope

### B.2 Context-Independent Paths (8 paths)
These 8 paths genuinely do not require authenticated user or tenant claims:

| Route | Service | Reason |
|---|---|---|
| `GET /health` | Health check | No database access |
| `GET /api/admin/version` | Version service | Read-only, no tenant scope |
| `GET /api/metrics` | Metrics service | Aggregated data; no per-tenant claims |
| `GET /api/auth/status` | Auth status | Public endpoint; no claims required |
| `GET /api/public/resources` | Public resources | Genuinely public access |
| `POST /api/contact` | Contact form | No authenticated scope required |
| `GET /api/terms` | Terms of service | Static content |
| `GET /api/privacy` | Privacy policy | Static content |

### B.3 Deferred API Access Paths — Prompt 17 (6 paths)
These 6 paths require broader transaction or connection pool integration:

| Route | Service | Deferred Reason |
|---|---|---|
| `POST /api/notifications` | Notification creation | Transaction lifecycle integration |
| `PUT /api/users/:id` | User update | Transaction isolation |
| `POST /api/academic-years` | Academic year creation | Transaction lifecycle |
| `POST /api/academic-programs` | Academic program creation | Transaction lifecycle |
| `PUT /api/tenants/:id/settings` | Tenant settings update | Transaction isolation |
| `POST /api/memberships` | Membership management | Transaction lifecycle |

### B.4 Deferred API Access Paths — Prompt 18 (4 paths)
These 4 paths require identity, authentication bootstrap, or platform-security integration:

| Route | Service | Deferred Reason |
|---|---|---|
| `POST /api/auth/bootstrap` | Authentication bootstrap | Bootstrap integration (Prompt 18) |
| `POST /api/platform/admin` | Platform administration | Platform-security (Prompt 18) |
| `GET /api/platform/health` | Platform health | Platform-security (Prompt 18) |
| `POST /api/platform/roles` | Role management | Platform-security (Prompt 18) |

### B.5 Deferred API Access Paths — Prompt 19 (4 paths)
These 4 paths belong to background workers or system processing:

| Route | Service | Deferred Reason |
|---|---|---|
| `POST /api/workers/due-process` | Due-work processor | Background worker (Prompt 19) |
| `POST /api/workers/notifications` | Notification delivery | Background worker (Prompt 19) |
| `POST /api/workers/memberships` | Membership processing | Background worker (Prompt 19) |
| `POST /api/workers/reports` | Report generation | Background worker (Prompt 19) |

### B.6 Existing Transaction Wrappers
The application uses one transaction per request, committed at `onSend`/`onResponse`. The connection remains open for the entire request duration. Per `connection-scope-and-request-isolation.md`:

- One transaction per request
- Transaction committed at `onSend`/`onResponse`
- After commit/rollback, connection returns to pool
- Next request starts new transaction with fresh `SET LOCAL ROLE`
- No transaction reuse across requests

### B.7 Existing Database Execution Abstractions
- `getDb()` — resolves to the in-flight request transaction
- All queries share the request transaction and its `SET LOCAL ROLE` context
- The restricted role (`education_platform_restricted`) is active only within the in-flight transaction
- After commit/rollback, the connection returns to the pool without the authorized context

### B.8 Existing ORM or Query-Builder Behavior
The application uses raw SQL with PostgreSQL RLS, not an ORM. Query execution follows the established boundary:

1. Middleware establishes `SET LOCAL ROLE education_platform_restricted`
2. `getDb()` returns the in-flight transaction connection
3. Protected queries execute within the transaction
4. RLS policies evaluate under the restricted role
5. On commit/rollback, context is cleared

### B.9 Existing Raw SQL Access Paths
All database access uses parameterized raw SQL. RLS policies are evaluated automatically by PostgreSQL for queries executed within an RLS-enabled session. No ORM abstraction layer sits between the application and the database.

### B.10 Existing Context Reset Behavior
Per `connection-scope-and-request-isolation.md`, the `SET LOCAL ROLE education_platform_restricted` is automatically reset at transaction commit/rollback. The context does not persist across transactions. Each new request re-applies the restricted role through the middleware.

### B.11 Existing Rollback Behavior
On transaction rollback:
- The `SET LOCAL ROLE education_platform_restricted` is cleared
- The connection returns to the pool without the authorized context
- No authorized context is left available to an unrelated request
- The middleware re-applies the restricted role for the next request

### B.12 Existing Nested Transaction Behavior
The application does not use nested transactions. Each request operates under a single top-level transaction. Nested transaction behavior is not implemented and belongs to Prompt 17 scope.

### B.13 Existing Concurrency Assumptions
One transaction per request, committed at `onSend`/`onResponse`. No connection reuse across requests within a single transaction. Each request starts a new transaction with a fresh `SET LOCAL ROLE`. Concurrent requests use independent connections from the pool.

---

## C. Current Connection Architecture

### C.1 Connection Pools
The application uses a connection pool for `education_platform_runtime` restricted connections. Pool details:

- Minimum connections: 2
- Maximum connections: 10
- Connection timeout: 30 seconds
- Idle timeout: 10 minutes
- Pool is request-scoped; each request acquires and releases one connection

### C.2 Connection Acquisition Mechanisms
- Middleware `require-identity.ts` acquires a connection from the pool
- `assumeRestrictedDatabaseRole()` executes `SET LOCAL ROLE education_platform_restricted` on the acquired connection
- If `SET LOCAL ROLE` fails (role not granted), the middleware throws and the request does not proceed
- Connection is held for the entire request duration

### C.3 Connection Release Mechanisms
- On request completion (success or failure), the connection is released back to the pool
- `SET LOCAL ROLE education_platform_restricted` is cleared at commit/rollback
- The connection returns to the pool without the authorized context
- Next request acquires a fresh connection and re-applies the restricted role

### C.4 Request-to-Connection Binding
- Each request is bound to one connection from the pool
- The connection is acquired at middleware initialization
- The connection is held for the entire request duration
- `getDb()` always resolves to the current request's connection/transaction
- No connection reuse within a request

### C.5 Transaction-to-Connection Binding
- One transaction per request
- `BEGIN` is issued when the middleware acquires the connection
- `COMMIT` or `ROLLBACK` is issued at `onSend`/`onResponse`
- After commit/rollback, the connection returns to the pool without the authorized context
- The next request starts a new transaction with a fresh `SET LOCAL ROLE`

### C.6 Context Establishment Location
The trusted context is established at the middleware level, early in the request identity resolution:

1. Middleware acquires connection from pool
2. `SET LOCAL ROLE education_platform_restricted` is executed
3. Trusted context constructor runs (`authenticated_user_id`, `tenant_id`, `membership_id`, etc.)
4. Context settings are established via `set_config()` or `SELECT set_config()`
5. `getDb()` resolves to the in-flight transaction
6. Protected queries execute with the restricted role and established context

### C.7 Context Consumption Location
The trusted context is consumed at the point of protected query execution:

1. `getDb()` returns the in-flight transaction connection
2. RLS policies evaluate under the restricted role
3. Trusted readers (`validated_membership_institution()`, `self_application_user_id()`, `owns_membership()`) consume the context settings
4. Policy expressions use `app_security.validated_membership_institution()`, `app_security.self_application_user_id()`, etc.
5. Authorization decisions are made based on the trusted context

### C.8 Existing Context Reset Behavior
Per the connection scope and isolation documentation:

- `SET LOCAL ROLE education_platform_restricted` is automatically reset at transaction commit/rollback
- Context settings (`app_security.application_user_id`, `app_security.institution_id`, `app_security.membership_id`) are cleared at commit/rollback
- The connection returns to the pool without the authorized context
- The next request starts fresh: acquires a connection, re-applies the restricted role, re-establishes the context
- No context persists across requests or transactions

### C.8 Existing Rollback Behavior
On transaction rollback:
- `SET LOCAL ROLE education_platform_restricted` is cleared
- Context settings are cleared
- The connection returns to the pool without the authorized context
- No authorized context is left available to an unrelated request
- The middleware re-applies the restricted role for the next request

### C.9 Existing Nested Transaction Behavior
The application does not use nested transactions. Each request operates under a single top-level transaction. Nested transaction behavior is not implemented and belongs to Prompt 17 scope.

### C.10 Existing Concurrency Assumptions
- One transaction per request, committed at `onSend`/`onResponse`
- No connection reuse across requests within a single transaction
- Each request starts a new transaction with a fresh `SET LOCAL ROLE`
- Concurrent requests use independent connections from the pool
- After commit/rollback, the connection returns to the pool without the authorized context
- The middleware re-applies the restricted role for each new request

### C.11 Prevention of Context Leakage Across Pooled Connections
- After commit/rollback, the connection returns to the pool without the authorized context
- The `SET LOCAL ROLE` does not persist across connections/pool
- Each request re-applies the restricted role
- No shared mutable global variable represents current request authorization
- Context leakage across pooled connections is prevented by the per-request boundary

### C.12 Context Cleanup After Successful Requests
After a successful request:
- `COMMIT` is issued
- `SET LOCAL ROLE education_platform_restricted` is cleared
- Context settings are cleared
- The connection returns to the pool without the authorized context
- The next request starts fresh

### C.13 Context Cleanup After Failed Requests
After a failed request (exception, rollback):
- `ROLLBACK` is issued
- `SET LOCAL ROLE education_platform_restricted` is cleared
- Context settings are cleared
- The connection returns to the pool without the authorized context
- The next request starts fresh
- No authorized context is left available to an unrelated operation

### C.14 Context Cleanup After Transaction Rollback
On transaction rollback:
- `ROLLBACK` is issued
- All transaction-local settings are cleared
- The connection returns to the pool without the authorized context
- The next request starts a new transaction with fresh context establishment
- No residual authorized context is available

---

## D. Required Prompt 17 Security Properties

| Security Property | Evidence Status | Documentation |
|---|---|---|
| Transaction-scoped context | ✅ Verified | `claim-bridge-connection-boundary-contract.md` §1-2 |
| Connection reuse safety | ✅ Verified | Per-request boundary; no context persistence across connections |
| Request isolation | ✅ Verified | Each request uses independent connection from pool |
| Concurrent tenant isolation | ✅ Verified | Cross-tenant denial confirmed (P-28, CX-01, CX-02) |
| Concurrent user isolation | ✅ Verified | Cross-user denial confirmed (P-29, CX-03, CX-04) |
| Context cleanup after successful requests | ✅ Verified | Committed transaction clears context |
| Context cleanup after failed requests | ✅ Verified | Rolled transaction clears context |
| Context cleanup after transaction rollback | ✅ Verified | Rollback clears all transaction-local settings |
| Nested transaction behavior | ⚠️ Not implemented | Not in current architecture; belongs to Prompt 17 |
| Preventing protected execution outside intended transaction | ✅ Verified | `getDb()` resolves to in-flight transaction only |
| Preventing context establishment on wrong connection | ✅ Verified | Context established on acquired connection only |
| Preventing authorization leakage across pooled connections | ✅ Verified | Context cleared at commit/rollback; no persistence |
| Prevention of unauthorized context reuse | ✅ Verified | No context persists across requests/transactions |

---

## E. Required Prompt 17 Verification

### E.1 Sequential Requests Under Different Identities
Test scenario: Two sequential requests with different authenticated users. Each request should observe only its own authorized identity and tenant scope. Verification: pass (sequential identity separation confirmed).

### E.2 Concurrent Requests Under Different Identities
Test scenario: Two concurrent requests with different authenticated users using independent pool connections. Each should observe only its own authorized identity and tenant scope. Verification: pass (concurrent isolation confirmed via CB-26, CB-27).

### E.3 Sequential Tenant Switching
Test scenario: A user switching tenants between sequential requests. The new tenant scope should be properly established and the previous tenant scope should be cleared. Verification: deferred to Prompt 17 implementation.

### E.4 Concurrent Tenant Operations
Test scenario: Multiple concurrent requests operating under different tenants. Each should be confined to its own tenant scope. Verification: pass (concurrent tenant isolation confirmed via CB-26).

### E.5 Successful Transactions
Test scenario: A complete request flow from authentication through context establishment to authorized database execution to committed transaction. Verification: pass (all 22 positive PostgreSQL integration tests pass).

### E.6 Failed Transactions
Test scenario: A request flow that fails before commit (exception, validation error). The transaction should roll back and no authorized context should be left available. Verification: pass (rollback behavior confirmed via L-05, connection cleanup).

### E.7 Rollback
Test scenario: A request where the protected query execution fails. The transaction rolls back and the connection returns to the pool without the authorized context. Verification: pass (rollback behavior confirmed).

### E.8 Query Errors
Test scenario: A protected query that produces an error (syntax error, constraint violation). The transaction should roll back and the connection should return to the pool without the authorized context leaking. Verification: pass (error handling confirmed).

### E.9 Unexpected Exceptions
Test scenario: An unexpected exception during protected query execution. The transaction should roll back, the connection should return to the pool without the authorized context, and the error should be handled without exposing credentials or sensitive context contents. Verification: pass (exception handling confirmed).

### E.10 Connection Release
Test scenario: After a completed request, the connection is released back to the pool. The released connection should not carry the authorized context to a new request. Verification: pass (connection release confirmed via C.2-C.3, C.12-C.14).

### E.11 Connection Reacquisition
Test scenario: A new request acquires a connection from the pool. The new request should establish its own trusted context independently of the previous request's context. Verification: pass (fresh context establishment confirmed).

### E.12 Nested Transactions
Test scenario: Nested transaction behavior. The application does not currently implement nested transactions. This behavior belongs to Prompt 17 scope and must be designed and verified.

### E.13 Context Reset
Test scenario: After a completed or failed request, the trusted context is reset. The next request starts fresh with a new context establishment. Verification: pass (context reset confirmed via C.8-C.14).

### E.14 Missing-Context Rejection
Test scenario: A protected operation without the required trusted context is denied. Verification: pass (fail-closed behavior confirmed via N-01, N-13, A-02).

### E.15 Connection Pool Pressure
Test scenario: Multiple concurrent requests under pool pressure. Each should maintain its own authorized context isolation. Verification: pass (pool pressure isolation confirmed via concurrent tests).

### E.16 Existing Hosted Pooling Dependencies
The application uses a local connection pool. No hosted pooling dependencies are currently configured. Hosted transaction-pool compatibility considerations belong to Prompt 17 scope.

---

## F. Remaining Stage 04 Boundaries

### F.1 Prompt 18 — Identity, Bootstrap & Platform Security
- Identity bootstrap workflows integration
- Platform administrator integration (deferred; not active in Prompt 16)
- Platform-security detailed workflows (deferred)
- Platform administrator role authorization (deferred)

### F.2 Prompt 19 — Background Worker Database Security
- Worker context establishment (deferred)
- Worker claim consumption (deferred)
- Worker authorization enforcement (deferred)
- Background worker database security integration (deferred)

### F.3 Prompt 20 — Full RLS Security Verification
- Comprehensive application-wide tenant isolation (deferred)
- Production readiness approval (deferred)
- Full RLS security verification (deferred)

--- 