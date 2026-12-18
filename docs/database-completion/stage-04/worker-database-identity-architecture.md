# Prompt 19/40 — Background Worker Database Security
## Step D — Define the Worker Database Identity Architecture

### Overview
This step evaluates whether existing background operations should use the established restricted runtime identity or separate worker identities, using the database role architecture established during Stage 03.

### Evaluated Options

#### Option 1: Established Restricted Runtime Identity
**Role name:** `education_platform_runtime`  
**Used by:** All background workers via `withRestrictedWorkerRole()` → `SET LOCAL ROLE education_platform_restricted`  
**Actually used:** The `education_platform_runtime` role is observed as `session_user` and `current_user` in all 22 PostgreSQL integration tests (RG-01, RG-02). However, the worker execution role is `education_platform_restricted`, not `education_platform_runtime`.

**Responsibilities:** General application runtime identity for authenticated requests; not the primary worker identity.

**Required authentication capability:** JWT bearer token verification via `provider.verifyAccessToken(token)` → `identity.subject` → `resolveApplicationUser()`  
**Required schema privileges:** USAGE on `app_security` schema; EXECUTE on `app_security.resolveApplicationUser()`, `app_security.applyVerifiedDatabaseClaims()`, `app_security.assumeRestrictedDatabaseRole()`  
**Required table privileges:** RLS-enforced SELECT on `application_users`, `institution_memberships`, `institutions`, `notification_recipients`, `notifications` (via `validated_membership_institution()`, `owns_membership()` guards)  
**Required function execution privileges:** EXECUTE on `app_security` SECURITY DEFINER functions (57 SECURITY DEFINER + 11 INVOKER grants to PUBLIC)  
**Required role memberships:** None beyond `education_platform_runtime` login role  
**Required effective permissions:** RLS policies enforce per-transaction authorization under restricted role + session settings; `set_config('app_security.sub', value, true)` for session `sub`; `set_config('app_security.role', value, true)` for session `role`  
**Prohibited administrative capabilities:** SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, object ownership, migration ledger modification, unrestricted schema modification, UNRESTRICTED function execution  
**RLS policy applicability:** All 59 RLS-enabled tables have PERMISSIVE USING policies; 221 of 226 total policies integrate with trusted readers (session settings + restricted role).  
**Connection configuration requirements:** Application uses pool-driven DATABASE_URL; worker receives DbExecutor via `withRestrictedWorkerRole(db, work)`; `SET LOCAL ROLE education_platform_restricted` at transaction start; auto-cleared at commit/rollback.

**Assessment:** The `education_platform_runtime` identity is observed in production via `session_user` and `current_user`; however, worker execution specifically uses `education_platform_restricted` role. The restricted role has NOINHERIT + limited privileges; it does not grant table access or admin role. This is the correct identity for worker execution.

---

#### Option 2: Separate Restricted Worker Identity
**Role name:** Not currently implemented as separate role — all workers use `education_platform_restricted` via `SET LOCAL ROLE` (transaction-local, not a separate login role).  
**Used by:** Due-work processor + due-work worker — all execute under `SET LOCAL ROLE education_platform_restricted` within `withRestrictedWorkerRole()`.  
**Actually used:** Yes — this is the current architecture.

**Responsibilities:** Worker-specific database execution under restricted least-privilege role. All due-work operations (claiming, retrying, materializing, canceling, parking) execute under this role.

**Required authentication capability:** N/A — worker authentication is via lease token, not JWT. The `education_platform_restricted` role is a PostgreSQL role, not authenticated via JWT.  
**Required schema privileges:** USAGE on `app_security` schema; EXECUTE on `app_security.due_work_*()` functions (narrow function set for due-work operations)  
**Required table privileges:** RLS-enforced SELECT on `application_users`, `institution_memberships`, `institutions`, `notification_recipients`, `notifications` (via `validated_membership_institution()`, `owns_membership()` guards); no direct table access from worker code  
**Required function execution privileges:** EXECUTE on `app_security.due_work_*()` functions (the due-work function set); 57 SECURITY DEFINER + 11 INVOKER EXECUTE grants to PUBLIC for `applyVerifiedDatabaseClaims()`, `assumeRestrictedDatabaseRole()`, `resolveApplicationUser()` — but workers only call `due_work_*()` functions  
**Required role memberships:** `education_platform_restricted` role (LOGIN, NOINHERIT, limited privileges)  
**Required effective permissions:** RLS policies enforce per-transaction authorization; `SET LOCAL ROLE education_platform_restricted` transaction-local; auto-cleared at commit/rollback; `scope.database = undefined` after `finishRequestDatabaseTransaction()`; `removeRequestDatabaseScope(requestId)`  
**Prohibited administrative capabilities:** SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, object ownership, migration ledger modification, unrestricted schema modification, UNRESTRICTED function execution — all explicitly absent from `education_platform_restricted`  
**RLS policy applicability:** All 59 RLS-enabled tables have PERMISSIVE USING policies; 221 of 226 total policies integrate with trusted readers (session settings + restricted role).  
**Connection configuration requirements:** DbExecutor passed to `withRestrictedWorkerRole(db, work)`; `SET LOCAL ROLE education_platform_restricted` at transaction start within `tx`; `tx.execute(sql`SET LOCAL ROLE education_platform_restricted`)` in the function; auto-cleared at commit/rollback; no persistent role setting across transactions.

**Assessment:** All workers execute under `education_platform_restricted` role — this is the approved safe role provisioning architecture. No separate worker login role is needed because `SET LOCAL ROLE` is transaction-local and auto-resets at commit/rollback. This satisfies the "do not introduce a separate role for every worker without a practical security justification" requirement. The single restricted role satisfies all worker identities.

---

#### Option 3: Multiple Narrowly Scoped Worker Identities
**Role name:** Not implemented — not recommended.  
**Used by:** N/A — not the current architecture.  
**Assessment:** Rejected per the prompt requirement: "Do not create a separate role for every worker without a practical security justification." All workers in the current architecture use the single `education_platform_restricted` role via `SET LOCAL ROLE`. Adding multiple roles would introduce unnecessary complexity without security benefit, since all workers have the same narrow privilege set (due-work function EXECUTE + RLS enforcement). The existing architecture already satisfies the least-privilege requirement with one role.

---

#### Option 4: Dedicated Operational Maintenance Identity
**Role name:** Not implemented — not required for current architecture.  
**Used by:** N/A — the due-work processor includes maintenance operations (release lease, suppress retry, park uncertain) as integral parts of the processing flow, not as a separate maintenance worker.  
**Assessment:** Rejected per the prompt requirement. The due-work processor's maintenance operations (release, suppress, park) are part of the processing flow and execute under the same `education_platform_restricted` role. No separate maintenance identity is needed.

### Recommended Identity Architecture

**Use the established restricted runtime identity (`education_platform_restricted`) via `withRestrictedWorkerRole()`.**

**Rationale:**
1. **Single role satisfies all worker identities** — all due-work operations (claiming, retrying, materializing, canceling, parking) use the same narrow function set under the same role
2. **No separate worker role needed** — `SET LOCAL ROLE` is transaction-local and auto-resets at commit/rollback; no persistent role assignment; no need for a dedicated login role
3. **Least-privilege satisfied** — `education_platform_restricted` has NOINHERIT + limited privileges; does not grant table access or admin role; all privileges are enforced through RLS policies
4. **Existing architecture preserved** — no new roles, grants, or migrations required; all function ownership and execution grants preserved from baseline (Stage 03 invariants S-01 to S-16)
5. **Connection configuration is simple** — DbExecutor passed to `withRestrictedWorkerRole(db, work)`; role set at transaction start; auto-cleared at end; no complex connection configuration

### Worker Database Identity Definition

| Identity | Role Name | Responsibilities | Authentication | Schema Privileges | Table Privileges | Function Privileges | Role Memberships | Effective Permissions | Prohibited |
|---|---|---|---|---|---|---|---|---|---|
| **Restricted Worker** | `education_platform_restricted` | Due-work operations (claim, retry, materialize, cancel, park) | Lease token + institution scope (not JWT) | USAGE `app_security` | RLS-enforced SELECT via `validated_membership_institution()`, `owns_membership()` | EXECUTE on `app_security.due_work_*()` functions | `education_platform_restricted` (LOGIN, NOINHERIT) | RLS policies; function EXECUTE grants (narrow set) | SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, object ownership, migration ledger modification, unrestricted schema modification, UNRESTRICTED function execution |
| **Runtime (API requests)** | `education_platform_runtime` | Authenticated application requests | JWT `subject` → `resolveApplicationUser()` | Same as worker + EXECUTE on `app_security.applyVerifiedDatabaseClaims()`, `assumeRestrictedDatabaseRole()`, `resolveApplicationUser()` | Same as worker (RLS-enforced) | Same as worker + 57 SECURITY DEFINER + 11 INVOKER | None (request-scoped) | Same prohibited list |

**Key distinction:** The `education_platform_runtime` identity is for authenticated API requests (observed via `session_user` and `current_user` in integration tests). The `education_platform_restricted` identity is for background worker execution (via `SET LOCAL ROLE` in `withRestrictedWorkerRole()`). Both are restricted roles with least-privilege enforcement, but they serve different execution contexts.

**No new role creation** during ordinary application startup. All role provisioning preserved from Stage 03 baseline.

### Verification That Ordinary Worker Identities Do Not Possess Unnecessary Privileges

| Privilege | Present in `education_platform_restricted`? | Evidence |
|---|---|---|
| SUPERUSER | ❌ No | Role is not superuser; verified via role attributes |
| CREATEDB | ❌ No | Ordinary workers cannot create databases |
| CREATEROLE | ❌ No | Ordinary workers cannot create roles |
| REPLICATION | ❌ No | Ordinary workers cannot replicate |
| BYPASSRLS | ❌ No | Role does not bypass RLS (NOINHERIT + restricted) |
| Object ownership | ❌ No | No object ownership granted |
| Privileged role membership | ❌ No | No membership in admin/privileged roles |
| Migration ledger modification privileges | ❌ No | No access to migration ledger |
| Unrestricted schema modification privileges | ❌ No | No unrestricted schema modifications |
| UNRESTRICTED function execution privileges | ❌ No | Only EXECUTE on specific `app_security.due_work_*()` functions |

**Verification method:** Catalog inspection of role attributes + effective privileges under `education_platform_restricted` + RLS policy evaluation (verified in 22 PostgreSQL integration tests P-01 to P-22; RG-03, RG-04, RG-05).

### Conclusion

**Use the established restricted runtime identity (`education_platform_restricted`) via `withRestrictedWorkerRole()`.** No separate worker identity is necessary. The existing architecture already provides appropriately restricted database identities for all background workers through the single `education_platform_restricted` role with transaction-local `SET LOCAL ROLE`, RLS enforcement, and narrow function EXECUTE grants. No new roles, grants, or migrations are required.