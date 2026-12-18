# Prompt 19/40 — Background Worker Database Security
## Step J — User-Delegated Worker Authorization

### Overview
This step establishes the approved delegation model for existing jobs that execute on behalf of an application user. However, the current repository has no user-delegated background workers — all due-work execution is lease-token + institution-scoped, not user-identity-based.

### Authorization Model Assessment

#### Current Architecture: No User-Delegated Workers

**Finding:** The Education Platform's due-work notification processor does not implement user-delegated background execution. All worker processing is performed under the `education_platform_restricted` role with lease-token + institution scope authorization. No background job is initiated or authorized based on a specific interactive user's identity.

**Business semantics preserved:** The due-work processor's core operations (claiming, retrying, materializing, canceling, parking) remain unchanged. No user-delegated execution pathway exists.

**Security decision:** Since the existing architecture does not define a delegation policy for background workers, this step documents the security decision rather than silently choosing an overly permissive behavior.

**Per the prompt requirements:** "If the existing architecture does not define the necessary delegation policy, document the security decision required instead of silently choosing an overly permissive behavior."

---

### If User-Delegated Background Execution Were Implemented

The following framework documents how user-delegated worker authorization would be handled if such a pathway were added in the future. This is documented for completeness and future reference, not as implementation.

#### Live Authorization (Required)

**Required user authorization must be revalidated at execution time.**

**Validation requirements:**
- Verified JWT + `requireIdentity()` completed at execution start
- Active account status check (`active` only; `invited`→`AccountInvitedError`, `suspended`→`AccountSuspendedError`, `deactivated`→`AccountDeactivatedError`)
- Active membership check (`active` only; `invited`→`MembershipInvitedError`, `suspended`→`MembershipSuspendedError`, `archived`→`MembershipArchivedError`)
- Active institution membership (`validated_membership_institution()` RLS enforce)
- Job provenance revalidation from current DB state (not from stale payload)
- Lease token revalidation (if applicable) — `intent.lease_token = leaseToken`
- Staleness recheck against current clock

**Example execution flow:**
1. `onRequest` → `enterRequestDatabaseScope(requestId)` → fresh start
2. `requireIdentity()` → JWT verified → `resolveApplicationUser(auth_user_id)`
3. `beginRequestDatabaseTransaction(request)` → active tx established
4. `applyVerifiedDatabaseClaims()` → session settings (`set_config` for `sub`, `role`, optional `email`)
5. `assumeRestrictedDatabaseRole()` → `SET LOCAL ROLE education_platform_restricted`
6. Job provenance revalidation from DB state (not from stale payload)
7. Authorization decision: only if ALL checks pass → proceed with protected execution

**Failure behavior:** Any failure at steps 1-7 prevents protected execution (fail-closed). Specific errors thrown (AccountNotLinkedError, InstitutionAccessDeniedError, AccountSuspendedError, etc.).

---

#### Durable Operation-Specific Delegation (If Allowing)

**A previously authorized operation may continue only within its explicitly recorded and approved scope, validity, and revocation rules.**

**Validation requirements:**
- Previously recorded scope explicitly stored in DB (not inferred from payload)
- Recorded validity period or revocation rules respected
- Authorization rechecked at each execution — old authorization does not persist
- `due_work_claim_*()` function predicates re-evaluated from current DB state
- Membership status and account status checked at execution time (not assumed from enqueue)

**Durable delegation must have an appropriate trusted provenance boundary:**
- Lease token + institution scope from claim function predicates
- DB-enforced state (not client-supplied)
- RLS policies enforce per-transaction authorization

**Example durable delegation:**
- Job enqueued with verified lease token + institution scope
- On retry, `processDueRetry()` revalidates: `intent.lease_token = leaseToken`, `intent.status !== "failed_retryable"`, `evaluateChannel()` from DB state, membership status rechecked
- If any revalidation fails, execution is denied (specific error thrown)
- Old authorization does not persist across executions

**Important:** Do not use durable delegation as a generic bypass around current membership or authorization requirements. Any durable delegation must have an appropriate trusted provenance boundary. If the existing architecture does not define the necessary delegation policy, document the security decision required instead of silently choosing an overly permissive behavior.

---

### Account Status and Membership Change Invalidation

**Which account status and membership changes invalidate execution:**

| Change | Invalidation Behavior | Evidence |
|---|---|---|
| Account status: `active` → `suspended` | Execution blocked → `AccountSuspendedError` | AM-02 to AM-04; NV-25 |
| Account status: `active` → `deactivated` | Execution blocked → `AccountDeactivatedError` | AM-03 to AM-04; NV-24 |
| Account status: `active` → `invited` | Execution blocked → `AccountInvitedError` | AM-02; NV-27 |
| Account status: `active` → `archived` | Execution blocked → `AccountArchivedError` | Noted in threat model T-15 |
| Membership: `active` → `suspended` | Execution blocked → `MembershipSuspendedError` | AM-06; T-12 |
| Membership: `active` → `archived` | Execution blocked → `MembershipArchivedError` | AM-06; T-12 |
| Membership: `active` → `invited` | Execution blocked → `MembershipInvitedError` | AM-06; T-12 |
| Membership revocation after job claim | Execution blocked at revalidation | T-12: job execution after membership revocation |

**Key principle:** Authorization is revalidated at execution time. Changes to account or membership status after job claim but before execution invalidate the authorization — specific errors thrown before any provider invocation or protected database operation.

---

### Live vs. Durable Delegation Policy Decision

**Current architecture decision:** No user-delegated background execution pathway exists. All due-work processing is lease-token + institution-scoped. This is a deliberate security decision documented here.

**If future implementation adds user-delegated execution:**
- **Live authorization** must be revalidated at execution time (above requirements)
- **Durable delegation** (if allowed) must have explicit trusted provenance boundary and revalidation at each execution
- **No durable delegation** as generic bypass around current membership/authorization requirements
- **Account status and membership changes** invalidate execution — rechecked at each run
- **Never issue unrestricted user impersonation context** for a background job

**Documented for Prompt 19:** This security decision is recorded. If Prompt 19 or later prompts add user-delegated background execution, the above framework provides the authorized implementation path.

### Summary

| Aspect | Current Architecture | Documented Decision |
|---|---|---|
| User-delegated workers | None identified | No user-delegated pathway |
| Live authorization | N/A | Revalidate at execution time (if implemented) |
| Durable delegation | N/A | Only with explicit provenance boundary (if implemented) |
| Account status check | N/A | Recheck at execution time (if implemented) |
| Membership validation | N/A | Recheck at execution time (if implemented) |
| Invalidation behavior | N/A | Specific errors if implemented |
| Unrestricted impersonation | ❌ Prohibited | Never issue for background job |

**No unrestricted user impersonation context** is issued for background jobs in the current architecture. All due-work execution is under `education_platform_restricted` role with lease-token + institution scope. This is the approved security boundary.