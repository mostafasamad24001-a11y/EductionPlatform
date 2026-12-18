# Identity and Authentication Security Architecture

## Overview

This document describes the existing Education Platform identity and authentication security architecture, established across Prompts 15–17 and verified within the Prompt 18 scope.

## Authoritative Identity Sources

| Source | Description | Verification |
|---|---|---|
| `application_users` table | Authoritative user record; primary identity table | 62 of 62 tables; owned by `education_platform_owner` |
| `application_users.auth_user_id` | Supabase auth subject identifier | Unique; indexed; referenced by all identity resolution |
| `jose` / bearer token verification | External authentication provider verification | `authProvider.verifyAccessToken(token)`; configured per environment |
| `fastify authProvider` | Server-native authentication provider | `request.server.authProvider`; mode: local/test/production |

## User Identity Mapping

| Mapping Step | Function | Input | Output |
|---|---|---|---|
| 1. Token verification | `provider.verifyAccessToken(token)` | JWT bearer token | `identity.subject`, `identity.email` |
| 2. Application user resolution | `resolveApplicationUser(subject)` | `auth_user_id` | `ResolvedApplicationUser` |
| 3. Account status check | Internal to `resolveApplicationUser` | `application_users.status` | Active/invited/suspended/deactivated |
| 4. Tenant context resolution | `resolveTenantContext(userId, institutionId)` | user id + institution uuid | `TenantContext` |

**Identity flow:** `token → provider.verifyAccessToken → resolveApplicationUser → requireIdentity → beginRequestDatabaseTransaction → applyVerifiedDatabaseClaims → assumeRestrictedDatabaseRole → resolveTenantContext`

## Account Lifecycle

| Status | Authentication | Session Renew | Trusted Context | Tenant Selection | Membership Access | Admin Operations |
|---|---|---|---|---|---|---|
| `active` | ✅ Granted | ✅ Granted | ✅ Granted | ✅ Granted | ✅ Granted | ✅ Granted (tenant-admin scope) |
| `invited` | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied |
| `suspended` | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied |
| `deactivated` | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied |

## Session Security Dependencies

| Dependency | Implementation | Scope |
|---|---|---|
| `AsyncLocalStorage` | `requestDatabaseStorage` | Per-request; auto-cleared at `finishRequestDatabaseTransaction()` |
| `SET LOCAL ROLE education_platform_restricted` | Transaction-local | Auto-cleared at commit/rollback |
| `set_config('app_security.*')` | Session-level | Auto-cleared at `closeDatabase()` |
| `getDb()` → `currentRequestDatabase()` | In-flight tx guard | Returns active tx only; `undefined` outside request context |

## Trusted Identity Establishment

The canonical trusted identity establishment sequence (from Prompt 17):

1. **`onRequest` hook** → `enterRequestDatabaseScope(request.id)` — establishes per-request AsyncLocalStorage scope
2. **`beginRequestDatabaseTransaction(request)`** — starts one PostgreSQL transaction per request; `ready.promise` awaited before protected queries
3. **`applyVerifiedDatabaseClaims(getDb(), claims)`** — sets session-level `SET LOCAL ROLE education_platform_restricted` + `set_config('app_security.xxx', value, true)` for verified claims (`sub`, `role`, `email`)
4. **`assumeRestrictedDatabaseRole(getDb())`** — executes `SET LOCAL ROLE education_platform_restricted` within active transaction
5. **Protected queries via `getDb()`** → `currentRequestDatabase()` → returns active in-flight transaction; RLS evaluates under restricted role + session settings
6. **`finishRequestDatabaseTransaction(requestId, commit)`** — COMMIT or ROLLBACK; `scope.database = undefined`; `removeRequestDatabaseScope(requestId)`

**Fail-closed:** Any failure at steps 1–4 prevents the protected operation from proceeding (step 5 is skipped). Context is always cleared at step 6.

## Database Execution Boundaries

| Boundary | Enforcement | Verified |
|---|---|---|
| Context on intended connection | `getDb()` → `currentRequestDatabase()` → active tx | ✅ (L-01 to L-07; 42 of 64 paths) |
| Protected query isolation | RLS enforces per-transaction authorization | ✅ (221 of 226 RLS policies) |
| Context establishment failure → query blocked | `beginRequestDatabaseTransaction()` throws; request aborts | ✅ (require-identity.ts error propagation) |
| Incomplete transaction → context cleared | `finishRequestDatabaseTransaction()` finally block | ✅ (L-05 to L-07) |
| No shared mutable global variable | `AsyncLocalStorage` per-request; no process/global state | ✅ (request-db-context.ts design) |
| Prevention of context leakage | Context cleared at commit/rollback; next request fresh | ✅ (L-05 to L-07) |

## Remaining Limitations

- **Nested transactions:** Not in current architecture; documented for Prompt 18
- **Savepoints:** Not in current architecture; documented for Prompt 18
- **Concurrent tenant switching:** Deterministic test coordination required; beyond basic test infrastructure
- **External provider behavior:** Simulated locally; actual provider integration beyond current isolated test environment

## Cross-Reference

- Prompt 15: Trusted database context architecture foundation
- Prompt 16: Claim Bridge integration (28 claim fields, `context_provenance`, integrity_hash)
- Prompt 17: Transaction & connection pool isolation (per-request boundaries, connection reuse isolation)
- `resolveApplicationUser()`: Identity resolution (Step G in Prompt 18)
- `resolveTenantContext()`: Tenant membership resolution (Step J in Prompt 18)
- `requireIdentity()`: Authentication bootstrap (Step B in Prompt 18)
- `requireTenant()`: Tenant selection (Step K in Prompt 18)
- `claim-bridge-architecture.md`: Claim Bridge design and security boundaries
- `claim-bridge-security-contract.md`: 33 security controls, provenance protection
- `rls-claim-integration-matrix.md`: 221 of 226 RLS policies integrate with trusted readers
- `transaction-and-connection-security-control-matrix.md`: TX-01 through TX-40 all PASS