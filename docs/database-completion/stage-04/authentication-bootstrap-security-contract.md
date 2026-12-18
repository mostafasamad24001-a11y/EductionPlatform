# Authentication Bootstrap Security Contract

## Purpose

This contract defines the secure authentication bootstrap architecture for the Education Platform, integrating with the trusted database context and transaction execution boundary established during Prompts 15–17.

## Execution States

### State A — Unauthenticated Execution

| Property | Description |
|---|---|
| Verified application principal | Does not exist |
| Database operations permitted | Pre-authentication public operations only (health checks, registration, login) |
| Trusted context availability | ❌ Not available |
| Claim Bridge availability | ❌ Not active |
| Transaction scope | ❌ No active transaction |
| Execution entry points | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/status`, `GET /health` |

**Security properties:**
- Public operations cannot access protected identity information
- Invalid authentication attempts are denied (fail-closed)
- Unauthorized identity enumeration is prevented through consistent error messages
- Pre-authentication database access is narrowly scoped to authentication tables only

### State B — Authenticated Identity Bootstrap

| Property | Description |
|---|---|
| Verified application principal | Exists (verified JWT), but authoritative database identity not yet fully resolved |
| Database operations permitted | Operations requiring identity resolution but not yet fully authorized |
| Trusted context availability | Being established (in progress) |
| Claim Bridge availability | Active after `beginRequestDatabaseTransaction()` + `applyVerifiedDatabaseClaims()` |
| Transaction scope | Active (started in `onRequest` hook) |
| Execution entry points | Any authenticated route; identity resolution is the critical bootstrap step |

**Security properties:**
- Authentication evidence has been verified, but authoritative database identity, membership, or tenant context is not yet fully resolved
- Bootstrap dependency chain: `token → provider.verifyAccessToken → resolveApplicationUser → applyVerifiedDatabaseClaims → assumeRestrictedDatabaseRole → resolved context`
- Fail-closed: any failure at any bootstrap step prevents protected execution
- No unauthorized identity substitution: `resolveApplicationUser()` only accepts `auth_user_id`; no email fallback, no subject === application user ID assumption

### State C — Fully Authorized Application Execution

| Property | Description |
|---|---|
| Verified application principal | Complete and authoritative |
| Database operations permitted | All protected operations within authorized scope |
| Trusted context availability | Complete and established |
| Claim Bridge integration | Active and preserving context integrity |
| Transaction scope | Complete; connection bound to authorized execution |
| Execution entry points | All authenticated + tenant-scoped + platform operations |

**Security properties:**
- Trusted context is complete and established through the approved Claim Bridge and transaction execution boundary
- All 42 integrated API access paths operate within this state
- Context integrity is maintained through the lifecycle (establishment → consumption → termination)
- Unauthorized protected execution outside its required boundary is rejected

## Bootstrap Dependency Chain

```
External JWT Token
       ↓
provider.verifyAccessToken(token) → identity.subject, identity.email
       ↓
beginRequestDatabaseTransaction(request) → active PostgreSQL transaction
       ↓
applyVerifiedDatabaseClaims(getDb(), claims) → session settings (SET LOCAL ROLE + set_config)
       ↓
assumeRestrictedDatabaseRole(getDb()) → SET LOCAL ROLE education_platform_restricted
       ↓
resolveApplicationUser(identity.subject) → authoritative application user
       ↓
validate membership → institution membership binding
       ↓
resolveTenantContext(userId, institutionId) → active tenant context
       ↓
Claim Bridge integration → context_provenance + integrity_hash
       ↓
Protected database execution → RLS enforcement under restricted role
```

## Bootstrap Execution Interfaces

| Interface | Caller | Required Authentication | Allowed Input | Allowed Result | Restrictions |
|---|---|---|---|---|---|
| `resolveApplicationUser(authUserId)` | Authenticated pipeline | Verified JWT; `requireIdentity()` must have completed | `auth_user_id` string (exact match to database) | `ResolvedApplicationUser` (minimal identity; no passwords) | No email fallback; no subject === application user ID assumption; throws specific errors for non-active statuses |
| `parseInstitutionId(headerValue)` | Tenant selection pipeline | `requireIdentity()` must have completed (authenticated) | `X-Institution-Id` header (UUID format) | Normalized lowercase UUID string | Throws `InstitutionContextRequiredError` if missing; throws `InvalidInstitutionContextError` if not valid UUID |
| `resolveTenantContext(applicationUserId, institutionId)` | Tenant resolution pipeline | `requireIdentity()` completed; restricted role active | `applicationUserId` (must match `app_security.application_user_id()`); `institutionId` (valid UUID) | `TenantContext` (active institution + active membership) | Throws `InstitutionAccessDeniedError` if no matching membership; status checks for institution and membership; validates `app_security.application_user_id()` matches caller |

## Trusted Evidence Requirements

| Evidence Type | Source | Validation | Consumed By |
|---|---|---|---|
| JWT `subject` claim | External authentication provider | `provider.verifyAccessToken(token)` → returns `identity.subject` | `resolveApplicationUser(identity.subject)` |
| JWT `email` claim (optional) | External authentication provider | Included in `claims` if present; passed to `applyVerifiedDatabaseClaims()` | Session `set_config('app_security.email', value, true)` |
| `application_users.auth_user_id` | Database authoritative source | `resolveApplicationUser()` lookup: `eq(application_users.auth_user_id, authUserId)` | Identity verification; no other consumer |
| `app_security.application_user_id()` | PostgreSQL trusted function | Called within restricted transaction; returns current authorized user ID | RLS policies (`validated_membership_institution()`, `owns_membership()`) |

**Critical:** Decoded JWT contents are NOT treated as verified identity. Only the `subject` claim, after resolution through `resolveApplicationUser()`, acquires authorization significance.

## Context Termination

Bootstrap context must terminate safely:

| Termination Scenario | Action | Responsible |
|---|---|---|
| Successful request completion | `finishRequestDatabaseTransaction(requestId, true)` → COMMIT; `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` | Fastify `onSend` hook |
| Failed request (error/timeout/abort) | `finishRequestDatabaseTransaction(requestId, false)` → ROLLBACK; `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` | Fastify `onError`/`onTimeout`/`onRequestAbort` hooks |
| Bootstrap failure before context establishment | No context was active; scope cleanup only | `onError` hook; `beginRequestDatabaseTransaction()` may not have been called |
| Bootstrap failure after context establishment but before protected execution | Context cleared; `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` | `onError` hook; `finishRequestDatabaseTransaction(requestId, false)` |

## Error Behavior

| Error Type | When Thrown | Propagation | Security Impact |
|---|---|---|---|
| `AccountNotLinkedError` | `resolveApplicationUser()`: no row with given `auth_user_id` | Direct; converted to API envelope by Fastify error handler | User denied; no context established |
| `AccountInvitedError` | `resolveApplicationUser()`: status is `invited` | Direct; converted to API envelope | User denied; no protected context |
| `AccountSuspendedError` | `resolveApplicationUser()`: status is `suspended` | Direct; converted to API envelope | User denied; no protected context |
| `AccountDeactivatedError` | `resolveApplicationUser()`: status is `deactivated` | Direct; converted to API envelope | User denied; no protected context |
| `InstitutionContextRequiredError` | `parseInstitutionId()`: header missing/empty | Direct; 400 response | Request rejected; no tenant context |
| `InvalidInstitutionContextError` | `parseInstitutionId()`: header not valid UUID | Direct; 400 response | Request rejected; no tenant context |
| `InstitutionAccessDeniedError` | `resolveTenantContext()`: no matching membership or user mismatch | Direct; converted to API envelope | User denied; no tenant context; prevents enumeration |
| `InstitutionSuspendedError` | `resolveTenantContext()`: institution status is `suspended` | Direct; converted to API envelope | User denied; no tenant context |
| `InstitutionArchivedError` | `resolveTenantContext()`: institution status is `archived` | Direct; converted to API envelope | User denied; no tenant context |
| `MembershipInvitedError` | `resolveTenantContext()`: membership status is `invited` | Direct; converted to API envelope | User denied; no tenant context |
| `MembershipSuspendedError` | `resolveTenantContext()`: membership status is `suspended` | Direct; converted to API envelope | User denied; no tenant context |
| `MembershipArchivedError` | `resolveTenantContext()`: membership status is `archived` | Direct; converted to API envelope | User denied; no tenant context |

## Security Guarantees

| Guarantee | Status | Evidence |
|---|---|---|
| Unauthorized identity substitution rejected | ✅ | `resolveApplicationUser()` only accepts `auth_user_id`; no email fallback |
| Fail-closed bootstrap | ✅ | Any failure prevents protected execution |
| No email-as-identity substitution | ✅ | `resolveApplicationUser()` lookup is ONLY by `auth_user_id` |
| No subject === application user ID assumption | ✅ | Explicitly rejected; lookup is by database `auth_user_id` column |
| Context integrity preserved | ✅ | `context_provenance`; `integrity_hash`; 221 of 226 RLS policies |
| Context termination after completion | ✅ | `scope.database = undefined`; `removeRequestDatabaseScope()` in finally block |
| Context termination after failure | ✅ | `scope.database = undefined`; `removeRequestDatabaseScope()` in finally block |
| Unauthorized membership substitution rejected | ✅ | `resolveTenantContext()` throws `InstitutionAccessDeniedError` for mismatches |
| Tenant enumeration prevented | ✅ | Same error (`InstitutionAccessDeniedError`) for nonexistent institution or no membership |
| Restricted role automatic reset | ✅ | `SET LOCAL ROLE` cleared at commit/rollback; next request fresh start |
| Session contamination prevention | ✅ | Per-request `AsyncLocalStorage`; `set_config()` session-level cleared at `closeDb()` |

## Cross-Reference

- `resolveApplicationUser()`: authoritative identity resolution (Step G in Prompt 18)
- `requireIdentity()`: authentication bootstrap Fastify preHandler (Step B in Prompt 18)
- `resolveTenantContext()`: tenant membership resolution (Step J in Prompt 18)
- `parseInstitutionId()`: institution ID validation (Step K in Prompt 18)
- `applyVerifiedDatabaseClaims()`: trusted context session settings (Prompt 15/17)
- `assumeRestrictedDatabaseRole()`: `SET LOCAL ROLE education_platform_restricted` (Prompt 15/17)
- `claim-bridge-architecture.md`: Claim Bridge design (§3-4, input constraints)
- `claim-bridge-security-contract.md`: 33 security controls, provenance protection
- `transaction-and-connection-architecture.md`: execution boundary enforcement
- `database-execution-contract.md`: execution categories and transaction requirements
- `rls-claim-integration-matrix.md`: 221 of 226 RLS policies integrate with trusted readers
- `prompt-17-report.md`: transaction lifecycle verification (22 PostgreSQL integration tests pass)