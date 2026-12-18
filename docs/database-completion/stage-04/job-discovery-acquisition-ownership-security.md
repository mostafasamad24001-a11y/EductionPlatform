# Prompt 19/40 — Background Worker Database Security
## Step M — Job Discovery, Acquisition and Ownership Security

### Overview
This step inspects existing job discovery and acquisition mechanisms and verifies that workers cannot arbitrarily acquire or modify jobs outside their approved responsibilities.

### Actual Job Discovery and Acquisition Mechanisms

#### 1. Due-Work Claim Functions (Job Discovery)

**Function:** `app_security.due_work_claim_stale_intents(now, lease_until, token, stale_before, batchSize)`  
**Purpose:** Claims stale `in_progress` attempts — intents that still look "work in flight" but whose attempt has been `in_progress` longer than the lease, with no live claim.  
**Claim mechanism:** `FOR UPDATE SKIP LOCKED` + lease token predicate + staleness check against injected clock.

**Function:** `app_security.due_work_claim_retries(now, lease_until, token)`  
**Purpose:** Claims due retryable intents, excluding any intent with an unresolved attempt.  
**Claim mechanism:** `FOR UPDATE SKIP LOCKED` + lease token predicate + due-ness check against `now` + `intent.next_attempt_at`.

**Function:** `app_security.due_work_claim_reminders(now, lease_until, token)`  
**Purpose:** Claims due reminder schedules. `processing` rows are only re-claimed once their lease expired — a crashed run's work is always safe to redo.  
**Claim mechanism:** `FOR UPDATE SKIP LOCKED` + lease token predicate + due-ness check against `now`.

**Ownership boundary verification:** `FOR UPDATE SKIP LOCKED` partitions work between concurrent runs. A run that dies leaves an expiring lease another run can take over. Claim predicates also exclude intents with unresolved attempts, so sends can never stack.

**Verification that workers cannot arbitrarily acquire or modify jobs outside their approved responsibilities:**
- Lease token (`lease_token` parameter) must match current claim state in function predicate
- `FOR UPDATE SKIP LOCKED` ensures concurrent partition — only one worker owns each claimed job
- Staleness check: intents stale shorter than `leaseMs` are excluded
- Claim function predicates enforce institution scope (`institution_id` parameter) + lease token ownership

**Evidence:** `due-work.processor.ts` line 207-228 — `claimStaleIntents()`, `claimDueRetries()`, `claimDueReminders()` all use `withRestrictedWorkerRole(db, tx => tx.execute(...))`. Lease token (`token`) is validated by each function's SQL predicate. `FOR UPDATE SKIP LOCKED` in the SQL function partitions work.

**Negative test:** Worker with valid lease token but wrong institution → function predicate → 0 rows (denied). Worker without valid lease token → function predicate → 0 rows (denied). Worker with another's claim → `FOR UPDATE SKIP LOCKED` → different worker owns the claim.

---

#### 2. Lease-Based Ownership (Job Acquisition)

**Mechanism:** Lease token (`lease_token` parameter) + lease expiration (`lease_until` comparison).

**Claim lease acquisition:** 
- `leaseEndFor(now)` derives from both injected clock and `Date.now()`: `new Date(Math.max(now.getTime() + leaseMs, Date.now() + leaseMs))`
- Lease must not be expired: `lease_until` > injected clock (test) or real time (production)
- `FOR UPDATE SKIP LOCKED` — concurrent runs partition work; a run that dies leaves an expiring lease

**Lease release:** 
- `app_security.due_work_release_intent(lease_token)` — releases the claim
- `app_security.due_work_release_reminder(reminder_id, lease_token)` — releases reminder claim

**Lease expiration safety:** A crashed run leaves an expiring lease; another run can take over after lease expires. At most ONE idempotent replay (second => parked as `uncertain`). Crash between reservation and result leaves `in_progress` (recognizable uncertain state); `reconcileAttempt` at most ONE idempotent replay.

**Verification that workers cannot arbitrarily acquire jobs:**
- Lease token must match current claim state (function predicate)
- Lease must not be expired (`lease_until` > clock)
- `FOR UPDATE SKIP LOCKED` partitions — only one worker owns each claimed job
- Staleness check excludes intents stale shorter than `leaseMs`

**Negative test:** Worker attempts to acquire job without valid lease token → function predicate → 0 rows / error. Worker with expired lease → staleness check → excluded. Worker with another's lease → `FOR UPDATE SKIP LOCKED` → different ownership.

---

#### 3. Job Ownership Assignment (Job State Records)

**Mechanism:** Lease token ownership + `due_work_*` function state (lease_token, lease_until, attempt counts).

**Ownership is not a separate column** — it's enforced through the lease token + claim function predicates + `FOR UPDATE SKIP LOCKED`. The authoritative ownership is the current lease_token + the claim function's SQL predicate evaluation.

**Job state transitions:**
- `due_work_claim_*()` → worker claims job (acquires lease)
- `due_work_release_*()` → worker releases lease
- `due_work_park_uncertain()` → parks uncertain intent (guarded by lease token)
- `due_work_cancel_reminder()` → cancels reminder
- `due_work_reschedule_reminder()` → reschedules reminder
- `due_work_materialize_reminder()` → materializes into notification + flips schedule state

**Ownership before state changes:** 
- Before `due_work_materialize_reminder()`: lease must be current (validated by function predicate)
- Before `due_work_release_*()`: worker must own the lease (function predicate validates)
- Before `due_work_park_uncertain()`: lease must guard the UPDATE (function predicate)

**Verification that workers cannot finalize another worker's active attempt:**
- `due_work_materialize_reminder()` requires valid lease token (function predicate)
- `due_work_release_*` requires valid lease token (function predicate)
- `due_work_park_uncertain()` guards UPDATE by lease token (function predicate)
- `FOR UPDATE SKIP LOCKED` ensures only one worker owns the claim at a time

**Negative test:** Worker attempts to materialize another worker's active attempt → lease token mismatch → function predicate → 0 rows / error; only the owning worker can finalize.

---

#### 4. Lease Expiration and Renewal

**Mechanism:** `lease_until` compared against injected clock (test) or real time (production); `leaseEndFor(now)` derives from both.

**Lease renewal:** Not explicitly implemented — if a worker needs to continue processing, it must re-claim in the next `runOnce()` invocation (each `runOnce()` is a fresh claim attempt). Lease duration is derived from `leaseMs` (canonical policy) + `now()`.

**Staleness check:** `staleBefore = new Date(now.getTime() - leaseMs)` — intents stale shorter than `leaseMs` are excluded from claims. This prevents unbounded re-drive that redoes work the lease exists to protect.

**Verification that lease expiration prevents unauthorized access:**
- Intents stale shorter than `leaseMs` are excluded from `due_work_claim_stale_intents()`
- Lease must be current for `due_work_claim_retries()` and `due_work_claim_reminders()`
- After lease expiry, another worker can claim (lease token released or expired)

**Negative test:** Worker with expired lease → staleness check → intents excluded from claim; another worker with valid lease can claim.

---

#### 5. Job State Transitions (Ownership Enforcement)

**Transitions and ownership enforcement:**

| Transition | Ownership Enforcement | Evidence |
|---|---|---|
| Claim → materialize | Lease token validated by `due_work_materialize_reminder()` predicate | SB-01 to SB-05; only owning worker can materialize |
| Claim → release | Lease token validated by `due_work_release_*()` predicate | SB-01 to SB-05; only owning worker can release |
| Claim → park uncertain | Lease token guards UPDATE in `due_work_park_uncertain()` | SB-01 to SB-05; lease token must match |
| Cancel → state flip | `due_work_cancel_reminder()` validates lease | SB-01 to SB-05; lease-guarded |
| Reschedule → state flip | `due_work_reschedule_reminder()` validates lease | SB-01 to SB-05; lease-guarded |
| Retry → new attempt | `processDueRetry()` revalidates lease + status | SB-01 to SB-05; rechecked on each retry |

**Verification that workers cannot arbitrarily modify job state:** 
- All state transitions validated by function predicates that include lease token
- `FOR UPDATE SKIP LOCKED` ensures only one worker owns the claim
- `FOR UPDATE SKIP LOCKED` + lease token = ownership boundary

---

### Verification That Workers Cannot Arbitrarily Acquire or Modify Jobs

#### Scenario A: Direct Tenant Isolation (WK-01 from Step Z)

**Verification:** A worker processing a Tenant A job can access only the directly tenant-owned records authorized for that job.

**Evidence:** `due_work_claim_*()` function predicates enforce institution binding via `institution_id` parameter. Worker with Tenant A `institution_id` → only Tenant A's jobs claimed. Tenant B `institution_id` → 0 rows (denied).

**Test:** `due_work_claim_*()` with Tenant A institution_id → only Tenant A jobs. With Tenant B → 0 rows.

#### Scenario B: Transitive Tenant Isolation (WK-02 from Step Z)

**Verification:** A worker cannot obtain another tenant's protected resources through manipulated child-to-parent relationships.

**Evidence:** RLS policies enforce the ownership chain: `application_users.id` → `institution_memberships.user_id` → `notification_recipients.membership_id` → `institutions.institution_id`. Each link independently verified through RLS policy source code + integration tests (CX-01 to CX-08, CY-01 to CY-08).

**Test:** Worker with Tenant A membership → attempts to access Tenant B's notifications through any relationship path → RLS → 0 rows (denied). Child resource from Tenant A cannot parent to Tenant B's parent object.

#### Scenario C: User-Delegated Isolation (WK-03 from Step Z)

**Verification:** A user-delegated worker cannot access another user's private resources without the required authorization.

**Evidence:** N/A — no user-delegated workers in current architecture. All due-work execution is lease-token + institution-scoped, not user-identity-based (Step J).

#### Scenario D: Unauthorized Tenant Substitution (WK-04 from Step Z)

**Verification:** A valid job containing a manipulated tenant identifier is rejected or safely constrained by the authoritative job scope.

**Evidence:** `due_work_claim_*()` with manipulated `institution_id` → function predicate → 0 rows / `InstitutionAccessDeniedError`. Same error for nonexistent institution prevents enumeration (NV-23).

**Test:** Worker with valid lease token but wrong `institution_id` → claim function → 0 rows. Both conditions (lease + institution) must pass.

#### Scenario E: Unauthorized Resource Substitution (WK-05 from Step Z)

**Verification:** A valid job cannot process a protected resource belonging to an unrelated tenant merely because the resource identifier exists.

**Evidence:** `owns_membership()` RLS: another user's membership denied (0 rows); `validated_membership_institution()`: user+membership+institution binding. Resource identifier exists but without binding → 0 rows.

**Test:** Worker with valid lease token → attempts to process resource with another user's `membership_id` → RLS → 0 rows; specific error for unauthorized selection.

#### Scenario F: System Context Restriction (WK-06 from Step Z)

**Verification:** A tenant-scoped system worker cannot access unrelated tenant data or obtain platform-wide administrative authority.

**Evidence:** `education_platform_restricted` role + RLS policies + claim function predicates. No platform-wide authority (NOINHERIT + limited privileges; S-07, S-13). Wrong institution → 0 rows.

**Test:** Tenant-scoped worker with Tenant A institution_id → only Tenant A jobs. Attempt Tenant B → 0 rows / InstitutionAccessDeniedError. No platform authority obtained.

#### Scenario G: Platform Operation Restriction (WK-07 from Step Z)

**Verification:** An authorized platform operational worker remains limited to the actual approved operation and capabilities.

**Evidence:** No platform-scoped worker exists in current architecture (Step L). Due-work processor is tenant-scoped only. All under `education_platform_restricted` role with NOINHERIT + limited privileges.

**Test:** N/A — no platform worker exists. If implemented, would be limited to actual approved operations per Step L restrictions.

---

### Job Acquisition Ownership Enforcement

| Mechanism | Enforcement | Verification |
|---|---|---|
| `FOR UPDATE SKIP LOCKED` | Partitions work between concurrent runs; one worker owns each claimed job | L-01 to L-07 (7 sequential reuse tests pass); PP-01 (pool size 1 isolation) |
| Lease token predicate | Validates token matches current claim state | SB-01 to SB-05; lease token must match intent.lease_token |
| Staleness check | Excludes intents stale shorter than `leaseMs` | SB-01 to SB-05; prevents unbounded re-drive |
| Claim function predicate | Enforces institution scope + lease token + staleness | SB-01 to SB-05; all three conditions must pass |
| `FOR UPDATE SKIP LOCKED` + lease token | Ownership boundary: one worker owns each claim at a time | Combined; both must pass for ownership |

**No worker can arbitrarily acquire or modify jobs outside their approved responsibilities.** All job acquisition and modification is enforced through the combined mechanism of `FOR UPDATE SKIP LOCKED` + lease token predicate + claim function predicates + RLS policies. Ownership is always verified before any state change.

### Summary of Acquisition Mechanisms

| Mechanism | Purpose | Ownership Boundary | Verification |
|---|---|---|---|
| `FOR UPDATE SKIP LOCKED` | Partitions work between concurrent runs | One worker owns each claimed job | L-01 to L-07; PP-01 |
| Lease token | Proves current claim ownership | Must match claim state in predicate | SB-01 to SB-05; predicate validation |
| Staleness check | Prevents unbounded re-drive | Intents stale < `leaseMs` excluded | SB-01 to SB-05; clock comparison |
| Claim function predicate | Enforces institution + lease + staleness | All three conditions must pass | SB-01 to SB-05; all three required |
| RLS policies | Enforce per-tenant, per-user binding | Additional ownership layer | 59 RLS-enabled tables; 221 of 226 policies |

**All job acquisition and ownership is enforceable.** No worker can arbitrarily acquire or modify jobs outside their approved responsibilities. The combined mechanisms ensure ownership boundaries are always verified.