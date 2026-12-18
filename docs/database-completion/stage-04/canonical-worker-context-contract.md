# Prompt 19/40 — Background Worker Database Security
## Step I — Canonical Worker Context Contract

### Overview
This step extends the context types established during Prompt 15 and defines the actual trusted worker context variants needed by the repository. Only types required by existing functionality are included.

### Approved Worker Context Types

#### Context Type 1: Tenant-Scoped System Context

**Context purpose:** Process due notification work for a specific tenant without acting as a specific interactive user. The worker derives tenant authority from approved job provenance and system responsibility.

**Authoritative issuer:** Lease token + institution_id passed to `due_work_claim_*()` functions. The claim function predicates enforce the authoritative ownership relationship chain. No separate user identity required.

**Required identity evidence:** 
- `lease_token` parameter — proved via claim function predicate against current claim state
- `institution_id` parameter — validated through `due_work_claim_*()` function predicate + RLS `validated_membership_institution()`
- Staleness check against injected clock (test) or real time (production)

**Required job provenance evidence:** 
- Valid job identifier from `due_work_claim_*()` return values
- Lease token match (`lease_token` parameter must match current claim state)
- `FOR UPDATE SKIP LOCKED` — proves current claim ownership

**Required tenant information:** `institution_id` parameter from claim function — authoritative source of tenant scope. The institution must match the user's active membership via RLS `validated_membership_institution()`.

**Required user information:** N/A — not required. This is a system-context, not user-delegated. All authorization is through lease token + institution scope.

**Required delegation information:** N/A — not applicable. This is a system context, not a delegation.

**Required capabilities:** Implicit in the phase selection:
- `uncertain` phase: claim stale intents via `due_work_claim_stale_intents()`
- `retries` phase: claim and process retries via `due_work_claim_retries()` + `processDueRetry()`
- `reminders` phase: claim and process reminders via `due_work_claim_reminders()` + `processReminder()`

**Allowed job types:** All due work job types (stale intents, retries, reminders). No other job types accepted.

**Allowed database operations:** 
- SELECT via `due_work_claim_*()` function calls
- EXECUTE on 16 `app_security.due_work_*()` functions
- RLS-enforced SELECT on application tables (application_users, institution_memberships, institutions, notification_recipients, notifications)
- INSERT on `notification_delivery_attempts` (idempotent, `onConflictDoNothing()`)
- Function calls for state changes (cancel, reschedule, materialize, park, release, ensure, reserve)

**Context validity requirements:**
- Lease token must be current (not expired: `lease_until` > injected clock)
- Institution scope must match authorized membership (function predicate + RLS)
- Job must be processable per claim function predicate (staleness, claim state, claim ownership)
- Context terminates after `runOnce()` execution — `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`

**Context integrity requirements:**
- `context_provenance` maintained through all policy evaluations
- `integrity_hash` — not separately implemented for workers; the existing Claim Bridge integrity mechanisms apply (Step O)
- Fail-closed: any failure at context establishment prevents protected execution

**Context lifetime:** Self-contained within `runOnce()` transaction. Established at transaction start via `withRestrictedWorkerRole()`; terminated at transaction completion (`finishRequestDatabaseTransaction()` → `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`).

**Context consumption mechanism:** `withRestrictedWorkerRole(db, work)` → `tx.execute(sql`SET LOCAL ROLE education_platform_restricted`)` → protected queries → function calls → transaction completion → context cleanup.

**Context termination requirements:** 
- `scope.database = undefined` in finally block of `finishRequestDatabaseTransaction()`
- `removeRequestDatabaseScope(requestId)` — removes scope by request ID
- `SET LOCAL ROLE` auto-reset at commit/rollback (PostgreSQL session-level)

**Prohibited authorization expansion:**
- Access to unrelated tenant data (function predicate returns 0 rows for wrong institution)
- Platform-wide administrative authority (`education_platform_restricted` has NOINHERIT + limited privileges; S-07, S-13)
- User administration (worker has no user identity context)
- Role assignment (worker has no role claim acceptance pathway)
- Modifying job types, ownership, or unrelated job records

**Where binding applies:**
- Worker responsibility: due-work processing (claim, retry, materialize, cancel, park)
- Job identity: lease token + claim function return values
- Job type: phase selection (uncertain/retries/reminders)
- Authorized tenant: `institution_id` from claim function + RLS `validated_membership_institution()`
- Authorized operation: phase-appropriate due-work function call
- Intended execution environment: transaction-bound via `withRestrictedWorkerRole()`; no request context inheritance

---

#### Context Type 2: User-Delegated Context (Not Currently Implemented)

**Context purpose:** N/A — no background job in the current architecture is initiated or authorized based on a specific interactive user's identity. All due-work execution is lease-token + institution-scoped, not user-identity-based.

**Authoritative issuer:** N/A

**Required identity evidence:** N/A

**Required job provenance evidence:** N/A

**Required tenant information:** N/A

**Required user information:** N/A — not applicable; documented as security decision (Step J)

**Required delegation information:** N/A

**Required capabilities:** N/A

**Allowed job types:** N/A

**Allowed database operations:** N/A

**Context validity requirements:** N/A

**Context integrity requirements:** N/A

**Context lifetime:** N/A

**Context consumption mechanism:** N/A

**Context termination requirements:** N/A

**Prohibited authorization expansion:** N/A

**Where binding applies:** N/A

**Note:** If user-delegated background execution is required in the future, it would require explicit architecture addition with its own authorization contract. Per the prompt requirements: "If the existing architecture does not define the necessary delegation policy, document the security decision required instead of silently choosing an overly permissive behavior."

---

#### Context Type 3: Explicitly Authorized Platform Operational Context (Not Currently Implemented as Separate Type)

**Context purpose:** N/A — no background job in the current architecture requires platform-wide coordination or cross-tenant data access beyond the approved tenant-scoped processing. The due-work processor operates within tenant-scoped boundaries only.

**Authoritative issuer:** N/A

**Required identity evidence:** N/A

**Required job provenance evidence:** N/A

**Required tenant information:** N/A — worker operates within authorized tenant scope only

**Required user information:** N/A

**Required delegation information:** N/A

**Required capabilities:** N/A — platform operational execution is deferred to Prompt 18 Step N/O (not active in Prompt 17)

**Allowed job types:** N/A

**Allowed database operations:** N/A

**Context validity requirements:** N/A

**Context integrity requirements:** N/A

**Context lifetime:** N/A

**Context consumption mechanism:** N/A

**Context termination requirements:** N/A

**Prohibited authorization expansion:** N/A — do not automatically reuse interactive platform administrator context; do not introduce wildcard tenant authorization as universal solution; do not grant platform-level workers unrestricted modification access to unrelated tables (Step L)

**Where binding applies:** N/A — documented as limitation for future Prompt 19 scope

**Note:** Legitimate platform operational execution boundaries are documented (Step L) but not actively enforced in the current worker architecture. The due-work processor operates within tenant-scoped boundaries only.

---

### Context Integration with Claim Bridge

**Step O — Worker Claim Bridge Integration** (referenced but not implemented in this step):

The intended execution flow for all worker contexts:

```
Authorized job source
→ Job provenance verification (Step F)
→ Job payload validation (Step G)
→ Tenant and resource scope verification (Step K)
→ Required authorization or delegation validation (Step J)
→ Canonical trusted worker context (this step)
→ Claim Bridge (Step O)
→ Restricted database transaction
→ Trusted context readers
→ PostgreSQL RLS enforcement
→ Authorized job processing
```

**Where relevant, the context is bound to the intended:**
- Worker responsibility: due-work processing
- Job identity: lease token + claim function return values
- Job type: phase selection
- Authorized tenant: `institution_id` + RLS enforcement
- Authorized operation: phase-appropriate function call
- Intended execution environment: transaction-bound connection

**Do not create a generic system context** that can authorize every application database operation.

**Do not allow missing user identity to automatically generate a privileged system identity.**

**Do not allow worker payloads to select their own authorization class** without trusted validation (Step G: payload fields treated as untrusted until validated).

### Context Contract Summary Table

| Requirement | Tenant-Scoped System Context | User-Delegated Context | Platform Operational Context |
|---|---|---|---|
| Authoritative issuer | Lease token + institution_id | N/A | N/A |
| Identity evidence | lease_token + institution predicate | N/A | N/A |
| Job provenance | `due_work_claim_*()` return values | N/A | N/A |
| Tenant information | `institution_id` + RLS `validated_membership_institution()` | N/A | N/A |
| User information | N/A (not required) | N/A | N/A |
| Delegation information | N/A (system context) | N/A | N/A |
| Capabilities | Phase-appropriate due-work functions | N/A | N/A |
| Allowed job types | All due work types | N/A | N/A |
| Allowed database ops | 16 due_work functions + RLS SELECT | N/A | N/A |
| Context lifetime | `runOnce()` transaction | N/A | N/A |
| Context termination | `scope.database = undefined` + `removeRequestDatabaseScope()` | N/A | N/A |
| Prohibited expansion | No unrelated tenant/platform access | N/A | N/A |
| Claim Bridge integration | Step O (referenced) | N/A | N/A |

### Key Principles

1. **Only one approved context type** exists in the current architecture: the Tenant-Scoped System Context. All due-work execution uses this context.

2. **Context is transaction-local and self-contained.** `SET LOCAL ROLE education_platform_restricted` at transaction start; auto-cleared at commit/rollback. No persistence across `runOnce()` calls or across requests.

3. **No user identity required** — this is a system context, not user-delegated. All authorization is through lease token + institution scope.

4. **Context integrity through Claim Bridge** — Step O integrates worker contexts with the existing Claim Bridge established during Prompt 16. Context provenance and integrity_hash are maintained through the lifecycle.

5. **Fail-closed behavior** — any failure at context establishment prevents protected execution. No context leakage across transactions or workers.

6. **No generic system context** — the tenant-scoped system context is narrowly bound to due-work responsibilities. It cannot authorize every application database operation.

7. **Payload fields are untrusted** (Step G) — worker payloads cannot select their own authorization class without trusted validation. Context construction must consume validated provenance, not arbitrary payload values.

8. **Existing legitimate background functionality preserved** — the due-work processor's core operations (claiming, retrying, materializing, canceling, parking) remain unchanged; only the security boundaries are documented and verified.