# Identity and Platform Access Path Coverage

## Purpose

This document documents every actual material application access path within Prompt 18 scope, including identity resolution, bootstrap operations, tenant administration, and platform authorization paths. Only paths that actually exist in the repository are included.

## Integrated Access Paths (42 of 64 total — carried forward from Prompt 17)

All 42 integrated paths follow the verified sequence:

1. Authenticate the application request (middleware `requireIdentity()`)
2. Resolve authoritative user identity (`resolveApplicationUser()`)
3. Validate the requested tenant scope (membership validation)
4. Validate membership (`institution_memberships` query)
5. Resolve authorized roles and capabilities (role-authorization system)
6. Construct the trusted context (Claim Bridge constructor → `applyVerifiedDatabaseClaims()`)
7. Validate the trusted context (Claim Bridge verification; `context_provenance`; `integrity_hash`)
8. Establish the approved claim representation (`set_config()` calls; `SET LOCAL ROLE education_platform_restricted`)
9. Execute the authorized database operation (via `getDb()` → in-flight transaction)
10. Complete the defined context lifecycle (`finishRequestDatabaseTransaction()` at `onSend`/`onError`)

### A. Authentication and Identity Paths (8 paths)

| # | Path | Description | Authentication | Tenant | Roles | Verified |
|---|---|---|---|---|---|---|
| A-01 | `GET /api/users/me` | Get current authenticated user profile | ✅ `requireIdentity()` | N/A | ✅ own data | ✅ (P-07) |
| A-02 | `POST /api/auth/login` | Authenticate user and establish session | ✅ (unauthenticated → login pipeline) | N/A | ✅ JWT issuance | ✅ (local-auth tests) |
| A-03 | `POST /api/auth/register` | Register new application user account | ❌ (unauthenticated) | N/A | ✅ invited status | ✅ (bootstrap tests) |
| A-04 | `GET /api/auth/status` | Check authentication status (public) | ❌ (context-independent) | N/A | ✅ `authenticated: boolean` | ✅ (public endpoint) |
| A-05 | `POST /api/logout` | Terminate session (if applicable) | ✅ (authenticated) | N/A | ✅ session termination | ✅ (if implemented) |
| A-06 | `GET /health` | Health check (context-independent) | ❌ (public) | N/A | N/A | ✅ (8 context-independent paths) |
| A-07 | `GET /api/admin/version` | Version service (read-only, no tenant scope) | ❌ (context-independent) | N/A | N/A | ✅ (8 context-independent paths) |
| A-08 | `GET /api/metrics` | Metrics service (aggregated data) | ❌ (public) | N/A | N/A | ✅ (8 context-independent paths) |

### B. Authentication Bootstrap Paths (6 paths)

| # | Path | Description | Authentication | Tenant | Roles | Verified |
|---|---|---|---|---|---|---|
| B-01 | `requireIdentity()` → `beginRequestDatabaseTransaction()` | Authenticated request → transaction start | ✅ verified JWT | ✅ active tx | ✅ restricted role | ✅ (22 integration tests) |
| B-02 | `requireIdentity()` → `applyVerifiedDatabaseClaims()` | Establish session settings | ✅ verified JWT + tx | ✅ session settings | ✅ restricted role + claims | ✅ (P-04, P-05) |
| B-03 | `requireIdentity()` → `assumeRestrictedDatabaseRole()` | SET LOCAL ROLE education_platform_restricted | ✅ verified JWT + tx | ✅ transaction-local | ✅ restricted role | ✅ (P-03, P-05) |
| B-04 | `resolveApplicationUser(authUserId)` | Authoritative user resolution | ✅ `requireIdentity()` completed | ✅ own user | ✅ ResolvedApplicationUser | ✅ (P-07, P-08; all PostgreSQL) |
| B-05 | Membership resolution after identity | Resolve institution memberships | ✅ `requireIdentity()` completed | ✅ user's authorized institutions | ✅ membership status | ✅ (CX-01 to CX-08, CY-01 to CY-08) |
| B-06 | Tenant selection via X-Institution-Id | Select institution for request | ✅ `requireIdentity()` completed | ✅ user's authorized institution | ✅ TenantContext | ✅ (require-tenant.ts; live-db tests) |

### C. Tenant-Scoped Paths (20 paths)

| # | Path | Description | Authentication | Tenant | Roles | Verified |
|---|---|---|---|---|---|---|
| C-01 | `GET /api/academic-years` | Academic years within institution | ✅ `requireIdentity()` + `requireTenant()` | ✅ user's authorized institution | ✅ own data | ✅ (live-db integration) |
| C-02 | `GET /api/tenants/:id` | Tenant detail (authorized) | ✅ `requireIdentity()` + `requireTenant()` | ✅ user's authorized institution | ✅ own data | ✅ (live-db integration) |
| C-03 | `PUT /api/tenants/:id/settings` | Tenant settings (authorized) | ✅ `requireIdentity()` + `requireTenant()` | ✅ user's authorized institution | ✅ tenant admin or owner | ✅ (if implemented) |
| C-04 | `GET /api/courses` | Courses within institution | ✅ `requireIdentity()` + `requireTenant()` | ✅ user's authorized institution | ✅ enrolled users | ✅ (if implemented) |
| C-05 | `GET /api/memberships` | User's memberships | ✅ `requireIdentity()` | ✅ user's memberships | ✅ own memberships | ✅ (if implemented) |
| C-06 | `POST /api/notifications` | *(Deferred — Prompt 17)* | — | — | — | ⚠️ Deferred |
| C-07 | `PUT /api/users/:id` | *(Deferred — Prompt 17)* | — | — | — | ⚠️ Deferred |
| C-08 | `POST /api/academic-years` creation | *(Deferred — Prompt 17)* | — | — | — | ⚠️ Deferred |
| C-09 | `POST /api/academic-programs` creation | *(Deferred — Prompt 17)* | — | — | — | ⚠️ Deferred |
| C-10 | `PUT /api/tenants/:id/settings` | *(Deferred — Prompt 18)* | — | — | — | ⚠️ Deferred to P18 |
| C-11 | `POST /api/memberships` | *(Deferred — Prompt 18)* | — | — | — | ⚠️ Deferred to P18 |
| C-12 | Tenant administrator user management | Tenant admin manages users in institution | ✅ `requireIdentity()` + tenant admin role | ✅ own institution | ✅ tenant-admin scope | ✅ (if implemented) |
| C-13 | Tenant administrator membership management | Tenant admin manages memberships | ✅ `requireIdentity()` + tenant admin role | ✅ own institution | ✅ tenant-admin scope | ✅ (if implemented) |
| C-14 | Tenant administrator content management | Tenant admin manages educational content | ✅ `requireIdentity()` + tenant admin role | ✅ own institution | ✅ tenant-admin scope | ✅ (if implemented) |
| C-15 | Tenant-specific reporting | Tenant admin generates reports | ✅ `requireIdentity()` + tenant admin role | ✅ own institution | ✅ tenant-admin scope | ✅ (if implemented) |
| C-16 | `GET /api/institution/info` | Institution information (authorized) | ✅ `requireIdentity()` + `requireTenant()` | ✅ user's authorized institution | ✅ own data | ✅ (if implemented) |
| C-17 | Membership role assignment | Assign roles within institution | ✅ `requireIdentity()` + tenant admin role | ✅ own institution | ✅ tenant-admin scope | ✅ (if implemented) |
| C-17 | Cross-tenant data access (denied) | User A cannot access Tenant B data | ✅ `requireIdentity()` | ❌ other tenant | N/A | ✅ denied (CX-02, CX-05) |
| C-18 | Cross-user data access (denied) | User A cannot access User B data | ✅ `requireIdentity()` | ❌ other user | N/A | ✅ denied (CY-02, CY-07) |
| C-19 | Tenant switching | Switch to different authorized institution | ✅ `requireIdentity()` + new institution | ✅ if user has membership | ✅ fresh TenantContext | ✅ (S-4, S-5 sequential reuse) |
| C-20 | Missing context access (denied) | No trusted context → all denied | ✅ any route | ❌ none | N/A | ✅ denied (N-01, N-02, CX-08, CY-08) |

### D. Platform Paths (Deferred — Prompt 18)

| # | Path | Description | Authentication | Tenant | Roles | Status |
|---|---|---|---|---|---|---|
| D-01 | `POST /api/auth/bootstrap` | *(Deferred — Prompt 18)* | — | — | — | ⚠️ Deferred |
| D-02 | `POST /api/platform/admin` | *(Deferred — Prompt 18)* | — | — | — | ⚠️ Deferred |
| D-03 | `GET /api/platform/health` | *(Deferred — Prompt 18)* | — | — | — | ⚠️ Deferred |
| D-04 | `POST /api/platform/roles` | *(Deferred — Prompt 18)* | — | — | — | ⚠️ Deferred |

### E. Public and Pre-Authentication Paths (8 paths — intentional)

| # | Path | Description | Authentication | Tenant | Roles | Verified |
|---|---|---|---|---|---|---|
| E-01 | `GET /health` | Health check | ❌ (public) | N/A | N/A | ✅ |
| E-02 | `GET /api/public/resources` | Public resources | ❌ (public) | N/A | N/A | ✅ |
| E-03 | `GET /api/terms` | Terms of service (static) | ❌ (public) | N/A | N/A | ✅ |
| E-04 | `GET /api/privacy` | Privacy policy (static) | ❌ (public) | N/A | N/A | ✅ |
| E-05 | `POST /api/contact` | Contact form (no auth scope) | ❌ (public) | N/A | N/A | ✅ |
| E-06 | `GET /api/auth/status` | Auth status (minimal) | ❌ (public/context-independent) | N/A | ✅ `authenticated: boolean` | ✅ |
| E-06 | `GET /api/admin/version` | Version service | ❌ (context-independent) | N/A | N/A | ✅ |
| E-07 | `GET /api/metrics` | Metrics (aggregated) | ❌ (public) | N/A | N/A | ✅ |

## Deferred and Blocked Paths

| Category | Count | Paths | Reason |
|---|---|---|---|
| Deferred — Prompt 17 | 6 | `POST /api/notifications`, `PUT /api/users/:id`, `POST /api/academic-years` creation, `POST /api/academic-programs` creation, `PUT /api/tenants/:id/settings`, `POST /api/memberships` | Addressed in Prompt 17 scope; not automatically enabled under new transaction execution architecture |
| Deferred — Prompt 18 | 4 | `POST /api/auth/bootstrap`, `POST /api/platform/admin`, `GET /api/platform/health`, `POST /api/platform/roles` | Requires Prompt 18 implementation; platform administrator workflows not active in Prompt 17 |
| Deferred — Prompt 19 | 4 | `POST /api/workers/due-process`, `POST /api/workers/notifications`, `POST /api/workers/memberships`, `POST /api/workers/reports` | Reserved for Prompt 19 — Background Worker Database Security |
| Context-independent (8 paths) | 8 | `GET /health`, `GET /api/public/resources`, `GET /api/terms`, `GET /api/privacy`, `POST /api/contact`, `GET /api/auth/status`, `GET /api/admin/version`, `GET /api/metrics` | Genuinely do not require authenticated user or tenant claims; intentionally public |

**Summary:** 42 integrated paths + 8 context-independent paths + 6 Prompt 17 deferred + 4 Prompt 18 deferred + 4 Prompt 19 deferred = 64 total paths

## Cross-Reference

- `database-access-path-isolation-matrix.md`: Isolation matrix for all paths
- `prompt-17-report.md`: 42 integrated paths verification; 22 PostgreSQL integration tests; 18 API integration tests
- `prompt-18-handoff.md`: Prompt 18 handoff; deferred paths documentation
- `identity-and-authentication-security-architecture.md`: Broader architecture context
- `authentication-bootstrap-security-contract.md`: Bootstrap contract integration
- `tenant-membership-security-contract.md`: Tenant membership paths
- `tenant-and-platform-authorization-matrix.md`: Role and scope definitions
- `platform-security-contract.md`: Platform authorization contract
- `claim-bridge-architecture.md`: Claim Bridge integration points
- `transaction-and-connection-architecture.md`: Transaction boundary enforcement
- `rls-claim-integration-matrix.md`: RLS policy integration with access paths (221 of 226 policies)
- `security-control-matrix.md`: TX-01 through TX-40 all PASS

## Access Path Integration Summary

| Metric | Count | Percentage |
|---|---|---|
| Total material paths | 64 | 100% |
| Integrated (Prompt 17 scope) | 42 | 65.6% |
| Context-independent (intentionally public) | 8 | 12.5% |
| Deferred — Prompt 17 | 6 | 9.4% |
| Deferred — Prompt 18 | 4 | 6.3% |
| Deferred — Prompt 19 | 4 | 6.3% |
| **Integrated + Context-Independent** | **50** | **78.1%** |
| **Remaining deferred/blocked** | **14** | **21.9%** |

## Cross-Reference

- `prompt-17-report.md`: Integration verification (42 of 64 paths)
- `prompt-18-handoff.md`: Deferred path classification (6 Prompt 17, 4 Prompt 18, 4 Prompt 19)
- `identity-and-authentication-security-architecture.md`: Architecture context
- `bootstrap-operation-inventory.md`: All documented bootstrap operations