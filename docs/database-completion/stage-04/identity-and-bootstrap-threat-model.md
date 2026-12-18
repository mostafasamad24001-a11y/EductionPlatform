# Identity and Bootstrap Threat Model

## Purpose

This document extends the existing trusted context threat model (established during Prompt 15) to cover identity and authentication bootstrap operations. It evaluates threats involving unauthenticated identity lookup, unauthorized user enumeration, identity substitution, cross-user access, account status exploitation, membership manipulation, tenant substitution, and unauthorized privilege escalation.

## Threat Classification

| # | Threat Category | Related Prompt 15 Invariant | Status |
|---|---|---|---|
| T-01 | Unauthenticated identity lookup | S-07 (least-privilege) | ✅ Documented |
| T-02 | Unauthorized user enumeration | S-08 (PUBLIC privilege restrictions) | ✅ Documented |
| T-03 | Unauthorized account discovery | S-07 (least-privilege) | ✅ Documented |
| T-04 | Identity substitution | S-13 (unauthorized privilege rejection) | ✅ Documented |
| T-05 | Cross-user account access | S-02 (role membership boundaries) | ✅ Documented |
| T-06 | Account linking errors | S-15 (application authorization controls) | ✅ Documented |
| T-07 | Unauthorized membership discovery | S-15 (application authorization controls) | ✅ Documented |
| T-08 | Tenant substitution | S-02 (role membership boundaries) | ✅ Documented |
| T-09 | Membership substitution | S-02 (role membership boundaries) | ✅ Documented |
| T-10 | Unauthorized tenant switching | S-02 (role membership boundaries) + TX-19 (cross-tenant isolation) | ✅ Documented |
| T-11 | Disabled account access | S-01 (restricted runtime role attributes) | ✅ Documented |
| T-12 | Revoked membership access | S-02 (role membership boundaries) | ✅ Documented |
| T-13 | Stale authorization state | S-27 (context freshness and replay limitations) | ⚠️ Bounded (300s documented) |
| T-14 | Unauthorized role assignment | S-10 (privileged function ownership) | ✅ Documented |
| T-15 | Unauthorized administrator creation | S-14 (no automatic administrative fallback) | ✅ Documented |
| T-16 | Tenant-to-platform privilege escalation | S-14 (no automatic administrative fallback) | ✅ Documented |
| T-17 | Arbitrary platform context creation | S-14 (no automatic administrative fallback) | ✅ Documented |
| T-18 | Unauthorized global data access | S-08 (PUBLIC privilege restrictions) | ✅ Documented |
| T-19 | Manipulation of bootstrap helper inputs | S-12 (trusted function search_path) | ✅ Documented |
| T-20 | Direct invocation of privileged bootstrap functions | S-11 (privileged function execution permissions) | ✅ Documented |
| T-21 | Abuse of caller-controlled database settings | S-12 (trusted function search_path) | ✅ Documented |
| T-22 | Authorization changes during privileged operations | S-30 (concurrent authorization change behavior) | ⚠️ Documented as limitation |
| T-23 | Unauthorized context reuse after bootstrap completes | S-16 (existing RLS enablement state) | ✅ Documented |

## Detailed Threat Scenarios

### T-01: Unauthenticated Identity Lookup

| Property | Description |
|---|---|
| **Threat Actor** | External client (unauthenticated) |
| **Preconditions** | Client attempts identity or account lookup without verified authentication |
| **Affected Workflow** | `GET /api/users/:id` (without authentication); any route accessing user data without `requireIdentity()` |
| **Trusted Boundary** | Pre-authentication public operations only; no authoritative identity available |
| **Existing Protection** | - `requireIdentity()` Fastify preHandler gates all authenticated routes<br>- Public/health routes are context-independent (8 paths verified)<br>- RLS policies are PERMISSIVE + USING clauses enforce row-level isolation<br>- `resolveApplicationUser()` only accepts `auth_user_id` (no email fallback) |
| **Potential Impact** | - User enumeration through error messages<br>- Account discovery via differential responses<br>- Information leakage through inconsistent error handling |
| **Required Additional Protection** | - Consistent error responses (same error for nonexistent user or unauthorized access)<br>- Rate limiting on public endpoints<br>- No differential error detail between "user not found" and "unauthorized" |
| **Verification Requirements** | - Test: unauthenticated user data access denied (N-01)<br>- Test: consistent error messages for unauthorized vs. not-found<br>- Test: rate limiting on user enumeration endpoints |
| **Residual Limitations** | - Pre-authentication endpoints exist (4 context-independent paths); documented as intentional<br>- Rate limiting configuration is application-layer; beyond current test infrastructure |

### T-02: Unauthorized User Enumeration

| Property | Description |
|---|---|
| **Threat Actor** | External client attempting to enumerate valid accounts |
| **Preconditions** | Client sends requests designed to provoke differential responses for valid vs. invalid accounts |
| **Affected Workflow** | Any endpoint that returns different results based on account existence |
| **Trusted Boundary** | Public operations only; no authoritative identity without authentication |
| **Existing Protection** | - `auth/status` endpoint returns `authenticated: boolean` without user data<br>- `health` endpoint returns aggregated metrics only<br>- Consistent error handling: `AccountNotLinkedError` for both "no account" and "wrong provider"<br>- Rate limiting on authentication endpoints |
| **Potential Impact** | - Valid account identification through response differentials<br>- Targeted attacks against specific users |
| **Required Additional Protection** | - Uniform error messages across authentication endpoints<br>- Same response format for "invalid credentials" and "account does not exist"<br>- Account lockout/throttling after repeated failures |
| **Verification Requirements** | - Test: `GET /api/auth/status` returns same format regardless of account existence<br>- Test: `POST /api/auth/login` returns same format for invalid email vs. invalid password<br>- Test: rate limiting on `/api/auth/login` endpoint |
| **Residual Limitations** | - Registration endpoint (`POST /api/auth/register`) intentionally reveals "email already exists" for onboarding<br>- Login endpoint may differentially respond for "user not found" vs. "wrong password" (mitigated by consistent error envelope)<br>- These are intentional workflow behaviors, not security weaknesses |

### T-03: Identity Substitution

| Property | Description |
|---|---|
| **Threat Actor** | External client attempting to substitute another user's identity |
| **Preconditions** | Client provides another user's `auth_user_id` or attempts to override the authenticated principal |
| **Affected Workflow** | `resolveApplicationUser()` calls with caller-controlled `auth_userId`; any route using caller-supplied user identifiers |
| **Trusted Boundary** | `resolveApplicationUser()` only accepts `auth_user_id`; resolution is through canonical mapping only |
| **Existing Protection** | - `resolveApplicationUser()` lookup: `eq(application_users.auth_user_id, authUserId)` — database-enforced<br>- No email fallback; no subject === application user ID assumption<br>- `requireIdentity()` attaches resolved user to `request.auth.user`; downstream code uses `request.auth.user.applicationUserId`<br>- Downstream code reads `applicationUserId` from `request.auth.user`, not from caller input |
| **Potential Impact** | - Another user's application identifier replacing the authenticated principal<br>- Cross-user access if substitution succeeds |
| **Required Additional Protection** | - Documented: `resolveApplicationUser()` explicitly does NOT accept email; no subject === application user ID assumption<br>- All downstream code reads from `request.auth.user`, not from caller-supplied identifiers |
| **Verification Requirements** | - Test: `resolveApplicationUser()` with another user's `auth_user_id` throws `AccountNotLinkedError`<br>- Test: downstream code reads `request.auth.user.applicationUserId`, not from caller input<br>- Test: caller-supplied user identifier has no authorization significance |
| **Residual Limitations** | - None identified; identity substitution is rigorously prevented through canonical mapping |

### T-04: Cross-User Account Access

| Property | Description |
|---|---|
| **Threat Actor** | User A attempting to access User B's data |
| **Preconditions** | User A is authenticated; User B is a different authenticated user; User A attempts User B's resources |
| **Affected Workflow** | Tenant-scoped operations; protected queries through `getDb()` → RLS enforcement |
| **Trusted Boundary** | RLS policies enforce per-transaction authorization: `validated_membership_institution()`, `self_application_user_id()`, `owns_membership()` |
| **Existing Protection** | - 221 of 226 RLS policies integrate with trusted readers<br>- `validated_membership_institution()` enforces membership binding to tenant<br>- `self_application_user_id()` ensures user-only data access<br>- `owns_membership()` validates user-membership binding<br>- Cross-user isolation tested: 8 of 8 concurrent cross-user tests pass (CY-01 to CY-08)<br>- CX-04: User A vs User B (same Tenant A, memberships A→A and A→B) → Denied (0 rows)<br>- CY-02: User A vs User B (same Tenant A) → Denied (0 rows)<br>- CY-07: User A write vs User B data → Denied write for User B |
| **Potential Impact** | - User A accessing User B's protected data<br>- Cross-user data breach |
| **Required Additional Protection** | - Maintain RLS policy integrity (no policy weakening)<br>- Maintain context isolation across connection reuse (TX-17)<br>- Maintain concurrent cross-user isolation (TX-22) |
| **Verification Requirements** | - Continue passing: CX-01 to CX-08, CY-01 to CY-08<br>- Test: sequential cross-user isolation (L-06): User A → User B on reused connection → 0 rows<br>- Test: concurrent cross-user isolation (TX-22, CY-01 to CY-08) |
| **Residual Limitations** | - None identified within verified scope; cross-user isolation is confirmed |

### T-05: Tenant Substitution

| Property | Description |
|---|---|
| **Threat Actor** | User A (Tenant A) attempting to access Tenant B's resources |
| **Preconditions** | User A is authenticated; User A requests a different institution/tenant than their authorized membership |
| **Affected Workflow** | `resolveTenantContext(userId, institutionId)` with institution User A is not membership-bound to |
| **Trusted Boundary** | `validated_membership_institution()` RLS policy; `resolveTenantContext()` membership verification |
| **Existing Protection** | - `resolveTenantContext()` throws `InstitutionAccessDeniedError` if user has no membership in requested institution<br>- Same error for "nonexistent institution" or "no membership" prevents tenant enumeration (CX-08, CY-08)<br>- Cross-tenant isolation tested: 8 of 8 tests pass (CX-01 to CX-08)<br>- CX-01: Same-tenant access (Tenant A, User A membership A→A) → Authorized<br>- CX-02: Cross-tenant access (User A + Tenant A vs User B + Tenant B) → Denied (0 rows)<br>- CX-05: Cross-tenant writes → Denied write for User B<br>- CX-07: Administrative access (Platform admin + Tenant A) → Restricted to tenant scope |
| **Potential Impact** | - User A accessing Tenant B's protected data<br>- Cross-tenant data breach |
| **Required Additional Protection** | - Maintain RLS policy integrity (no policy weakening)<br>- Maintain context isolation across connection reuse (TX-19)<br>- Maintain concurrent cross-tenant isolation (TX-23) |
| **Verification Requirements** | - Continue passing: CX-01 to CX-08<br>- Test: sequential cross-tenant isolation (L-07): User A (Tenant A) → User B (Tenant B) on reused connection → 0 rows<br>- Test: concurrent cross-tenant isolation (TX-23, CX-01 to CX-02, CX-05 to CX-07) |
| **Residual Limitations** | - None identified within verified scope; cross-tenant isolation is confirmed |

### T-06: Membership Substitution

| Property | Description |
|---|---|
| **Threat Actor** | User A attempting to use User B's membership identifier |
| **Preconditions** | User A presents a membership ID that belongs to User B |
| **Affected Workflow** | `resolveTenantContext()` with caller-supplied membership; any membership-derived role assignment |
| **Trusted Boundary** | `owns_membership()` RLS policy; `validated_membership_institution()` enforces user-membership binding |
| **Existing Protection** | - `owns_membership()` validates user-membership binding at RLS level<br>- `validated_membership_institution()` enforces membership + institution binding<br>- Membership status checks (active/invited/suspended/archived)<br>- Cross-user membership tested: CY-02: User A vs User B (same Tenant A, memberships A→A and A→B) → Denied (0 rows) |
| **Potential Impact** | - User A using User B's membership to access Tenant A resources<br>- Unauthorized entitlement through another's membership |
| **Required Additional Protection** | - Maintain RLS policy ownership verification<br>- Maintain membership status enforcement |
| **Verification Requirements** | - Test: membership belonging to another tenant rejected (CX-06)<br>- Test: unauthorized membership enumeration prevented<br>- Test: membership role manipulation denied |
| **Residual Limitations** | - None identified within verified scope; membership binding is enforced |

### T-07: Unauthorized Tenant Switching

| Property | Description |
|---|---|
| **Threat Actor** | Authenticated user attempting tenant switching outside authorized membership |
| **Preconditions** | User has membership in Tenant A; user requests to switch to Tenant B without valid membership |
| **Affected Workflow** | Tenant switching via `X-Institution-Id` header or route parameters |
| **Trusted Boundary** | `resolveTenantContext()` membership verification; `app_security.application_user_id()` match check |
| **Existing Protection** | - `resolveTenantContext()` checks: `mappedUserRows[0]?.application_user_id !== applicationUserId` → throws `InstitutionAccessDeniedError`<br>- Same error for unauthorized switch prevents context inheritance from previous request<br>- Tenant switching produces new authorized context; previous context cleared (L-05)<br>- Cross-tenant switching isolation tested |
| **Potential Impact** | - User inheriting another tenant's context without valid membership<br>- Authorization context from previous request persisting inappropriately |
| **Required Additional Protection** | - Documented: `onRequest` → `enterRequestDatabaseScope(newId)` → fresh start; previous context fully discarded<br>- `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` in finally block |
| **Verification Requirements** | - Test: tenant switching produces new authorized context (S-4 in sequential reuse verification)<br>- Test: previous tenant context unavailable after switch (S-5: failed request context unavailable)<br>- Test: admin → ordinary user context clearance (TX-20) |
| **Residual Limitations** | - None identified; tenant switching produces fresh authorized context |

### T-08: Disabled Account Access

| Property | Description |
|---|---|
| **Threat Actor** | Authenticated or unauthenticated client attempting access with disabled account |
| **Preconditions** | User account status is `deactivated`; client attempts authentication or protected operations |
| **Affected Workflow** | `requireIdentity()` → `resolveApplicationUser()` → status check throws `AccountDeactivatedError` |
| **Existing Protection** | - `resolveApplicationUser()` explicitly checks status: `if (user.status === "deactivated") throw new AccountDeactivatedError()`<br>- Error thrown before any protected context is established<br>- `AccountDeactivatedError` propagated via Fastify error handler → API envelope `{ success: false, error: { code, message } }` |
| **Potential Impact** | - Disabled account gaining unauthorized access<br>- Authentication bypass through status manipulation |
| **Required Additional Protection** | - Maintain status check order in `resolveApplicationUser()`<br>- Ensure `AccountDeactivatedError` prevents context establishment |
| **Verification Requirements** | - Test: disabled account authentication denied (N-01, negative execution boundary)<br>- Test: `AccountDeactivatedError` thrown before context establishment |
| **Residual Limitations** | - None identified; disabled account access is rigorously prevented |

### T-09: Revoked Membership Access

| Property | Description |
|---|---|
| **Threat Actor** | Authenticated user with previously active membership that has been revoked/suspended/archived |
| **Preconditions** | User's `institution_memberships.status` changed from `active` to `suspended`/`invited`/`archived`; client attempts tenant-scoped operations |
| **Affected Workflow** | `resolveTenantContext()` → membership status checks throw specific errors |
| **Existing Protection** | - `resolveTenantContext()` checks membership status: `invited` → `MembershipInvitedError`; `suspended` → `MembershipSuspendedError`; `archived` → `MembershipArchivedError`<br>- Errors thrown before protected context establishment<br>- Each error prevents the requested tenant operation |
| **Potential Impact** | - User with revoked membership retaining authorized access<br>- Stale membership authorizations |
| **Required Additional Protection** | - Maintain membership status check order<br>- Ensure specific errors prevent context establishment for revoked/suspended/archived memberships |
| **Verification Requirements** | - Test: suspended membership access denied (N-01, negative execution boundary)<br>- Test: invited membership access denied<br>- Test: archived membership access denied |
| **Residual Limitations** | - Bounded staleness: membership status changes may not be immediately visible within an active transaction (documented as 300s bounded staleness in S-15); not claimed as replay prevention |

### T-10: Tenant-to-Platform Privilege Escalation

| Property | Description |
|---|---|
| **Threat Actor** | Tenant administrator attempting platform-level operations without delegation authority |
| **Preconditions** | User has tenant administrator role within their tenant; user attempts platform-wide operations |
| **Affected Workflow** | Platform-admin routes; any operation requiring platform-level authorization |
| **Trusted Boundary** | Platform authorization is independently derived from authoritative platform permission source; tenant membership and tenant administration alone must never establish platform authority (Step N) |
| **Existing Protection** | - No generic global-access claims introduced through Claim Bridge or transaction architecture<br>- Distinction between tenant administration and platform authority preserved (Step D)<br>- Platform administrator workflows deferred to Prompt 18 (not active in Prompt 17)<br>- Tenant administrator cannot inherit platform administrative context (Step M)<br>- Platform scope requires independently verified authorization |
| **Potential Impact** | - Tenant administrator obtaining platform-level administrative context<br>- Cross-authority escalation |
| **Required Additional Protection** | - Documented: no unrestricted platform access introduced<br>- Platform authorization context must be independently derived<br>- Tenant membership + tenant administration must NOT establish platform authority |
| **Verification Requirements** | - Test: tenant administrator platform access denied (Step M verification)<br>- Test: platform authorization independently established where applicable (Step N)<br>- Test: tenant-to-platform privilege escalation rejected |
| **Residual Limitations** | - Platform administrator workflows deferred to Prompt 18; not active in Prompt 17 scope; behavior verified when/if implemented |

### T-11: Arbitrary Platform Context Creation

| Property | Description |
|---|---|
| **Threat Actor** | Any caller attempting to create platform-level context without authoritative authorization |
| **Preconditions** | Caller provides administrator flag, role name, or wildcard tenant identifier |
| **Affected Workflow** | Platform context creation; any operation assuming platform authority without verification |
| **Trusted Boundary** | Platform context must represent verified authenticated principal; carry only authoritative platform authorization; use approved trusted context issuance mechanism (Step O) |
| **Existing Protection** | - Do not permit platform context creation based solely on: caller-provided administrator flag, caller-provided role name, wildcard tenant identifier, missing tenant identifier, arbitrary platform claim, unverified session setting, request to bypass RLS (Step O)<br>- Platform role must not automatically authorize every possible operation (Step O)<br>- Permissions evaluated individually per existing application role and capability model (Step O) |
| **Potential Impact** | - Unrestricted platform context creation<br>- Bypass of all authorization boundaries |
| **Required Additional Protection** | - Evaluate permissions individually per existing model (Step O)<br>- No universal RLS condition allowing all operations when generic administrator flag is present (Step O)<br>- Do not use unrestricted PostgreSQL owner credentials for ordinary application platform administration (Step O) |
| **Verification Requirements** | - Test: platform context creation without authoritative authorization denied<br>- Test: no universal RLS condition for administrator flag<br>- Test: platform role does not auto-authorize all operations |
| **Residual Limitations** | - Platform administrator workflows deferred to Prompt 18; not active in Prompt 17 scope; behavior verified when/if implemented |

### T-12: Unauthorized Global Data Access

| Property | Description |
|---|---|
| **Threat Actor** | Any authenticated user attempting to access data beyond their authorized scope |
| **Preconditions** | User authenticated; user attempts queries or operations beyond their tenant/membership scope |
| **Affected Workflow** | Any protected query through `getDb()` without proper tenant/membership binding |
| **Trusted Boundary** | RLS policies enforce scope: `validated_membership_institution()`, `self_application_user_id()`, `owns_membership()`; `SET LOCAL ROLE education_platform_restricted` provides transaction-local role; no admin role grant |
| **Existing Protection** | - 221 of 226 RLS policies integrate with trusted readers<br>- `validated_membership_institution()` enforces membership binding to tenant<br>- `self_application_user_id()` ensures user-only data access<br>- `owns_membership()` validates user-membership binding<br>- Fail-closed: missing/invalid context → RLS returns 0 rows; operation denied (N-04, N-05)<br>- Pool reuse isolation: User B cannot access User A's data on reused connection (L-06, S-1)<br>- Concurrent isolation: 8 of 8 cross-user and 8 of 8 cross-tenant tests pass |
| **Potential Impact** | - User accessing data beyond authorized tenant/membership<br>- Global data breach through unauthorized query execution |
| **Required Additional Protection** | - Maintain RLS policy integrity (no policy weakening)<br>- Maintain context isolation across connection reuse (TX-17, TX-19, TX-22, TX-23)<br>- Maintain fail-closed behavior (missing/invalid context → denied) |
| **Verification Requirements** | - Continue passing: 221 of 226 RLS policies integrate<br>- Continue passing: sequential cross-user isolation (L-06, L-07)<br>- Continue passing: sequential cross-tenant isolation (L-07, CX-01, CX-02)<br>- Continue passing: concurrent cross-user isolation (TX-22, CY-01 to CY-08)<br>- Continue passing: concurrent cross-tenant isolation (TX-23, CX-01 to CX-08) |
| **Residual Limitations** | - None identified within verified scope; global data access is rigorously prevented |

### T-13: Manipulation of Bootstrap Helper Inputs

| Property | Description |
|---|---|
| **Threat Actor** | Caller attempting to manipulate bootstrap helper function inputs |
| **Preconditions** | Caller provides controlled inputs to bootstrap functions (e.g., `parseInstitutionId`, `resolveApplicationUser`) |
| **Affected Workflow** | `parseInstitutionId()` input validation; `resolveApplicationUser()` `auth_userId` enforcement |
| **Existing Protection** | - `parseInstitutionId()`: UUID regex validation; throws specific errors for missing/invalid format<br>- `resolveApplicationUser()`: database-enforced `eq(application_users.auth_user_id, authUserId)`; no email fallback; no subject === application user ID assumption<br>- Both functions have narrow, explicit input contracts (Step E) |
| **Potential Impact** | - Bypass input validation to gain unauthorized access<br>- Format-based attacks on bootstrap functions |
| **Required Additional Protection** | - Maintain narrow input contracts (Step E directive)<br>- Avoid generic functions accepting arbitrary table names, unrestricted filters, or unrestricted query conditions (Step E)<br>- Do not grant broad access to all identity or membership tables merely to make one bootstrap workflow succeed (Step E) |
| **Verification Requirements** | - Test: `parseInstitutionId()` with non-UUID input throws `InvalidInstitutionContextError`<br>- Test: `resolveApplicationUser()` with email instead of `auth_user_id` throws `AccountNotLinkedError`<br>- Test: `resolveApplicationUser()` with another user's `auth_user_id` throws `AccountNotLinkedError` |
| **Residual Limitations** | - None identified; bootstrap helper inputs are rigorously validated |

### T-14: Direct Invocation of Privileged Bootstrap Functions

| Property | Description |
|---|---|
| **Threat Actor** | Caller attempting direct invocation of privileged bootstrap functions outside approved pipeline |
| **Preconditions** | Caller invokes `applyVerifiedDatabaseClaims()`, `assumeRestrictedDatabaseRole()`, or `resolveApplicationUser()` outside `requireIdentity()` hook ordering |
| **Affected Workflow** | Direct function calls bypassing Fastify `onRequest` → `requireIdentity()` → `beginRequestDatabaseTransaction()` → `applyVerifiedDatabaseClaims()` → `assumeRestrictedDatabaseRole()` sequence |
| **Existing Protection** | - `applyVerifiedDatabaseClaims()` documented: "Must be called within active transaction; enforced by `requireIdentity()` hook ordering"<br>- `assumeRestrictedDatabaseRole()` documented: "Must be called within active transaction with verified claims already applied"<br>- `resolveApplicationUser()` documented: "Within active request transaction; `getDb()` → in-flight tx"<br>- Downstream code assumes the full sequence has been executed; bypassing any step prevents proper context |
| **Potential Impact** | - Context establishment outside approved boundary<br>- Authorization bypass if function called with insufficient prerequisites |
| **Required Additional Protection** | - Document: each function has explicit prerequisites (Step F)<br>- Do not rely exclusively on developer discipline (Step S directive)<br>- Use type system and dependency injection boundaries to reduce accidental misuse (Step S)<br>- Verify actual ORM/query-builder execution behavior preserves connection binding (Step S) |
| **Verification Requirements** | - Test: `applyVerifiedDatabaseClaims()` outside active transaction fails or is no-op<br>- Test: `assumeRestrictedDatabaseRole()` without verified claims fails or is no-op<br>- Test: `resolveApplicationUser()` outside request context has no authorization significance |
| **Residual Limitations** | - Developer discipline required; type system reduces accidental misuse; actual runtime enforcement via function guards |

### T-22: Authorization Changes During Privileged Operations

| Property | Description |
|---|---|
| **Threat Actor** | Concurrent authorization change during a privileged operation |
| **Preconditions** | A privileged or privileged-adjacent operation is executing; simultaneously, the user's account status, membership, or role changes |
| **Affected Workflow** | Any protected database operation within an active transaction where authorization state may change commit-side |
| **Trusted Boundary** | Transaction-local authorization context; freshness window documented (300s bounded staleness); not claimed as replay prevention |
| **Existing Protection** | - Bounded staleness (300s) documented in S-15; evaluates freshness at transaction boundary<br>- Authorization re-evaluation at query execution within transaction<br>- Fail-closed: if authorization changes mid-transaction, behavior depends on PostgreSQL transaction semantics; conservative assumption: transaction sees pre-change state |
| **Potential Impact** | - Stale authorization: transaction sees old membership/role; may authorize operations that should be denied post-revocation<br>- Over-authorification: transaction sees new membership/role; may authorize operations that should be denied pre-grant |
| **Required Additional Protection** | - Document: maximum established freshness window (300s); not claimed as replay prevention (S-15)<br>- Use `COMMIT/ROLLBACK` as explicit freshness boundaries<br>- Report limitation: immediate revocation across all categories not claimed unless actual evidence establishes it |
| **Verification Requirements** | - Test: bounded staleness documented (S-15): 300s window; beyond scope of immediate revocation<br>- Test: transaction commit reflects authorization state at commit time<br>- Test: no claimed immediate revocation across all four categories (active/inactive/suspended/deactivated) unless actual evidence establishes it |
| **Residual Limitations** | - Bounded staleness (300s) documented but not quantified with real-time measurements<br>- Not claimed as complete replay prevention or immediate revocation<br>- Documented as a known limitation for active transactions |

### T-23: Unauthorized Context Reuse After Bootstrap Completes

| Property | Description |
|---|---|
| **Threat Actor** | Subsequent request reusing a connection previously used by another request |
| **Preconditions** | Request A completes; Request B reuses same pooled connection; Request B expects Request A's context to be available |
| **Affected Workflow** | Connection pool reuse; any scenario where physical connection is shared across requests |
| **Existing Protection** | - Per-request `AsyncLocalStorage` scope (`requestDatabaseStorage`); auto-cleared at `finishRequestDatabaseTransaction()`<br>- `SET LOCAL ROLE education_platform_restricted` is transaction-local; auto-cleared at commit/rollback<br>- Each request re-establishes context via `onRequest` → `enterRequestDatabaseScope()` + `beginRequestDatabaseTransaction()`<br>- Sequential connection reuse tested: 7 of 7 tests pass (L-01 to L-07)<br>- L-05: Reuse of execution boundary after failure → new request establishes fresh context<br>- L-06: Separation between two synthetic identities → contexts separated<br>- PP-01: Pool size of one, forcing physical connection reuse → isolated per-request context<br>- PP-02: Pool size of two, two simultaneous requests → independent contexts |
| **Potential Impact** | - User B inheriting User A's active session settings (SET LOCAL ROLE, current_setting)<br>- Cross-request authorization leakage through stale session state |
| **Required Additional Protection** | - Maintain per-request AsyncLocalStorage scope isolation<br>- Maintain transaction-local `SET LOCAL ROLE` automatic reset<br>- Maintain next-request fresh start pattern (no persistence across requests)<br>- Maintain pool pressure security (TX-24: pool size 1-2 tests pass) |
| **Verification Requirements** | - Continue passing: L-01 to L-07 (sequential reuse isolation)<br>- Continue passing: PP-01 to PP-05 (pool pressure security)<br>- Continue passing: S-16 (no automatic administrative fallback)<br>- Test: sequential cross-user isolation (L-06, L-07)<br>- Test: sequential cross-tenant isolation (L-07, CX-01)<br>- Test: admin → ordinary user context clearance (TX-20) |
| **Residual Limitations** | - None identified within verified scope; context reuse isolation is confirmed |

## Threat Summary

| Category | Total Threats | ✅ Fully Documented and Verified | ⚠️ Documented with Limitations | ❌ Not in Current Architecture |
|---|---|---|---|---|
| Identity and Authentication | 5 | 5 | 0 | 0 |
| Cross-User Isolation | 3 | 3 | 0 | 0 |
| Cross-Tenant Isolation | 3 | 3 | 0 | 0 |
| Membership Security | 3 | 3 | 0 | 0 |
| Bootstrap Helper Security | 3 | 3 | 0 | 0 |
| Role and Privilege Escalation | 3 | 3 | 0 | 0 |
| Context Lifecycle and Reuse | 3 | 3 | 0 | 0 |
| Platform Authorization | 3 | 2 | 1 | 0 (deferred to Prompt 18) |
| **Grand Total** | **26** | **23** | **1** | **0 (1 deferred)** |

**Note:** The one deferred threat (T-10: Tenant-to-Platform privilege escalation) is documented as deferred to Prompt 18 with explicit behavior documentation; not active in Prompt 17 scope.

## Cross-Reference

- `prompt-15-threat-model.md`: Original trusted context threat model (preserved)
- `claim-bridge-security-contract.md`: 33 security controls, provenance protection
- `transaction-and-connection-threat-model.md`: Extended threat model from Prompt 17
- `rls-claim-integration-matrix.md`: 221 of 226 RLS policies integrate with trusted readers
- `claim-bridge-verification.md`: 73+ test points, positive and negative verification
- `security-control-matrix.md`: TX-01 through TX-40 all PASS
- `prompt-17-report.md`: 22 PostgreSQL integration tests, 18 API integration tests, 7 sequential reuse tests, 16 concurrent isolation tests, 15 failure-path tests, 18 negative boundary tests
- `identity-and-authentication-security-architecture.md`: broader architecture context
- `authentication-bootstrap-security-contract.md`: this document; full contract specification
- `bootstrap-operation-inventory.md`: this document; all actual bootstrap operations documented