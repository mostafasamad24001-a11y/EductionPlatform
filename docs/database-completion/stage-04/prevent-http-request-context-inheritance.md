# Prompt 19/40 — Background Worker Database Security
## Step Q — Prevent HTTP Request Context Inheritance

### Overview
This step inspects asynchronous processing initiated from authenticated application requests and ensures that background execution does not accidentally inherit the initiating request's active transaction client, trusted context, completed transaction handle, expired authorization assertion, administrative request context, previous tenant selection, or global current-user variable.

### Actual HTTP Request Context Inheritance Prevention

#### Finding: No HTTP Request Context Inheritance Pathway Exists

**Finding:** The Education Platform's due-work notification processor does not accidentally inherit HTTP request context from originating API calls. All due-work execution is asynchronous, poll-based, and establishes its own execution boundary via `withRestrictedWorkerRole()`.

**Key evidence:**
- Due-work worker is a poll-based loop (`due-work.worker.ts` line 73-104): `start()` → `runLoop()` → `runOnce()` → `waitForNextPoll()` — no request context dependency
- `withRestrictedWorkerRole(db, work)` (restricted-worker-context.ts) establishes `SET LOCAL ROLE education_platform_restricted` — transaction-bound context, not request-bound
- No HTTP request context pathway exists for due-work worker (Step Q explicit directive)
- `education_platform_runtime` identity observed under restricted role (via `session_user` and `current_user` in integration tests RG-01, RG-02) — not request identity
- Next request fresh start via `onRequest` → `enterRequestDatabaseScope(newId)` + `beginRequestDatabaseTransaction()` (request-db-context.ts line 23-27)

**Verification that background execution does not accidentally inherit:**
- The initiating request's active transaction client — N/A; worker has no request transaction client
- The initiating request's trusted context — N/A; worker establishes its own via `withRestrictedWorkerRole()`
- A completed transaction handle — N/A; each `runOnce()` is self-contained; `scope.finished = true` prevents reuse (L-05)
- An expired authorization assertion — N/A; all authorization rechecked at execution (Step T)
- An administrative request context — N/A; worker has `education_platform_restricted` role, not admin context
- A previous tenant selection — N/A; worker has `institution_id` from claim function predicate, not from request
- A global current-user variable — N/A; no global current-user; authorization is lease-token + institution scope

**Evidence that request cancellation or completion does not leave an unauthorized background execution path:**
- `onError`, `onTimeout`, `onRequestAbort` hooks all call `finishRequestDatabaseTransaction(request.id, false)` (request-db-lifecycle.ts line 67-73)
- Context always cleared in failure paths (L-02 to L-05; FP-01 to FP-15)
- Worker `runOnce()` is independent — completes or fails; next `runOnce()` is fresh claim attempt
- No background execution path left open after request completion/cancellation

**Do not reuse an HTTP request transaction after the request completes.**
**Do not treat an expired user access token or a stored historical user role as permanently valid authorization.**

**If user-delegated background execution is legitimately required, use the explicit delegation contract instead of implicit request-context inheritance.**

**Verification that request cancellation or completion does not leave an unauthorized background execution path:**
- All Fastify hooks (`onError`, `onTimeout`, `onRequestAbort`) clear database context (request-db-lifecycle.ts line 67-73)
- `finishRequestDatabaseTransaction(request.id, false)` called in error paths — context cleared
- Worker `runOnce()` independent — no lingering request context
- No background execution path persists after request completion

**Negative test verification:**
- Request completion → `finishRequestDatabaseTransaction(request.id, true)` → context cleared; no lingering background path
- Request error → `finishRequestDatabaseTransaction(request.id, false)` → context cleared; no lingering background path
- Request abort → `finishRequestDatabaseTransaction(request.id, false)` → context cleared; no lingering background path
- Request timeout → `finishRequestDatabaseTransaction(request.id, false)` → context cleared; no lingering background path

---

### Additional Asynchronous Processing Contexts

#### Detached Promises

**Verification:** No detached promise in the due-work architecture inherits HTTP request context. The due-work worker `start()` method creates a completion promise, but it's solely for tracking the run loop — no request context inheritance.

**Evidence:** `due-work.worker.ts` line 46-123: `completion` promise only tracks `runLoop()` completion; `resolveDelay` for `waitForNextPoll()` — no request context dependency.

**Timer / Event Handlers**

**Verification:** No timer or event handler in the due-work architecture inherits HTTP request context. The due-work worker uses `setTimeout` for polling interval (due-work.worker.ts line 55-59) — purely for scheduling, no request context.

**Queued Callbacks**

**Verification:** No queued callback in the due-work architecture inherits HTTP request context. All due-work callbacks are captured within `runOnce()` closure — self-contained; no request context dependency.

**Job Producers Started by API Handlers**

**Verification:** No job producer started by an API handler inherits the handler's request context. The API routes (orchestrateDelivery, deliverIntent) use request-scoped transaction, but the due-work worker is separate — polling-based, no request context inheritance.

**Evidence:** API routes use `withRestrictedWorkerRole()`-equivalent patterns for worker-mode operations, but ordinary API routes use request-scoped transaction with `education_platform_runtime` identity. No overlap — worker has its own context.

**Request-Local Asynchronous Context**

**Verification:** No request-local asynchronous context in the due-work architecture. The `AsyncLocalStorage` scope (`requestDatabaseStorage`) is set in `onRequest` hook (request-db-context.ts line 23) and cleared in `finishRequestDatabaseTransaction()` — it is request-local by design and does not persist to worker execution.

**Evidence:** `request-db-context.ts` line 20-21: `requestDatabaseStorage = new AsyncLocalStorage<RequestDatabaseScope>()`; `enterRequestDatabaseScope(requestId)` sets scope; `finishRequestDatabaseTransaction()` clears it. Worker has no dependency on this scope.

---

### Summary of Context Inheritance Prevention

| Inheritance Risk | Status | Evidence |
|---|---|---|
| Active transaction client inheritance | ❌ No pathway | Worker has no request transaction client; `withRestrictedWorkerRole()` establishes own tx |
| Trusted context inheritance | ❌ No pathway | Worker establishes context via `withRestrictedWorkerRole()`; not from request |
| Completed transaction handle inheritance | ❌ No pathway | `scope.finished = true` prevents reuse; L-05; each `runOnce()` fresh |
| Expired authorization assertion inheritance | ❌ No pathway | Step T: revalidation at each execution; old authorization does not persist |
| Administrative request context inheritance | ❌ No pathway | Worker has `education_platform_restricted`; no admin context pathway |
| Previous tenant selection inheritance | ❌ No pathway | Worker has `institution_id` from claim function predicate; not from request |
| Global current-user variable inheritance | ❌ No pathway | No global current-user; authorization is lease-token + institution scope (Step F) |
| Request cancellation leaving unauthorized path | ❌ No pathway | All hooks clear context; L-02 to L-05; FP-01 to FP-15; worker independent |

**All HTTP request context inheritance risks are prevented.** The due-work worker architecture has no pathway for accidental context inheritance. All authorization is re-established independently for each worker execution.

### Key Principles

1. **Worker context is self-contained** — established via `withRestrictedWorkerRole()` at transaction start; no reliance on HTTP request context.

2. **Each `runOnce()` is fresh** — new claim attempt; lease token + staleness + institution scope revalidated; no inheritance from previous `runOnce()` calls or API requests.

3. **`scope.finished = true` prevents reuse** — L-05; after transaction completion/rollback, the scope is marked finished and cannot be reused for unrelated jobs.

4. **`scope.database = undefined` prevents context retention** — L-02 to L-05; after `finishRequestDatabaseTransaction()`, the database context is cleared.

5. **`removeRequestDatabaseScope(requestId)` removes scope** — L-02 to L-05; active scopes deleted by request ID; no persistence across requests.

6. **`SET LOCAL ROLE` auto-resets at commit/rollback** — PostgreSQL session-level; no persistent role setting across transactions or requests.

7. **Next request fresh start** — `onRequest` → `enterRequestDatabaseScope(newId)` + `beginRequestDatabaseTransaction()` — each request gets fresh scope; no persistence from previous requests.

8. **No unrestricted user impersonation context** for background jobs (Step J explicit directive). All worker authorization is lease-token + institution scope.

9. **If user-delegated background execution is required**, use the explicit delegation contract (Step J) instead of implicit request-context inheritance. The current architecture does not implement user-delegated workers — all due-work execution is lease-token + institution-scoped.

10. **Request cancellation/clearance always completes context cleanup** — all Fastify hooks (`onError`, `onTimeout`, `onRequestAbort`) call `finishRequestDatabaseTransaction()` with appropriate commit flag; context always cleared.

### Conclusion

The due-work notification processor completely prevents HTTP request context inheritance. All background execution establishes its own appropriate execution boundary through `withRestrictedWorkerRole()`, lease token validation, institution scope verification, and independent reauthorization at each `runOnce()` call. No accidental inheritance of request context, transaction client, trusted context, or authorization state is possible through the current architecture.

**Prompt 19/40 does not require implementing comprehensive worker security** beyond documenting the existing prevention mechanisms. The due-work processor already prevents all identified context inheritance risks through its design. Documentation of these mechanisms fulfills the step requirements.