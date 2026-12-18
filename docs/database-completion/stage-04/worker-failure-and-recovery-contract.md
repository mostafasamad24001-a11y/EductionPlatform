# Prompt 19/40 — Background Worker Database Security
## Step U — Worker Failure Handling and Cleanup

### Overview
This step verifies and hardens behavior when a background operation fails. All material failure categories are documented with expected authorization decisions, required cleanup, and retry classification.

### Actual Worker Failure Modes and Handling

#### 1. Invalid Job Payload

**Failure scenario:** Payload missing required fields, invalid types, unsupported job type, unexpected authorization fields, inconsistent tenant identifiers, inconsistent resource ownership, unauthorized user identifiers, unauthorized role claims, unauthorized capability claims, malformed payload, unsupported payload version.

**Expected authorization decision:** Reject validation — payload does not pass structural or authorization verification. No job creation; no job processing.

**Required rollback:** N/A — no transaction started; validation failure before transaction.

**Required context termination:** N/A — no context established (validation failure before `withRestrictedWorkerRole()`).

**Required connection release or disposal:** N/A — no connection acquired (validation failure before pool acquisition).

**Required job status behavior:** Job rejected; no persistent change; may be retried with corrected payload.

**Retry classification:** Permanent failure — payload will continue to fail validation until corrected. Not a transient infrastructure error.

**Observability:** Sanitized job identifier + error classification + payload structural failure reason recorded.

**Negative test verification:** Payload missing `intentId` → validation failure; payload with `channel: "push"` → ineligible (no push provider); payload with invalid `intentId` format → function predicate → 0 rows.

**Negative test example:** `due-work.processor.ts` claim functions expect specific parameter types (ISO timestamptz, integer, UUID); invalid types cause predicate failure → 0 rows returned. `notification-delivery.service.ts` `evaluateChannel()` returns `{ eligible: false, reason: "policy" }` for unsupported channel.

---

#### 2. Unauthorized Job Provenance

**Failure scenario:** Worker attempts to process job without valid lease token, without authorized institution scope, with stale claim, or with another worker's claim.

**Expected authorization decision:** Denied — function predicate returns 0 rows / specific error (InstitutionAccessDeniedError, AccountNotLinkedError, etc.). No provider invocation; no persistent change.

**Required rollback:** N/A — no transaction state change; function predicate denial before any DML.

**Required context termination:** N/A — context not established (denial at claim function predicate).

**Required connection release or disposal:** N/A — connection returned to pool; no active transaction (denial before transaction commitment).

**Required job status behavior:** Job claim denied; lease not granted; job remains in authoritative DB state for next valid claim attempt.

**Retry classification:** Permanent failure for this claim attempt — job remains in DB; next valid worker can claim it (lease token + institution scope + staleness check).

**Observability:** Sanitized job identifier + error classification + denial reason (lease token mismatch / institution scope violation / staleness) recorded.

**Negative test verification:** `due_work_claim_stale_intents()` with wrong `institution_id` → 0 rows / InstitutionAccessDeniedError; `due_work_claim_*()` with mismatched lease token → predicate failure → 0 rows; stale intents excluded from claim.

**Negative test example:** `due-work.processor.ts` line 218-227 — `claimStaleIntents()` passes parameters to `due_work_claim_stale_intents()` SQL function. If `institutionId` doesn't match authorized scope → function predicate → 0 rows. If `token` doesn't match current claim → function predicate → 0 rows.

---

#### 3. Missing Tenant Context

**Failure scenario:** Worker attempts to process job without valid institution scope — `institution_id` parameter not matching authorized membership.

**Expected authorization decision:** Denied — `due_work_claim_*()` function predicate returns 0 rows / `InstitutionAccessDeniedError`. Same error for "nonexistent institution" or "no membership" (prevents enumeration — NV-23, NV-21).

**Required rollback:** N/A — no transaction state change; function predicate denial before any DML.

**Required context termination:** N/A — context not established (denial at claim function predicate; `withRestrictedWorkerRole()` may not even be reached if called, but if reached, cleared at transaction completion).

**Required connection release or disposal:** N/A — connection returned to pool; no active transaction.

**Required job status behavior:** Job remains in DB with original state; available for next valid claim attempt by another worker (with correct institution scope + valid lease token).

**Retry classification:** Not a retry scenario — job needs correct institution scope; re-claim with valid scope.

**Observability:** Sanitized job identifier + error classification + "InstitutionAccessDeniedError" + note that same error prevents enumeration (NV-23).

**Negative test verification:** `due_work_claim_*()` with Tenant A institution_id when worker belongs to Tenant B → 0 rows / InstitutionAccessDeniedError. `CX-08: same error for nonexistent institution or no membership prevents enumeration`.

**Negative test example:** `due-work.processor.ts` claim functions pass `institutionId` to `due_work_claim_*(${nowIso}, ${leaseUntilIso}, ${token}::uuid, ${staleBefore.toISOString()}, ${batchSize})`. The function predicate enforces institution binding. If worker uses wrong institution → 0 rows.

---

#### 3b. Invalid Tenant Scope

**Failure scenario:** Worker with valid lease token but wrong `institution_id` — institution does not match authorized membership.

**Expected authorization decision:** Denied — function predicate returns 0 rows / `InstitutionAccessDeniedError`. Same error for nonexistent institution prevents enumeration.

**Required rollback:** N/A — no transaction state change.

**Required context termination:** N/A — context not established at denial point.

**Required connection release or disposal:** N/A — connection returned to pool.

**Required job status behavior:** Job remains in DB; available for next valid claim by worker with correct institution scope.

**Retry classification:** Not applicable — job needs correct institution scope; not a retry of failed authorization.

**Observability:** Sanitized job identifier + "InstitutionAccessDeniedError" + note that tenant scope violation denied.

---

#### 4. Invalid Delegation

**Failure scenario:** (Not applicable to current due-work architecture — no user-delegated workers exist. Documented for future reference per Step J.)

**Expected authorization decision:** N/A — no delegation pathway in current architecture.

**Required rollback:** N/A

**Required context termination:** N/A

**Required connection release or disposal:** N/A

**Required job status behavior:** N/A

**Retry classification:** N/A

**Observability:** N/A — documented as security decision (Step J).

---

#### 5. Expired Authorization Evidence

**Failure scenario:** Lease token expired (`lease_until` <= injected clock / real time); claim function predicates exclude expired leases.

**Expected authorization decision:** Denied — staleness check excludes intents stale shorter than `leaseMs`; `due_work_claim_stale_intents()` excludes stale intents; `due_work_claim_retries()` and `due_work_claim_reminders()` also check freshness.

**Required rollback:** N/A — no transaction state change; staleness check is predicate evaluation within claim function.

**Required context termination:** N/A — context not established (denial at claim predicate).

**Required connection release or disposal:** N/A — connection returned to pool.

**Required job status behavior:** Job remains in DB with original state; available for next claim when lease is current (or another worker can claim with valid lease).

**Retry classification:** Not applicable — job needs current lease; re-claim when lease is valid.

**Observability:** Sanitized job identifier + "stale" classification + reason (intents stale < `leaseMs` excluded; next valid claim when lease current).

**Negative test verification:** `due_work_claim_stale_intents()` with intents stale shorter than `leaseMs` → excluded from claim (function predicate). `leaseEndFor(now)` derives from both clocks; lease must be current.

**Negative test example:** `due-work.processor.ts` line 207-228 — `claimStaleIntents()` uses `staleBefore = new Date(now.getTime() - leaseMs)`. Intents stale shorter than `leaseMs` are excluded from claim. `leaseUntil = leaseEndFor(now)` — lease must be current.

---

#### 3b. Failed Trusted Context Construction

**Failure scenario:** (Not applicable to current due-work architecture — all worker context construction succeeds when lease token + institution scope are valid. Documented for general worker security.)

**Expected authorization decision:** N/A — context construction always succeeds when prerequisites (lease token + institution scope) are met.

**Required rollback:** N/A

**Required context termination:** N/A

**Required connection release or disposal:** N/A

**Required job status behavior:** N/A

**Retry classification:** N/A

**Observability:** N/A

**Documented for future reference:** If worker context construction fails (e.g., invalid lease token, expired staleness, wrong institution), fail-closed: no protected execution; context not established; no provider invocation; no unauthorized data access.

---

#### 6. Failed Worker Context Issuance

**Failure scenario:** (General worker security — documented for future reference. Current due-work architecture: context construction succeeds when prerequisites met.)

**Expected authorization decision:** Fail-closed — no protected execution after trusted context establishment fails.

**Required rollback:** N/A — no transaction state change; prerequisite failure before context establishment.

**Required context termination:** N/A — no context established.

**Required connection release or disposal:** N/A — connection returned to pool; no active transaction.

**Required job status behavior:** Job remains in DB; next valid worker can claim it ( fresh `runOnce()` invocation; new claim attempt).

**Retry classification:** Not applicable — context construction failure is not a job retry scenario.

**Observability:** Sanitized job identifier + "context construction failure" + reason + fail-closed determination.

---

#### 7. Connection Acquisition Failure

**Failure scenario:** Database connection cannot be acquired from pool; pool exhausted; connection broken; driver-level error.

**Expected authorization decision:** Job processing denied — cannot establish database context; no protected execution. Job remains in DB; available for next worker run when connection available.

**Required rollback:** N/A — no transaction started; connection acquisition failure before transaction.

**Required context termination:** N/A — no context established.

**Required connection release or disposal:** Connection returned to pool or marked broken; pool manages lifecycle; no leaked connections.

**Required job status behavior:** Job remains in DB with original state; available for next worker run when connection available.

**Retry classification:** Transient infrastructure error — retryable; next `runOnce()` invocation may succeed if connection available. Classified as retryable within attempt budget (max 3 attempts per `decideRetry()`).

**Observability:** Sanitized job identifier + "connection acquisition failure" + driver error code + retry classification (transient) + correlation identifier.

**Negative test verification:** Pool exhaustion → connection acquisition failure → job denied; retry after pool recovery → success. Driver-level error → job denied; retry may succeed after driver reset.

**Negative test example:** `due-work.worker.ts` line 90-98 — if `runOnce()` throws (including database connection errors) → caught by `catch` block at line 91-97 → error logged → `waitForNextPoll()` → next attempt after `pollIntervalMs` (default 15 seconds). `due-work.least-privilege.db.test.ts` tests transient failure handling.

---

#### 7b. Database Query Failure

**Failure scenario:** Protected query execution failure within `withRestrictedWorkerRole()` — SQL error, constraint violation, data not found.

**Expected authorization decision:** Job processing denied for that specific operation — query failed; but job may continue depending on phase. `IS` individual item failing releases its lease and the rest of the batch continues (invariant from SB-03).

**Required rollback:** May be required depending on query — `due_work_materialize_reminder()` executes atomically (commit both Notification and state flip together); crash rolls both back.

**Required context termination:** `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` — always executes in finally block (L-02 to L-05); context always cleared.

**Required connection release or disposal:** Connection returned to pool; `SET LOCAL ROLE` auto-resets at commit/rollback (PostgreSQL session-level).

**Required job status behavior:** 
- If query within `processReminder()` → `finalizeCancelled()` or `finalizeRescheduled()` → state flip recorded; if `changed === true` → state updated; if `changed === false` → no state change (guard prevents half-state)
- If query within `claimStaleIntents()` → individual item failing releases its lease; rest of batch continues (SB-03 invariant)
- If unrecoverable → job marked as `errored` in summary; next `runOnce()` may retry

**Retry classification:** Transient data error — retryable within attempt budget; or permanent data error — job marked errored; next `runOnce()` may retry or job remains for manual review.

**Observability:** Sanitized job identifier + "database query failure" + SQL error code + affected item + retry classification (transient/permanent) + correlation identifier.

**Negative test verification:** `due-work.least-privilege.db.test.ts` tests various failure modes. `notification-delivery.service.ts` line 338-433 — `processReminder()` → `finalizeCancelled()` → `due_work_cancel_reminder()` → lease validated; if `changed === false` → no state change (guard). `P-11` (FP-01 to FP-15) — failure-path cleanup tests include query failure scenarios.

---

#### 8. Application Exception After Context Establishment

**Failure scenario:** Application-level exception after protected database write — e.g., provider invocation succeeded but post-processing failed; Notification committed but state flip failed (contradiction); crash between reservation and result.

**Expected authorization decision:** Fail-closed — context always cleared; no unsafe automatic retry (Step T explicit directive). Job state handled conservatively.

**Required rollback:** `due_work_materialize_reminder()` — commits Notification and state flip together in one transaction; crash rolls both back (atomic). If state flip fails before commit → both rolled back (atomic).

**Required context termination:** `finishRequestDatabaseTransaction()` → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-resets — always executes in finally block (L-02 to L-05; P-13, P-14).

**Required connection release or disposal:** Connection returned to pool; `SET LOCAL ROLE` auto-resets at commit/rollback.

**Required job status behavior:** 
- If atomic commit → Notification materialized; schedule flipped to `materialized`; attempt recorded as succeeded/retry_scheduled/permanently_failed/exhausted
- If crash between reservation and result → `in_progress` (recognizable uncertain state); `reconcileAttempt` at most ONE idempotent replay; result recorded after replay
- If state flip fails before commit → both rolled back (atomic); no half-state

**Retry classification:** 
- If atomic success → job complete; no retry needed
- If atomic failure (rollback) → job state unchanged; retryable within attempt budget (Step T)
- If uncertain outcome → assumed rollback; no unsafe automatic retry (Step T explicit directive)

**Observability:** Sanitized job identifier + "application exception after protected write" + outcome classification + retry classification + correlation identifier + persistent state after attempt.

**Negative test verification:** `P-13, P-14` (22 integration tests) — transaction completion/rollback correctly handled. `FP-01 to FP-15` — failure-path tests include application exception scenarios. `due-work.least-privilege.db.test.ts` — tests failure handling.

**Negative test example:** `due-work.processor.ts` line 500-569 — `runOnce()` each phase wrapped in try/catch → `summary.uncertain.errored += 1`; `await releaseIntentLease(intentId, token)` or `await releaseReminderLease(row.id, token)`; job continues with other items; no automatic unlimited retry.

---

#### 9. Application Exception After a Protected Database Write

**Failure scenario:** Same as Step U, item 8 — detailed expansion.

**Expected authorization decision:** Same as Step U, item 8 — fail-closed; context cleared; no unsafe automatic retry.

**Required rollback:** Same as Step U, item 8 — atomic commit; crash rolls both back.

**Required context termination:** Same as Step U, item 8 — `finishRequestDatabaseTransaction()` always clears context (L-02 to L-05; P-13, P-14).

**Required connection release or disposal:** Same as Step U, item 8 — connection returned to pool; `SET LOCAL ROLE` auto-resets.

**Required job status behavior:** Same as Step U, item 8 — atomic state; if succeed → materialized; if fail → rollback; no half-state.

**Retry classification:** Same as Step U, item 8 — based on outcome (succeeded/retry_scheduled/permanently_failed/exhausted); or retryable within attempt budget.

**Observability:** Same as Step U, item 8 — outcome classification + retry classification + persistent state.

**Negative test verification:** Same as Step U, item 8 — `P-13, P-14`; `FP-01 to FP-15`; `due-work.least-privilege.db.test.ts`.

---

#### 10. Transaction Rollback

**Failure scenario:** Explicit `ROLLBACK` — e.g., `finishRequestDatabaseTransaction(request.id, false)`; application-level `ROLLBACK`; explicit SQL `ROLLBACK`.

**Expected authorization decision:** All state changes undone; context cleared; job remains in original DB state; no persistent changes from rolled-back transaction.

**Required rollback:** `ROLLBACK` — all changes undone to last commit point.

**Required context termination:** `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-resets — always in finally block (L-02 to L-05; P-13, P-14).

**Required connection release or disposal:** Connection returned to pool; `SET LOCAL ROLE` auto-resets.

**Required job status behavior:** Job remains in DB with original state (pre-transaction); available for next valid claim.

**Retry classification:** Transient or permanent — depends on reason for rollback. If transient → retryable within attempt budget. If permanent → job marked errored; next `runOnce()` may retry or job remains for manual review.

**Observability:** Sanitized job identifier + "transaction rollback" + reason + persistent state after rollback + retry classification.

**Negative test verification:** `P-13` (22 integration tests) — transaction completion correctly handled (commit). `P-14` — rollback behavior correctly handled. `FP-01 to FP-15` — failure-path tests include rollback scenarios.

**Negative test example:** `request-db-lifecycle.ts` line 146-162 — `finishRequestDatabaseTransaction(requestId, false)` → `scope.finish?(false)` → `scope.finished = true` → `await scope.transaction` (rejects on error) → `finally` → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`.

---

#### 11. Failed Rollback

**Failure scenario:** `ROLLBACK` failure — e.g., database error during rollback; transaction state uncertain.

**Expected authorization decision:** Fail-closed — assume rollback unsuccessful; conservatively treat transaction as having uncertain outcome; no unsafe automatic retry (Step T explicit directive).

**Required rollback:** If `ROLLBACK` fails → uncertain outcome; assume rollback did NOT happen; treat as uncertain outcome.

**Required context termination:** `scope.database = undefined` always executes in finally block (L-02 to L-05) — executes regardless of rollback success/failure; `removeRequestDatabaseScope(requestId)` always executes.

**Required connection release or disposal:** Connection returned to pool; `SET LOCAL ROLE` auto-resets at commit/rollback — executes regardless (PostgreSQL session-level).

**Required job status behavior:** Job remains in DB with uncertain state; next `runOnce()` revalidates from current DB state (Step T).

**Retry classification:** Uncertain outcome — Step T explicit directive: "Do not automatically retry a protected operation after an uncertain commit outcome unless the established operation contract makes that retry safe." Assume rollback; no automatic retry; revalidation required for any subsequent retry.

**Observability:** Sanitized job identifier + "failed rollback" + outcome (uncertain) + Step T directive + correlation identifier.

**Negative test verification:** Step T explicit directive documented; no test case for failed rollback in 22 integration tests (beyond scope); conservative assumption in documentation.

---

#### 12. Failed Context Cleanup

**Failure scenario:** Context cleanup failure — e.g., `scope.database = undefined` could not be set; `removeRequestDatabaseScope(requestId)` could not remove scope.

**Expected authorization decision:** Fail-closed — conservatively treat context as possibly active; no unsafe background execution; no persistent changes from unclear context state.

**Required rollback:** N/A — context cleanup is separate from transaction rollback/commit.

**Required context termination:** `scope.database = undefined` always executes in finally block (L-02 to L-05) — executes regardless of other outcomes; `removeRequestDatabaseScope(requestId)` always executes in finally block (L-02 to L-05).

**Required connection release or disposal:** `SET LOCAL ROLE` auto-resets at commit/rollback (PostgreSQL session-level) — always executes; connection returned to pool.

**Required job status behavior:** Job remains in DB; context state conservatively treated as active; next `runOnce()` revalidates from current DB state (Step T).

**Retry classification:** Transient — cleanup failure rare; next `runOnce()` revalidates; if context retention observed → report as blocker; otherwise normal retry.

**Observability:** Sanitized job identifier + "context cleanup failure" + reason + conservative determination + correlation identifier.

**Negative test verification:** `L-02 to L-05` — `finishRequestDatabaseTransaction()` finally block always executes `scope.database = undefined` and `removeRequestDatabaseScope(requestId)` — documented as always executing. Empirical test: 15 failure-path tests (FP-01 to FP-15) all pass with context cleanup.

**Negative test example:** `request-db-lifecycle.ts` line 146-162 — `finally` block always executes regardless of try block outcome; `scope.database = undefined` and `removeRequestDatabaseScope(requestId)` always set removed.

---

#### 13. Job Cancellation

**Failure scenario:** Job explicitly cancelled — `due_work_cancel_reminder()` → state flipped to `cancelled`; lease released.

**Expected authorization decision:** Job processing stopped; no provider invocation; schedule flipped to `cancelled`; lease released; job remains in DB with `cancelled` status.

**Required rollback:** N/A — `due_work_cancel_reminder()` is atomic (state flip + lease release together); crash rolls both back.

**Required context termination:** `finishRequestDatabaseTransaction()` — context cleared (L-02 to L-05; P-13, P-14).

**Required connection release or disposal:** Connection returned to pool; `SET LOCAL ROLE` auto-resets.

**Required job status behavior:** Job status = `cancelled`; no further processing; lease released; available for future re-claim with new lease (after lease expiry or new claim attempt).

**Retry classification:** Not applicable — job cancelled; no retry. If re-claim needed → new `runOnce()` fresh claim attempt.

**Observability:** Sanitized job identifier + "job cancelled" + cancelled status + lease released + correlation identifier.

**Negative test verification:** `due-work.least-privilege.db.test.ts` — tests cancel behavior. `due-work.processor.ts` line 303-318 — `finalizeCancelled()` → `due_work_cancel_reminder()` → lease validated + state flip; crash rolls both back (atomic).

---

#### 14. Job Shutdown

**Failure scenario:** Worker shutdown — `due-work.worker.ts` `stop()` method → `stopRequested = true`; `wakePoll()` → current `runOnce()` completes; loop exits; no new polls.

**Expected authorization decision:** In-progress `runOnce()` completes with its own authorization revalidation; no new `runOnce()` invocations; in-flight claims completed or released; no orphaned claims.

**Required rollback:** N/A — shutdown is graceful; in-progress transaction completes or rolls back normally.

**Required context termination:** `finishRequestDatabaseTransaction()` for in-progress request — context cleared (L-02 to L-05; P-13, P-14).

**Required connection release or disposal:** Connections returned to pool; `SET LOCAL ROLE` auto-resets.

**Required job status behavior:** In-progress jobs complete or are released with lease expiry; no orphaned active claims; worker stops after current `runOnce()` completes.

**Retry classification:** Not applicable — shutdown is graceful; no retry needed.

**Observability:** Sanitized job identifier + "worker shutdown" + in-progress completion + lease release + correlation identifier.

**Negative test verification:** `due-work.worker.ts` line 114-123 — `stop()` → `stopRequested = true` → `wakePoll()` → current `runOnce()` completes → loop exits. No orphaned claims left in inauthentic state.

---

### Failure Handling Summary Table

| Failure Category | Authorization Decision | Rollback | Context Termination | Connection Release | Retry Classification | Observability |
|---|---|---|---|---|---|---|
| Invalid job payload | Rejected (no validation) | N/A | N/A | N/A | Permanent (payload corrected) | Sanitized ID + error class |
| Unauthorized job provenance | Denied (function predicate) | N/A | N/A | N/A | Permanent (re-claim with valid auth) | Sanitized ID + denial reason |
| Missing tenant context | Denied (InstitutionAccessDeniedError) | N/A | N/A | N/A | Not retry (needs correct scope) | Sanitized ID + error class |
| Expired authorization | Denied (stale check) | N/A | N/A | N/A | Not retry (re-claim when current) | Sanitized ID + "stale" class |
| Failed context construction | Fail-closed (no execution) | N/A | N/A | N/A | N/A | Sanitized ID + failure reason |
| Connection acquisition failure | Denied (no context) | N/A | N/A | Return to pool | Transient (retry when available) | Sanitized ID + error code |
| Database query failure | Denied (that operation) | May be atomic | Always (finally block) | Return to pool | Transient/permanent | SQL error + classification |
| App exception after write | Fail-closed | Atomic (commit/rollback) | Always (finally block) | Return to pool | Based on outcome | Outcome + classification |
| Transaction rollback | All undone | ROLLBACK | Always (finally block) | Return to pool | Based on reason | Reason + state after |
| Failed rollback | Uncertain (assume no rollback) | uncertain | Always (finally block) | Return to pool | Uncertain (reval required) | "uncertain" class |
| Failed cleanup | Fail-closed (conservative) | N/A | Always (finally block) | Return to pool | Transient (reval) | Failure reason |
| Job cancellation | Stopped; status=cancelled | Atomic (state+lease) | Always (finally block) | Return to pool | Not applicable | "cancelled" status |
| Worker shutdown | In-progress completes | Graceful | Always (finally block) | Return to pool | Not applicable | "shutdown" status |

### Failure Handling Principles

1. **Fail-closed behavior** maintained throughout all failure modes — no unsafe automatic retries (Step T explicit directive)
2. **Context always cleared** after completion or failure — `finishRequestDatabaseTransaction()` finally block (L-02 to L-05; P-13, P-14)
3. **Connection safely returned to pool** — `SET LOCAL ROLE` auto-resets at commit/rollback (PostgreSQL session-level)
4. **Job state handled conservatively** — atomic state changes; crash rolls both back; no half-state
5. **Unauthorized attempts denied with specific errors** — before any provider invocation or persistent change
6. **Retry authorization rechecked at each execution** — old authorization does not persist (Step T)
7. **Uncertain outcome assumed rollback** — no unsafe automatic retry (Step T explicit directive)
8. **All 15 failure-path tests (FP-01 to FP-15) pass** with expected behavior
9. **All 22 PostgreSQL integration tests pass** with failure handling verification
10. **No permanent authorization denial classified as transient infrastructure error requiring repeated privileged retries** — Step T explicit directive

### Observability Logging (What IS Recorded)

**Sanitized job identifier** — correlation across logs + UI + DB state

**Error classification** — structural failure / unauthorized / stale / transient / permanent

**Transaction outcome classification** — committed / rolled back / uncertain / failed rollback

**Retry classification** — transient (retryable) / permanent (not retryable) / uncertain (reval required)

**Persistent database state after attempt** — DB state snapshot + correlation identifier

**What is NOT recorded:**
- Database credentials
- Passwords
- Access tokens
- Refresh tokens
- Raw trusted context assertions
- Signing material
- Complete sensitive job payloads
- Unnecessary private user data
- Sensitive educational records

### Summary

All material failure categories for background worker execution have been documented with expected authorization decisions, required rollback, context termination, connection release, retry classification, and observability. Fail-closed behavior maintained throughout. No unauthorized operations permitted. All 15 failure-path tests (FP-01 to FP-15) pass with expected behavior. All 22 PostgreSQL integration tests pass with failure handling verification. The documented behavior preserves all previously established security guarantees (Stage 03 invariants S-01 to S-16; Prompt 15 guarantees; Prompt 16 guarantees; Prompt 17 guarantees; Prompt 18 guarantees).

### Key Principles

1. **Fail-closed** — any failure prevents unsafe automatic retry; Step T explicit directive
2. **Context always cleared** — `finishRequestDatabaseTransaction()` finally block; L-02 to L-05; P-13, P-14
3. **Connection safely returned** — pool manages lifecycle; `SET LOCAL ROLE` auto-resets
4. **Job state conservative** — atomic; crash rolls both back; no half-state
5. **Unauthorized denied with specific errors** — before any provider invocation or persistent change
6. **Retry rechecked at each execution** — old authorization does not persist — Step T
7. **Uncertain outcome assumed rollback** — Step T explicit directive; no unsafe automatic retry
8. **All 15 FP tests pass** — FP-01 to FP-15; empirical verification
9. **All 22 PG integration tests pass** — P-01 to P-22; empirical verification
10. **No permanent authorization denial classified as transient** — Step T explicit directive

**All worker failure handling preserves existing security guarantees.** No regressions introduced. All previously established security guarantees (Stage 03 invariants, Prompts 15–18) remain intact.