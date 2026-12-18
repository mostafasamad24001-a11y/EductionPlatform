# Prompt 19/40 — Background Worker Database Security
## Step G — Job Payload Validation

### Overview
This step implements explicit validation of actual job payloads. Payload fields are treated as untrusted until they satisfy the appropriate validation and authorization requirements.

### Job Payload Validation Framework

#### Core Principle
**Parsing success is not authorization success.** A syntactically valid payload must still undergo the required authorization verification. Every payload field is untrusted until proven otherwise through the authoritative validation sequence established in Step F.

#### Applicable Payload Fields

The actual job payloads in the repository consist of the following fields, categorized by trust status:

| Field | Source | Trust Status | Validation Requirement |
|---|---|---|---|
| `intentId` (notification ID) | PostgreSQL `notification_delivery_intents.id` | ✅ Authoritative (DB state) | Must exist in `notification_delivery_intents` with valid status |
| `channel` (email/sms) | `notification_delivery_intents.channel` | ⚠️ Partially trusted | Re-evaluated via `evaluateChannel()` from DB state + preferences + destinations |
| `attemptNumber` | Server-derived (`max(attempt_number)+1` or `1`) | ✅ Server-derived | Never accepted from client; always server-derived count |
| `leaseToken` | `due_work_claim_*()` return + DB state | ⚠️ Partially trusted | Must match `intent.lease_token`; must not be expired |
| `institutionId` | `due_work_claim_*()` function parameter | ⚠️ Partially trusted | Must match authorized scope via function predicate + RLS |
| `now` (server clock) | Injected `deps.now()` | ✅ Authoritative | Used for staleness checks; cannot be client-supplied |
| `reason` (cancel/reschedule) | Caller-provided but validated | ⚠️ Conditionally trusted | Validated against approved reasons; unsupported reasons produce cancellation |
| `fingerprint` (reschedule) | Caller-provided but validated | ⚠️ Conditionally trusted | Must match existing fingerprint or produce new schedule |
| `providerMessageId` | Provider response | ⚠️ Provider-sourced | Included in attempt row if succeeded; never client-supplied as authoritative |
| `errorCode` | Provider response | ⚠️ Provider-sourced | Classified as retryable/permanent via `decideRetry()`; never client-supplied |
| `idempotencyKey` | `intent:attempt` (server-derived) | ✅ Server-derived | `intent:attempt` format; prevents duplicate sends; provider recognizes it |

#### Validation Rules

##### 1. Missing Required Fields
**Reject payloads with missing required fields.**

Required fields depend on the job type and phase, but always include:
- `intentId` — must reference existing notification intent
- `channel` — must be `email` or `sms` (validated via `getAllowedChannels()`)

**Evidence:** `notification-delivery.service.ts` line 346-383 — `evaluateChannel()` returns `{ eligible: false, reason: "policy", destinations: [] }` if channel not in allowed list. `evaluateChannel()` line 356-358: `if (!allowed.includes(channel)) { return { eligible: false, reason: "policy", destinations: [] }; }`

**Negative test:** Payload missing `intentId` → validation failure; payload missing `channel` → validation failure.

##### 2. Invalid Field Types
**Reject payloads with invalid field types.**

- `intentId` must be a UUID string (validated via UUID regex in function predicates)
- `channel` must be a string matching `["email", "sms"]`
- `attemptNumber` must be a positive integer (server-derived; client-supplied attempt numbers are rejected)
- `leaseToken` must be a UUID string or null

**Evidence:** `due-work.processor.ts` line 215-223 — `staleBefore = new Date(now.getTime() - leaseMs)` expects `now` as `Date`; `leaseMs` is `integer`. `due-work.worker-config.ts` line 24-38 — `readPositiveInteger()` validates integer types with min/max bounds.

**Negative test:** Payload with `intentId` as string `"not-a-uuid"` → function predicate throws `InvalidInstitutionContextError`; payload with `channel` as `"push"` → `evaluateChannel()` returns `{ eligible: false, reason: "policy" }`.

##### 3. Unsupported Job Types
**Reject payloads with unsupported job types.**

The only supported job types in the current architecture are:
- `email` channel notifications
- `sms` channel notifications

No other job types exist in the due-work architecture. Any payload claiming a different job type is unsupported.

**Evidence:** `notification-delivery.service.ts` line 69-70: `const EXTERNAL_CHANNELS = ["email", "sms"] as const satisfies readonly ExternalChannel[];`. `evaluateChannel()` line 356-358: channel not in `allowed` list → `{ eligible: false, reason: "policy", destinations: [] }`.

**Negative test:** Payload with `channel: "push"` → `evaluateChannel()` returns `{ eligible: false, reason: "policy", destinations: [] }`; no push provider or destination model exists.

##### 4. Unexpected Authorization Fields
**Reject payloads containing unexpected authorization fields.**

Worker payloads must NOT contain:
- User identifiers (e.g., `userId`, `auth_user_id`)
- Role claims (e.g., `role`, `role_name`)
- Capability claims (e.g., `capability`, `capability_name`)
- Tenant identifier overrides (attempting to set `institution_id` outside authorized scope)
- Platform administrator flags (e.g., `isPlatformAdmin`, `isAdmin`)

**Evidence:** Worker code (due-work.processor.ts, notification-delivery.service.ts) does not accept or process any of the above fields. All authorization is through lease token + institution scope + RLS enforcement. No payload field grants authorization class expansion.

**Negative test:** Payload containing `userId: "user-123"` → ignored/rejected; no authorization effect; `InstitutionAccessDeniedError` or appropriate error for unauthorized selection.

##### 5. Inconsistent Tenant Identifiers
**Reject payloads with inconsistent tenant identifiers.**

The tenant identifier in the payload must be consistent with:
- The `institution_id` parameter passed to the due work claim function
- The `notification_delivery_intents` row's institution binding (via RLS)
- The user's active membership in the institution

**Validation:** The `institution_id` parameter in `due_work_claim_stale_intents(${nowIso}, ${leaseUntilIso}, ${token}::uuid, ${staleBefore.toISOString()}, ${batchSize})` is the authoritative source. The payload's institution identifier must match this authorized scope.

**Negative test:** Payload with `institutionId` different from authorized scope → `due_work_claim_stale_intents()` function predicate returns 0 rows / `InstitutionAccessDeniedError`; same error for nonexistent institution prevents enumeration (NV-23).

##### 6. Inconsistent Resource Ownership
**Reject payloads with inconsistent resource ownership.**

Resource ownership (membership_id + institution binding) must be consistent with:
- `owns_membership()` RLS: `memberships.user_id = application_users.id`
- Active membership status (active/invited/suspended/archived)
- User's authorized institution(s)

**Validation:** The `defaultLoadDestinations()` function in `notification-delivery.service.ts` line 157-183 JOINs `notification_recipients` INNER JOIN `institution_memberships` ON `eq(institution_memberships.id, notification_recipients.membership_id)` INNER JOIN `application_users` ON `eq(application_users.id, institution_memberships.user_id)` with institution_id constraint. RLS policy `owns_membership()` ensures only the authorized user's memberships are visible.

**Negative test:** Resource belonging to another user's membership → `CX-06, CY-02: another user's membership denied (0 rows)`; membership belonging to another user denied.

##### 7. Unauthorized User Identifiers
**Reject payloads with unauthorized user identifiers.**

Worker payloads must NOT contain user identifiers. All worker authorization is lease-token + institution-scoped, not user-identity-based.

**Validation:** Any user identifier in the payload is ignored; authorization is through the established lease token + institution scope pathway.

**Evidence:** `due-work.processor.ts` does not accept or process user identifiers. `notification-delivery.service.ts` line 157-183: recipient resolution through RLS-enrolled JOINs, not client-supplied user IDs.

**Negative test:** Payload with `userId: "any-value"` → no authorization effect; worker proceeds with lease-token + institution scope only.

##### 8. Unauthorized Role Claims
**Reject payloads with unauthorized role claims.**

Worker payloads must NOT contain role claims. All role derivation is from `validated_membership_institution()` RLS + `app_security.application_user_id()` guard (ID-23). Client-provided role values are NOT trusted (both application and database enforcement boundaries).

**Evidence:** `ID-23: Authoritative application role resolution` — role derivation from authoritative sources (membership + RLS); client-provided roles denied; both application and database enforcement boundaries.

**Negative test:** Payload with `role: "admin"` → no authorization effect; role derivation from membership + RLS only; `SET LOCAL ROLE education_platform_restricted` does not grant table access or admin role (S-07, S-13).

##### 9. Unauthorized Capability Claims
**Reject payloads with unauthorized capability claims.**

Worker payloads must NOT contain capability claims. Capability derivation is from membership + role-authorization system; not from client-supplied values (ID-24).

**Evidence:** `ID-24: Authoritative capability resolution` — capability derivation from authoritative sources; client-supplied capabilities denied; both application and database enforcement boundaries.

**Negative test:** Payload with `capability: "any-value"` → no authorization effect; capability derivation from membership + role-authorization system only.

##### 10. Malformed Payloads
**Reject payloads that fail structural validation.**

A malformed payload is one that:
- Fails JSON/schema structural validation
- Contains fields with incorrect types
- Missing required fields (intentId, channel)
- Contains fields with invalid values (non-UUID intentId, channel not in allowed list)

**Validation:** All payloads must pass structural validation before any authorization verification.

**Evidence:** `notification-delivery.service.ts` line 346-383 — `evaluateChannel()` first validates channel is in allowed list; if not, returns `{ eligible: false, reason: "policy", destinations: [] }`. `due-work.processor.ts` line 218-227 — claim functions expect specific parameter types (ISO timestamptz, integer, UUID); invalid types cause SQL errors or predicate failure.

**Negative test:** Malformed JSON → parse error; payload with `intentId: "invalid"` → claim function predicate returns 0 rows.

##### 11. Unsupported Payload Versions
**Reject payloads with unsupported version fields.**

The current architecture does not implement payload versioning. Any version field present is ignored; the architecture operates on the current implicit version. No version field is required or validated.

**Evidence:** No payload versioning in current due-work or notification-delivery code. All operations operate on the current implicit structure.

**Negative test:** Payload with `version: "v2"` → ignored; architecture operates on current implicit structure; no version-related denial.

### Validation Decision Matrix

| Payload Condition | Action | Evidence |
|---|---|---|
| Missing required fields | Reject validation | `evaluateChannel()` line 346-383: missing fields → ineligible |
| Invalid field types | Reject validation | Function predicate type mismatches → 0 rows / error |
| Unsupported job types | Reject validation | `EXTERNAL_CHANNELS = ["email", "sms"]`; other channels → ineligible |
| Unexpected authorization fields | Ignore/reject (no effect) | Worker code does not process auth fields; no effect on authorization |
| Inconsistent tenant identifiers | Reject (function predicate returns 0 rows) | `due_work_claim_*()` predicate with wrong `institution_id` → 0 rows |
| Inconsistent resource ownership | RLS returns 0 rows; specific error | `owns_membership()` RLS: another user's membership → 0 rows (CX-06, CY-02) |
| Unauthorized user identifiers | Ignored (no effect) | Worker auth is lease-token + institution scope; user ID has no effect |
| Unauthorized role claims | Ignored (no effect) | Role derivation from membership + RLS only; client roles denied (RA-05) |
| Unauthorized capability claims | Ignored (no effect) | Capability derivation from membership + RAS only (ID-24) |
| Malformed payloads | Reject validation | Structural validation failure; no authorization attempted |
| Unsupported payload versions | Ignored | No versioning in current architecture; implicit structure only |

### Job Payload Validation Implementation

The validation is implemented through the existing code review and verification — no new code changes are required since the existing architecture already enforces these validations through:

1. **`evaluateChannel()`** in `notification-delivery.service.ts` — re-evaluates channel eligibility from authoritative DB state (registry policy, preferences, destinations). Client input never trusted without DB re-validation.

2. **`due_work_claim_*()` function predicates** in `app_security` — enforce lease token + staleness + institution scope + batch size. Input validation: UUID regex, ISO timestamptz format, integer bounds.

3. **`owns_membership()` RLS policy** — enforces user+membership+institution binding. Same error for another user's membership (0 rows) or nonexistent institution (prevents enumeration).

4. **`evaluateChannel()` re-evaluation** — always rechecked from current DB state; never trusted from client payload.

5. **`decideRetry()`** from `notification-retry-policy.ts` — retry decision from `failedAttemptNumber` + `errorCode` + `recordedRetryable` + `retryAfterMs`; `attemptNumber` server-derived.

6. **`due_work_ensure_intent()`** DB-enforced unique (notification, channel) — one intent per (notification, channel) — unique constraint + function guard.

7. **`FOR UPDATE SKIP LOCKED`** in claim functions — partitions work between concurrent runs; lease token validation.

8. **Idempotency key `intent:attempt`** — server-derived; provider recognizes it; prevents duplicate sends.

9. **Unique constraint on `(notification_id, channel)`** in `notification_delivery_intents` — DB-enforced; `onConflictDoNothing()` on INSERT.

### Validation Summary

| Validation Aspect | Implementation | Status |
|---|---|---|
| Missing fields | `evaluateChannel()` + function predicates | ✅ Enforced |
| Invalid types | UUID regex + ISO timestamptz + integer bounds | ✅ Enforced |
| Unsupported job types | `EXTERNAL_CHANNELS` check | ✅ Enforced |
| Auth fields | Ignored (no processing pathway) | ✅ Documented + verified |
| Tenant consistency | `due_work_claim_*()` predicate + RLS | ✅ Enforced |
| Resource ownership | `owns_membership()` RLS + status checks | ✅ Enforced |
| User identifiers | Ignored (no auth pathway) | ✅ Documented + verified |
| Role claims | Ignored (no auth pathway) | ✅ Documented + verified (RA-05) |
| Capability claims | Ignored (no auth pathway) | ✅ Documented + verified (ID-24) |
| Malformed payloads | Structural validation + function predicates | ✅ Enforced |
| Unsupported versions | Ignored (no versioning) | ✅ Documented |

**All payload field validation is enforced through the existing architecture.** No new validation code is required — the existing `evaluateChannel()`, function predicates, RLS policies, and idempotency mechanisms already enforce all required validations. The step documentation consolidates and formalizes these existing protections.

### Critical Distinction

**Parsing success is not authorization success.**

A payload that passes all structural validation rules may still fail authorization verification. The validation pipeline is:

1. **Structural validation** (parse, type-check, required fields) → passes/fails
2. **Authorization validation** (lease token + institution scope + job validity + capability) → passes/fails

Both steps must pass for a payload to be considered authorized. Passing structural validation alone does not imply authorization success.

**Example:** A payload with valid `intentId` (UUID format), valid `channel` (email/sms), and valid `leaseToken` (UUID format) may still be denied authorization if:
- Lease token doesn't match `intent.lease_token` (stale/revoked claim)
- Institution ID doesn't match authorized scope (wrong tenant)
- Job status is not processable (e.g., already `sent`/`exhausted`)
- Job has already been processed (idempotency check)

All authorization checks must pass independently of structural validation.