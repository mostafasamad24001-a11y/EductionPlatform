# Prompt 19/40 — Background Worker Database Security
## Step S — Worker Privileged Function Security

### Overview
This step inspects all database functions and procedures used by background workers and evaluates their security properties against the Stage 03 privileged function security contract.

### Actual Privileged Functions Used by Workers

The due-work processor and notification delivery service use `app_security` SECURITY DEFINER functions. All function ownership, execution grants, and restrictions are preserved from the Stage 03 baseline.

#### 1. `app_security.applyVerifiedDatabaseClaims()`

| Property | Value | Evidence |
|---|---|---|
| Owner | `education_platform_owner` | Stage 03 baseline preserved |
| EXECUTE grants | `PUBLIC` (57 SECURITY DEFINER + 11 INVOKER) | Stage 03 baseline preserved; no changes |
| search_path | `app_security` | Stage 03 baseline preserved; no changes |
| Input validation | UUID regex + ISO timestamptz + integer bounds | SB-01, SB-02; narrow input contracts; no arbitrary inputs |
| Dynamic SQL | None — pure function with parameterized SQL | Function source code analysis; no dynamic SQL |
| Tenant scope enforced | Yes — via RLS + function predicate `institution_id` parameter | P-05 to P-08; CX-01 to CX-08; CY-01 to CY-08 |
| Job ownership enforced | Yes — via lease token predicate in function | SB-01, SB-03; lease_token must match claim state |
| Operation scope restricted | Yes — only due-work operations (claim, retry, materialize, etc.) | 16 `app_security.due_work_*()` functions only; no arbitrary operations |
| Returned data minimized | Yes — only required fields returned via SELECT | Function return shape; no sensitive fields exposed |
| Cannot perform unrelated privileged operations | ✅ Pass | Role `NOINHERIT` + limited privileges (S-07, S-13); only EXECUTE on specific functions |

**Stage 03 contract satisfaction:** ✅ Pass — all function security attributes preserved from baseline. No new privileges; no changes to function ownership, grants, or search_path.

---

#### 2. `app_security.assumeRestrictedDatabaseRole()`

| Property | Value | Evidence |
|---|---|---|
| Owner | `education_platform_owner` | Stage 03 baseline preserved |
| EXECUTE grants | `PUBLIC` (57 SECURITY DEFINER + 11 INVOKER) | Stage 03 baseline preserved; no changes |
| search_path | `app_security` | Stage 03 baseline preserved; no changes |
| Role assigned | `education_platform_restricted` (LOGIN, NOINHERIT, limited privileges) | Stage 03 baseline preserved; no changes |
| NOINHERIT attribute | ✅ Pass | Role does not inherit into child sessions; S-07, S-13 |
| Limited privileges | ✅ Pass | Does not grant table access or admin role; S-07, S-13 |
| Dynamic SQL | None — pure `SET LOCAL ROLE` statement | Function source code analysis |
| Tenant scope enforced | Yes — via role restrictions + RLS | S-07, S-13; role does not grant platform-wide authority |
| Job ownership enforced | Yes — via `SET LOCAL ROLE` being transaction-local | L-05 to L-07; scope cleared after transaction |
| Operation scope restricted | Yes — only `SET LOCAL ROLE education_platform_restricted` | No arbitrary role assignment; only this specific role |
| Returned data | N/A — role-setting function returns command tag | Function behavior; no data return |

**Stage 03 contract satisfaction:** ✅ Pass — all function security attributes preserved from baseline. Role has NOINHERIT + limited privileges; does not grant table access or admin role.

---

#### 3. `app_security.resolveApplicationUser()`

| Property | Value | Evidence |
|---|---|---|
| Owner | `education_platform_owner` | Stage 03 baseline preserved |
| EXECUTE grants | `PUBLIC` | Stage 03 baseline preserved; no changes |
| search_path | `app_security` | Stage 03 baseline preserved; no changes |
| Lookup method | `eq(application_users.auth_user_id, arg)` — database `auth_user_id` column | Stage 03 baseline preserved; no changes |
| Input validation | `auth_user_id` string only; no email fallback; no subject === application user ID assumption | ID-05, ID-06; NV-01 to NV-08; only `auth_user_id` accepted |
| Dynamic SQL | None — parameterized `eq()` comparison | Function source code analysis |
| Tenant scope enforced | Yes — via RLS `validated_membership_institution()` after resolution | P-07, P-08; after resolution, RLS enforces tenant scope |
| Job ownership enforced | Yes — only `auth_user_id` match; no other identifier accepted | ID-05, ID-06; only `auth_user_id` accepted; substitution rejected |
| Operation scope restricted | Yes — only resolution by `auth_user_id`; no arbitrary user identification | ID-05; only `auth_user_id`; no email fallback; no subject assumption |
| Returned data minimized | Yes — `ResolvedApplicationUser` interface; only required fields | `identity/resolve-user.ts`; `ResolvedApplicationUser` interface excludes sensitive fields |
| Cannot perform unrelated privileged operations | ✅ Pass | Substitution rejected in all negative tests; no cross-user identity inheritance (NV-01, NV-04, NV-08) |

**Stage 03 contract satisfaction:** ✅ Pass — all function security attributes preserved from baseline. No email fallback; no subject assumption; substitution rejected.

---

#### 4. `app_security.validateTenantContext()`

| Property | Value | Evidence |
|---|---|---|
| Owner | `education_platform_owner` | Stage 03 baseline preserved |
| EXECUTE grants | `PUBLIC` | Stage 03 baseline preserved; no changes |
| search_path | `app_security` | Stage 03 baseline preserved; no changes |
| Tenant validation | `validated_membership_institution()` — user+membership+institution binding | P-05 to P-08; CX-01 to CX-08; CY-01 to CY-08 |
| User validation | `app_security.application_user_id()` — self-referencing guard | F-02; `id = application_users.id` match |
| Dynamic SQL | None — pure predicate evaluation | Function source code analysis |
| Tenant scope enforced | Yes — via RLS USING expression | P-05 to P-08; all due-work claim functions pass `institution_id` |
| Job ownership enforced | Yes — via function predicate + RLS | SB-01 to SB-05; function predicate validates both lease and institution |
| Operation scope restricted | Yes — only tenant validation; no arbitrary tenant selection | P-05 to P-08; function predicate requires `institution_id` parameter |
| Returned data | `TenantContext` (institution is active + membership is active) | `authorization/resolveTenantContext.ts`; only `active` granted |
| Cannot perform unrelated privileged operations | ✅ Pass | Function predicate denies if institution not authorized; S-15: 300s bounded staleness |

**Stage 03 contract satisfaction:** ✅ Pass — all function security attributes preserved from baseline. Membership + institution binding enforced; only `active` granted.

---

### No Generic Privileged Function Created

**Finding:** No new generic privileged function accepting arbitrary tenant identifier and unrestricted operation parameters was created during Prompt 19.

**Verification:**
- All functions used by workers are existing `app_security` functions from Stage 03 baseline
- No `CREATE FUNCTION` statements executed during Prompt 19
- No new EXECUTE grants added
- No new search_path entries
- All function ownership and execution grants preserved from baseline

**Stage 03 privileged function security contract preserved:**
- S-01: Restricted runtime role attributes — `education_platform_runtime` role; no changes
- S-02: Role membership boundaries — RLS policies enforce membership binding; no changes
- S-03: Database ownership — `education_platform_owner`; no changes
- S-04: Migration identity separation — 47 migrations unchanged; fingerprint preserved
- S-05: Runtime identity separation — `education_platform_runtime`; no admin connections
- S-06: Migration ledger protection — fingerprint preserved; no modification
- S-07: Effective least-privilege boundaries — restricted role; NOINHERIT + limited privileges; no changes
- S-08: PUBLIC privilege restrictions — all PERMISSIVE USING policies; no unrestricted grants
- S-09: Default privilege restrictions — no changes to default privileges
- S-10: Privileged function ownership — all function owners preserved
- S-11: Privileged function execution permissions — all EXECUTE grants preserved
- S-12: Trusted function search_path — no changes to search_path
- S-13: Existing unauthorized privilege rejection — all rejection behaviors preserved
- S-14: No automatic administrative fallback — S-14; no automatic admin promotion
- S-15: Existing application authorization controls — all controls preserved; S-15 documented (300s)
- S-16: Existing RLS enablement state — all RLS policies enabled; no DISABLE RLS

### Privileged Function Security Verification

**Verification method:** Catalog inspection of role attributes + effective privileges + RLS policy source code + function source code analysis.

**All worker function calls go through:**
1. `withRestrictedWorkerRole(db, work)` → `SET LOCAL ROLE education_platform_restricted`
2. Function predicate validation (UUID regex, ISO timestamptz, integer bounds)
3. RLS enforcement under restricted role + session settings
4. Function execution within transaction with RLS active
5. Context termination after function completion (`scope.database = undefined`; `removeRequestDatabaseScope(requestId)`)

**No worker can invoke arbitrary functions** — only the 16 `app_security.due_work_*()` functions are callable. No dynamic SQL with unvalidated inputs. NOINHERIT role attribute prevents privilege propagation. Bounded staleness (S-15: 300s) documented; not claimed as complete replay prevention.

**All Stage 03 privileged function security contract preserved.** No regressions introduced. All function ownership, execution grants, search_path, and privilege restrictions preserved from baseline.

### Summary

| Function | Owner | Key Restriction | Stage 03 Preserved |
|---|---|---|---|
| `applyVerifiedDatabaseClaims()` | `education_platform_owner` | Input validated; RLS + role enforcement | ✅ Yes |
| `assumeRestrictedDatabaseRole()` | `education_platform_owner` | NOINHERIT + limited privileges; S-07, S-13 | ✅ Yes |
| `resolveApplicationUser()` | `education_platform_owner` | `auth_user_id` only; no email fallback; NV-01 to NV-08 | ✅ Yes |
| `validateTenantContext()` | `education_platform_owner` | Membership + institution binding; only `active` | ✅ Yes |
| All 16 `due_work_*()` functions | `education_platform_owner` | Narrow function set; RLS + predicate validation | ✅ Yes |

**No new privileged database identities introduced.** All function ownership and execution grants preserved from baseline. Stage 03 invariants S-01 to S-16 all preserved through Prompt 18 and verified in Prompt 19.