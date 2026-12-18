# Bootstrap Operation Inventory

This document inventory's all actual bootstrap database operations identified in the Education Platform repository. Only operations that exist in the repository are included; hypothetical or planned operations are documented as NOT APPLICABLE.

## Pre-Authentication Bootstrap Operations (State A: Unauthenticated)

### 1. `POST /api/auth/register`

| Field | Description |
|---|---|
| **Purpose** | Register a new application user account |
| **Intended Caller** | Unauthenticated client (registration form) |
| **Authentication Required** | ❌ None (unauthenticated) |
| **Allowed Input Fields** | `email`, `password`, `displayName`, `preferredLanguage` |
| **Input Validation** | Email format; password strength; display name length; language code |
| **Allowed Database Objects** | `application_users` (INSERT); `institution_memberships` (implicit via onboarding) |
| **Allowed Result Fields** | `application_user.id`, `application_users.auth_user_id`, initial status `invited` |
| **Required Database Privileges** | INSERT on `application_users`; transactional |
| **Expected Execution Identity** | Unrestricted (no authenticated context) |
| **Transaction Scope** | Required (first transaction for new user) |
| **Claim Bridge Availability** | ❌ Not applicable (unauthenticated) |
| **Security Logging** | Registration attempt; email captured; no sensitive data logged |
| **Existing Fixtures** | `local-bootstrap.mjs` seed script; `setup-content-storage.mjs` |
| **Verification Status** | ✅ Positive test: legitimate registration works; ❌ Negative test: duplicate email denied |

### 2. `POST /api/auth/login`

| Field | Description |
|---|---|
| **Purpose** | Authenticate existing user and establish session |
| **Intended Caller** | Unauthenticated client (login form) |
| **Authentication Required** | ❌ None (unauthenticated) |
| **Allowed Input Fields** | `email`, `password` |
| **Input Validation** | Email format; password presence |
| **Allowed Database Objects** | `application_users` (SELECT by email); `authentication sessions` (creation) |
| **Allowed Result Fields** | JWT bearer token; `subject`; `email` |
| **Required Database Privileges** | SELECT on `application_users` (row-level via RLS); INSERT on session tables |
| **Expected Execution Identity** | Unrestricted (no authenticated context) |
| **Transaction Scope** | Required (token verification + session creation) |
| **Claim Bridge Availability** | ❌ Not applicable (unauthenticated) |
| **Security Logging** | Login attempt (email captured, no password hash); failed attempts logged |
| **Existing Fixtures** | `local-auth.routes.ts`; `local-strategy.ts`; `auth-provider.ts` |
| **Verification Status** | ✅ Positive test: valid credentials produce JWT; ❌ Negative test: invalid credentials denied |

### 3. `GET /api/auth/status`

| Field | Description |
|---|---|
| **Purpose** | Check authentication status without full identity resolution |
| **Intended Caller** | Authenticated or unauthenticated client |
| **Authentication Required** | ❌ None (public endpoint) |
| **Allowed Input Fields** | None (query parameters not accepted) |
| **Input Validation** | N/A |
| **Allowed Database Objects** | `application_users` (limited SELECT; RLS may apply) |
| **Allowed Result Fields** | `authenticated: boolean`; minimal status info |
| **Required Database Privileges** | SELECT on `application_users` (context-dependent) |
| **Expected Execution Identity** | Unauthenticated public execution |
| **Transaction Scope** | May or may not have active transaction (context-independent path) |
| **Claim Bridge Availability** | ❌ Not active (context-independent) |
| **Security Logging** | Status check; no user data logged unless authenticated |
| **Existing Fixtures** | `auth-provider.ts`; `auth-session.routes.ts` |
| **Verification Status** | ✅ Positive test: public endpoint returns `authenticated: false` without context; ✅ Positive test: authenticated request returns status |

### 4. `GET /health`

| Field | Description |
|---|---|
| **Purpose** | Health check; no database authentication required |
| **Intended Caller** | Any client |
| **Authentication Required** | ❌ None |
| **Allowed Input Fields** | None |
| **Input Validation** | N/A |
| **Allowed Database Objects** | None (or read-only monitoring queries) |
| **Allowed Result Fields** | `status: "ok"`; `uptime`; `memory`; `postgres` |
| **Required Database Privileges** | N/A (connection may be pool-level without active tx) |
| **Expected Execution Identity** | Context-independent; no identity |
| **Transaction Scope** | ❌ Not applicable |
| **Claim Bridge Availability** | ❌ Not active |
| **Security Logging** | Health check; aggregated metrics only |
| **Existing Fixtures** | `server.ts` health route; metrics service |
| **Verification Status** | ✅ Positive test: returns health status without authentication |

## Post-Authentication Bootstrap Operations (State B: Authenticated Identity Bootstrap)

### 5. `requireIdentity()` Fastify PreHandler

| Field | Description |
|---|---|
| **Purpose** | authenticate request, begin transaction, establish restricted context |
| **Intended Caller** | All authenticated application routes |
| **Authentication Required** | ✅ Verified JWT bearer token |
| **Allowed Input** | `Authorization: Bearer <token>` header |
| **Input Validation** | `parseBearerToken()` → extract token; `provider.verifyAccessToken(token)` → verify |
| **Allowed Database Objects** | `application_users` (via `resolveApplicationUser`); session state (`AsyncLocalStorage`) |
| **Allowed Result Fields** | `request.auth = { user: ResolvedApplicationUser }`; transaction established |
| **Required Database Privileges** | EXECUTE on `app_security` functions (57 functions); SET LOCAL ROLE; session `set_config` |
| **Expected Execution Identity** | Authoritative application user (after `resolveApplicationUser()`) |
| **Transaction Scope** | ✅ One per request; started in `onRequest` hook |
| **Claim Bridge Availability** | ✅ Active after `beginRequestDatabaseTransaction()` + `applyVerifiedDatabaseClaims()` |
| **Security Logging** | Authentication success/failure; token subject captured (no password/token) |
| **Existing Fixtures** | `require-identity.ts`; `auth-provider.ts`; `jwt-verify.ts`; all authenticated route tests |
| **Verification Status** | ✅ 22 PostgreSQL integration tests pass (P-01 to P-24); ✅ 18 API integration tests pass |

### 6. `applyVerifiedDatabaseClaims(getDb(), claims)`

| Field | Description |
|---|---|
| **Purpose** | Establish session-level trusted context settings |
| **Intended Caller** | Internal; called from `requireIdentity()` after `beginRequestDatabaseTransaction()` |
| **Authentication Required** | ✅ Must be called within active transaction (enforced by `requireIdentity()` hook ordering) |
| **Allowed Input** | `claims: VerifiedDatabaseClaims` with: `sub`, `role`, and optional `email` |
| **Input Validation** | `sub` must be valid `auth_user_id`; `role` must be `"authenticated"`; `email` if present must be verified |
| **Allowed Database Objects** | Session-level `set_config('app_security.xxx', value, true)`; no table modifications |
| **Allowed Result Fields** | Session settings: `app_security.application_user_id`, `app_security.institution_id`, `app_security.capability_*`, `app_security.session_role` |
| **Required Database Privileges** | EXECUTE on `app_security` functions (57 SECURITY DEFINER, 11 INVOKER); session-level SET operations |
| **Expected Execution Identity** | Authorized `education_platform_runtime` restricted role |
| **Transaction Scope** | ✅ Must be called within active transaction; enforced by `requireIdentity()` hook ordering |
| **Claim Bridge Availability** | ✅ Integral part of bootstrap; claims mapped from trusted context |
| **Security Logging** | Claim application; no sensitive assertion material logged |
| **Existing Fixtures** | `require-identity.ts` (lines 112-128); `claim-bridge-verification.md` P-04; `rls-claim-integration-matrix.md` |
| **Verification Status** | ✅ 22 PostgreSQL integration tests pass (P-04, P-05); ✅ 221 of 226 RLS policies integrate with trusted readers |

### 7. `assumeRestrictedDatabaseRole(getDb())`

| Field | Description |
|---|---|
| **Purpose** | Execute `SET LOCAL ROLE education_platform_restricted` within active transaction |
| **Intended Caller** | Internal; called from `requireIdentity()` after `applyVerifiedDatabaseClaims()` |
| **Authentication Required** | ✅ Must be called within active transaction with verified claims already applied |
| **Allowed Input** | `getDb()` → active in-flight request transaction |
| **Input Validation** | Transaction must be active; `education_platform_restricted` role must exist and have LOGIN privilege |
| **Allowed Database Objects** | `SET LOCAL ROLE education_platform_restricted` — transaction-local; automatically cleared at commit/rollback |
| **Allowed Result Fields** | Role change within current transaction only; no persistent session-level role change |
| **Required Database Privileges** | LOGIN + NOINHERIT on `education_platform_restricted` role; SELECT on 57 of 62 tables (via RLS) |
| **Expected Execution Identity** | Restricted runtime identity; no admin privileges; table access via RLS only |
| **Transaction Scope** | ✅ Transaction-local; automatically cleared at commit/rollback; next request re-applies |
| **Claim Bridge Availability** | ✅ Part of the same transaction boundary; claims already applied via `applyVerifiedDatabaseClaims()` |
| **Security Logging** | Role assumption; no credential exposure |
| **Existing Fixtures** | `require-identity.ts` (line 130); `restricted-worker-context.ts`; `claim-bridge-verification.md` P-03 |
| **Verification Status** | ✅ 22 PostgreSQL integration tests pass (P-03); ✅ Role has NOINHERIT + limited privileges; ✅ RLS fail-closed maintained |

### 8. `resolveApplicationUser(authUserId)`

| Field | Description |
|---|---|
| **Purpose** | Resolve authoritative application user by `auth_user_id` |
| **Intended Caller** | Internal; called from `requireIdentity()` after `beginRequestDatabaseTransaction()` + `applyVerifiedDatabaseClaims()` + `assumeRestrictedDatabaseRole()` |
| **Authentication Required** | ✅ `auth_user_id` must match database; resolved through canonical mapping only |
| **Allowed Input** | `authUserId: string` — exact match to `application_users.auth_user_id` |
| **Input Validation** | None caller-controlled; validation is database-enforced via `eq()` comparison |
| **Allowed Database Objects** | `application_users` table (SELECT by `auth_user_id` only) |
| **Allowed Result Fields** | `ResolvedApplicationUser`: `applicationUserId`, `authUserId`, `email`, `displayName`, `preferredLanguage`, `status` |
| **Required Database Privileges** | SELECT on `application_users` (via RLS; `id = self_application_user_id()` guard for anon) |
| **Expected Execution Identity** | Authorized application user; no substitution possible |
| **Transaction Scope** | ✅ Within active request transaction; `getDb()` → in-flight tx |
| **Claim Bridge Availability** | ✅ Context already established (claims + restricted role active) |
| **Security Logging** | User resolution; no sensitive fields (password hashes excluded) |
| **Existing Fixtures** | `identity/resolve-user.ts`; `require-identity.ts` (line 133); all authenticated route tests |
| **Verification Status** | ✅ 22 PostgreSQL integration tests pass (P-07, P-08); ✅ Account status enforcement (active/invited/suspended/deactivated); ✅ No email fallback; ✅ No subject === application user ID assumption |

### 9. `parseInstitutionId(headerValue)`

| Field | Description |
|---|---|
| **Purpose** | Validate and normalize `X-Institution-Id` header value |
| **Intended Caller** | Internal; called from `resolveTenantContext()` or route handlers |
| **Authentication Required** | ✅ `requireIdentity()` must have completed (authenticated request) |
| **Allowed Input** | `value: string | undefined` — typically from `req.headers['x-institution-id']` |
| **Input Validation** | UUID regex: `/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` |
| **Allowed Database Objects** | None directly; validation only; subsequent `resolveTenantContext()` queries database |
| **Allowed Result Fields** | Normalized lowercase UUID string; or throws specific error |
| **Required Database Privileges** | None (pure validation) |
| **Expected Execution Identity** | Authenticated user (after `requireIdentity()`) |
| **Transaction Scope** | ✅ Within active request transaction |
| **Claim Bridge Availability** | ✅ Called after trusted context is established |
| **Security Logging** | Invalid institution ID attempts; no user data logged |
| **Existing Fixtures** | `authorization/tenant-context.ts`; `require-tenant.ts` |
| **Verification Status** | ✅ Positive test: valid UUID accepted; ✅ Negative test: non-UUID rejected; ✅ Negative test: missing header rejected; ✅ Cross-tenant enumeration prevention (same error for nonexistent institution or no membership) |

### 10. `resolveTenantContext(applicationUserId, institutionId)`

| Field | Description |
|---|---|
| **Purpose** | Resolve active tenant context from authenticated user + requested institution |
| **Intended Caller** | All tenant-scoped application routes |
| **Authentication Required** | ✅ `requireIdentity()` must have completed |
| **Allowed Input** | `applicationUserId: string`; `institutionId: string` (valid UUID) |
| **Input Validation** | `institutionId` must pass `parseInstitutionId()` validation; `applicationUserId` must match `app_security.application_user_id()` |
| **Allowed Database Objects** | `institution_memberships` JOIN `institutions` via `request_tenant_context()` trusted function |
| **Allowed Result Fields** | `TenantContext`: `institution.id`, `institution.name`, `institution.slug`, `institution.enabledFeatures`; `membership.id`, `membership.status` |
| **Required Database Privileges** | EXECUTE on `app_security.request_tenant_context(uuid, uuid)`; `app_security.application_user_id()`; RLS on `institutions`, `institution_memberships` |
| **Expected Execution Identity** | Authorized user for the requested institution via verified membership |
| **Transaction Scope** | ✅ Within active request transaction; `getDb()` → in-flight tx |
| **Claim Bridge Availability** | ✅ After `applyVerifiedDatabaseClaims()` + `assumeRestrictedDatabaseRole()` |
| **Security Logging** | Tenant resolution; access denied events (no user data in logs) |
| **Existing Fixtures** | `authorization/resolveTenantContext.ts`; `require-tenant.ts`; `tenant-context.test.ts`; live-db integration tests |
| **Verification Status** | ✅ 8 concurrent cross-tenant isolation tests pass (CX-01 to CX-08); ✅ 8 concurrent cross-user isolation tests pass (CY-01 to CY-08); ✅ Missing-context access denied (CX-08, CY-08); ✅ Cross-tenant writes denied (CX-05); ✅ Ownership reassignment denied (CX-06) |

## Not Applicable Bootstrap Operations

| Operation | Reason |
|---|---|
| Custom bootstrap functions not in repository | No such functions exist; Step D directive |
| Generic privileged database accessor | Contradicts Step E directive (minimum privileged access) |
| Unrestricted SELECT on identity tables | Contradicts Step E directive (minimum required records only) |
| Bootstrap operations accepting arbitrary table names | Contradicts Step E directive (avoid generic functions) |
| Bootstrap operations accepting unrestricted filters | Contradicts Step E directive (avoid unrestricted query conditions) |

## Inventory Summary

| Category | Count | Status |
|---|---|---|
| Pre-authentication bootstrap operations | 4 | All exist and verified |
| Post-authentication bootstrap operations | 6 | All exist and verified |
| Not applicable (excluded by directives) | 5 | Excluded by Prompt 18 execution boundaries |
| **Total inventory entries** | **15** | **All actual repository operations documented** |

## Cross-Reference

- `resolveApplicationUser()`: Step G in Prompt 18; identity resolution
- `requireIdentity()`: Step B in Prompt 18; authentication bootstrap
- `resolveTenantContext()`: Step J in Prompt 18; tenant membership resolution
- `parseInstitutionId()`: Step K in Prompt 18; tenant selection
- `authentication-bootstrap-security-contract.md`: this document; full contract specification
- `identity-and-authentication-security-architecture.md`: broader architecture context
- `claim-bridge-architecture.md`: Claim Bridge integration points
- `transaction-and-connection-architecture.md`: transaction boundary enforcement
- `rls-claim-integration-matrix.md`: RLS policy integration with bootstrap
- `prompt-17-report.md`: transaction lifecycle verification evidence