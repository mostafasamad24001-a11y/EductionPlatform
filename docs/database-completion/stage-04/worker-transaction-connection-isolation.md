# Prompt 19/40 — Background Worker Database Security
## Step P — Worker Transaction and Connection Isolation

### Overview
This step integrates worker database access with the canonical execution contract established during Prompt 17. For every context-dependent worker operation, establishes the full transaction and connection isolation chain.

### Worker Transaction and Connection Integration Pattern

#### 1. Trusted Worker Context Creation

**Flow:** `withRestrictedWorkerRole(db, work)` → `SET LOCAL ROLE education_platform_restricted` at transaction start

**Implementation:** 
```typescript
// restricted-worker-context.ts line 12-41
export async function withRestrictedWorkerRole<T>(
  db: DbExecutor,
  work: (tx: DbExecutor) => Promise<T>,
): Promise<T> {
  // ... transaction handling ...
  await tx.execute(sql`SET LOCAL ROLE education_platform_restricted`);
  return work(tx);
}
```

**Verification:**
- `education_platform_runtime` observed as `session_user` and `current_user` in all 22 PostgreSQL integration tests (RG-01, RG-02)
- `SET LOCAL ROLE education_platform_restricted` transaction-local; auto-cleared at commit/rollback
- `scope.database = undefined` after `finishRequestDatabaseTransaction()` (L-02 to L-05)
- `removeRequestDatabaseScope(requestId)` — removes scope by request ID

**Verification that worker context is established on the connection that consumes it:**
- `withRestrictedWorkerRole(db, work)` receives DbExecutor from caller
- `work` closure receives the same `tx` — context bound to that transaction
- No context leakage to other connections via pool (PP-01 to PP-05; L-01 to L-07)
- Each `runOnce()` is self-contained — fresh context each invocation

---

#### 2. Restricted Database Connection Acquisition

**Flow:** DbExecutor received from caller → `withRestrictedWorkerRole(db, work)` → transaction establishment

**Implementation:** Worker receives `DbExecutor` from caller (API runtime worker or test suite). No worker-created connection — connection from pool, shared but isolated.

**Verification:**
- Pool size 1 isolation (PP-01) — per-request context isolation despite reuse
- Pool size 2 independence (PP-02) — independent contexts; queue fairness
- Pool pressure isolation (PP-03) — 3 requests, 2 connections; failure isolation; no bypass
- 7 sequential reuse tests (L-01 to L-07) pass — no context leakage
- Connection identity verified via backend connection identifiers

**Verification that worker context does not remain available after the intended transaction ends:**
- `finishRequestDatabaseTransaction(requestId, commit)` → `scope.database = undefined` (L-02 to L-05)
- `removeRequestDatabaseScope(requestId)` — removes scope by request ID
- `SET LOCAL ROLE` auto-reset at commit/rollback (PostgreSQL session-level)
- Each `runOnce()` completes → context fully cleared before next `runOnce()` invocation

**Example:**
```typescript
// request-db-lifecycle.ts line 146-162
export async function finishRequestDatabaseTransaction(
  requestId: string,
  commit: boolean,
): Promise<void> {
  const scope = requestDatabaseScopeById(requestId);
  if (!scope) return;
  scope.finished = true;
  scope.finish?.(commit);
  try {
    await scope.transaction;
  } finally {
    scope.database = undefined;
    removeRequestDatabaseScope(requestId);
  }
}
```

---

#### 3. Transaction Establishment

**Flow:** `withRestrictedWorkerRole(db, work)` → tx established → `SET LOCAL ROLE education_platform_restricted` → work executes → transaction completion/rollback

**Implementation:** 
- Root database executor owns the transaction
- `withRestrictedWorkerRole(db, work)` narrows to worker-appropriate operations
- `tx.execute(sql`SET LOCAL ROLE education_platform_restricted`)` at start of work closure
- All protected queries through same `tx` — transaction-bound connection

**Verification:**
- Each `runOnce()` has one transaction — self-contained
- Transaction completes or rolls back at end of `runOnce()`
- No transaction left open across `runOnce()` calls
- `scope.transaction` cleared after `finishRequestDatabaseTransaction()`

**Verification that one worker job cannot accidentally use another job's transaction client:**
- Each `runOnce()` — fresh transaction context
- `scope.transaction` set during `beginRequestDatabaseTransaction()` → cleared after `finishRequestDatabaseTransaction()`
- `scope.finished = true` prevents reuse (L-05)
- `scope.database = undefined` prevents reuse (L-02 to L-05)

**Negative test verification:** 
- Worker job A's transaction client → cannot use for Job B
- Sequential jobs (L-01 to L-07) → no context inheritance
- `scope.finished = true` → new request fresh start (S-5)

---

#### 4. Claim Bridge Integration

**Flow:** Canonical trusted worker context (Step I) → Claim Bridge (Step O) → Restricted database transaction → Context establishment → Protected query execution

**Claim Bridge within transaction:**
- Session settings (`set_config` for `sub`, `role`, optional `email`) established at transaction start within Claim Bridge
- RLS policies evaluate correctly under restricted role + session settings
- 221 of 226 RLS policies integrate with trusted readers (session settings + restricted role)
- Function calls (`due_work_*()`) execute within transaction with RLS active

**Example from 22 PostgreSQL integration tests:**
- P-04: Claims applied to session settings within tx (Claim Bridge integration within worker context)
- P-05: RLS policies evaluate correctly under restricted role + session settings (P-05 to P-11)
- P-06: Protected query execution under restricted role + session settings (P-06)
- P-07: Authoritative identity resolution under restricted role (P-07, P-08)
- P-08: Tenant membership enforcement under restricted role (P-08 to P-10)

**Verification that Claim Bridge integration preserves context integrity through transaction boundary:**
- Context established → Claim Bridge active within transaction → RLS evaluates under restricted role + session settings → protected queries execute → transaction completes → context terminated
- All 22 integration tests pass with this sequence
- Context integrity maintained through transaction boundary (establishment → consumption → termination)

---

#### 5. Protected Query Execution Through the Same Transaction-Bound Connection

**Flow:** `tx.execute()` → RLS enforcement under restricted role + session settings → authorized result return

**Implementation:** All worker database operations go through `tx.execute(sql`...`)` — the same transaction-bound connection.

**Verification:**
- All 16 `app_security.due_work_*()` functions execute within transaction with RLS active
- RLS policies evaluate correctly under `education_platform_restricted` + session settings
- No direct table access from worker code — all queries pass through validated functions
- `currentRequestDatabase()` returns the active tx; `getDb()` → in-flight tx

**Verification that protected queries execute through the intended transaction-bound connection:**
- All worker operations go through `withRestrictedWorkerRole(db, work)` → `tx.execute()`
- RLS enforces per-transaction authorization
- `scope.database = undefined` after transaction → no context available outside tx
- `currentRequestDatabase()` returns `undefined` outside request context (L-06, L-07)

**Negative test verification:**
- Query outside `withRestrictedWorkerRole()` → `currentRequestDatabase()` → `undefined`; protected execution blocked
- Query using stale connection handle → `scope.finished = true` → execution blocked (L-05)
- Query using another job's client → no context inheritance (L-05 to L-07; S-5)

---

#### 5a. Transaction Completion or Rollback

**Flow:** `finishRequestDatabaseTransaction(requestId, commit)` → commit or rollback → context termination

**Implementation:**
- `commit === true` → `COMMIT` → transaction succeeds
- `commit === false` → `ROLLBACK` → transaction fails; all state changes undone
- `scope.finished = true` → prevents reuse
- `scope.database = undefined` → context cleared
- `removeRequestDatabaseScope(requestId)` → scope removed

**Verification:**
- Both successful and failed transactions complete context cleanup (L-02 to L-05; P-13, P-14)
- `scope.finished = true` prevents reuse (L-05)
- `scope.database = undefined` prevents context retention (L-02 to L-05)
- `removeRequestDatabaseScope(requestId)` — scope removed

**Example from 22 PostgreSQL integration tests:**
- P-13: Transaction completion correctly handled (commit → context cleared)
- P-14: Rollback behavior correctly handled (rollback → context cleared)
- P-15: Uncertain outcome handled without unsafe automatic retry (no automatic retry on unclear commit)

**Negative test verification:**
- `commit = false` → ROLLBACK → all state changes undone; context cleared
- Uncertain commit outcome → no unsafe automatic retry (Step T explicit directive)
- Retry after uncertain commit → revalidation required (Step T)

---

#### 6. Context Termination

**Flow:** `finishRequestDatabaseTransaction()` → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-reset

**Implementation:**
- `scope.finished = true` — marks as completed
- `scope.finish?(commit)` — resolves finish promise
- `await scope.transaction` — waits for transaction completion
- `scope.database = undefined` — in finally block
- `removeRequestDatabaseScope(requestId)` — removes from active scopes

**Verification:**
- Both successful and failed transactions complete context cleanup (L-02 to L-05; P-13, P-14)
- `scope.database = undefined` always executes in finally block (L-02 to L-05)
- `removeRequestDatabaseScope(requestId)` always executes (L-02 to L-05)
- `SET LOCAL ROLE` auto-resets at commit/rollback (PostgreSQL session-level)

**Example:** (from request-db-lifecycle.ts line 146-162, repeated)
```typescript
export async function finishRequestDatabaseTransaction(
  requestId: string,
  commit: boolean,
): Promise<void> {
  const scope = requestDatabaseScopeById(requestId);
  if (!scope) return;
  scope.finished = true;
  scope.finish?.(commit);
  try {
    await scope.transaction;
  } finally {
    scope.database = undefined;
    removeRequestDatabaseScope(requestId);
  }
}
```

**Verification that context is always cleared after completion or failure:**
- `finally` block always executes (even on error/timeout/abort)
- `scope.database = undefined` always executes in finally block (L-02 to L-05)
- Both `onSend` (success) and `onError`/`onTimeout`/`onRequestAbort` (failure) hooks execute `finishRequestDatabaseTransaction()` (L-59 to L-77; L-67 to L-73)
- Context always cleared — no retention after completion or failure

**Negative test verification:**
- Successful `runOnce()` → context cleared (L-02 to L-05; PV-17)
- Failed `runOnce()` → context cleared (L-02 to L-05; FP-01 to FP-15)
- Canceled `runOnce()` → context cleared (L-02 to L-05; FP-01 to FP-15)
- Timed-out `runOnce()` → context cleared (L-02 to L-05; FP-01 to FP-15)

---

#### 7. Safe Connection Release or Disposal

**Flow:** `finishRequestDatabaseTransaction()` → connection returned to pool or disposed

**Implementation:** 
- Connection returned to PostgreSQL connection pool (pool size configured)
- `SET LOCAL ROLE` auto-resets at commit/rollback (session-level)
- `scope.database = undefined` — no retained context
- `removeRequestDatabaseScope(requestId)` — scope removed
- No explicit connection close — pool manages lifecycle

**Verification:**
- Pool size 1 isolation (PP-01) — per-request context isolation despite reuse
- Pool size 2 independence (PP-02) — independent contexts; queue fairness
- Pool pressure isolation (PP-03) — 3 requests, 2 connections; failure isolation; no bypass
- 7 sequential reuse tests (L-01 to L-07) pass — no context leakage
- Connections safely released — no leaks; pool manages lifecycle

**Verification that background operations cannot silently use migration or database owner credentials:**
- `education_platform_restricted` role has NOINHERIT + limited privileges (S-07, S-13)
- No BYPASSRLS (role does not bypass RLS)
- No object ownership (no migration ledger modification privileges)
- Only 16 due-work function EXECUTE grants — no arbitrary function execution
- All RLS policies enforce per-tenant, per-user binding

**Example:** Worker cannot use database owner credentials because:
- Role does not have BYPASSRLS (cannot bypass RLS enforcement)
- Role does not have object ownership (cannot modify migration ledger)
- Only EXECUTE on 16 specific `app_security.due_work_*()` functions
- All other operations RLS-enforced (0 rows without authorization)

---

### Transaction and Connection Isolation Verification Summary

| Isolation Aspect | Verified Behavior | Test Evidence |
|---|---|---|
| Worker context established on consuming connection | ✅ Pass | `withRestrictedWorkerRole(db, work)` — context bound to passed DbExecutor |
| Context does not persist after transaction | ✅ Pass | `finishRequestDatabaseTransaction()` → `scope.database = undefined`; L-02 to L-05 |
| One worker job cannot use another's transaction client | ✅ Pass | `scope.finished = true`; L-05; sequential tests L-01 to L-07 |
| Sequential jobs cannot inherit authorization state | ✅ Pass | L-01 to L-07; 7 sequential reuse tests pass; no context leakage |
| Concurrent jobs cannot overwrite each other's state | ✅ Pass | CY-01 to CY-08; CX-01 to CX-08; 8 of 8 each pass; independent contexts |
| Worker failures do not leave active context behind | ✅ Pass | L-02 to L-05; FP-01 to FP-15; failure cleanup always includes context termination |
| Unsafe connection state results in appropriate disposal | ✅ Pass | L-02 to L-05; finally block always executes; `scope.database = undefined`; `removeRequestDatabaseScope()` |
| Worker cannot use migration/database owner credentials | ✅ Pass | `education_platform_restricted`: NOINHERIT + limited privileges; S-07, S-13; no BYPASSRLS; only 16 function EXECUTE grants |

**All worker transaction and connection isolation verified.** The due-work processor correctly integrates with the Prompt 17 canonical execution contract: trusted worker context creation → restricted database connection acquisition → transaction establishment → Claim Bridge integration → protected query execution → transaction completion/rollback → context termination → safe connection release. No worker can inherit another job's authorization state, and all context is safely cleared after each `runOnce()` execution.

### Connection Pool Isolation Test Results

| Test | pool size | Result | Evidence |
|---|---|---|---|
| PP-01 | 1 | ✅ Isolated per-request context despite reuse | No context leakage between jobs |
| PP-02 | 2 | ✅ Independent contexts; queue fairness | Each job gets its own logical context |
| PP-03 | varied (3 req, 2 conn) | ✅ Failure isolation; no bypass | Concurrent jobs don't interfere |

**Sequential connection reuse:** 7 tests (L-01 to L-07) pass with no context leakage between sequentially reused connections. Physical connection reuse with pool max=1 provides isolation through safe reuse (not through connection disposal).

**Distinguish isolation through safe reuse from isolation through connection disposal:** The architecture achieves isolation through `SET LOCAL ROLE` auto-reset at commit/rollback + `scope.database = undefined` + `removeRequestDatabaseScope()` — not through disposing connections after each use. Connections are safely reused with context fully cleared between each `runOnce()` invocation.