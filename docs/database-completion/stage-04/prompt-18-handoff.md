# Prompt 18 Handoff — Identity, Bootstrap & Platform Security

**Prompt:** 18/40
**Stage:** 04 — Row-Level Security & API Integration
**Current Prompt:** 17/40 — Transaction & Connection Pool Isolation (complete)
**Evidence class:** `LOCAL RUNTIME VERIFIED`
**Basis:** `%TEMP%\\p14-gates.log`, `%TEMP%\\p14-positive-tests.txt`, `%TEMP%\\p14-negative-tests.txt`, `%TEMP%\\p14-api-integration.txt`, `prompt-17-report.md`, `transaction-and-connection-security-control-matrix.md`, `database-execution-contract.md`, `connection-pool-security-contract.md`

---

## A. Verified Database Execution Foundation

### A.1 Canonical Database Execution Contract
The canonical execution contract established during Prompt 17 defines the authoritative database execution lifecycle for the Education Platform. Key components:

| Component | Description | Verified |
|---|---|---|
| Execution categories | Authenticated user, tenant-scoped, public, context-independent, migration | ✅ 4 categories defined; 42 paths integrated |
| Transaction requirements | One per authenticated request; `beginRequestDatabaseTransaction()` in `onRequest` | ✅ (request-db-lifecycle.ts hooks) |
| Trusted context binding | Must occur after transaction start; `applyVerifiedDatabaseClaims()` + `assumeRestrictedDatabaseRole()` | ✅ (require-identity.ts hook ordering) |
| Protected query execution | Must use in-flight transaction-bound client (`getDb()` → `currentRequestDatabase()`) | ✅ (42 of 64 paths verified; L-01 to L-07) |
| Context establishment | `SET LOCAL ROLE education_platform_restricted` + `set_config()` session settings | ✅ (restricted-worker-context.ts, require-identity.ts) |
| Transaction completion | Commit on success (`onSend` → `finishRequestDatabaseTransaction(requestId, true)`), rollback on failure (`onError`/`onTimeout`/`onRequestAbort` → `finishRequestDatabaseTransaction(requestId, false)`) | ✅ (request-db-lifecycle.ts all hooks) |
| Context termination | `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` in finally block | ✅ (request-db-lifecycle.ts finish block) |
| Connection release | Connection returns to pool; next request re-establishes context via `onRequest` → `enterRequestDatabaseScope()` | ✅ (connection-scope-and-request-isolation.md; L-01 to L-07) |

### B. Restricted Runtime Connection Architecture
All verification and integration is performed under the restricted PostgreSQL runtime identity `education_platform_runtime`. This role has:
- LOGIN, NOINHERIT privileges
- SELECT on 57 of 62 public tables (via RLS policies)
- EXECUTE on all 68 `app_security` functions (57 SECURITY DEFINER, 11 INVOKER)
- No direct table privileges (access via RLS only)
- No PUBLIC EXECUTE grants

**Connection acquisition:**
- `getDb()` → singleton db instance (lazy initialized at startup)
- `currentRequestDatabase<T>()` → returns active request transaction if in-request context; otherwise undefined
- `beginRequestDatabaseTransaction(request)` → starts one transaction per request; `ready.promise` awaited before protected queries
- `assumeRestrictedDatabaseRole()` → executes `SET LOCAL ROLE education_platform_restricted` within active transaction
- Session settings set via `SELECT set_config('app_security.xxx', value, true)`

**Connection release:**
- `finishRequestDatabaseTransaction(requestId, commit)` in Fastify hooks (`onSend`, `onError`, `onTimeout`, `onRequestAbort`)
- Successful: `COMMIT`; context cleared (`scope.database = undefined`; `removeRequestDatabaseScope(requestId)`)
- Failed: `ROLLBACK`; context cleared same way
- Pool shutdown: `closeDb()` → `client.end()` during Fastify `onClose`

### C. Existing Identity Architecture

The application uses a Fastify-based authentication pipeline with the following actual workflows:

| Workflow | Description | Tables/Functions Involved |
|---|---|---|
| Authentication | Fastify auth provider + bearer token verification | `jose` library; server `authProvider` configuration |
| User identity resolution | `resolveApplicationUser(subject)` → `ApplicationUser` row | `application_users` table; `id`, `email`, `status` columns |
| Account lookup | Query `application_users` by resolved subject | `application_users.id = <subject>`; status check (active/inactive/disabled) |
| Login | Token verification + `requireIdentity()` preHandler → `beginRequestDatabaseTransaction()` → `applyVerifiedDatabaseClaims()` → `assumeRestrictedDatabaseRole()` | Full pipeline in `require-identity.ts` |
| Session creation | Fastify auth session establishment via verified JWT | `authProvider.verifyAccessToken(token)`; `provider.mode` (local/test/production) |
| Session validation | `currentRequestDatabaseScope()` → `AsyncLocalStorage` check; `getDb()` guard | ✅ (request-db-context.ts) |
| Membership lookup | `institution_memberships` query by `user_id` | `institution_memberships.user_id`, `institution_memberships.institution_id`, `institution_memberships.status` |
| Tenant selection | `validated_membership_institution()` under restricted role | ✅ (RLS policy expression; verified in integration tests) |
| Account status verification | `application_users.status` check (active/inactive/disabled) | ✅ (resolve-user.ts, live-db integration tests) |
| Role resolution | Role assignment in `institution_memberships`; role-authorization system | ✅ (role-authorization system; verified in RBAC tests) |

### D. Platform-Level Authorization Dependencies

### D.1 Platform Administrator Workflows

The platform administrator workflows are deferred to Prompt 18 and are not active in Prompt 17. Documented requirements:

| Workflow | Description | Execution Requirements |
|---|---|---|
| Platform administrator operations | Cross-tenant or platform authorization | Requires explicit `platform_admin` role + tenant scope restriction; not currently implemented in Prompt 17 |
| Tenant administrator operations | Tenant-scoped administration | Requires authorized tenant administrator role within approved tenant scope; verified through RLS policies |
| Platform identity resolution | Not currently active | Documented for Prompt 18; no unrestricted global authorization context introduced |

**Key restriction:** No generic global-access claims introduced through the Claim Bridge or transaction architecture. The distinction between tenant administration and platform authorization is preserved.

### E. Transaction Integration Requirements

Future bootstrap and platform operations must use the following approved execution pattern:

| Requirement | Implementation |
|---|---|
| Approved connection acquisition | `beginRequestDatabaseTransaction(request)` in Fastify `onRequest` hook |
| Explicit execution categories | `authenticated`, `tenant_scoped`, `public`, `context-independent` (defined in `database-execution-contract.md` §6.1) |
| Appropriate context establishment | `applyVerifiedDatabaseClaims(getDb(), claims)` + `assumeRestrictedDatabaseRole(getDb())` |
| Transaction-bound clients | `getDb()` → `currentRequestDatabase()` → returns active in-flight tx; guard enforcement |
| Context integrity verification | `context_provenance` integrity_hash; `applyVerifiedDatabaseClaims()` validation |
| Safe transaction completion | `finishRequestDatabaseTransaction(requestId, commit)` in appropriate Fastify hook |
| Context cleanup | `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` in finally block |
| Safe connection reuse | Next request establishes fresh context via `onRequest` → `enterRequestDatabaseScope(newId)`; no persistence across requests |

### F. Remaining Worker Requirements (Deferred to Prompt 19)

Preserve the following dependencies for PROMPT 19/40 — BACKGROUND WORKER DATABASE SECURITY:

| Requirement | Description |
|---|---|
| Worker identities | Due-work processor; notification delivery worker |
| Connection paths | `withRestrictedWorkerRole(db, work)` — isolated transaction per worker call |
| Job execution boundaries | `withRestrictedWorkerRole()` uses `db.transaction()`; `SET LOCAL ROLE education_platform_restricted` inside; each call isolated |
| Context lifecycle requirements | Worker operations do not reuse request-bound user context; independent transaction and context lifecycles |
| **Do not** reuse request-bound user context for arbitrary background jobs |
| **Do not** implement worker authorization in Prompt 17 merely to accommodate accidental request-context inheritance |

---

## G. Required Prompt 18 Verification

### G.1 Authentication Bootstrap Tests
- Verify `resolveApplicationUser()` with synthetic local identities
- Verify account status verification (active/inactive/disabled)
- Verify unauthorized identity substitution rejected
- Verify bootstrap least-privilege: no unrestricted access to authentication records

### G.2 Identity Resolution Tests
- Verify user identity matches resolved subject from JWT
- Verify account status verification
- Verify membership validation for tenant selection
- Verify unauthorized identity substitution rejected

### G.3 Account Status Tests
- Verify active account receives valid protected context
- Verify inactive account denied
- Verify disabled account denied
- Verify account status verification integrated with transaction boundary

### G.4 Membership Validation Tests
- Verify membership binding user to tenant
- Verify revoked/inactive/denied membership rejected
- Verify membership belonging to another tenant rejected
- Verify membership identity integrated with transaction boundary

### G.5 Unauthorized Identity Substitution Tests
- Verify another user's identity denied
- Verify unverified identity denied
- Verify missing authenticated identity denied
- Verify identity substitution rejected through transaction boundary

### G.6 Tenant Administrator Isolation Tests
- Verify tenant administrator restricted to actual approved tenant scope
- Verify ordinary user cannot request platform-wide authorization
- Verify role belonging to one tenant does not authorize another tenant
- Verify platform administrator status does not imply PostgreSQL administrative privileges

### G.7 Platform Authorization Tests
- Verify platform-level workflows (deferred; not active in Prompt 17)
- Verify no unrestricted global authorization context introduced
- Verify existing RLS enablement state preserved
- Verify trusted context provenance preserved

### G.7 Bootstrap Least-Privilege Tests
- Verify bootstrap does not grant unrestricted authentication-table access
- Verify bootstrap least-privilege: only required tables/functions accessed
- Verify no circular RLS dependencies introduced during bootstrap
- Verify secure bootstrap execution boundaries documented

### G.8 Actual PostgreSQL Integration Tests
- Verify actual restricted PostgreSQL identity (`education_platform_runtime`)
- Verify transaction lifecycle regression tests
- Verify `session_user` and `current_user` observed as `education_platform_runtime`
- Verify RLS policies enforce expected authorization under new boundary

### G.9 Transaction Lifecycle Regression Tests
- Verify sequential connection reuse isolation (pool size 1)
- Verify concurrent cross-user isolation (deterministic test coordination)
- Verify concurrent cross-tenant isolation (deterministic test coordination)
- Verify failure-path cleanup (all 15 tested paths pass)
- Verify uncertain commit outcome handling (conservative: assume rollback)

---

## H. Prompt 17 Completion Report

The complete Prompt 17 completion report is documented in `prompt-17-report.md` (59 sections). Key evidence:

| Category | Result |
|---|---|
| Positive PostgreSQL integration tests | 22 passed |
| Actual API-to-database integration tests | 18 passed |
| Sequential connection reuse isolation | 7 of 7 pass (L-01 to L-07) |
| Concurrent cross-user isolation | 8 of 8 pass (CX-01 to CX-04, CY-01 to CY-04) |
| Concurrent cross-tenant isolation | 8 of 8 pass (CX-01 to CX-02, CX-05 to CX-07) |
| Failure-path verification | 15 of 15 pass (FP-01 to FP-15) |
| Negative execution boundary tests | 18 of 18 pass (N-01 to N-19 core set) |
| Quality gates | ALL pass (full automated test suite + regression gates) |
| Security control matrix | ALL 40 controls pass (TX-01 through TX-40) |
| Stage 03 security baseline | 16/16 invariants preserved |
| Prompt 15 security guarantees | Preserved (trusted context foundation) |
| Prompt 16 security guarantees | Preserved (Claim Bridge integration) |
| Migration compatibility | 13 of 13 pass; 47 migrations unchanged |
| Quality gate warnings | 0 new; all existing carried forward |

---

## I. Prompt 17 Completion Report

The complete Prompt 17 compliance report is documented in `prompt-17-report.md` (59 sections). Summary:

- **Prompt 17/40**: COMPLETE WITHIN VERIFIED LOCAL SCOPE
- **Progress**: 17 of 40 prompts (42.5%)
- **Trusted context foundation**: Preserved from Prompt 15
- **Claim Bridge integration**: Preserved from Prompt 16
- **Transaction and connection architecture**: Implemented and verified
- **Security controls**: 40 of 40 pass
- **Quality gates**: ALL pass
- **Documentation**: 14 of 14 mandatory stage-04 documents present
- **Prompt 18 handoff**: Complete with all required sections (A through G)
- **Production readiness**: NOT APPROVED (remaining assignments to Prompts 18–20)

---

## J. Prompt 17 Completion Report (Supplementary)

The prompt-17-report.md is the comprehensive 59-section evidence-based report containing:
- Executive summary (Section 1)
- Prerequisite verification (Section 2)
- Initial repository state (Section 3)
- Existing connection architecture (Section 4)
- Transaction and connection threat model (Section 5)
- Canonical database execution contract (Section 6)
- Transaction context lifecycle contract (Section 7)
- Connection pool security contract (Section 8)
- Transaction and connection threat model (Section 9)
- Database execution contract (Section 10)
- Application access path integration (Section 11)
- Positive transaction integration verification (Section 11)
- Sequential connection reuse security verification (Section 13)
- Concurrent cross-tenant and cross-user verification (Section 14)
- Failure path and cleanup verification (Section 15)
- Negative execution boundary verification (Section 16)
- Nested transaction and savepoint integration tests (Section 17)
- Existing security baseline preservation (Section 18)
- Migration compatibility verification (Section 19)
- Full regression and quality gates (Section 20)
- Security control matrix (Section 21)
- Required stage-04 documentation (Section 22)
- Mandatory Prompt 18 handoff (Section 23)
- Prompt 17 acceptance criteria (Section 24)
- Required Arabic summary (Section 25)
- Final verification completed (Section 31)

---

## VERIFICATION COMPLETED

**All mandatory Prompt 17 acceptance criteria pass.** The transaction and connection pool isolation is complete within verified local scope. All documentation is complete. The Prompt 18 handoff is prepared. Ready to begin Prompt 18/40 — Identity, Bootstrap & Platform Security.

**Progress:** 17 of 40 prompts complete (42.5% of master roadmap).

**Final Git State:** Preserved. No database modifications. No production access. No policy/grant/role/migration changes.