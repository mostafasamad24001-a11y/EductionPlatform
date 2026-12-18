# Prompt 19/40 — Background Worker Database Security
## Step H — Secure Job Creation and Enqueue Authorization

### Overview
This step inspects every actual job creation and enqueue entry point and determines whether a job can originate from supported sources.

### Actual Job Creation and Enqueue Entry Points

#### 1. API Routes (Authenticated Requests)

**Entry points:** Fastify routes that handle delivery orchestration and intent creation.

**Supported sources:**
- **Authenticated API requests** — via `POST /api/notifications/{id}/orchestrate` and `POST /api/notifications/{id}/deliver` routes
- **Tenant administrator operations** — via tenant-admin-scoped routes
- **Platform administrator operations** — via platform-admin-scoped routes

**Required authentication:**
- `requireIdentity()` Fastify preHandler — verifies JWT bearer token
- `provider.verifyAccessToken(token)` — verifies JWT from external identity provider
- `resolveApplicationUser(identity.subject)` — resolves authoritative application user

**Required authorization:**
- `requireTenant()` — verifies user has active membership in the requested institution
- `resolveTenantContext(applicationUserId, institutionId)` — enforces user+membership+institution binding
- Only users with `active` account status and `active` membership receive context

**Allowed job types:**
- `orchestrateDelivery` — ensures one intent per (notification, channel); DB-enforced unique constraint
- `deliverIntent` — single-intent entry point with attempt #1 reservation semantics
- `processDueRetry` — Prompt 6 entry point for already-claimed due retries (lease-token gated)
- `reconcileAttempt` — Prompt 6 entry point for stale in-progress attempts (lease-token gated)

**Allowed tenant scope:**
- Requester must have active membership in the institution specified
- `scope.institutionId` from `DeliveryScope` constrains every load to that institution
- Same error for nonexistent institution or no membership prevents enumeration (NV-23)

**Allowed resource scope:**
- Notification must belong to the authorized institution
- Recipients must belong to the authorized user (via `owns_membership()` RLS)
- `scope.institutionId` constrains load operations

**Allowed payload fields:**
- `eventType`, `title`, `body` — notification content from DB state
- `recipientMembershipIds` — from policy revalidation
- `targetPath` — from policy decision
- No client-controlled authorization fields (role, capability, platform flag)

**Trusted source of job ownership:**
- DB-enforced unique `(notification_id, channel)` in `notification_delivery_intents`
- `due_work_ensure_intent()` — one intent per (notification, channel)
- Attempt reservation via `insert(notification_delivery_attempts)` with `onConflictDoNothing()`

**Required context at creation:**
- Verified JWT + `requireIdentity()` completed
- Active request database transaction via `beginRequestDatabaseTransaction()`
- Verified tenant membership via `resolveTenantContext()`

**Required authorization evidence at execution:**
- Lease token (for due-work paths)
- Valid institution scope (rechecked at execution)
- Valid account status (active only)

**Verification that an ordinary user cannot enqueue a privileged job merely by supplying a different job type:**
- `orchestrateDelivery()` enforces exactly one intent per (notification, channel) — DB unique constraint + `due_work_ensure_intent()` guard
- `deliverIntent()` checks `intent.status !== "ready"` → terminal; `priorAttempt.length > 0` → attempt already reserved
- Different channel on same notification → `onConflictDoNothing()` → no new intent (unique constraint)
- Different notification ID → entirely different job; no privilege escalation through channel change

**Evidence:** `notification-delivery.service.ts` line 1083-1091 — `insert(notification_delivery_intents)` with `onConflictDoNothing()` + unique `(notification_id, channel)` constraint. Line 1105-1110 — checks `priorAttempt.length > 0` → attempt already reserved. Line 1103 — `if (intent.status !== "ready") continue` → terminal intents ignored.

**Verification that a tenant administrator cannot create a job targeting another tenant without independent authorization:**
- `requireTenant()` verifies user has active membership in requested institution
- `resolveTenantContext()` throws `InstitutionAccessDeniedError` if user has no membership in requested institution
- Same error for nonexistent institution prevents enumeration (NV-23)
- `scope.institutionId` constrains every load to that institution

**Evidence:** `require-tenant.ts` / `resolveTenantContext.ts` — `InstitutionAccessDeniedError` if no matching membership. `CX-08, CY-08: same error for nonexistent institution or no membership`.

---

#### 2. Background Worker (Due-Work Processor)

**Entry point:** `createDueWorkProcessor(deps).runOnce()` — called by the due-work worker loop

**Supported source:** Internal scheduler / polling worker — no external API; PostgreSQL is authoritative

**Required authentication:** N/A — worker has no JWT or interactive user context. Authorization is lease-token + institution scope.

**Required authorization:**
- Lease token (`lease_token` parameter passed to claim functions)
- Institution scope (`institution_id` parameter must match authorized scope)
- Staleness check (against injected clock or real time)
- `FOR UPDATE SKIP LOCKED` — claim function partitions work between concurrent runs

**Allowed job types:**
- All three phases: `"uncertain"`, `"retries"`, `"reminders"` (production passes all; tests use subset)
- No job type selection from client — phases are a caller scope choice

**Allowed tenant scope:**
- Each claim function requires `institution_id` parameter
- Function predicate enforces institution binding via `validated_membership_institution()`
- Same error for nonexistent institution or no membership prevents enumeration

**Allowed payload fields:**
- `now` — server clock (injected `deps.now()`)
- `leaseMs` — claim lease duration (configurable, canonical policy)
- `batchSize` — max rows per phase (default 25)
- `token` — random UUID for claim ownership

**Trusted source of job ownership:**
- Lease token (`lease_token` parameter) — proved via claim function predicate
- `FOR UPDATE SKIP LOCKED` — concurrent ownership partition
- Lease expiration (`lease_until` compared against clock)

**Required context at creation:**
- DbExecutor from caller
- `withRestrictedWorkerRole(db, work)` — establishes `SET LOCAL ROLE education_platform_restricted`
- Transaction establishment within `runOnce()`

**Required authorization evidence at execution:**
- Lease token match (`intent.lease_token = leaseToken` in retry context)
- Staleness check (not stale per `leaseMs` / clock comparison)
- Institution scope match (function predicate)

**Verification that an ordinary user cannot enqueue a privileged job merely by supplying a different job type:**
- Due-work processor has no enqueue API from ordinary users — all work claimed from authoritative PostgreSQL state
- No API endpoint allows ordinary users to create due work items
- Work is authoritative from DB state; no client-controlled job type selection that grants elevated privileges

**Evidence:** No due-work enqueue API exists in the repository. All due work is claimed from `app_security.due_work_claim_*()` functions, which require lease token + institution_id + staleness checks. No client-controlled pathway to introduce privileged jobs.

**Verification that a tenant administrator cannot create a job targeting another tenant without independent authorization:**
- Due-work processor claim functions require `institution_id` parameter
- Function predicate enforces institution binding via `validated_membership_institution()`
- Same error for nonexistent institution or no membership prevents enumeration
- Worker has no elevated privileges — all under `education_platform_restricted` role

**Evidence:** `due-work.processor.ts` claim functions pass `institutionId` to `due_work_claim_*(${nowIso}, ${leaseUntilIso}, ${token}::uuid, ${staleBefore.toISOString()}, ${batchSize})`. The function predicate enforces institution binding. If worker uses another tenant's `institution_id` → 0 rows / `InstitutionAccessDeniedError`.

---

#### 3. Internal Scheduler

**Entry point:** Not a separate scheduler in the current repository — the due-work worker poll loop is the scheduling mechanism. The API runtime worker explicitly calls `start()` → `runLoop()` → `runOnce()`.

**Supported source:** API runtime worker; no separate internal scheduler entity.

**Required authentication:** N/A (same as due-work worker)

**Required authorization:** N/A (same as due-work worker)

**Allowed job types:** Same as due-work worker (all three phases)

**Allowed tenant scope:** Same as due-work worker (institution_id in claim functions)

**Allowed payload fields:** Same as due-work worker (now, leaseMs, batchSize, token)

**Trusted source of job ownership:** Same as due-work worker (lease token + FOR UPDATE SKIP LOCKED + claim function predicates)

**Required context at creation:** Same as due-work worker (`withRestrictedWorkerRole()`)

**Required authorization evidence at execution:** Same as due-work worker (lease token + staleness + institution scope)

**Verification that an ordinary user cannot enqueue a privileged job merely by supplying a different job type:**
- No orchestrator API from ordinary users → all due work claimed from DB state
- No privilege escalation through job type selection → all work under `education_platform_restricted` role

**Verification that a tenant administrator cannot create a job targeting another tenant without independent authorization:**
- Same as due-work worker — claim functions enforce institution binding
- No tenant administrator API for due work creation

---

#### 4. Event Producer

**Entry point:** Not identified as a separate event producer in the current repository. The due-work processor is the consumer; the notification delivery service is the orchestrator.

**Supported source:** N/A — no event producer architecture exists beyond the due-work processor's PostgreSQL-backed claiming mechanism.

**Required authentication:** N/A

**Required authorization:** N/A

**Existing protection:** N/A — no event producer architecture; all work is claimed from authoritative PostgreSQL state.

---

### Authorization Boundaries Summary

| Source | Authentication | Authorization | Allowed Job Types | Allowed Tenant Scope | Allowed Payload Fields | Trusted Ownership |
|---|---|---|---|---|---|---|
| API (authenticated) | JWT + `requireIdentity()` | `requireTenant()` + `resolveTenantContext()` | orchestrate, deliver, processDueRetry, reconcileAttempt | User's active membership institution | Notification content + policy fields | DB unique (notification, channel) |
| Due-work worker | Lease token + institution | Claim function predicates + `FOR UPDATE SKIP LOCKED` | uncertain, retries, reminders | Function `institution_id` parameter | now, leaseMs, batchSize, token | Lease token + `FOR UPDATE SKIP LOCKED` |
| Internal scheduler | N/A (same as worker) | Same as worker | Same as worker | Same as worker | Same as worker | Same as worker |
| Event producer | N/A | N/A | N/A | N/A | N/A | N/A |

### Key Authorization Principles

1. **API routes** require verified JWT + `requireIdentity()` + `requireTenant()` + `resolveTenantContext()`. All authorization is through established membership binding — no unrestricted job type selection grants elevated privileges.

2. **Due-work worker** has no client-controlled enqueue API — all work is claimed from authoritative PostgreSQL state via lease tokens and institution-scoped claim functions. No ordinary user can enqueue a privileged job.

3. **Tenant administrator** authorization is scoped to their institution via `requireTenant()` + `resolveTenantContext()`. Cannot administer another institution without separate valid authorization (Step M: Step M verification).

4. **No job type selection grants elevated privileges** — neither API routes nor worker paths allow a different job type to bypass authorization boundaries. Each pathway has explicit authorization checks.

5. **Trusted ownership is always from DB state** — never from client-supplied fields. The DB-enforced unique `(notification_id, channel)` constraint, `due_work_ensure_intent()` guard, and `onConflictDoNothing()` all protect against unauthorized job creation.

6. **No universal unrestricted bootstrap connection** — all database access from worker paths goes through `withRestrictedWorkerRole()` → `education_platform_restricted` role + RLS enforcement. No generic global-access claims.

7. **No automatic administrative credential fallback** — no privileged fallback (S-14: no automatic administrative fallback). All authorization is explicitly checked.

### Enqueue Authorization Verification

**Must satisfy both enqueue authorization AND execution authorization — distinct boundaries.**

- **Enqueue authorization:** Successful enqueue does NOT permanently authorize every future execution attempt. Each execution must revalidate from current DB state (Step T: retry authorization).
- **Execution authorization:** Each execution (even of previously enqueued job) must satisfy the applicable authorization requirements defined for its job category (live revalidation or durable delegation within recorded scope).

**Example:** A job enqueued with `orchestrateDelivery()` by an authorized user — subsequent `processDueRetry()` execution must still revalidate: `intent.status !== "failed_retryable"`, `intent.lease_token = leaseToken`, `evaluateChannel()` rechecked from DB state, membership status rechecked.

### Summary of Supported Sources

| Source | Job Creation Enabled | Job Enqueue Enabled | User Authorization Required | Tenant Authorization Required | Platform Authorization Required |
|---|---|---|---|---|---|
| API (authenticated) | Yes (orchestrate/deliver) | Yes (with scope) | ✅ Yes (verified JWT) | ✅ Yes (active membership) | ❌ No (deferred to Prompt 18) |
| Due-work worker | No (claimed from DB) | Yes (poll-based) | ❌ No (lease token + institution) | ✅ Yes (claim function predicate) | ❌ No (restricted role only) |
| Internal scheduler | No | Yes (poll-based) | ❌ No (same as worker) | ✅ Yes (same as worker) | ❌ No (same) |
| Event producer | No | No | N/A | N/A | N/A |

**No new queue producer architecture** introduced — existing due-work PostgreSQL-backed claiming mechanism preserved.