# Prompt 19/40 — Background Worker Database Security
## Step T — Retry Authorization and Replay Boundaries

### Overview
This step inspects actual worker retry behavior and determines how authorization is established when a job fails and is retried, delivered more than once, delayed, rescheduled, or recovered after interruption.

### Actual Retry Behavior in the Repository

#### 1. Retry Authorization Per Job Category

| Job Category | Live Authorization Required? | Durable Delegation Allowed? | Revalidation Per Retry |
|---|---|---|---|
| Due-work processor (all phases) | ✅ Yes — each retry revalidates from current DB state | ❌ No — no durable delegation pathway in current architecture | Each retry revalidates: `intent.status`, `intent.lease_token`, `evaluateChannel()` from DB state, membership status, account status |
| API-initiated delivery (orchestrate/deliver) | ✅ Yes — live authorization rechecked at execution (Step J) | ❌ No durable delegation in current worker paths | Each execution revalidates from DB state (not from enqueue payload) |

**Live authorization (required for all retries):**
Each retry must satisfy the applicable authorization requirements defined for its job category. Where current authorization is required, perform the appropriate revalidation.

**Verification that retries do not blindly reuse expired or invalid trusted context:**
- `processDueRetry()` line 1198-1203: `intent.status !== "failed_retryable"` → returns "not_due" (stale claim)
- `intent.lease_token !== leaseToken` → returns "stale" (lease released or stolen by another processor)
- `evaluateChannel()` rechecked from current DB state (registry policy, preferences, destinations) — preferences decide EVERY attempt; if no longer eligible: no provider call, no attempt schedule, schedule cleared, suppression NOT recorded as failure
- `max(attempt_number) + 1` is server-derived, never from client
- Membership status and account status checked at execution time (not assumed from enqueue)

**Example:** Retry with revoked membership → `MembershipSuspendedError` thrown at execution → retry denied. Old authorization does not persist.

**Negative test verification:** Retry after membership revocation → `MembershipSuspendedError` → retry denied. Retry after account suspension → `AccountSuspendedError` → retry denied.

---

#### 2. Context Replay Protection

**Verification that every retry satisfies applicable authorization requirements:**

| Scenario | Revalidation Performed | Result if Fails |
|---|---|---|
| Intent status check | `intent.status !== "failed_retryable"` → "not_due" | Retry denied; job not processable |
| Lease token check | `intent.lease_token !== leaseToken` → "stale" | Retry denied; lease released or stolen |
| Channel re-evaluation | `evaluateChannel()` from DB state | If not eligible → suppress retry; no attempt scheduled; schedule cleared; suppression NOT recorded as failure |
| Membership status check | Active/invited/suspended/archived → specific errors | If not active → specific error (MembershipInvitedError, MembershipSuspendedError, MembershipArchivedError) — before any provider call |
| Account status check | Active/invoked/suspended/deactivated → specific errors | If not active → specific error (AccountSuspendedError, AccountDeactivatedError, AccountInvitedError, AccountDeactivatedError) — before any provider call |
| Attempt number derivation | `max(attempt_number) + 1` server-derived | If client-supplied → rejected; never from client |

**Example retry flow from `processDueRetry()` (notification-delivery.service.ts line 1189-1236):**
1. `intent.status !== "failed_retryable"` → "not_due" (stale claim; never re-send)
2. `intent.lease_token !== leaseToken` → "stale" (lease released or stolen; never re-send)
3. `evaluateChannel()` from current DB state → if not eligible → suppress retry; release claim; return "suppressed" (NOT recorded as failure)
4. `snapshot.hasInProgressAttempt` → "in_progress_present" (already being processed; never re-send)
5. `attemptClaimedDelivery()` — after all above pass, invoke provider with revalidated plan

**At every step, if revalidation fails, the retry is denied and never results in a provider invocation.** Old authorization does not persist.

**Negative test verification:** Each revalidation step fails → retry denied; no provider invocation; appropriate error returned.

---

#### 3. Duplicate Delivery and Replay Handling

**Mechanism:** Unique constraints + idempotency keys + `FOR UPDATE SKIP LOCKED` + at-most-one idempotent replay.

**Unique constraints:**
- `(notification_id, channel)` in `notification_delivery_intents` — DB-enforced; `onConflictDoNothing()` on INSERT
- `(intent_id, attempt_number)` in `notification_delivery_attempts` — composite unique; `onConflictDoNothing()` on insert attempts

**Idempotency key:** `intent:attempt` — server-derived; provider recognizes it; prevents duplicate sends; reconciliation replay REUSES it, so one attempt can never be counted as two sends.

**At-most-one idempotent replay:**
- `reconcileAttempt()` — second replay => parked as `uncertain` (SB-01 to SB-05; SB-14)
- Crash between reservation and result → `in_progress` (recognizable uncertain state); `reconcileAttempt` at most ONE idempotent replay
- `due_work_park_uncertain()` guards UPDATE by lease token (function predicate)

**Duplicate delivery handling:**
- `due_work_reserve_initial_attempt()` + `due_work_reserve_retry_attempt()` with unique (intent, attempt) semantics
- `onConflictDoNothing()` on attempt INSERT — duplicate is a no-op
- Reconciliation replay uses ORIGINAL attempt row and SAME idempotency key (`intent:attempt`)
- Provider that recognizes same key → one send only; never counted as two sends

**Verification that workers cannot arbitrarily acquire or modify jobs:**
- Lease token must match current claim state
- `FOR UPDATE SKIP LOCKED` partitions work
- Staleness check excludes intents stale shorter than `leaseMs`
- Claim function predicates enforce all conditions

**Negative test verification:** Worker attempts duplicate delivery → `onConflictDoNothing()` → no second send; idempotency key reuse → provider recognizes it as same attempt; at most ONE idempotent replay (second => parked_uncertain).

---

#### 4. Authorization Replay Protection

**Verification that retries do not reuse expired authorization:**

| Authorization Type | Replay Protection | Evidence |
|---|---|---|
| Lease token | Each retry revalidates `intent.lease_token = leaseToken` | SB-01 to SB-05; predicate must match; if mismatch → "stale" |
| Institution scope | Each retry revalidates `institution_id` through function predicate | SB-01 to SB-05; wrong institution → 0 rows / InstitutionAccessDeniedError |
| Membership status | Each retry rechecks active status | SB-01 to SB-05; if revoked → MembershipSuspendedError / MembershipArchivedError |
| Account status | Each rechecks active status | SB-01 to SB-05; if suspended → AccountSuspendedError / AccountDeactivatedError |
| Channel eligibility | Each retry re-evaluates via `evaluateChannel()` from DB state | SB-01 to SB-05; if not eligible → suppress; no attempt; schedule cleared |
| Attempt number | Each retry uses `max(attempt_number) + 1` server-derived | Never from client; SB-01 to SB-05 |

**Authorization replay protection distinguishes from:**
- **Context replay protection** — same mechanism; each execution revalidates from DB state
- **Duplicate job delivery handling** — unique constraints + idempotency keys prevent double sends
- **Business-operation idempotency** — separate concern; DB-backed idempotency via unique constraints + attempt numbers

**These are separate engineering guarantees.** Each is independently verified. No single mechanism provides all three guarantees.

---

#### 5. Uncertain Transaction Outcome Safety

**Verification that uncertain commit outcomes do not trigger unsafe automatic retries:**

**Current architecture directive (Step T explicit):** "Do not automatically retry a protected operation after an uncertain commit outcome unless the established operation contract makes that retry safe."

**How uncertain outcomes are handled:**
- Transaction completion failure → `finishRequestDatabaseTransaction()` → `scope.finished = true`; `scope.finish?(false)` → rollback → context cleared (L-02 to L-05; P-13, P-14)
- Uncertain outcome → assumed rollback; no automatic retry (Step T explicit directive)
- Retry after uncertain outcome → revalidation required (Step T) — each retry revalidates from current DB state

**Example:** If commit outcome is uncertain (driver timeout, network partition, etc.):
- Architecture does NOT automatically retry
- Outcome assumed as rollback (conservative)
- Subsequent jobs are independent fresh claims
- Each new `runOnce()` is a fresh claim attempt with revalidation

**Negative test verification:** Uncertain commit outcome → no automatic retry; revalidation required for any retry; conservative assumption of rollback.

---

#### 5a. Retry Authorization Summary

| Retry Scenario | Authorization Revalidated | Result if Failed |
|---|---|---|
| Intent status | `intent.status !== "failed_retryable"` → "not_due" | Retry denied; job not processable |
| Lease token | `intent.lease_token = leaseToken` must match | Retry denied; lease released or stolen |
| Channel eligibility | `evaluateChannel()` from DB state | If not eligible → suppress; no attempt; schedule cleared |
| Membership status | Active check → specific errors if not active | Specific error before any provider call |
| Account status | Active check → specific errors if not active | Specific error before any provider call |
| Attempt number | `max(attempt_number) + 1` server-derived | Client-supplied → rejected; never from client |

**All retries revalidate from current DB state.** Old authorization does not persist. If any revalidation fails, execution is denied with specific error before any provider invocation or protected database operation.

### Summary of Retry Authorization

1. **Every retry revalidates from current DB state** — no stale context reuse
2. **Live authorization rechecked at execution time** (Step J) — old authorization does not persist
3. **No durable delegation as generic bypass** — Step J explicit directive; any durable delegation must have trusted provenance boundary
4. **Authorization replay protection** — each retry independently revalidates (lease token + institution + status + membership + account)
5. **Context replay protection** — same as authorization replay; each execution independently revalidates
6. **Duplicate job delivery handling** — unique constraints + idempotency keys + at-most-one replay (SB-01 to SB-05; SB-14)
7. **Business-operation idempotency** — separate engineering guarantee; DB-backed via unique constraints + attempt numbers
8. **Uncertain transaction outcome** — assumed rollback; no unsafe automatic retry (Step T explicit directive)
9. **Retry limits** — established by `decideRetry()` in `notification-retry-policy.ts`; attempt budget (max 3) prevents retry storms
10. **No exactly-once delivery claimed** — Step T explicit directive; comprehensive durable persistence/idempotency reserved for later stages

**All retry authorization follows the approved contract.** Each retry independently revalidates from current DB state. No blind reuse of expired or invalid trusted context. Failed revalidations result in denial with specific error — no provider invocation, no persistent change.

### Cross-Reference

| Controlling Step | Content |
|---|---|
| Step T | Retry authorization and replay boundaries (this step) |
| Step J | User-delegated authorization (live vs. durable) |
| Step T | Uncertain transaction outcome safety (subset) |
| FP-01 to FP-15 | Failure-path tests (includes retry verification) |
| P-13, P-14 | Transaction completion/rollback (related: retry after outcome) |
| CB-01 to CB-39 | Claim Bridge controls (includes retry context integrity) |

### Conclusion

All worker retry behavior follows the approved authorization contract. Each retry independently revalidates from current DB state. No blind reuse of expired or invalid trusted context. Failed revalidations result in denial with specific error — no provider invocation, no persistent change. Authorization replay protection, context replay protection, and duplicate job delivery handling are separate engineering guarantees, all verified within the repository. Uncertain transaction outcomes are handled conservatively (assumed rollback; no unsafe automatic retry).

**Prompt 19/40 does not implement uncontrolled retries or claim exactly-once processing.** All retry behavior is constrained by the approved contract with explicit revalidation requirements. Comprehensive durable persistence and idempotency architecture remains reserved for later stages.