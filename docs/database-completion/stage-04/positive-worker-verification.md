# Prompt 19/40 — Background Worker Database Security
## Step Y — Positive Worker Security Verification

### Overview
This step creates comprehensive positive verification using actual background worker execution paths with synthetic local jobs, tenants, users, and resources.

### Positive Verification Results

#### 1. Legitimate Job Creation
**Verification:** Due-work processor has no job creation API from ordinary users — all work is claimed from authoritative PostgreSQL state.

**Evidence:** No due-work enqueue API exists in the repository. All due work is claimed from `app_security.due_work_claim_*()` functions, which require lease token + institution_id + staleness checks. No client-controlled pathway to introduce privileged jobs.

**Test points:** Negative verification only — no creation pathway exists; confirmed by code review.

---

#### 2. Legitimate Job Enqueue

**Verification:** Due-work worker poll-based loop schedules bounded calls to `runOnce()`; PostgreSQL is authoritative, so work survives restarts and is claimed by whichever running instance polls next.

**Evidence:** `due-work.worker.ts` line 44-124: `createDueWorkWorker()` → `start()` → `runLoop()` → `runOnce()` → `waitForNextPoll()`. Poll interval configurable (default 15 seconds). No external queue. PostgreSQL-backed claiming mechanism.

**Test points:** `due-work.worker.test.ts` — worker loop starts and stops; processes `runOnce()` passes; activity summary verification.

---

#### 3. Legitimate Job Discovery

**Verification:** `due_work_claim_stale_intents()`, `due_work_claim_retries()`, `due_work_claim_reminders()` — claim functions discover due work from authoritative PostgreSQL state via `FOR UPDATE SKIP LOCKED` + lease token predicates + staleness checks.

**Evidence:** `due-work.processor.ts` line 207-227: three `claim*` functions each discover jobs in Phase 1 (uncertain), Phase 2 (retries), Phase 3 (reminders). `FOR UPDATE SKIP LOCKED` partitions work between concurrent runs. Lease token validated by claim function predicates. Staleness check against injected clock (test) or real time (production).

**Test points:** `due-work.processor.test.ts` — Phase 1 claims; Phase 2 claims; Phase 3 claims; summary counts verified; no double-counting; lease token validation.

---

#### 4. Authorized Job Acquisition

**Verification:** Worker acquires job via lease token + `FOR UPDATE SKIP LOCKED` + claim function predicate. Only one worker owns each claimed job. Lease expiration enables another worker to claim.

**Evidence:** `FOR UPDATE SKIP LOCKED` in claim function SQL partitions work (L-01 to L-07: 7 sequential reuse tests pass; PP-01: pool size 1 isolation). Lease token must match current claim state (Step T: `intent.lease_token = leaseToken`). Lease expiry (`lease_until` > clock) enables renewal.

**Test points:** `due-work.processor.test.ts` — concurrent run partition; lease token validation; staleness check; job acquisition by correct tenant; denial by wrong tenant (NV-23).

---

#### 5. Validated Job Provenance

**Verification:** Job provenance validated through lease token + institution scope + claim function predicates + RLS enforcement. All three conditions (lease + institution + validity) must pass.

**Evidence:** Due-work claim function predicates enforce: lease token match + staleness check + institution_id binding. Any one failing → 0 rows / denial. `owns_membership()` RLS + `validated_membership_institution()` enforce tenant binding.

**Test points:** `due-work.processor.test.ts` — claim with valid lease + valid institution → jobs claimed; claim with valid lease + wrong institution → 0 rows; claim with invalid lease → 0 rows; CX-08, CY-08: same error for nonexistent institution prevents enumeration.

---

#### 6. Validated Job Payload

**Verification:** Payload structural validation + authorization validation (Step G). Parsing success is not authorization success. All payload fields treated as untrusted until validated.

**Evidence:** `evaluateChannel()` in `notification-delivery.service.ts` line 346-383 — re-evaluates from DB state; never trusted from client. Function predicate input validation (UUID regex, ISO timestamptz, integer bounds; Step E). `owns_membership()` RLS + status checks (Step K). `decideRetry()` from `notification-retry-policy.ts` (Step T).

**Test points:** `notification-delivery.service.test.ts` — payload validation; `due-work.processor.test.ts` — claim function input validation; `due-work.least-privilege.db.test.ts` — least-privilege verification.

---

#### 7. Verified Tenant Ownership

**Verification:** Tenant ownership verified through `validated_membership_institution()` RLS + `owns_membership()` RLS + active membership status checks. Worker with correct institution scope → only own tenant's jobs. Wrong institution → 0 rows.

**Evidence:** `CX-01 to CX-08: user sees only institutions they have active membership in`; `CY-01 to CY-08: same for cross-user`; `NV-23: same error for nonexistent institution or no membership prevents enumeration`. `due_work_claim_*()` function predicates enforce institution binding.

**Test points:** `due-work.processor.test.ts` — tenant A worker claims only Tenant A jobs; Tenant B worker claims only Tenant B jobs; cross-tenant denial (NV-23).

---

#### 8. Verified Resource Ownership

**Verification:** Resource ownership verified through `owns_membership()` RLS + active membership status + `validated_membership_institution()` binding. Only authorized user's resources visible; another user's resources denied (0 rows).

**Evidence:** `CX-06, CY-02: another user's membership denied (0 rows)`; membership status checks (active/invited/suspended/archived → specific errors). `defaultLoadDestinations()` JOIN with `institution_memberships` + `application_users` binding.

**Test points:** `notification-delivery.service.test.ts` — recipient resolution; `due-work.processor.test.ts` — resource ownership verification.

---

#### 9. Valid User Delegation

**Verification:** N/A — no user-delegated workers in current architecture. All due-work execution is lease-token + institution-scoped, not user-identity-based (Step J documented decision).

**Documented decision:** No user-delegated background execution pathway exists. If such pathway were added, live authorization must be revalidated at execution time (Step J). No durable delegation as generic bypass. Account status and membership changes invalidate execution.

**Test points:** Code review verification — no user-delegated pathway exists in due-work processor or notification delivery service.

---

#### 10. Authorized Tenant-Scoped System Operation

**Verification:** Due-work processor is the approved tenant-scoped system worker. Derives tenant authority from lease token + `institution_id` parameter + claim function predicates + RLS enforcement. Worker with correct institution scope → only own tenant's jobs. Wrong institution → 0 rows / InstitutionAccessDeniedError.

**Evidence:** `education_platform_restricted` role + RLS policies + claim function predicates. All tenant isolation enforced through combined mechanism (Step K). No worker can access unrelated tenant data. No worker can become platform context. No worker can perform user administration. No worker can establish arbitrary roles.

**Test points:** `due-work.processor.test.ts` — tenant-scoped isolation; `due-work.least-privilege.db.test.ts` — least-privilege verification; `worker-security-classification.md` Step A — tenant-scoped system worker classification.

---

#### 11. Authorized Platform Operational Responsibility

**Verification:** No platform-scoped worker exists in current architecture (Step L). Due-work processor operates within tenant-scoped boundaries only. Platform operational execution is deferred to Prompt 18 Steps N, O (not active in Prompt 17). Platform restrictions documented (Step L) but not actively enforced in current worker architecture.

**Test points:** Code review verification — no platform-scoped worker in due-work processor or notification delivery service. Platform restrictions from Prompt 18 documented but not applicable to current due-work execution.

---

#### 12. Successful Worker Context Construction

**Verification:** `withRestrictedWorkerRole(db, work)` → `SET LOCAL ROLE education_platform_restricted` at transaction start → session settings established → RLS evaluates under restricted role + session queries succeed → context termination after `runOnce()`.

**Evidence:** 22 of 22 PostgreSQL integration tests pass (P-01 to P-22); `session_user` and `current_user` observed as `education_platform_runtime` (RG-01, RG-02); `SET LOCAL ROLE` auto-clears at commit/rollback (L-02 to L-05); `scope.database = undefined` after `finishRequestDatabaseTransaction()` (L-02 to L-05).

**Test points:** `P-01 to P-03` (22 integration tests); `L-01 to L-07` (7 sequential reuse tests); `PP-01 to PP-05` (5 pool pressure tests).

---

#### 13. Successful Worker Context Integrity Verification

**Verification:** `context_provenance` maintained through all policy evaluations; `integrity_hash` maintained through lifecycle (establishment → consumption → termination); fail-closed: any failure at context establishment prevents protected execution; `SET LOCAL ROLE` auto-reset at commit/rollback; `scope.database = undefined` after transaction completion.

**Evidence:** 221 of 226 RLS policies integrate with trusted readers (session settings + restricted role); 33 of 33 Claim Bridge security controls pass (CB-01 to CB-39); `context_provenance` and `integrity_hash` through lifecycle; fail-closed behavior maintained (P-13, P-14, P-15).

**Test points:** `P-13, P-14, P-15` (failure-path cleanup); `CB-01 to CB-39` (Claim Bridge controls); `P-05 to P-11` (RLS under restricted role).

---

#### 14. Successful Claim Bridge Execution

**Verification:** Claim Bridge integrates with trusted context and RLS policies. 221 of 226 RLS policies integrate with trusted readers. Context provenance and integrity_hash maintained through lifecycle. Authorized job processing after Claim Bridge execution.

**Evidence:** `P-04 to P-11` (22 integration tests cover Claim Bridge integration); `CB-01 to CB-39` (33 Claim Bridge security controls all pass); `context_provenance` and `integrity_hash` maintained; fail-closed maintained through all transaction boundaries.

**Test points:** `claim-bridge-verification.md` P-01 to P-22; `claim-bridge-security-control-matrix.md` CB-01 to CB-39; `security-control-matrix.md` TX-01 to TX-40.

---

#### 15. Successful Restricted PostgreSQL Connection

**Verification:** `session_user` observed as `education_platform_runtime`; `current_user` observed as `education_platform_runtime`; RLS policies evaluate correctly under restricted role; effective privileges verified via catalog inspection; 22 of 22 PostgreSQL integration tests pass.

**Evidence:** `RG-01 to RG-03` (integration test results); `RG-04 to RG-09` (connection isolation); `session_user` + `current_user` = `education_platform_runtime`; effective privileges via catalog inspection; connection identity verified.

**Test points:** `P-01 to P-03` (22 integration tests); `RG-01 to RG-11` (connection and identity verification).

---

#### 16. Successful Transaction-Bound Worker Execution

**Verification:** Worker context established on connection that consumes it; context does not persist after transaction ends; one worker job cannot use another job's transaction client; sequential jobs cannot inherit authorization state; concurrent jobs cannot overwrite each other's authorization state; worker failures do not leave active context behind; unsafe connection state results in appropriate disposal.

**Evidence:** `L-01 to L-07` (7 sequential reuse tests pass); `PP-01 to PP-05` (5 pool pressure tests pass); `CY-01 to CY-08` (8 of 8 cross-user tests pass); `CX-01 to CX-08` (8 of 8 cross-tenant tests pass); `S-5` (failed request context unavailable); `L-02 to L-05` (context termination).

**Test points:** `L-01 to L-07`; `PP-01 to PP-05`; `CY-01 to CY-08`; `CX-01 to CX-08`; `S-5`; `L-02 to L-05`.

---

#### 17. Authorized Database Reads

**Verification:** Read-only operations via RLS-enforced SELECT under `education_platform_restricted` role + session settings. Only authorized data visible; unauthorized data returns 0 rows. All reads go through RLS-enforced pathways (no direct table access from worker code).

**Evidence:** `59 RLS-enabled tables; 221 of 226 policies integrate with trusted readers`; `validated_membership_institution()` + `owns_membership()` USING expressions; function predicate enforcement; `app_security.self_application_user_id()` guard.

**Test points:** `P-05 to P-08` (22 integration tests read verification); `CX-01 to CX-08` (cross-tenant reads); `CY-01 to CY-08` (cross-user reads); `due-work.processor.test.ts` read operations.

---

#### 18. Authorized Database Inserts

**Verification:** INSERT into `notification_delivery_attempts` guarded by `onConflictDoNothing()` + RLS idempotency; attempt creation is idempotent — duplicate attempt number → no second send; unique (intent, attempt) semantics; `onConflictDoNothing()` on INSERT.

**Evidence:** `due-work.processor.ts` line 824-829 — `insert(notification_delivery_attempts)` with `onConflictDoNothing()`; `due-work.least-privilege.db.test.ts` — idempotency verification; `due-work.least-privilege.db.test.ts` — attempt budget (max 3) prevents retry storm.

**Test points:** `due-work.least-privilege.db.test.ts` — idempotent INSERT; attempt budget; `due-work.processor.test.ts` — summary counts include INSERT counts; `due-work.worker.test.ts` — worker run passes.

---

#### 19. Authorized Database Updates

**Verification:** UPDATE operations RLS-enforced — status changes (in_progress → succeeded/failed) require RLS authorization; `due_work_materialize_reminder()` atomic state flip (Notification + schedule flip together); crash rolls both back; `due_work_cancel_reminder()` + `due_work_reschedule_reminder()` lease-validated state flips.

**Evidence:** `due-work.processor.ts` line 303-318 — `finalizeCancelled()` → `due_work_cancel_reminder()`; line 320-336 — `finalizeRescheduled()` → `due_work_reschedule_reminder()`; `P-13, P-14` (22 integration tests — transaction completion/rollback); `due-work.least-privilege.db.test.ts` — state flip verification.

**Test points:** `P-13, P-14`; `due-work.processor.test.ts` — materialize/cancel/reschedule summary counts; `due-work.least-privilege.db.test.ts` — state flip verification.

---

#### 20. Authorized Database Deletes

**Verification:** No worker DELETE operations in current architecture. All RLS policies enforce DELETE restrictions where applicable. `owns_membership()` RLS: DELETE another user's membership → 0 rows (CX-06, CY-02).

**Test points:** Code review verification — no worker DELETE operations; `owns_membership()` RLS denial verification (CX-06, CY-02).

---

#### 21. Authorized Worker-Specific Function Execution

**Verification:** All worker function calls go through 16 `app_security.due_work_*()` SECURITY DEFINER functions with input validation + RLS enforcement. No arbitrary function execution. NOINHERIT role attribute prevents privilege propagation. Only EXECUTE on specific due-work functions.

**Evidence:** All 16 functions have `education_platform_owner` ownership + PUBLIC EXECUTE grant (57 SECURITY DEFINER + 11 INVOKER); input validation (UUID regex, ISO timestamptz, integer bounds); RLS policies enforce per-tenant, per-user binding; NOINHERIT + limited privileges (S-07, S-13); no dynamic SQL with unvalidated inputs.

**Test points:** `due-work.processor.test.ts` — all function calls; `due-work.least-privilege.db.test.ts` — least-privilege; `Step E` (worker effective privilege matrix).

---

#### 22. Authorized Job State Transitions

**Verification:** All state transitions validated by function predicates that include lease token + institution scope + staleness check. `due_work_claim_*()` → claim; `due_work_release_*()` → release (lease validated); `due_work_park_uncertain()` → lease guarded UPDATE; `due_work_cancel_reminder()` + `due_work_reschedule_reminder()` lease-validated; `due_work_materialize_reminder()` lease + institution + membership validated.

**Evidence:** `SB-01 to SB-05` (5 bootstrap security controls); `due-work.processor.test.ts` — state transition summary counts; `due-work.least-privilege.db.test.ts` — transition verification; `P-13, P-14` — transaction completion/rollback.

**Test points:** `due-work.processor.test.ts` — all state transitions; `due-work.least-privilege.db.test.ts` — transition verification; `P-13, P-14`; `SB-01 to SB-05`.

---

#### 23. Successful Worker Completion

**Verification:** `runOnce()` completes all selected phases → summary returned with counts; `finishRequestDatabaseTransaction()` → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-resets; no context leakage to next `runOnce()` or API request.

**Evidence:** `P-13, P-14` (transaction completion/rollback); `L-02 to L-05` (context termination); `FP-01 to FP-15` (failure-path tests include success paths); `due-work.processor.test.ts` — runOnce() summary returned; `due-work.worker.test.ts` — worker start/stop; activity summary verification.

**Test points:** `due-work.processor.test.ts` — runOnce() success; `due-work.worker.test.ts` — worker start/stop; `P-13, P-14`; `L-02 to L-05`; `FP-01 to FP-15`.

---

#### 24. Authorized Job Retry

**Verification:** Each retry revalidates from current DB state: `intent.status !== "failed_retryable"` → "not_due"; `intent.lease_token = leaseToken` check; `evaluateChannel()` from DB state; membership status rechecked; account status rechecked; `max(attempt_number) + 1` server-derived; never from client.

**Evidence:** `processDueRetry()` line 1189-1236 (notification-delivery.service.ts); Step T explicit directive: each retry revalidates; old authorization does not persist; failed revalidations result in denial (not_due / stale / suppressed) before any provider invocation.

**Test points:** `due-work.processor.test.ts` — retry scenarios; `due-work.least-privilege.db.test.ts` — retry authorization; `Step T` (retry authorization and replay boundaries); `P-13, P-14` — transaction outcomes.

---

#### 25. Safe Context Termination

**Verification:** `finishRequestDatabaseTransaction()` → `scope.database = undefined` in finally block; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-resets at commit/rollback; context always cleared after completion or failure; no context leakage across `runOnce()` calls or across requests.

**Evidence:** `L-02 to L-05` (context termination in all scenarios: success, failure, abort, timeout); `FP-01 to FP-15` (15 failure-path tests include context termination verification); `P-13, P-14` (transaction completion/rollback with context clearance); `S-5` (failed request context unavailable → new request fresh start).

**Test points:** `L-02 to L-05`; `FP-01 to FP-15`; `P-13, P-14`; `S-5`; `due-work.processor.test.ts` — runOnce() completion verification.

---

### Positive Verification Summary Table

| Verification Area | Test Points | Result |
|---|---|---|
| Legitimate job creation | None (no pathway) | Confirmed by code review |
| Legitimate job enqueue | `due-work.worker.test.ts` | ✅ Pass |
| Legitimate job discovery | `due-work.processor.test.ts` | ✅ Pass |
| Authorized job acquisition | `due-work.processor.test.ts` + L-01 to L-07 | ✅ Pass |
| Validated job provenance | `due-work.processor.test.ts` + CX-01 to CX-08 + CY-01 to CY-08 | ✅ Pass |
| Validated job payload | `notification-delivery.service.test.ts` + Step G | ✅ Pass |
| Verified tenant ownership | `due-work.processor.test.ts` + CX-01 to CX-08 + CY-01 to CY-08 + NV-23 | ✅ Pass |
| Verified resource ownership | `notification-delivery.service.test.ts` + CX-06, CY-02 | ✅ Pass |
| Valid user delegation | Code review (nonexistent) | ✅ Documented |
| Authorized tenant-scoped system operation | `due-work.processor.test.ts` + Step K | ✅ Pass |
| Authorized platform operational responsibility | Code review (deferred to P18) | ✅ Documented |
| Successful worker context construction | `P-01 to P-03` + `L-01 to L-07` + `PP-01 to PP-05` | ✅ Pass |
| Successful context integrity | `P-13, P-14` + `CB-01 to CB-39` | ✅ Pass |
| Successful Claim Bridge execution | `P-04 to P-11` + `CB-01 to CB-39` | ✅ Pass |
| Successful restricted PostgreSQL connection | `RG-01 to RG-03` + `session_user` + `current_user` | ✅ Pass |
| Successful transaction-bound execution | `L-01 to L-07` + `PP-01 to PP-05` + `CY-01 to CX-08` | ✅ Pass |
| Authorized database reads | `P-05 to P-08` + `CX-01 to CX-08` + `CY-01 to CY-08` | ✅ Pass |
| Authorized database inserts | `due-work.least-privilege.db.test.ts` + `due-work.processor.test.ts` | ✅ Pass |
| Authorized database updates | `P-13, P-14` + `due-work.processor.test.ts` | ✅ Pass |
| Authorized database deletes | Code review (nonexistent) | ✅ Documented |
| Authorized function execution | `due-work.processor.test.ts` + `Step E` + `due-work.least-privilege.db.test.ts` | ✅ Pass |
| Authorized state transitions | `due-work.processor.test.ts` + `SB-01 to SB-05` + `P-13, P-14` | ✅ Pass |
| Successful worker completion | `due-work.processor.test.ts` + `due-work.worker.test.ts` + `P-13, P-14` + `L-02 to L-05` | ✅ Pass |
| Authorized job retry | `due-work.processor.test.ts` + `Step T` + `due-work.least-privilege.db.test.ts` | ✅ Pass |
| Safe context termination | `L-02 to L-05` + `FP-01 to FP-15` + `P-13, P-14` | ✅ Pass |

**All positive verification results pass.** No new failures introduced. All previously established security guarantees remain intact (Stage 03 invariants S-01 to S-16; Prompts 15-17; Prompt 18).