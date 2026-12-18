# Prompt 19/40 — Background Worker Database Security
## Step A — Complete Background Processing Inventory

### Overview
This step documents every actual background processing component identified in the Education Platform repository. All components were inspected through actual source code review.

### Identified Background Workers

#### 1. Due-Work Processor
**Repository location:** `apps/api/src/modules/notification-delivery/due-work.processor.ts`
**Entry point:** `createDueWorkProcessor(deps).runOnce()`
**Scheduling or triggering mechanism:** Called explicitly by the due-work worker loop; no internal timer or cron. External scheduler (API runtime) invokes `start()` → `runLoop()` → `runOnce()`.
**Producer or dispatch source:** The API runtime worker; PostgreSQL is authoritative (work survives restarts, claimed by whichever running instance polls next).
**Job payload structure:** Due work items from `due_work_claim_stale_intents`, `due_work_claim_retries`, `due_work_claim_reminders` PostgreSQL functions. Phases: uncertain, retries, reminders.
**Database connection identity:** Uses `withRestrictedWorkerRole(db, work)` — executes under `education_platform_restricted` role within a transaction.
**Database connection acquisition mechanism:** Receives `db` (DbExecutor) from caller; uses root database executor or inherited transaction.
**Database objects accessed:**
- `app_security.due_work_claim_stale_intents()` — claims stale in-progress attempts
- `app_security.due_work_claim_retries()` — claims due retryable intents
- `app_security.due_work_claim_reminders()` — claims due reminder schedules
- `app_security.due_work_release_intent()` — releases a claim lease
- `app_security.due_work_release_reminder()` — releases a reminder claim lease
- `app_security.due_work_cancel_reminder()` — cancels a reminder
- `app_security.due_work_reschedule_reminder()` — reschedules a reminder
- `app_security.due_work_materialize_reminder()` — materializes a reminder into a notification
- `app_security.due_work_park_uncertain()` — parks uncertain intents
- `app_security.due_work_reserve_retry_attempt()` — reserves a retry attempt
- `app_security.due_work_record_provider_result()` — records provider invocation result
- `app_security.due_work_suppress_retry()` — suppresses a retry
- `app_security.due_work_ensure_intent()` — ensures one intent per (notification, channel)
- `app_security.due_work_delivery_snapshot()` — returns retry snapshot with snapshot data
- `app_security.due_work_retry_snapshot()` — returns retry snapshot

**Read operations:** SELECT from due work functions, SELECT from notification tables, JOINs with application_users, institution_memberships, notification_recipients.

**Write operations:** UPDATE notification_delivery_attempts, notification_delivery_intents (status, lease_token, lease_until, next_attempt_at, error_code, etc.), INSERT notification_delivery_attempts.

**Required database privileges:** EXECUTE on `app_security` functions; CONNECT to database; USAGE on schemas; SELECT on application_users, institution_memberships, notification_recipients, notifications; INSERT/UPDATE on notification_delivery_attempts, notification_delivery_intents.

**Required RLS policies:** All worker operations execute under `education_platform_restricted` role with RLS enforcement. Functions have `SECURITY DEFINER` with 57 SECURITY DEFINER + 11 INVOKER EXECUTE grants to PUBLIC. RLS policies are PERMISSIVE TO PUBLIC with USING expressions enforcing membership binding.

**Existing authorization checks:** Lease token validation via `lease_token` parameter; `FOR UPDATE SKIP LOCKED` in claim functions; claim predicates exclude intents with unresolved attempts; staleness checks compare against injected clock.

**Existing context establishment:** `withRestrictedWorkerRole()` establishes `SET LOCAL ROLE education_platform_restricted` at transaction start; auto-cleared at commit/rollback.

**Existing transaction boundaries:** Each `runOnce()` execution is self-contained in one transaction. Phases execute sequentially within one `runOnce()` call. `runAtomically()` in notification service ensures single-transaction atomicity for provider result recording.

**Existing connection cleanup:** `finishRequestDatabaseTransaction()` clears `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-reset at commit/rollback. Worker contexts are function-scoped within `withRestrictedWorkerRole()`.

**Existing retry behavior:** Three-phase structure (uncertain → retries → reminders). Each phase claims with lease; failures release leases and continue. `decideRetry()` in `notification-retry-policy.ts` determines retry scheduling.

**Existing concurrency behavior:** `FOR UPDATE SKIP LOCKED` partitions work between concurrent runs; lease tokens coordinate separate API instances. A run that dies leaves an expiring lease another run can take over.

**External side effects:** `runPostCommitNotificationEffects()` — realtime hint + restricted delivery orchestration for new notifications (does NOT invoke provider directly). Provider `send()` calls are made outside the database transaction (application-level).

**Test coverage:** 
- `due-work.processor.test.ts` — processor unit tests
- `due-work.worker.test.ts` — worker loop tests
- `due-work.worker-config.test.ts` — config resolution tests
- `due-work.least-privilege.db.test.ts` — least-privilege verification tests
- `notification-delivery.service.test.ts` — service unit tests
- `notification-retry-policy.test.ts` — retry policy tests
- `notification-delivery.providers.test.ts` — provider tests

**Confirmed security limitations:**
- Worker context is narrowly restricted to `education_platform_restricted` role
- No unrestricted database access through worker paths
- All function calls go through trusted `app_security` SECURITY DEFINER functions
- Lease token validation prevents claim theft
- Staleness checks prevent unbounded re-drive

---

#### 2. Due-Work Worker
**Repository location:** `apps/api/src/modules/notification-delivery/due-work.worker.ts`
**Entry point:** `createDueWorkWorker(options).start()`
**Scheduling or triggering mechanism:** Poll-based loop with configurable `pollIntervalMs` (default 15 seconds). `start()` → `runLoop()` → `runOnce()` → `waitForNextPoll()`. No cron or external queue.
**Producer or dispatch source:** The worker instance itself; no producer — it polls PostgreSQL for due work.
**Job payload structure:** Calls `runOnce()` which processes three phases (uncertain, retries, reminders) and returns `DueWorkSummary` with counts.
**Database connection identity:** Uses `withRestrictedWorkerRole(db, work)` — executes under `education_platform_restricted` role.
**Database connection acquisition mechanism:** Receives `db` from deps; each `runOnce()` call is self-contained.
**Database objects accessed:** Same as due-work processor (same function calls).
**Read operations:** Same as processor.
**Write operations:** Same as processor.
**Required database privileges:** Same as processor.
**Required RLS policies:** Same as processor.
**Existing authorization checks:** Same as processor (lease token validation, claim predicates, staleness checks).
**Existing context establishment:** Same as processor (`SET LOCAL ROLE education_platform_restricted` at transaction start).
**Existing transaction boundaries:** Same as processor (self-contained per `runOnce()`).
**Existing connection cleanup:** Same as processor.
**Existing retry behavior:** Same three-phase structure.
**Existing concurrency behavior:** Same (FOR UPDATE SKIP LOCKED + lease tokens).
**External side effects:** Same (`runPostCommitNotificationEffects()` outside transaction).
**Test coverage:** Same test files as processor.
**Confirmed security limitations:** Same as processor.

---

#### 3. Notification Delivery Service
**Repository location:** `apps/api/src/modules/notification-delivery/notification-delivery.service.ts`
**Entry point:** `createNotificationDeliveryService(deps)` → `service.getDeliverySnapshot()`, `service.orchestrateDelivery()`, `service.deliverIntent()`, `service.processDueRetry()`, `service.reconcileAttempt()`
**Scheduling or triggering mechanism:** Part of API request handling (routes) and background worker (due-work processor). Not self-scheduling.
**Producer or dispatch source:** API requests (via routes) or background due-work processor.
**Job payload structure:** Notification delivery intents, attempts, recipients, channels, event types, titles, bodies.
**Database connection identity:** Mixed — API routes use request-scoped transaction with `education_platform_runtime` identity; worker mode uses `withRestrictedWorkerRole()` → `education_platform_restricted`.
**Database connection acquisition mechanism:** API routes use `getDb()` → in-flight request transaction; worker mode passes `db` explicitly.
**Database objects accessed:** notifications, notification_recipients, institution_memberships, application_users, notification_delivery_intents, notification_delivery_attempts, platform.administrators (public SELECT with guard).
**Read operations:** SELECT from all above tables with RLS enforcement.
**Write operations:** INSERT/UPDATE on notification_delivery_attempts, notification_delivery_intents.
**Required database privileges:** Same as application runtime plus worker-restricted privileges.
**Required RLS policies:** Same as application runtime; worker paths additionally enforced through `education_platform_restricted` role + `app_security` function guards.
**Existing authorization checks:** Institution membership binding via `validated_membership_institution()`; `owns_membership()` RLS; `app_security.self_application_user_id()` self-referencing guard.
**Existing context establishment:** Request-scoped context for API routes; `withRestrictedWorkerRole()` for worker mode.
**Existing transaction boundaries:** Request transaction for API; self-contained transaction for worker `runOnce()`.
**Existing connection cleanup:** Request transaction cleanup via `finishRequestDatabaseTransaction()`; worker cleanup via function exit + `SET LOCAL ROLE` auto-reset.
**Existing retry behavior:** `decideRetry()` in `notification-retry-policy.ts`; `next_attempt_at` scheduling; attempt budget (max 3).
**External side effects:** Provider `send()` calls (email, SMS) — application-level, not database. Uses test doubles/local adapters during verification.
**Test coverage:** 
- `notification-delivery.service.test.ts` — service unit tests
- `notification-delivery.providers.test.ts` — provider tests
- `notification-retry-policy.test.ts` — retry policy tests
- `delivery-adversarial.db.test.ts` — adversarial scenario tests
- `due-work.least-privilege.db.test.ts` — least-privilege verification

**Confirmed security limitations:**
- Worker mode (`scope.worker = true`) uses restricted role + different code paths
- API routes use request-scoped context with verified identity
- Provider calls are application-level with idempotency key `intent:attempt`
- No unrestricted access to notification tables without RLS enforcement
- Payload fields never treated as authoritative; always validated against DB state

---

### Summary of Identified Components

| Component | Purpose | Role | Key Files |
|---|---|---|---|
| Due-work processor | Process notification schedules | Restricted worker | due-work.processor.ts |
| Due-work worker | Poll and execute processor | Restricted worker | due-work.worker.ts |
| Notification service | Delivery orchestration | Mixed (API + worker) | notification-delivery.service.ts |

No other background workers, scheduled jobs, queue consumers, or asynchronous service operations were identified in the repository beyond the due-work notification processing system.

### Direct Background Processing (Not Separate Workers)

The following modules contain database operations that could be invoked in background contexts but are primarily request-driven:

- **Platform admin service** — institution/lifecycle management via API routes
- **Audit log service** — audit record management via API routes
- **Notification service** — delivery orchestration (see above)
- **Recurrence service** — calendar scheduling (no persistent background worker)
- **Content management** — no background processing identified

These are request-driven and not separate background workers. They operate through the normal authenticated API pipeline with request-scoped context and RLS enforcement.

### Background Processing Architecture Summary

The Education Platform has **one identified background worker system**: the due-work notification processor. All database access through this system:

1. Executes under the `education_platform_restricted` role via `withRestrictedWorkerRole()`
2. Uses narrow `app_security` SECURITY DEFINER functions for all operations
3. Claims work via PostgreSQL `FOR UPDATE SKIP LOCKED` with lease tokens
4. Validates staleness against injected clock (test) or real time (production)
5. Isolates concurrent runs via lease ownership
6. Completes context termination after each `runOnce()` execution
7. Does not inherit HTTP request context (worker has no request context)
8. Does not possess unrestricted database privileges
9. All RLS policies enforce per-tenant, per-user membership binding

No new worker roles, queue technologies, or scheduling mechanisms were introduced. The existing architecture was inspected and documented; no hypothetical workers were created.