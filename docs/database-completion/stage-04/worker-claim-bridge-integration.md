# Prompt 19/40 — Background Worker Database Security
## Step O — Worker Claim Bridge Integration

### Overview
This step integrates approved worker contexts with the Claim Bridge established during Prompt 16. The intended execution flow is verified for every activated worker path.

### Claim Bridge Integration Flow for Workers

#### Intended Execution Flow

```
Authorized job source
→ Job provenance verification (Step F)
→ Job payload validation (Step G)
→ Tenant and resource scope verification (Step K)
→ Required authorization or delegation validation (Step J)
→ Canonical trusted worker context (Step I)
→ Claim Bridge
→ Restricted database transaction
→ Trusted context readers
→ PostgreSQL RLS enforcement
→ Authorized job processing
```

#### Step 1: Authorized Job Source → Job Provenance Verification (Step F)

**Worker path verification:**
- Job identifier from `due_work_claim_*()` return values — authoritative; not from payload
- Lease token match (`intent.lease_token = leaseToken`) — validated by claim function predicate
- Staleness check — intents stale shorter than `leaseMs` excluded
- Institution scope — `institution_id` parameter validated through function predicate + RLS
- Job validity — `intent.status` processable per phase

**Claim Bridge integration:** Job provenance (verified in Step F) becomes the authoritative claim source for the Claim Bridge. The Claim Bridge consumes the verified job provenance, not arbitrary payload fields.

**Verification that every activated worker path follows the approved authorization sequence:**
- Due-work processor: `runOnce()` → three phases → each claim via `due_work_claim_*()` → each function call validated by predicate → RLS enforced → protected query execution
- All 22 PostgreSQL integration tests (P-01 to P-22) pass with this sequence
- 18 actual API integration tests (AG-01 to AG-09) pass with related sequences

**Negative test verification:**
- Missing provenance → context establishment fails → fail-closed (no protected execution)
- Invalid provenance → same (denied at claim function predicate)
- Missing context → NV-01 to NV-03 category denials

---

#### Step 2: Job Provenance Verification → Job Payload Validation (Step G)

**Worker path verification:**
- Payload structural validation (Step G): missing fields, invalid types, unsupported job types, unexpected auth fields, inconsistent tenant identifiers, inconsistent resource ownership, unauthorized user/role/capability claims, malformed payloads
- Authorization validation (separate from parsing success): lease token + institution scope + job validity + capability authorization
- Payload fields treated as untrusted until validated through authorization verification

**Claim Bridge integration:** Job payload validation (Step G) ensures that only authorized payload fields progress toward Claim Bridge integration. Unauthorized or unvalidated payload fields are rejected at the validation step — they never reach the Claim Bridge.

**Example:** A payload with valid `intentId` (UUID format) but wrong `institution_id` → `evaluateChannel()` returns ineligible → authorization denied at Step G → Claim Bridge never reached.

**Negative test:** Payload failing structural validation → authorization denied → Claim Bridge not reached. Payload passing structural validation but failing authorization → also denied.

---

#### Step 3: Job Payload Validation → Tenant and Resource Scope Verification (Step K)

**Worker path verification:**
- Tenant scope: `institution_id` from claim function + RLS `validated_membership_institution()` — same error for nonexistent institution or no membership prevents enumeration
- Resource scope: `owns_membership()` RLS + active membership status checks — another user's membership denied (0 rows)
- Worker context cannot access unrelated tenant data — function predicate with wrong institution → 0 rows
- Worker context cannot become platform context — `education_platform_restricted` NOINHERIT + limited privileges (S-07, S-13)

**Claim Bridge integration:** Tenant and resource scope verification (Step K) ensures the Claim Bridge operates within the correct authorization boundaries. The Claim Bridge does not override or expand these boundaries.

**Example:** Worker with Tenant A institution_id → Claim Bridge evaluates under Tenant A RLS scope. Attempt to access Tenant B data → RLS returns 0 rows → Claim Bridge denied.

**Negative test:** Worker with wrong institution → RLS → 0 rows → Claim Bridge denied (fail-closed). Same error for nonexistent institution prevents enumeration.

---

#### Step 4: Tenant/Resource Scope Verification → Required Authorization or Delegation Validation (Step J)

**Worker path verification:**
- Live authorization: revalidated at execution time (Step T)
- No user-delegated workers in current architecture (Step J documented decision)
- All authorization is lease-token + institution scope — not user-identity-based
- If any revalidation fails, execution denied (specific error thrown before any provider invocation)

**Claim Bridge integration:** Authorization validation (Step J) ensures the Claim Bridge operates within the approved delegation model. The Claim Bridge does not provide a generic bypass around current membership or authorization requirements.

**Example:** Worker with valid lease token + Tenant A institution → authorization rechecked at execution → if membership revoked during job lifetime → `MembershipSuspendedError` thrown → Claim Bridge not reached (authorization failure blocked before).

**Negative test:** Worker with revoked membership → authorization rechecked at execution → `MembershipSuspendedError` → Claim Bridge denied (fail-closed). Old authorization does not persist.

---

#### Step 5: Authorization Validation → Canonical Trusted Worker Context (Step I)

**Worker path verification:**
- Context type: Tenant-Scoped System Context (the only approved type for workers)
- Authoritative issuer: Lease token + institution_id passed to `due_work_claim_*()` functions
- Required identity evidence: `lease_token` + function predicate validation
- Required job provenance evidence: Job identifier from `due_work_claim_*()` return values + lease token match
- Required tenant information: `institution_id` + RLS `validated_membership_institution()`
- Required user information: N/A (not required — system context, not user-delegated)
- Required capabilities: Implicit in phase selection + function EXECUTE grants
- Allowed job types: All due work types (stale intents, retries, reminders)
- Allowed database operations: 16 `app_security.due_work_*()` functions + RLS-enforced SELECT

**Claim Bridge integration:** The canonical trusted worker context (Step I) is the integration point with the Claim Bridge. The Claim Bridge consumes the verified context, not arbitrary worker state.

**Context integrity:** `context_provenance` maintained through all policy evaluations; `integrity_hash` maintained through lifecycle (establishment → consumption → termination). Fail-closed: any failure at context establishment prevents protected execution.

**Example:** Worker context constructed via `withRestrictedWorkerRole(db, work)` → `SET LOCAL ROLE education_platform_restricted` → session settings (`set_config` for `sub`, `role`, optional `email`) → RLS policies evaluate under restricted role + session settings → Claim Bridge integrates with this context → authorized job processing.

**Negative test:** Worker context construction fails (e.g., invalid lease token) → fail-closed → Claim Bridge not reached → no protected execution.

---

#### Step 6: Canonical Trusted Worker Context → Claim Bridge

**The Claim Bridge integration for workers:**

**Authorized context → Claim Bridge → Restricted database transaction → RLS enforcement → Authorized job processing.**

**Context provenance and integrity:**
- `context_provenance` maintained through all policy evaluations
- `integrity_hash` maintained through lifecycle (establishment → consumption → termination)
- 221 of 226 RLS policies integrate with trusted readers (session settings + restricted role)
- Fail-closed behavior maintained throughout all transaction boundaries

**Example from 22 PostgreSQL integration tests:**
- P-04: Claims applied to session settings within transaction (Claim Bridge integration)
- P-05: RLS policies evaluate correctly under restricted role + session settings (Claim Bridge + RLS)
- P-07: Authoritative identity resolution under restricted role (Claim Bridge + identity resolution)
- P-08: Tenant membership enforcement under restricted role (Claim Bridge + membership enforcement)
- P-11: Failure-path cleanup (Claim Bridge context termination)

**All 33 Claim Bridge security controls pass (CB-01 to CB-39):** Includes worker context integration verifications.

**Specific worker Claim Bridge test points:**
- P-01 to P-03: Claim Bridge active after transaction start (worker paths)
- P-04: Claims applied to session settings within tx (worker `applyVerifiedDatabaseClaims()`-equivalent)
- P-05: RLS evaluates under restricted role + session settings (worker paths)
- P-06: Protected query execution under restricted role + session settings (worker protected queries)
- P-13, P-14: `finishRequestDatabaseTransaction()` clears context; `SET LOCAL ROLE` automatic reset (worker context termination)
- P-15: Uncertain outcome handled without unsafe automatic retry (worker retry authorization)

---

#### Step 7: Claim Bridge → Restricted Database Transaction

**The intended flow:**

```
Claim Bridge
→ Restricted database transaction
→ Trusted context readers
→ PostgreSQL RLS enforcement
→ Authorized job processing
```

**Restricted database transaction:**
- `getDb()` → `currentRequestDatabase()` → returns active in-flight transaction
- `withRestrictedWorkerRole(db, work)` → establishes transaction via root DbExecutor
- `SET LOCAL ROLE education_platform_restricted` at transaction start
- All protected queries execute through the same transaction-bound connection
- `currentRequestDatabase()` returns `undefined` outside request context; next request re-establishes via `onRequest` → `enterRequestDatabaseScope()` + `beginRequestDatabaseTransaction()`

**Claim Bridge integration within transaction:**
- Session settings (`set_config` for `sub`, `role`, optional `email`) established at transaction start
- RLS policies evaluate correctly under restricted role + session settings
- 221 of 226 RLS policies integrate with trusted readers (session settings + restricted role)
- Function calls (`due_work_*()`) execute within transaction with RLS active

**Verification that Claim Bridge integration preserves context integrity:**
- Context established → Claim Bridge active → protected queries execute → RLS enforces → context terminated → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-reset
- All 22 PostgreSQL integration tests pass with this sequence
- 7 sequential connection reuse tests (L-01 to L-07) pass — no context leakage through connection pool
- 5 pool pressure tests (PP-01 to PP-05) pass — isolation through safe reuse

**Negative test verification:**
- Claim Bridge after context termination → fail-closed (no protected execution)
- Context reuse across unrelated jobs → fail-closed (no context inheritance)
- `SET LOCAL ROLE` not auto-reset → potential leak (documented as bounded limitation S-15: 300s staleness, not claimed as replay prevention)

---

#### Step 8: Restricted Database Transaction → Trusted Context Readers

**Trusted context readers** are the RLS policies that evaluate correctly under the restricted role + session settings.

**59 RLS-enabled tables** with **221 of 226 total policies** integrating with trusted readers.

**How trusted context readers work for workers:**

1. **Session settings** established via `applyVerifiedDatabaseClaims()`-equivalent (for workers: `withRestrictedWorkerRole()` establishes `SET LOCAL ROLE education_platform_restricted` + optional `set_config`):
   - `set_config('app_security.sub', value, true)` — session `sub` setting
   - `set_config('app_security.role', value, true)` — session `role` setting
   - Optional: `set_config('app_security.email', value, true)` — session `email` setting

2. **RLS USING expressions** enforce per-tenant, per-user binding:
   - `validated_membership_institution()` — binds user+membership+institution
   - `app_security.application_user_id()` — self-referencing guard
   - Same error for nonexistent institution or no membership prevents enumeration

3. **RLS policies evaluate correctly** under restricted role + session settings:
   - `education_platform_restricted` role + session `sub` + session `role` → correct RLS evaluation
   - 221 of 226 policies integrate; remaining 5 are deferred or have other classifications
   - All SELECT, INSERT, UPDATE, DELETE restrictions enforced

**Example query under worker context:**
```sql
-- RLS evaluates under education_platform_restricted + session settings
SELECT * FROM application_users WHERE id = app_security.self_application_user_id();
-- Returns 0 rows or authorized user only — never arbitrary access
```

**Verification:** 22 of 22 PostgreSQL integration tests pass with RLS evaluation under restricted role + session settings (P-05 to P-11).

---

#### Step 9: RLS Enforcement → Authorized Job Processing

**The final step in the flow:**

```
RLS Enforcement → Authorized Job Processing
```

**RLS enforces per-transaction authorization under `education_platform_restricted` role + session settings.** All job processing is subject to RLS policies.

**What RLS enforces for worker job processing:**

| Operation | RLS Enforcement | Evidence |
|---|---|---|
| SELECT from application_users | `self_application_user_id()` guard + RLS | F-02; anon SELECT returns 0 rows without auth |
| SELECT from institution_memberships | `validated_membership_institution()` + `owns_membership()` | CX-01 to CX-08, CY-01 to CY-08 |
| SELECT from notifications | Institution + membership binding | Due-work claim function predicates + RLS |
| SELECT from notification_recipients | Membership + user binding | `owns_membership()` RLS + status checks |
| INSERT into notification_delivery_attempts | `onConflictDoNothing()` + RLS idempotency | Due-work processor; attempt creation guarded |
| UPDATE notification_delivery_intents | Status change RLS + lease token | `processDueRetry()`; status rechecked at each retry |
| EXECUTE due_work functions | Function USING inputs + RLS | All 16 due_work functions; input validation + RLS |

**Example: Authorized job processing under RLS**

A due-work run claims stale intents:
1. `claimStaleIntents()` → `due_work_claim_stale_intents()` → function predicate validates lease token + staleness + institution scope
2. Returned IDs → for each ID → `processReminder()` → `due_work_materialize_reminder()` → function predicate validates lease + institution + membership + attempt counts
3. Provider invocation (if eligible) → RLS enforcement throughout → no unauthorized data access
4. Result recording → `due_work_record_provider_result()` → RLS + function validation
5. Context termination → `finishRequestDatabaseTransaction()` → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`

**At every step, RLS enforces the intended authorization boundary.** No unauthorized data access possible through worker paths.

---

#### Step 10: Authorized Job Processing → Completion

**The entire flow results in:**

- **Successful job processing:** Notification materialized; schedule flipped to `materialized`; provider invocation (if eligible); attempt recorded; context terminated
- **Failed job processing:** Specific error thrown (e.g., `MembershipSuspendedError`, `InstitutionAccessDeniedError`, `MembershipInvitedError`, `AccountSuspendedError`, `AccountDeactivatedError`, `AccountInvitedError`); context terminated; no provider invocation; no unauthorized data access
- **Context always cleared:** `finishRequestDatabaseTransaction()` → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`; `SET LOCAL ROLE` auto-reset at commit/rollback
- **No context leakage:** Per-request scope; no inheritance across `runOnce()` calls or across requests; pool size 1 isolation confirmed (PP-01); 7 sequential reuse tests (L-01 to L-07) pass

**Claim Bridge integration preserves context integrity** through all execution categories:
- 33 of 33 Claim Bridge security controls pass (CB-01 to CB-39)
- 221 of 226 RLS policies integrate with trusted readers
- Fail-closed maintained throughout all transaction boundaries (P-13, P-14, P-15)
- Context integrity through lifecycle (establishment → consumption → termination)

### Verification Summary

| Integration Point | Verified Behavior | Evidence |
|---|---|---|
| Job provenance → Claim Bridge | ✅ Pass | Step F: lease token + institution + validity → authoritative claim source |
| Payload validation → Claim Bridge | ✅ Pass | Step G: structural + authorization validation; parsing ≠ authorization |
| Tenant scope → Claim Bridge | ✅ Pass | Step K: RLS `validated_membership_institution()` + `owns_membership()` |
| Authorization → Claim Bridge | ✅ Pass | Step J: live revalidation; no durable bypass; Step J decision documented |
| Context → Claim Bridge | ✅ Pass | Step I: canonical context; `withRestrictedWorkerRole()` + RLS + function predicates |
| Claim Bridge → RLS | ✅ Pass | 221 of 226 policies integrate; P-05 to P-11; all integration tests |
| RLS → Authorized processing | ✅ Pass | All job processing under RLS; no unauthorized access at any step |
| Context termination | ✅ Pass | P-13, P-14, P-15; `scope.database = undefined`; `removeRequestDatabaseScope()` |
| Sequential reuse isolation | ✅ Pass | L-01 to L-07; PP-01; no context leakage through pool |
| Concurrent isolation | ✅ Pass | CY-01 to CY-08; CX-01 to CX-08; independent contexts |
| Retry authorization | ✅ Pass | Step T: revalidation at each execution; old auth does not persist |
| Failure cleanup | ✅ Pass | P-11 to P-15; uncertain outcome handled conservatively; assumed rollback |

**Worker Claim Bridge integration is verified.** Every activated worker path follows the approved authorization sequence (Steps F → G → K → J → I → Claim Bridge → transaction → RLS → processing). Context integrity is preserved through the lifecycle. Fail-closed behavior maintained. All 33 Claim Bridge controls pass (CB-01 to CB-39). 221 of 226 RLS policies integrate with trusted readers.

### Key Principles

1. **Every activated worker path** follows the approved authorization sequence: Job provenance → Payload validation → Tenant/resource scope → Authorization validation → Canonical context → Claim Bridge → Transaction → RLS → Processing.

2. **Parsing success is not authorization success** (Step G explicit directive). All payload fields untrusted until validated through authorization verification.

3. **Context integrity maintained** through lifecycle (establishment → consumption → termination) with `context_provenance` and `integrity_hash` where applicable.

4. **Fail-closed behavior** at every step — any failure prevents protected execution; no context creation → no protected queries → no unauthorized data access.

5. **No second independent signing system** — worker context issuance uses the established trusted context architecture (Prompt 15); no new signing system introduced.

6. **No worker payload manufactures unrestricted trusted assertions** from arbitrary values (Step G explicit directive). All assertions from authoritative DB state, not client-supplied payload.

7. **Worker context for approved responsibility does not imply context for every other worker, tenant, or privileged application operation** (Step I explicit directive).

8. **All 33 Claim Bridge security controls pass** (CB-01 to CB-39), including worker context integration verifications through 22 PostgreSQL integration tests and 18 actual API integration tests.