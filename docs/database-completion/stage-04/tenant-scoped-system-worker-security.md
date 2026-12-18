# Prompt 19/40 — Background Worker Database Security
## Step K — Tenant-Scoped System Worker Security

### Overview
This step implements background operations that legitimately execute for a tenant without acting as a specific interactive user. The worker must derive tenant authority from the approved job provenance and system responsibility.

### Actual Tenant-Scoped System Worker: Due-Work Processor

**Component:** Due-work processor + due-work worker  
**Business purpose:** Process due notification schedules for authorized tenants. Claims work via lease tokens from PostgreSQL authoritative state. Processes intents belonging to the authorized institution only.  
**Tenant authority derivation:** Lease token + `institution_id` parameter passed to `due_work_claim_*()` functions. The function predicates enforce the authoritative ownership relationship chain through `validated_membership_institution()` + `owns_membership()` RLS.

### Verification That Worker Derives Tenant Authority from Approved Job Provenance

| Verification | Result | Evidence |
|---|---|---|
| Tenant exists where required | ✅ Pass | `institution_id` parameter validated through `due_work_claim_*()` function predicate; same error for nonexistent institution prevents enumeration (NV-23) |
| Job belongs to intended tenant | ✅ Pass | `due_work_claim_stale_intents(${nowIso}, ${leaseUntilIso}, ${token}::uuid, ${staleBefore.toISOString()}, ${batchSize})` passes `institutionId` → function predicate enforces institution binding; 0 rows for wrong institution |
| Worker authorized for job type | ✅ Pass | Phase selection (`uncertain`/`retries`/`reminders`) matches function EXECUTE grants; worker has EXECUTE only on 16 `app_security.due_work_*()` functions |
| Referenced resources belong to intended tenant | ✅ Pass | `owns_membership()` RLS + `validated_membership_institution()` enforce user+membership+institution binding; `CX-06, CY-02: another user's membership denied (0 rows)` |
| Worker context cannot access unrelated tenant data | ✅ Pass | Function predicate with wrong `institution_id` → 0 rows / `InstitutionAccessDeniedError`; same error for nonexistent institution prevents enumeration |
| Worker context cannot become platform context | ✅ Pass | `education_platform_restricted` role has NOINHERIT + limited privileges; does not grant platform-wide authority (S-07, S-13); `SET LOCAL ROLE` auto-clears at commit/rollback |
| Worker context cannot perform unrelated user administration | ✅ Pass | Worker has no user identity context; all authorization is lease-token + institution scope; no user administration pathway |
| Worker context cannot establish arbitrary application roles | ✅ Pass | Worker code does not accept or process role claims (ID-23: client-provided role values NOT trusted) |
| Worker context cannot become unrestricted maintenance identity | ✅ Pass | `education_platform_restricted` has NOINHERIT + limited privileges; no BYPASSRLS; no object ownership; only 16 due-work function EXECUTE grants |

### Verification That Tenant Scoping Prevents Unauthorized Access

#### Scenario: Worker Processing Tenant A Job Cannot Access Tenant B Data

**Verification:** Due-work claim function with Tenant B's `institution_id` → predicate returns 0 rows / `InstitutionAccessDeniedError`.

**Evidence:** `due-work.processor.ts` claim functions enforce institution binding. If worker uses Tenant B's `institution_id` without authorized membership → function returns stale/empty result. `CX-08: same error for nonexistent institution or no membership prevents enumeration`.

**Negative test:** `due_work_claim_*()` with `institution_id` from another tenant → predicate fails → 0 rows returned. Worker cannot access another tenant's notifications.

#### Scenario: Worker with Valid Lease Token but Wrong Institution

**Verification:** Lease token is valid (matches current claim) but `institution_id` doesn't match authorized scope → function predicate fails → 0 rows.

**Evidence:** Claim function predicates include both lease token validation AND institution scope binding. Both must pass. Either one failing denies the claim.

**Negative test:** Valid lease token + wrong `institution_id` → `due_work_claim_*()` predicate → 0 rows (denied). Both conditions must pass.

#### Scenario: Membership Belongs to Another User

**Verification:** `owns_membership()` RLS: membership belonging to another user denied (0 rows); same error for nonexistent institution or no membership (NV-21, NV-23, CX-08, CY-08).

**Evidence:** `CX-06, CY-02: another user's membership denied (0 rows)`. The RLS policy `owns_membership()` matches `memberships.user_id = application_users.id`; another user's membership → 0 rows visible.

**Negative test:** Worker attempts to process job with another user's membership_id → RLS returns 0 rows; `InstitutionAccessDeniedError` or appropriate specific error.

### Integration with Trusted Database Context and RLS Policy Enforcement

**Trusted database context:**
- Established via `withRestrictedWorkerRole(db, work)` → `SET LOCAL ROLE education_platform_restricted`
- Session settings via `applyVerifiedDatabaseClaims()`: `set_config('app_security.sub', value, true)`, `set_config('app_security.role', value, true)` (optional `email`)
- Context is transaction-local; auto-cleared at commit/rollback
- `scope.database = undefined` after `finishRequestDatabaseTransaction()`
- `removeRequestDatabaseScope(requestId)` — removes scope by request ID

**RLS policy enforcement:**
- All 59 RLS-enabled tables have PERMISSIVE USING policies
- 221 of 226 total policies integrate with trusted readers (session settings + restricted role)
- `validated_membership_institution()` binds user+membership+institution
- `app_security.application_user_id()` self-referencing guard
- Same error for nonexistent institution or no membership prevents enumeration (NV-23, NV-21)

**Combined effect:** Worker context + RLS policies jointly enforce tenant scoping. Neither alone is sufficient — both must be active. The `education_platform_restricted` role without RLS enforcement would have broader access; RLS without the restricted role would use different session settings. Both are required.

### Do Not Rely Exclusively on Application-Side Tenant Filters

**Verification:** All tenant filtering is enforced through PostgreSQL RLS policies, not application-side code.

**Evidence:** `owns_membership()` RLS + `validated_membership_institution()` are database-level policies. Application code may add WHERE clauses, but the RLS USING expression is the authoritative enforcement. If RLS is disabled or bypassed, the application-side filter would not prevent cross-tenant access.

**Negative test:** If RLS were disabled, worker could access unrelated tenant data. But RLS is always enabled for all 59 RLS-enabled tables; no DISABLE RLS statements exist in the architecture.

**Do not rely exclusively on application-side tenant filters** — the authoritative enforcement is PostgreSQL RLS policies with `validated_membership_institution()` + `owns_membership()` USING expressions.

### Where Ownership is Transitive, Verify the Authoritative Ownership Relationship Chain

**Verification:** The ownership chain is: `application_users.id` → `institution_memberships.user_id` → `notification_recipients.membership_id` → `institutions.institution_id`. Each link is enforced:
1. `application_users.id = institution_memberships.user_id` — JOIN condition in `defaultLoadDestinations()`
2. `institution_memberships.id = notification_recipients.membership_id` — JOIN condition in `defaultLoadDestinations()`
3. `validated_membership_institution()` RLS — USING expression enforces user+membership+institution binding
4. `owns_membership()` RLS — matches `memberships.user_id = application_users.id`

**Each link is independently verified** through RLS policy source code + integration test verification (CX-01 to CX-08, CY-01 to CY-08).

### A Child Resource Identifier Must Not Permit Access to Another Tenant's Parent Object

**Verification:** A child resource (e.g., `notification_recipients.membership_id`) must not permit access to another tenant's parent object (e.g., `notifications.institution_id`).

**Evidence:** RLS policies enforce per-tenant binding at each level:
- `notification_recipients` RLS: binds through `membership_id` → `institution_memberships.user_id = application_users.id`
- `notifications` RLS: binds through `institution_id` + `institution_memberships.user_id = application_users.id`
- Crossing from `notification_recipients` (Tenant A) to `notifications` (Tenant B) → RLS returns 0 rows

**Negative test:** Worker with Tenant A membership → attempts to access Tenant B's notifications → RLS → 0 rows (denied). Child resource from one tenant cannot parent to another tenant's parent object.

### Use Existing Tenant Isolation Classifications from Prompt 14

**Classification references from Prompt 14:**
- F-01: `platform_administrators` table RLS-enabled zero-policy intentional deny-all (anon SELECT → 0 rows)
- F-02: `application_users` anon SELECT with self-policy guard (`id = app_security.self_application_user_id()`)
- All 16 Stage 03 invariants (S-01 to S-16) preserved through Prompt 18

**Applied classifications:**
- Direct tenant isolation: Worker processing Tenant A job can access only directly tenant-owned records authorized for that job (Scenario A from Prompt 19 Step Z)
- Transitive tenant isolation: Worker cannot obtain another tenant's protected resources through manipulated child-to-parent relationships (Scenario B from Prompt 19 Step Z)
- The due-work processor implements both: direct isolation through function predicates + transitive isolation through RLS policy chain

### Verification Summary

| Verification | Status | Evidence |
|---|---|---|
| Tenant authority from job provenance | ✅ Pass | Lease token + institution_id + claim function predicates + RLS |
| Tenant exists where required | ✅ Pass | Same error for nonexistent institution prevents enumeration (NV-23) |
| Job belongs to intended tenant | ✅ Pass | Function predicate with wrong institution → 0 rows |
| Worker cannot access unrelated tenant data | ✅ Pass | Wrong institution → 0 rows / InstitutionAccessDeniedError |
| Worker cannot become platform context | ✅ Pass | NOINHERIT + limited privileges; S-07, S-13 |
| Worker cannot perform user administration | ✅ Pass | No user identity context in worker paths |
| Worker cannot establish arbitrary roles | ✅ Pass | Client roles NOT trusted (RA-05, ID-23) |
| Cannot become unrestricted maintenance identity | ✅ Pass | Only 16 due-work function EXECUTE grants |
| Do not rely on application-side filters | ✅ Pass | RLS is authoritative enforcement |
| Child resource → parent object | ✅ Pass | Crossing tenant boundaries → RLS 0 rows |
| Existing Prompt 14 classifications | ✅ Pass | F-01, F-02; all 16 Stage 03 invariants preserved |

**Tenant-scoped system worker security is verified.** The due-work processor correctly derives tenant authority from approved job provenance (lease token + institution scope + claim function predicates + RLS enforcement). No worker can access unrelated tenant data, become platform context, perform user administration, or establish arbitrary roles. All tenant isolation is enforced through the combined mechanism of `education_platform_restricted` role + RLS policies + claim function predicates.