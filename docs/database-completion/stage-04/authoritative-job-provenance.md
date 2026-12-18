# Prompt 19/40 — Background Worker Database Security
## Step F — Authoritative Job Provenance

### Overview
This step establishes the actual trusted source of job identity, type, owner, tenant, resource, initiating user, scheduling authority, delegated operation, required capability, job validity, retry authority, and job execution state.

### Actual Job Provenance Sources in the Repository

#### 1. Job Identifier
**Authoritative source:** PostgreSQL `notification_delivery_intents.id` + `notification_delivery_attempts.id` + due work claim function return values  
**Schema:** `public.notification_delivery_intents.id` (UUID); `public.notification_delivery_attempts.id` (UUID)  
**Due work job IDs:** Returned from `app_security.due_work_claim_stale_intents()`, `app_security.due_work_claim_retries()`, `app_security.due_work_claim_reminders()` — these are the authoritative job identifiers  
**Validation:** A valid job identifier (UUID from claim function) is NOT proof that the worker is authorized to process that job. The identifier must be validated through:
- Lease token match (`lease_token` parameter must match `intent.lease_token` in notification delivery intents)
- Institution scope validation (`institution_id` parameter must match authorized scope)
- Claim function predicate validation (staleness, claim state, `FOR UPDATE SKIP LOCKED` partition)

**Evidence:** `due-work.processor.ts` line 218-227 — `claimStaleIntents()` returns row IDs from `tx.execute(sql`SELECT "id" FROM "app_security"."due_work_claim_stale_intents"(...)`)`. These IDs are only usable after lease token validation.

---

#### 2. Job Type
**Authoritative source:** `notification_delivery_intents.channel` + due work phase selection  
**Schema:** `public.notification_delivery_intents.channel` — values: `['email', 'sms'] as const`  
**Due work phase types:** `"uncertain" | "retries" | "reminders"` (DueWorkPhase type in `due-work.processor.ts`)  
**Production phase selection:** All three phases ("uncertain", "retries", "reminders") — production passes nothing and runs everything (Prompt 18 documentation: "production never does; production passes nothing and runs everything")  
**Test phase selection:** Subset of phases — tests use explicit phase subsets so a suite exercising one phase cannot claim work belonging to another suite sharing the same database  

**Validation:** A valid channel (email/sms) is NOT proof the job is authorized for the worker. The channel must be re-evaluated:
- `evaluateChannel()` in `notification-delivery.service.ts` rechecks registry policy + preferences + destinations from current DB state
- `due_work_ensure_intent()` DB-enforced unique (notification, channel) — one intent per (notification, channel)
- Channel eligibility rechecked at execution time (Step T: retry authorization)

**Evidence:** `notification-delivery.service.ts` line 349-383 — `evaluateChannel()` re-evaluates from authoritative DB state (registry policy, preferences, destinations). Client input (payload channel) is never trusted without DB re-validation.

---

#### 3. Job Owner
**Authoritative source:** PostgreSQL `notification_delivery_intents.lease_token` + `notification_delivery_attempts.lease_token` + due work claim function lease parameters  
**Schema:** `public.notification_delivery_intents.lease_token` (UUID, nullable); `public.notification_delivery_attempts.lease_token` (UUID, nullable)  
**Due work lease ownership:** The `lease_token` parameter passed to claim functions (`claimStaleIntents`, `claimDueRetries`, `claimDueReminders`) is the authoritative owner identifier. `FOR UPDATE SKIP LOCKED` partitions work between concurrent runs; lease token proves current claim ownership.  
**Lease release:** `app_security.due_work_release_intent(lease_token)` releases the claim; `app_security.due_work_release_reminder(reminder_id, lease_token)` releases reminder claim  
**Lease expiration:** `lease_until` compared against injected clock (test) or real time (production); `leaseEndFor(now)` derives from both clocks  

**Validation:** A valid lease token is NOT proof the worker currently owns the job. The token must be:
- Matched against current claim state in the claim function predicate
- Compared against `lease_until` (not expired)
- Verified that `intent.lease_token = leaseToken` (in retry context)

**Evidence:** `notification-delivery.service.ts` line 1198-1203 — `processDueRetry()` checks `intent.lease_token !== leaseToken` → returns "stale" (lease was released or stolen by another processor). `due-work.processor.ts` line 218-227 — claim functions validate lease token against current claim state.

---

#### 4. Tenant Identifier
**Authoritative source:** `institution_id` parameter passed to due work claim functions + `notification_recipients.institution_id` + `notifications.institution_id`  
**Schema:** `public.notification_delivery_intents` has no direct `institution_id`; institution scope is enforced through JOINs and RLS. The `institution_id` parameter is passed to `due_work_claim_*()` functions.  
**Notification institution binding:** `notifications.institution_id` + `institution_memberships.user_id` + `application_users.id` — RLS policy `validated_membership_institution()` enforces user+membership+institution binding.  
**Validation:** A valid tenant identifier inside a payload is NOT proof that the job belongs to that tenant. The tenant must be:
- Validated through `due_work_claim_*()` function predicates
- Cross-checked against `validated_membership_institution()` RLS
- Verified that user has active membership in the institution

**Evidence:** `due-work.processor.ts` line 218-227 — `claimStaleIntents()` passes `institutionId` parameter to `due_work_claim_stale_intents(${nowIso}, ${leaseUntilIso}, ${token}::uuid, ${staleBefore.toISOString()}, ${batchSize})`. The function predicate enforces institution binding. `notification-delivery.service.ts` line 168-183 — `defaultLoadDestinations()` JOINs `institution_memberships` + `application_users` with `eq(institution_memberships.user_id, application_users.id)` and RLS enforcement.

---

#### 5. Requested Resource Identifier
**Authoritative source:** `notification_recipients.membership_id` + `notifications.id` + `notification_delivery_intents.notification_id`  
**Schema:** `public.notification_recipients` — membership_id + institution_id; joined with `institution_memberships` + `application_users`  
**Due work resource:** Returned from `app_security.due_work_recipients(uuid, uuid)` — notification + institution mapping  
**Validation:** A valid resource identifier is NOT proof the worker may process it. The resource must:
- Belong to the authorized institution (RLS `validated_membership_institution()`)
- Have an active membership (status checks: active/invited/suspended/archived)
- Match the authorized user ( `owns_membership()` RLS: `memberships.user_id = application_users.id`)

**Evidence:** `notification-delivery.service.ts` line 157-183 — `defaultLoadDestinations()` selects from `notification_recipients` INNER JOIN `institution_memberships` ON `eq(institution_memberships.id, notification_recipients.membership_id)` INNER JOIN `application_users` ON `eq(application_users.id, institution_memberships.user_id)` with institution_id constraint and RLS. `CX-06, CY-02: another user's membership denied (0 rows)`.

---

#### 6. Initiating User
**Authoritative source:** For due-work processor: **not an interactive user** — the worker operates without user identity. The lease token + institution scope is the authoritative provenance, not a user identifier.  
**For API-initiated jobs:** `application_users.id` + `auth_user_id` from JWT `subject` → `resolveApplicationUser()`  
**Validation:** A user identifier included in an asynchronous task is NOT proof that the task is authorized to act on behalf of that user. The due-work processor does not accept or process user identifiers. All authorization is lease-token + institution-scoped.  

**For API-initiated (non-worker) delivery:** `scope.institutionId` from `DeliveryScope`; if provided, every load is constrained to that institution (notification-delivery.service.ts line 111-119).  

**Validation:** No user identity revalidation required for worker execution because the worker has no request context and does not operate on behalf of an interactive user.

---

#### 7. Scheduling Authority
**Authoritative source:** PostgreSQL clock + injected `now()` function + `due_work_claim_*()` staleness checks  
**Schema:** N/A — scheduling is enforced by database functions, not by a scheduling table  
**Due work scheduling:** `now()` → `leaseEndFor(now)` → `staleBefore = new Date(now.getTime() - leaseMs)`; claim functions compare against injected clock  
**Production scheduling:** `now()` = `() => new Date()` (server time); test scheduling: frozen steppable clock  
**Validation:** A scheduling authority is NOT proof the job is due. The due-ness must be validated:
- `due_work_claim_stale_intents()` excludes intents stale shorter than `leaseMs`
- `due_work_claim_retries()` checks `intent.next_attempt_at` is due against `now`
- `due_work_claim_reminders()` checks schedule due time against `now`

**Evidence:** `due-work.processor.ts` line 207-228 — `claimStaleIntents()` uses `staleBefore = new Date(now.getTime() - leaseMs)` and `leaseUntil = leaseEndFor(now)`. `notification-delivery.service.ts` line 1189-1236 — `processDueRetry()` checks `intent.status !== "failed_retryable"` and `intent.next_attempt_at` against current time.

---

#### 8. Delegated Operation
**Authoritative source:** N/A — due-work processor does not support user-delegated operations. All work is lease-token + institution-scoped.  
**For API-initiated delivery:** The operation type (orchestrateDelivery, deliverIntent, processDueRetry, reconcileAttempt) is the authoritative delegation  
**Validation:** A delegated operation is NOT proof of permanent authorization. Each execution revalidates:
- Live authorization: revalidated at execution time (Step Q)
- Durable operation-specific delegation: previously authorized operation may continue only within explicitly recorded scope, validity, and revocation rules

**Evidence:** `notification-delivery.service.ts` line 1033-1122 — `orchestrateDelivery()` and `deliverIntent()` are entry points with explicit scope. `processDueRetry()` revalidates from current DB state on every call (Step T).

---

#### 8. Required Capability
**Authoritative source:** Job type + institution scope + lease token — not a separate capability field  
**Due work capabilities:** Implicit in the phase + function call:
- `uncertain` phase: `due_work_claim_stale_intents()` — claim stale intents
- `retries` phase: `due_work_claim_retries()` + `processDueRetry()` — claim and process retries
- `reminders` phase: `due_work_claim_reminders()` + `processReminder()` — claim and process reminders
- `processReminder()`: `findReminderPolicy()` revalidates from registry + preferences + destinations

**Validation:** A capability claim is NOT proof the worker may execute it. The capability must be:
- Authorized through the phase selection (production runs all; tests use subset)
- Revalidated at execution time (Step T: retry authorization)
- Within the worker's assigned capabilities (due-work function EXECUTE grants only)

---

#### 9. Job Validity
**Authoritative source:** `notification_delivery_intents.status` + `next_attempt_at` + claim function predicates  
**Possible statuses:** `ready`, `scheduled`, `sent`, `failed`, `failed_retryable`, `failed_permanent`, `exhausted`, `uncertain`  
**Due work validity checks:**
- `due_work_claim_stale_intents()` excludes intents already resolved (attempt already has unresolved attempt)
- `due_work_claim_retries()` checks `intent.status !== "failed_retryable"` → returns "not_due"
- `due_work_claim_reminders()` checks schedule due time against `now`

**Validation:** A valid job identifier is NOT proof the job is currently processable. Job validity must be rechecked at execution time.

---

#### 10. Retry Authority
**Authoritative source:** `decideRetry()` from `notification-retry-policy.ts` + `failedAttemptNumber` + `errorCode` + `recordedRetryable` + `retryAfterMs`  
**Schema:** N/A — retry decision is computed from function inputs, not stored separately  
**Due work retry authority:** Each retry re-validates from current DB state:
- `intent.status !== "failed_retryable"` → "not_due" (stale claim)
- `intent.lease_token !== leaseToken` → "stale" (lease released or stolen)
- `evaluateChannel()` rechecks from current DB state (registry, preferences, destinations)
- `max(attempt_number) + 1` is server-derived, never from client

**Validation:** A retry is NOT authorized merely because it's a retry. Every retry must satisfy the applicable authorization requirements defined for its job category (Step T).

---

#### 11. Job Execution State
**Authoritative source:** PostgreSQL row state across `notification_delivery_intents`, `notification_delivery_attempts`, and due work function return values  
**State fields:** `status`, `next_attempt_at`, `lease_token`, `lease_until`, `error_code`, `retryable`, `attempt_count`, `last_attempt_at`, `outcome`  
**State transitions:** Claim → attempt reserve → provider invoke → result record → retry decision → schedule/cancel/exhaust → new due-work claim  
**Validation:** The execution state is the authoritative source, but must be revalidated on each worker run. Previous state does not persist authorization.

### Provenance Validation Sequence

Every worker execution must satisfy the following authorization sequence before trusted worker context can be created:

1. **Job identifier validation** — UUID from claim function must be valid; must pass through lease token + institution scope validation
2. **Job type validation** — channel (email/sms) must be re-evaluated from DB state via `evaluateChannel()`; not trusted from payload
3. **Tenant scope validation** — `institution_id` must match authorized scope via `due_work_claim_*()` function predicates + RLS `validated_membership_institution()`
4. **User delegation validation** — not applicable to due-work processor; worker has no user identity context
5. **Lease token validation** — `leaseToken` must match `intent.lease_token`; must not be expired (`lease_until` > injected clock)
6. **Job validity revalidation** — `intent.status` must be processable (e.g., `failed_retryable` for retries; appropriate status for phase)
7. **Capability authorization** — worker must have required capability through phase selection + function EXECUTE grants

**A valid job identifier is not proof that the worker is authorized to process that job.**  
**A valid tenant identifier inside a payload is not proof that the job belongs to that tenant.**  
**A user identifier included in an asynchronous task is not proof that the task is authorized to act on behalf of that user.**

### Minimum Required Provenance Validation Before Trusted Worker Context

| Validation Step | Authoritative Source | Required Before Worker Context |
|---|---|---|
| Job identifier | `due_work_claim_*()` return values + lease token | ✅ Required |
| Job type | `evaluateChannel()` re-evaluation from DB state | ✅ Required |
| Tenant scope | `due_work_claim_*()` predicates + RLS `validated_membership_institution()` | ✅ Required |
| User delegation | Not applicable (worker has no user identity) | ✅ Not applicable (documented) |
| Lease token | `intent.lease_token = leaseToken` + not expired | ✅ Required |
| Job validity | `intent.status` recheck + claim function predicate | ✅ Required |
| Capability authorization | Phase selection + function EXECUTE grants | ✅ Required |

### Key Principles

1. **No single provenance element is sufficient** — job identifier + tenant scope + lease token + job validity must ALL be validated.

2. **All payload fields are untrusted** until they satisfy the appropriate validation and authorization requirements (Step G: Job Payload Validation).

3. **Parsing success is not authorization success** — a syntactically valid payload must still undergo the required authorization verification.

4. **The due-work processor's authoritative provenance** is: lease token + institution scope + claim function predicates + RLS enforcement. No other provenance elements are trusted.

5. **Worker context construction** must consume: appropriate trusted worker authority (lease token + restricted role), validated job provenance, validated job type, verified tenant scope, verified resource scope, and required authorization state (Step N).

6. **Do not assume** that every queue message is trustworthy simply because it originates from an internal-looking channel (Step F explicit directive).

7. **Establish the minimum required provenance validation** before trusted worker context can be created (Step F explicit requirement).

### Provenance Summary Table

| Provenance Element | Authoritative Source | Sufficiency | Validation Required |
|---|---|---|---|
| Job identifier | `due_work_claim_*()` return values | ❌ No | Lease token + institution scope + job validity |
| Job type | `evaluateChannel()` re-evaluation | ❌ No | Phase authorization + function EXECUTE grants |
| Tenant identifier | `due_work_claim_*()` + RLS `validated_membership_institution()` | ❌ No | Lease token + job validity + function predicate |
| User identifier | N/A (worker has no user identity) | ❌ No | Not applicable; documented (Step F) |
| Lease token | `intent.lease_token = leaseToken` + not expired | ❌ No | All other validations + execution recheck |
| Scheduling authority | `now()` + `leaseEndFor()` + claim predicate | ❌ No | Job validity + status recheck |
| Delegated operation | N/A (due-work has no user delegation) | ❌ N/A | Documented as not applicable (Step F) |
| Required capability | Phase selection + function EXECUTE grants | ❌ No | Revalidation at execution time (Step T) |
| Job validity | `intent.status` + claim function predicate | ❌ No | Recheck at each worker run |
| Execution state | PostgreSQL row state + return values | ❌ No | Revalidation on each `runOnce()` |

**No provenance element alone authorizes worker execution.** The complete validation sequence (Job identifier → Job type → Tenant scope → Lease token → Job validity → Capability authorization) must all pass before trusted worker context creation.