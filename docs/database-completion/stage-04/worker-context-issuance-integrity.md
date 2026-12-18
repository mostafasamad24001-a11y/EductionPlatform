# Prompt 19/40 — Background Worker Database Security
## Step N — Worker Context Issuance and Integrity

### Overview
This step integrates worker context construction with the trusted context architecture established during Prompt 15. Worker context issuance must consume the appropriate trusted worker authority, validated job provenance, validated job type, verified tenant scope, verified resource scope, required user or delegation evidence, and required authorization state.

### Worker Context Issuance Integration

#### Integration with Prompt 15 Trusted Context Architecture

The worker context issuance integrates with the canonical trusted context established during Prompt 15 through the following mechanism:

**Trusted context types from Prompt 15:**
- **Tenant-scoped system context** (Step I: this is the only approved context type for workers)
- User-delegated context (not currently implemented for workers)
- Platform operational context (deferred to Prompt 18 Steps N/O)

**Worker context issuance consumes:**

1. **The appropriate trusted worker authority**
   - For due-work processor: lease token + `education_platform_restricted` role via `withRestrictedWorkerRole()`
   - Authority source: `app_security.due_work_claim_*()` function predicates (lease token + institution scope + staleness)
   - Not from client-supplied payload fields (Step G: payload treated as untrusted)
   - Not from JWT `subject` alone (requires `resolveApplicationUser()` authoritative resolution)
   - Not from decoded JWT contents (Step ID-04: only `subject` after `resolveApplicationUser()` acquisition acquires authorization significance)

2. **Validated job provenance**
   - Job identifier from `due_work_claim_*()` return values
   - Lease token match (`intent.lease_token = leaseToken`)
   - Job validity revalidation from current DB state (Step T: retry authorization)
   - Not from payload `intentId` alone (must be validated against DB state)

3. **Validated job type**
   - Phase selection (`uncertain`/`retries`/`reminders`) — production runs all; tests use subset
   - Channel validation via `evaluateChannel()` from DB state (registry + preferences + destinations)
   - Not from payload `channel` alone (must be re-evaluated from DB state)

4. **Verified tenant scope**
   - `institution_id` parameter from claim function + RLS `validated_membership_institution()`
   - Same error for nonexistent institution or no membership prevents enumeration (NV-23, NV-21)
   - Not from payload `institution_id` alone (must be validated through function predicate + RLS)

5. **Verified resource scope**
   - `owns_membership()` RLS + active membership status checks
   - Not from payload `membership_id` alone (must be validated through RLS + status checks)

6. **Required user or delegation evidence**
   - N/A — due-work processor has no user identity context (Step J)
   - All authorization is lease-token + institution scope
   - If user-delegated execution were added, would require live revalidation at execution time (Step J)

7. **Required authorization state**
   - `intent.status` must be processable (e.g., `failed_retryable` for retries phase)
   - Lease must not be expired (`lease_until` > injected clock)
   - `FOR UPDATE SKIP LOCKED` — current claim ownership
   - Not from payload `status` alone (must be revalidated from DB state)

#### Context Integrity Mechanism Preservation

**Where integrity-protected assertions are used, the following are preserved:**

| Assertion | Preserved From | Verification |
|---|---|---|
| Issuer | Prompt 15 trusted context architecture | Context establishment via `withRestrictedWorkerRole()` → `education_platform_restricted` |
| Audience | Not separately defined for workers | Worker context is self-contained; audience not applicable |
| Context version | Not implemented separately | Worker context version inherits from Prompt 15 architecture; not modified |
| Issuance time | `runOnce()` start time | Transaction-bound; recorded via `scope.requestId` + `enterRequestDatabaseScope()` |
| Expiration time | Lease `lease_until` + staleness check | `lease_until` > injected clock; `staleBefore = new Date(now.getTime() - leaseMs)` |
| Integrity verification | Claim function predicates + RLS policies | Function predicate SQL + RLS USING expression + session settings |
| Authorization scope | Lease token + institution scope + job validity | Combined; all three must pass for context to be valid |
| Job binding | Lease token + claim function return values | Lease token + job identifier from function; both validated |
| Tenant binding | `institution_id` + RLS `validated_membership_institution()` | Function predicate + RLS USING expression; both must pass |
| Operation binding | Phase-appropriate due-work function call | Phase selection + function EXECUTE grants; both must pass |

**Do not introduce a second independent signing system** without an evidence-based architectural requirement.

**Do not expose trusted issuer credentials to ordinary SQL execution.**

**Do not allow workers to manufacture unrestricted trusted assertions from arbitrary payload values.**

**Where worker issuance and interactive user issuance use different trust boundaries, explicitly document and verify those differences.**

**A background worker's ability to issue context for its approved responsibility must not imply the ability to issue context for every other worker, tenant, or privileged application operation.**

#### Worker Context Issuance Flow

**The intended execution flow for worker context construction:**

```
Authorized job source
→ Job provenance verification (Step F)
→ Job payload validation (Step G)
→ Tenant and resource scope verification (Step K)
→ Required authorization or delegation validation (Step J)
→ Canonical trusted worker context (Step I)
→ Claim Bridge (Step O)
→ Restricted database transaction
→ Trusted context readers
→ PostgreSQL RLS enforcement
→ Authorized job processing
```

**Where relevant, the context is bound to the intended:**
- Worker responsibility: due-work processing (claim, retry, materialize, cancel, park)
- Job identity: lease token + claim function return values
- Job type: phase selection (uncertain/retries/reminders)
- Authorized tenant: `institution_id` from claim function + RLS enforcement
- Authorized operation: phase-appropriate due-work function call
- Intended execution environment: transaction-bound connection via `withRestrictedWorkerRole()`

#### Integrity Maintenance Checklist

**Before worker context creation, verify:**

- [ ] Lease token validated against current claim state (function predicate)
- [ ] Institution scope validated through `due_work_claim_*()` predicate + RLS `validated_membership_institution()`
- [ ] Job type validated through phase selection + `evaluateChannel()` re-evaluation from DB state
- [ ] Job validity revalidated from current DB state (not from stale payload)
- [ ] Tenant scope verified — institution matches authorized membership
- [ ] Resource scope verified — membership binds user + institution + resource
- [ ] Authorization state verified — `intent.status` processable; lease not expired; `FOR UPDATE SKIP LOCKED` current claim
- [ ] Context provenance maintained through all policy evaluations
- [ ] Integrity hash maintained through lifecycle (establishment → consumption → termination)
- [ ] Fail-closed: any failure at context establishment prevents protected execution
- [ ] Context terminates after `runOnce()` — `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`
- [ ] `SET LOCAL ROLE` auto-reset at commit/rollback (PostgreSQL session-level)
- [ ] No second independent signing system introduced
- [ ] No trusted issuer credentials exposed to ordinary SQL
- [ ] No worker payload manufactures unrestricted trusted assertions from arbitrary values
- [ ] Worker context for approved responsibility only — does not imply context for every other worker/tenant/privileged operation

**After worker context creation, verify:**

- [ ] Context is transaction-local and self-contained
- [ ] `SET LOCAL ROLE education_platform_restricted` at transaction start
- [ ] Session settings (`set_config` for `sub`, `role`, optional `email`) established
- [ ] Protected queries execute through the same transaction-bound connection
- [ ] RLS policies evaluate correctly under restricted role + session settings
- [ ] Context integrity preserved through consumption
- [ ] Context termination after transaction completion
- [ ] `scope.database = undefined` in finally block
- [ ] `removeRequestDatabaseScope(requestId)` executed
- [ ] `SET LOCAL ROLE` auto-resets at commit/rollback
- [ ] No context leakage across `runOnce()` calls or across requests
- [ ] Claim Bridge context integrity preserved (Step O)
- [ ] No second independent signing system introduced
- [ ] No trusted issuer credentials exposed to ordinary SQL
- [ ] No worker payload manufactures unrestricted trusted assertions from arbitrary values
- [ ] Worker context for approved responsibility only

#### Differences from Interactive User Context Issuance

| Aspect | Worker Context Issuance | Interactive User Context Issuance |
|---|---|---|
| Identity source | Lease token + institution scope | JWT `subject` → `resolveApplicationUser()` + `requireIdentity()` |
| Authorization evidence | Lease token + institution predicate | Full JWT + session + RLS + membership checks |
| Tenant scope | `institution_id` from claim function + RLS | `scope.institutionId` from `DeliveryScope` + RLS |
| User identity | N/A (not required) | Required (verified JWT + `requireIdentity()`) |
| Context lifetime | `runOnce()` transaction | Request-scoped transaction (`onRequest` → `beginRequestDatabaseTransaction()` → `finishRequestDatabaseTransaction()`) |
| Context termination | `scope.database = undefined` + `removeRequestDatabaseScope()` | `scope.database = undefined` + `removeRequestDatabaseScope()` (same pattern) |
| `SET LOCAL ROLE` | `education_platform_restricted` at tx start | `education_platform_runtime` or as authorized |
| Payload trust | All fields untrusted (Step G) | Fields validated through auth pipeline (Step A/B) |
| Claim Bridge integration | Step O (referenced) | Step O (referenced) — same mechanism |
| Revalidation at execution | Required (Step T: retry authorization) | Step T: retry authorization (same principle) |

**Key difference:** Worker context issuance does not require or use user identity. All authorization is through lease token + institution scope. Interactive user context issuance requires verified JWT + `requireIdentity()` + full authorization pipeline. The trust boundaries are explicitly different and documented.

#### Verification That Worker Context Construction Follows Approved Sequence

**Must satisfy the approved authorization sequence before trusted worker context can be created:**

1. ✅ Job provenance verified (Step F) — lease token + institution scope + claim function predicates + RLS
2. ✅ Job payload validated (Step G) — structural validation + type checks + authorization checks; parsing success ≠ authorization success
3. ✅ Tenant and resource scope verified (Step K) — `institution_id` + RLS `validated_membership_institution()` + `owns_membership()`; child resource → parent object cross-tenant blocked
4. ✅ Required authorization or delegation validated (Step J) — live revalidation at execution time; durable delegation within recorded scope and validity
5. ✅ Canonical trusted worker context constructed (Step I) — `withRestrictedWorkerRole()` → `SET LOCAL ROLE education_platform_restricted` + session settings; no generic system context
6. ✅ Claim Bridge integration (Step O) — context provenance + integrity_hash maintained through all policy evaluations; fail-closed behavior
7. ✅ Restricted database transaction — `getDb()` → `currentRequestDatabase()` → active in-flight transaction
8. ✅ Trusted context readers — RLS policies evaluate correctly under restricted role + session settings
9. ✅ PostgreSQL RLS enforcement — 59 RLS-enabled tables; 221 of 226 policies integrate with trusted readers
10. ✅ Authorized job processing — only after all above steps pass

**If any step fails, protected execution is blocked (fail-closed).** No context creation → no protected queries → no unauthorized data access.

### Summary

Worker context issuance integrates with the Prompt 15 trusted context architecture through the Tenant-Scoped System Context (the only approved worker context type). Context construction consumes: validated job provenance, validated job type, verified tenant scope, verified resource scope, and required authorization state — all from authoritative DB state, never from client-supplied payload fields. The established context integrity mechanism is preserved through the lifecycle (establishment → consumption → termination), with fail-closed behavior at every step. Worker context for approved responsibility does not imply context for every other worker, tenant, or privileged operation.

**Do not create a generic system context** that can authorize every application database operation.

**Do not allow missing user identity to automatically generate a privileged system identity.**

**Do not allow worker payloads to select their own authorization class** without trusted validation.

**A background worker's ability to issue context for its approved responsibility must not imply the ability to issue context for every other worker, tenant, or privileged application operation.**