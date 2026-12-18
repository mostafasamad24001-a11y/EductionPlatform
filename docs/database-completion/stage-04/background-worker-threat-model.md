# Prompt 19/40 — Background Worker Database Security
## Step C — Background Worker Threat Model

### Overview
This step extends the established trusted context threat model to cover asynchronous and background execution. All threats are evaluated against the actual repository implementation.

### Documented Threats

#### T-01: Unauthorized Job Creation
**Threat actor:** External application user or malicious API client  
**Preconditions:** None — job creation is not exposed through any API endpoint in the current architecture  
**Affected worker:** Due-work processor (no creation pathway)  
**Affected job type:** N/A — no job creation pathway exists  
**Affected authorization boundary:** N/A  
**Existing protection:** No job creation API exists; all work is claimed from authoritative PostgreSQL state  
**Required additional protection:** N/A (already protected by architecture absence)  
**Potential security impact:** None — no pathway for unauthorized job creation  
**Required verification:** Confirm no job creation endpoint exists (verified: due-work has no producer API)  
**Residual limitations:** None

#### T-02: Unauthorized Job Dispatch
**Threat actor:** External application user or malicious API client  
**Preconditions:** None — dispatch is only through due-work processor `runOnce()` claimed from DB  
**Affected worker:** Due-work processor  
**Affected job type:** Due work items (stale intents, retries, reminders)  
**Affected authorization boundary:** Job ownership + lease token + institution scope  
**Existing protection:** `FOR UPDATE SKIP LOCKED` + lease token predicates in claim functions; staleness checks against injected clock; `due_work_ensure_intent()` DB-enforced unique (notification, channel)  
**Required additional protection:** N/A (already protected by DB-level claim mechanisms)  
**Potential security impact:** If exploited, could cause duplicate work attempts — mitigated by idempotency (unique (intent, attempt) attempts; idempotency key `intent:attempt`)  
**Required verification:** Lease token must match; claim function predicates validated; idempotency keys verified  
**Residual limitations:** None beyond DB-level claim mechanisms

#### T-03: Job Payload Manipulation
**Threat actor:** Compromised worker process or external actor with database access  
**Preconditions:** Worker process compromised; or direct database manipulation  
**Affected worker:** Due-work processor + notification delivery service  
**Affected job type:** All due work phases (uncertain, retries, reminders) + delivery intents/attempts  
**Affected authorization boundary:** Payload fields treated as untrusted; authoritative source is DB state + lease token  
**Existing protection:** Payload validation in `notification-delivery.service.ts` — `evaluateChannel()` re-evaluates from DB state; provider `send()` uses idempotency key `intent:attempt` (server-derived); `decideRetry()` from `notification-retry-policy.ts` (server-derived); `due_work_ensure_intent()` DB-enforced; `due_work_reserve_retry_attempt()` validates lease token  
**Required additional protection:** N/A — payload validation already enforced through DB functions and service re-evaluation  
**Potential security impact:** If exploited, could cause unintended provider invocation — mitigated by re-evaluation from authoritative DB state and idempotency keys  
**Required verification:** Payload fields validated against DB state; idempotency key = `intent:attempt` (server-derived); provider call only after DB state re-check  
**Residual limitations:** Payload syntax is not authorization success — must still undergo authorization verification (documented in Step G)

#### T-04: Tenant Identifier Substitution
**Threat actor:** Compromised worker process attempting to process another tenant's work  
**Preconditions:** Worker has valid lease token but attempts to use another tenant's institution_id  
**Affected worker:** Due-work processor  
**Affected job type:** All phases (claim functions require institution_id parameter)  
**Affected authorization boundary:** `due_work_claim_*()` function predicates enforce user+membership+institution binding; RLS policies enforce per-tenant scope  
**Existing protection:** Claim function predicates include `validated_membership_institution()` enforcement; `app_security.application_user_id()` guard; same error for nonexistent institution or no membership (prevents enumeration — NV-21, NV-23)  
**Required additional protection:** N/A — already enforced by function predicates and RLS  
**Potential security impact:** If exploited, could cause worker to process another tenant's notifications — blocked by function predicate denial (0 rows returned)  
**Required verification:** Claim function with another tenant's institution_id → 0 rows (denied); same error InstitutionAccessDeniedError for unauthorized selection  
**Residual limitations:** Bounded staleness (S-15: 300s) — not claimed as replay prevention

#### T-05: User Identifier Substitution
**Threat actor:** Compromised worker process attempting to substitute another user's identifier  
**Preconditions:** Worker has valid lease token but attempts to use another user's membership/identifier  
**Affected worker:** Due-work processor + notification delivery service  
**Affected job type:** All phases + recipient resolution  
**Affected authorization boundary:** `owns_membership()` RLS policy; `validated_membership_institution()` enforces user+membership+institution binding; recipient resolution via institution_memberships JOIN with application_users match by `id = institution_memberships.user_id`  
**Existing protection:** RLS policy `owns_membership()` matches `memberships.user_id = application_users.id`; same error for another user's membership (CX-06, CY-02: 0 rows denied); membership status checks (active/invited/suspended/archived)  
**Required additional protection:** N/A — already enforced by RLS and function checks  
**Potential security impact:** If exploited, could cause worker to deliver to another user's recipients — blocked by RLS (0 rows) and membership status errors  
**Required verification:** Membership belonging to another user denied (0 rows); same error for nonexistent institution or no membership  
**Residual limitations:** Bounded staleness (S-15: 300s) — not claimed as replay prevention

#### T-06: Membership Identifier Substitution
**Threat actor:** Compromised worker process attempting to use another membership's identifier  
**Preconditions:** Worker has valid lease token but attempts to use another membership_id  
**Affected worker:** Due-work processor + notification delivery service  
**Affected job type:** Recipient resolution in `defaultLoadDestinations()` — JOIN `institution_memberships` + `application_users`  
**Affected authorization boundary:** `owns_membership()` RLS; `validated_membership_institution()` user+membership+institution binding; membership status checks  
**Existing protection:** Same error for another user's membership (CX-06, CY-02); membership status enforcement (invited→MembershipInvitedError, suspended→MembershipSuspendedError, archived→MembershipArchivedError)  
**Required additional protection:** N/A — already enforced  
**Potential security impact:** If exploited, could cause worker to deliver to another membership's recipients — blocked by RLS and status errors  
**Required verification:** Another user's membership denied (0 rows); status checks enforce only active memberships  
**Residual limitations:** Bounded staleness (S-15: 300s)

#### T-07: Unauthorized Role Injection
**Threat actor:** Compromised worker process attempting to inject unauthorized role claims  
**Preconditions:** Worker process compromised; attempting to modify role-related fields  
**Affected worker:** None — worker roles are not client-supplied; all role derivation from membership + RLS  
**Affected job type:** N/A — worker does not accept or process role claims  
**Affected authorization boundary:** N/A — worker does not handle role assignment  
**Existing protection:** Worker code does not accept or process role claims; role values derived from `validated_membership_institution()` RLS + `app_security.application_user_id()` guard (ID-23)  
**Required additional protection:** N/A — architecture prohibits role claims in worker paths  
**Potential security impact:** None — worker paths have no role claim acceptance pathway  
**Required verification:** Worker code review confirms no role claim processing  
**Residual limitations:** None

#### T-08: Unauthorized Capability Injection
**Threat actor:** Compromised worker process attempting to inject unauthorized capability claims  
**Preconditions:** Worker process compromised; attempting to modify capability-related fields  
**Affected worker:** None — worker capabilities are derived from membership + role-authorization system, not client-supplied  
**Affected job type:** N/A — worker does not accept or process capability claims  
**Affected authorization boundary:** N/A — worker does not handle capability assignment  
**Existing protection:** Capability derivation from membership + role-authorization system (ID-24); client-provided capabilities NOT trusted (both application and database enforcement boundaries)  
**Required additional protection:** N/A — architecture prohibits capability claims in worker paths  
**Potential security impact:** None — worker paths have no capability claim acceptance pathway  
**Required verification:** Worker code review confirms no capability claim processing  
**Residual limitations:** None

#### T-09: Unauthorized Job Type Selection
**Threat actor:** Compromised worker process attempting to select an unsupported job type  
**Preconditions:** Worker process compromised; attempting to manipulate phase selection  
**Affected worker:** Due-work processor  
**Affected job type:** Phase selection (`phases` parameter in `DueWorkProcessorDeps`); defaults to all three ("uncertain", "retries", "reminders")  
**Affected authorization boundary:** Phase subset is a deliberate scope choice by the caller (production passes all phases); tests use subset for suite isolation  
**Existing production never does** — production passes nothing and runs everything; tests use subset so a suite exercising one phase cannot claim work belonging to another suite sharing the same database  
**Required additional protection:** N/A — phase selection is a caller scope choice, not a security boundary  
**Potential security impact:** If a test suite manipulates phases, it could claim or skip work belonging to another suite — this is a test isolation concern, not a production security concern  
**Required verification:** Production configuration passes all phases; test suites use explicit phase subsets  
**Residual limitations:** Test suite phase manipulation — documented as test infrastructure concern, not production worker security

#### T-10: Unauthorized Resource Identifier Substitution
**Threat actor:** Compromised worker process attempting to substitute resource identifiers  
**Preconditions:** Worker has valid lease token but attempts to process resources belonging to another tenant  
**Affected worker:** Due-work processor + notification delivery service  
**Affected job type:** Notification resource processing — `notification_recipients`, `notifications` table access  
**Affected authorization boundary:** `owns_membership()` RLS; `validated_membership_institution()` user+membership+institution binding; institution status checks; `app_security.application_user_id()` guard  
**Existing protection:** Same error for nonexistent institution or no membership (prevents enumeration); membership status checks (active/invited/suspended/archived → specific errors); CX-06, CY-02: another user's membership denied (0 rows)  
**Required additional protection:** N/A — already enforced by RLS and function checks  
**Potential security impact:** If exploited, could cause worker to process another tenant's resources — blocked by RLS denial (0 rows) and InstitutionAccessDeniedError  
**Required verification:** Resource belonging to another tenant denied (0 rows); same error for nonexistent institution prevents enumeration  
**Residual limitations:** Bounded staleness (S-15: 300s) — not claimed as replay prevention

#### T-11: Forged Job Authorization Information
**Threat actor:** Compromised worker process or external actor with database access  
**Preconditions:** Worker process compromised; attempting to forge lease token or authorization data  
**Affected worker:** Due-work processor  
**Affected job type:** All claim functions (`due_work_claim_stale_intents`, `due_work_claim_retries`, `due_work_claim_reminders`)  
**Affected authorization boundary:** Lease token (`lease_token` parameter) validated by claim function predicates against current clock and claim state; `FOR UPDATE SKIP LOCKED` partitions work  
**Existing protection:** Lease token compared against claim state in SQL function; lease_until compared against injected clock; claim predicates exclude intents with unresolved attempts; `due_work_release_*` releases lease; `due_work_park_uncertain` guards by lease token  
**Required additional protection:** N/A — already enforced by function predicates and clock validation  
**Potential security impact:** If forged lease token could cause unauthorized claim — blocked by predicate validation (lease token must match claim state; lease_until must not be expired)  
**Required verification:** Claim function with forged lease token → predicate fails → 0 rows / error  
**Residual limitations:** Bounded staleness (S-15: 300s) — clock injection in tests; real time in production

#### T-12: Job Execution After Membership Revocation
**Threat actor:** Legitimate user whose membership is revoked after job claim but before execution  
**Preconditions:** User has active membership; job claimed; membership revoked; job executes later  
**Affected worker:** Due-work processor + notification delivery service  
**Affected job type:** All phases — recipient resolution checks membership status at execution time  
**Existing protection:** Membership status checks in `resolveTenantContext()` and recipient resolution: `invited`→`MembershipInvitedError`; `suspended`→`MembershipSuspendedError`; `archived`→`MembershipArchivedError`; only `active` granted (AM-06, ID-19)  
**Required additional protection:** N/A — already enforced at execution time  
**Potential security impact:** If membership revoked after claim, job execution is blocked — specific error thrown before any provider invocation  
**Required verification:** Job with revoked membership → `MembershipSuspendedError` or `MembershipArchivedError` before any provider call  
**Residual limitations:** Bounded staleness (S-15: 300s) — membership state evaluated at execution time

#### T-13: Duplicate Job Delivery
**Threat actor:** Concurrent worker runs or retry without idempotency check  
**Preconditions:** Two worker runs claim the same job; or retry without unique constraint check  
**Affected worker:** Due-work processor + notification delivery service  
**Affected job type:** All phases — provider invocation for same intent  
**Existing protection:** Unique constraint on `(notification_id, channel)` in `notification_delivery_intents`; idempotency key `intent:attempt`; `due_work_ensure_intent()` DB-enforced (one intent per (notification, channel)); `due_work_reserve_initial_attempt()` + `due_work_reserve_retry_attempt()` with unique (intent, attempt) semantics; `onConflictDoNothing()` on attempt INSERT; reconciliation replay uses ORIGINAL attempt row and SAME idempotency key  
**Required additional protection:** N/A — already enforced by DB unique constraints + idempotency keys  
**Potential security impact:** If exploited, could cause duplicate provider sends — mitigated by idempotency key `intent:attempt` (provider recognizes it) + DB unique constraints  
**Required verification:** Duplicate attempt injection → `onConflictDoNothing()` → no second send; idempotency key reuse → provider recognizes it as same attempt  
**Residual limitations:** Bounded staleness (S-15: 300s) — idempotency is DB-backed and attempt-number is server-derived

#### T-14: Stale Job Ownership
**Threat actor:** Expired lease; another worker claims same job after first worker dies  
**Preconditions:** Worker dies with in-progress attempt; lease expires; another worker claims and processes same job  
**Affected worker:** Due-work processor  
**Affected job type:** All phases — especially uncertain phase (stale in-progress attempts)  
**Existing protection:** `claimStaleIntents()` claims intents stale longer than lease with no live claim; `FOR UPDATE SKIP LOCKED` partitions; lease `lease_until` compared against injected clock; `due_work_release_*` releases lease; `due_work_park_uncertain` parks with lease guard; at most ONE idempotent replay (second => parked); crash between reservation and result leaves `in_progress` (recognizable uncertain state); `reconcileAttempt` at most ONE idempotent replay  
**Required additional protection:** N/A — already enforced by lease mechanism and idempotency  
**Potential security impact:** Stale work is always safe to redo — materialization commits Notification and state flip together; crash rolls both back; unique constraint prevents duplicate sends  
**Required verification:** Crash simulation → at most ONE idempotent replay; second replay => parked_uncertain; work survives restart  
**Residual limitations:** Bounded staleness (S-15: 300s) — lease duration derived from both injected clock and Date.now()

#### T-15: Job Execution After Account Suspension
**Threat actor:** Legitimate account suspended after job claim but before execution  
**Preconditions:** Account has active status; job claimed; account suspended; job executes later  
**Affected worker:** Due-work processor + notification delivery service  
**Affected job type:** All phases — recipient resolution checks account status at execution time  
**Existing protection:** Account status enforcement in `resolveApplicationUser()`: `suspended`→`AccountSuspendedError`; `deactivated`→`AccountDeactivatedError`; `invited`→`AccountInvitedError`; only `active` receives context (AM-02 to AM-04)  
**Required additional protection:** N/A — already enforced at execution time  
**Potential security impact:** If account suspended after claim, job execution is blocked — specific error thrown before any provider invocation  
**Required verification:** Suspended account → `AccountSuspendedError` before any provider call  
**Residual limitations:** Bounded staleness (S-15: 300s) — account status evaluated at execution time

#### T-16: Unexpected External Side Effects
**Threat actor:** Provider API behavior beyond current isolated test environment  
**Preconditions:** Provider send() call (email, SMS, etc.) — application-level external service  
**Affected worker:** Due-work processor + notification delivery service (provider invocation)  
**Affected job type:** All phases where provider is configured and eligible  
**Affected authorization boundary:** Provider calls are application-level with idempotency key `intent:attempt`; sensitive authorization information not included in provider requests; test doubles/local adapters used during verification; no real external provider credentials used in verification  
**Existing protection:** Provider send() only after DB state re-evaluation; idempotency key `intent:attempt` prevents duplicate sends; provider failure codes distinguish temporary vs permanent; `decideRetry()` classifies from recorded error code; sensitive data (passwords, tokens, signing material) never included in provider requests  
**Required additional protection:** N/A — already enforced through DB re-evaluation and idempotency; test verification uses local adapters only  
**Potential security impact:** If provider behavior differs between test and production, could cause unexpected sends or failures — mitigated by test doubles/local adapters; production credentials not used in verification; error code classification (retryable vs permanent)  
**Required verification:** Test doubles/local adapters verify no real external side effects; provider outcome classification (succeeded/failed_retryable/permanently_failed/exhausted); error codes never include sensitive data  
**Residual limitations:** Beyond current isolated test environment — production provider behavior not simulated; documented as limitation (Step V)

#### T-17: Retry Under a Different Authorization Context
**Threat actor:** Job retried after authorization state change (membership revoked, account suspended, etc.)  
**Preconditions:** Job fails; retried later; authorization state has changed since original claim  
**Affected worker:** Due-work processor (retry is within same `runOnce()` or subsequent calls)  
**Affected job type:** All phases — especially retries phase  
**Existing protection:** Each retry re-validates from current DB state: `intent.status !== "failed_retryable"` check; `intent.lease_token !== leaseToken` stale check; `evaluateChannel()` re-evaluates from current DB state (registry policy, preferences, destinations); membership status and account status checked at execution time; `decideRetry()` from current `failedAttemptNumber` + `errorCode` + `recordedRetryable`  
**Required additional protection:** N/A — already re-validated on each retry  
**Potential security impact:** If authorization changed between original and retry, new authorization state is evaluated — old authorization does not persist  
**Required verification:** Retry with changed membership/account status → new status evaluated (e.g., MembershipSuspendedError if revoked; AccountSuspendedError if suspended)  
**Residual limitations:** Bounded staleness (S-15: 300s) — each retry re-validates from DB state

#### T-18: Cross-Tenant Batch Processing
**Threat actor:** Worker configured with broad institution scope processes another tenant's data  
**Preconditions:** Worker uses broad/invalid institution_id; claim function with wrong institution  
**Affected worker:** Due-work processor  
**Affected job type:** All phases — claim functions require institution_id  
**Existing protection:** Claim function predicates enforce institution binding; same error for nonexistent institution or no membership prevents enumeration (NV-23); `InstitutionAccessDeniedError` if user has no membership in requested institution  
**Required additional protection:** N/A — already enforced by function predicates  
**Potential security impact:** If exploited, could cause worker to process another tenant's notifications — blocked by function predicate denial (0 rows) and InstitutionAccessDeniedError  
**Required verification:** Claim function with another tenant's institution_id → 0 rows / InstitutionAccessDeniedError  
**Residual limitations:** Bounded staleness (S-15: 300s) — not claimed as replay prevention

#### T-19: Shared Mutable Worker Context
**Threat actor:** Pooled connection retains worker context for unrelated request  
**Preconditions:** Connection pool retains `SET LOCAL ROLE education_platform_restricted` between requests  
**Affected worker:** Due-work processor + any code sharing PostgreSQL connection pool  
**Affected job type:** All — if context from one run leaks to another  
**Existing protection:** `AsyncLocalStorage` scope (`requestDatabaseStorage`) per request; `SET LOCAL ROLE` auto-reset at commit/rollback; `scope.database = undefined` in `finishRequestDatabaseTransaction()`; next request fresh start via `onRequest` → `enterRequestDatabaseScope(newId)` + `beginRequestDatabaseTransaction()`; pool size 1 isolation confirmed (PP-01); 7 sequential reuse tests (L-01 to L-07) pass with no context leakage  
**Required additional protection:** N/A — already enforced by scope isolation and auto-reset  
**Potential security impact:** If context leaked, could cause unrelated request to have restricted role — blocked by per-request scope; `SET LOCAL ROLE` auto-reset; fresh start on each request  
**Required verification:** Sequential reuse tests (L-01 to L-07) → no context leakage; pool size 1 isolation (PP-01) → no bypass; concurrent tests (CY-01 to CY-08, CX-01 to CX-08) → independent contexts  
**Residual limitations:** Bounded staleness (300s, S-15) — not claimed as complete replay prevention or immediate revocation across all categories

#### T-20: Worker Connection Reuse
**Threat actor:** Physical connection reuse bypasses per-request context isolation  
**Preconditions:** Connection pool reuse with pool max=1 or pool size > 1  
**Affected worker:** Due-work processor (connection pool reuse)  
**Affected job type:** All — sequential or concurrent job execution through reused connections  
**Existing protection:** Pool size 1 isolation (PP-01) → per-request context isolation despite reuse; pool size 2 independence (PP-02) → independent contexts; queue fairness; 3 requests, 2 connections (PP-03) → failure isolation; no bypass observed  
**Required additional protection:** N/A — already enforced by pool isolation  
**Potential security impact:** If bypass observed, could cause cross-request context leakage — confirmed no bypass in all pool isolation tests  
**Required verification:** Pool size 1 (PP-01) → isolated per-request context; pool size 2 (PP-02) → independent contexts; pool pressure (PP-03) → no bypass  
**Residual limitations:** Bounded staleness (S-15: 300s) — isolation verified; not claimed as real-time measurement

#### T-21: Accidental Inheritance of HTTP Request Context
**Threat actor:** Worker accidentally inherits request-scoped context from originating API call  
**Preconditions:** Background worker started from API handler; inherits request transaction/client/context  
**Affected worker:** None identified — due-work worker is poll-based with no request context inheritance  
**Affected job type:** N/A — worker has no request context pathway  
**Existing protection:** Worker is independent poll-based loop; `withRestrictedWorkerRole()` establishes its own transaction-bound context; no HTTP request context pathway exists for due-work worker; `education_platform_runtime` identity observed under restricted role (not request identity)  
**Required additional protection:** N/A — architecture prohibits request context inheritance  
**Potential security impact:** None — no inheritance pathway exists  
**Required verification:** Worker code review confirms no request context dependency; `withRestrictedWorkerRole()` establishes isolated context  
**Residual limitations:** None

#### T-22: Unauthorized Privileged Database Function Invocation
**Threat actor:** Worker invoking function with elevated privileges beyond approved scope  
**Preconditions:** Worker attempts to invoke function with parameters beyond approved scope  
**Affected worker:** Due-work processor (all function calls go through `app_security` SECURITY DEFINER functions)  
**Affected job type:** All — due-work function calls  
**Existing protection:** All worker function calls go through `app_security` SECURITY DEFINER functions with `SET LOCAL ROLE education_platform_restricted`; function inputs validated (UUID parameters, ISO timestamptz, integer counts); no dynamic SQL with unvalidated inputs; RLS policies enforce per-tenant, per-user binding; NOINHERIT role attribute + limited privileges (S-07, S-13)  
**Required additional protection:** N/A — already enforced by function input validation + RLS + restricted role  
**Potential security impact:** If exploited, could cause function to perform beyond approved scope — blocked by input validation (UUID regex, format checks) + RLS + NOINHERIT  
**Required verification:** Function call with invalid parameters → specific error (e.g., InvalidInstitutionContextError for missing/invalid UUID); RLS enforces binding; NOINHERIT prevents role propagation  
**Residual limitations:** Bounded staleness (S-15: 300s) — input validation is strict

#### T-23: Unauthorized Access to Queued Job Payloads
**Threat actor:** Worker or process reading job payloads without proper authorization  
**Preconditions:** Reader has database access but not proper lease token or institution scope  
**Affected worker:** Any reader of `notification_delivery_intents`, `notification_delivery_attempts`, due work tables  
**Affected job type:** All — payload fields in due work and delivery tables  
**Existing protection:** RLS policies on all affected tables enforce per-tenant, per-user binding (59 RLS-enabled tables; 221 of 226 policies integrate with trusted readers); `validated_membership_institution()` binds user+membership+institution; `app_security.application_user_id()` self-referencing guard; same error for nonexistent institution or no membership prevents enumeration  
**Required additional protection:** N/A — already enforced by RLS on all tables  
**Potential security impact:** If read without proper authorization, RLS returns 0 rows; no data exposed without valid membership binding  
**Required verification:** RLS on delivery intents/attempts with unauthorized context → 0 rows; same error for nonexistent institution prevents enumeration  
**Residual limitations:** Bounded staleness (S-15: 300s) — RLS policies are PERMISSIVE USING; not claimed as immediate revocation

### Threat Actor Distinctions

1. **Malicious external application user:** No applicable pathways in current architecture — all worker operations go through restricted role + lease token + institution scope. No user-administering or role-assigning capabilities in worker paths.

2. **Legitimate user with insufficient permissions:** Denied by RLS and function predicates (same error for nonexistent institution or no membership prevents enumeration). Specific errors thrown (AccountNotLinkedError, InstitutionAccessDeniedError, MembershipInvitedError, MembershipSuspendedError, MembershipArchivedError, AccountInvitedError, AccountSuspendedError, AccountDeactivatedError).

3. **Manipulated or untrusted job payload:** Payload fields treated as untrusted until validated through authorization verification (Step G). Parsing success is not authorization success. Idempotency key `intent:attempt` is server-derived. Provider calls only after DB state re-evaluation.

4. **Ordinary SQL execution under restricted worker or runtime privileges:** All worker SQL executes through `withRestrictedWorkerRole()` → `education_platform_restricted` role + RLS policies. No unrestricted execution paths. Function inputs validated. NOINHERIT role attribute prevents propagation.

5. **Compromised trusted job issuer:** The `due-work` processor is the authoritative job issuer; its trust boundary is the lease token + institution_id + claim function predicates. If the processor itself is compromised, broader system security concerns apply (outside Prompt 19 scope). Prompt 19 does not claim protection against a fully compromised trusted process.

6. **Compromised worker process:** All function inputs validated (UUID regex, ISO timestamptz format, integer bounds); RLS policies enforce per-tenant binding; NOINHERIT role attribute; `SET LOCAL ROLE` auto-cleared at commit/rollback. Compromised worker can only perform within the narrow privilege set of `education_platform_restricted` role + function EXECUTE grants.

### Threat Model Preservation

The Prompt 15 threat model is preserved:
- All Prompt 15 security guarantees remain intact (trusted context foundation)
- Context integrity mechanism preserved (establishment → consumption → termination)
- Context provenance and integrity_hash maintained
- Fail-closed behavior maintained throughout all transaction boundaries
- 300s bounded staleness (S-15) documented and verified
- No claimed complete replay prevention or immediate revocation unless actual evidence establishes it

### Residual Limitations Summary

All documented threats have residual limitations noted as "Bounded staleness (300s, S-15)" unless already addressed by the existing architecture. These are:
- Not claimed as complete replay prevention or immediate revocation across all four categories (active/inactive/suspended/deactivated)
- Not claimed as real-time measurement or complete staleness elimination
- Transaction commit reflects authorization state at commit time
- No immediate revocation claimed unless actual evidence establishes it

All residual limitations are documented and verified within the established architecture. No new protections are claimed beyond what the existing architecture enforces.