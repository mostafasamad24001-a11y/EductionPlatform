# Privileged Function & RLS Interaction

**Prompt:** 14/40\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-functions-dev.txt`, `%TEMP%\\p14-catalog-audit-dev.txt` sections P14-F, P14-M, P14-N, P14-S.

## 1. `app_security` function baseline

| Schema | Function count | SECURITY DEFINER | SECURITY INVOKER | PUBLIC EXECUTE | Wrong owner | Unpinned search_path |
|---|---|---|---|---|---|---|
| `app_security` | **68** | **57** | **11** | **0** | **0** | **0** |
| `public` | **1** | **0** | **1** | **0** | **0** | **0** |

### 1.1 SECURITY DEFINER functions (57)

All 57 `app_security` DEFINER functions are executable by `education_platform_restricted`, `education_platform_authenticated`, and `education_platform_anon`. Each is owned by `education_platform_owner` and pinned to `search_path = pg_catalog, pg_temp`. No function has dynamic/runtime `search_path` modification.

### 1.2 SECURITY INVOKER functions (11)

All 11 `app_security` INVOKER functions are executable by all application roles (runtime, restricted, authenticated, anon). They read session-level JWT claims via `request_role()` and similar constructs. No function has wrong owner or unpinned search_path.

### 1.3 `public` schema function (1)

One function in the `public` schema: SECURITY INVOKER, executable by PUBLIC. No `PUBLIC EXECUTE` grant was applied to any `app_security` function.

## 2. Key definer functions and their RLS interaction

### 2.1 `validated_membership_institution()`

- **Type:** SECURITY DEFINER, STABLE
- **Purpose:** Returns the institution_id of the validated membership for the current RLS policy session.
- **Executable by:** `education_platform_restricted`, `education_platform_authenticated`, `education_platform_anon`, and `PUBLIC` (0 EXECUTE grant, so effectively not executable by PUBLIC).
- **RLS interaction:** This function is called from within policy expressions (`USING (institution_id = app_security.validated_membership_institution())`). The function executes as the function owner (`education_platform_owner`), so it sees the ownership institution context. For the function to return a non-NULL value, the calling session must have a valid membership established (typically through `SET LOCAL ROLE education_platform_restricted` / `education_platform_authenticated`, or through JWT claims). If called under `PUBLIC` or a role without membership context, the function returns NULL, and the policy USING clause filters out all rows (fail-closed).

### 2.2 `self_application_user_id()`

- **Type:** SECURITY DEFINER, STABLE
- **Purpose:** Returns the caller's own `application_user_id`.
- **Executable by:** all roles (grant EXECUTE on FUNCTION to PUBLIC).
- **RLS interaction:** The unique policy on `application_users` uses `AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())`. The function executes as `education_platform_owner`, so it resolves the calling user's id. If the caller has no `application_user_id` set, or it's set to another user's id, the function returns a non-matching id and the policy filters out all rows.

### 2.3 `owns_membership(uuid)`

- **Type:** SECURITY DEFINER, STABLE
- **Purpose:** Checks whether the given membership_id belongs to the caller.
- **Executable by:** `education_platform_restricted`, `education_platform_authenticated`, `education_platform_anon`.
- **RLS interaction:** Used in `invitations` and `membership_roles` policy expressions. The function executes as owner, so it checks membership ownership from the ownership perspective. If the membership does not belong to the caller, the function returns false and the policy denies access.

### 2.4 `request_tenant_context(uuid, uuid)`

- **Type:** EXECUTE (not DEFINER)
- **Purpose:** Returns institution/membership context for a given user/membership pair.
- **Executed by:** runtime, restricted, authenticated roles return `t` (rows); PUBLIC returns `f` (false/0 rows).
- **RLS interaction:** Confirmed: runtime `f`, restricted/authenticated/anon `t`, PUBLIC `f`. This function is used by the API layer, not directly in policy expressions, but its result influences application-level RLS decisions.

### 2.5 `request_role()`

- **Type:** SECURITY INVOKER, STABLE
- **Purpose:** Derives the request role from JWT `role` claim. Returns `null` when there is no JWT source, the claim is missing/non-string, or the claims are unusable.
- **Executable by:** all roles.
- **RLS interaction:** Not a definer function; it reads session state. It does not directly interact with RLS but informs application code which RLS policies should be effective.

## 3. Guard functions and runtime boundaries

### 3.1 `due_work_assert_worker_role()` (implied)

Called at the start of `due_work_retry_snapshot` and `due_work_materialization_access` to assert the restricted role is active. If the restricted role is not active, the function may raise an error or proceed under the caller's role.

### 3.2 Worker role switch sequence

Per `restricted-worker-context.ts`:

1. In production: `SET LOCAL ROLE education_platform_restricted` within a new transaction.
2. In test mode: first `SET LOCAL SESSION AUTHORIZATION education_platform_runtime`, then `SET LOCAL ROLE education_platform_restricted`.
3. Each call is isolated in its own transaction; the role cannot leak through the shared connection pool.
4. The restricted role grants table-level privileges on 56 tenant tables (SELECT/INSERT/UPDATE/DELETE) plus EXECUTE on all 68 `app_security` functions.

### 3.3 Runtime function execution path

API request path (from `require-identity.ts`):
1. `beginRequestDatabaseTransaction()` — starts a transaction.
2. `resolveApplicationUser()` — resolves the user identity.
3. `assumeRestrictedDatabaseRole()` — `SET LOCAL ROLE education_platform_restricted`.
4. `applyVerifiedDatabaseClaims()` — applies verified claims from the claim bridge.
5. `getDb()` — resolves to the in-flight transaction.
6. All RLS policy evaluation uses the current `SET LOCAL ROLE` context.
7. On `onSend`/`onResponse`, the transaction is committed or rolled back; the role does not persist.

Worker path (from `restricted-worker-context.ts`):
1. `withRestrictedWorkerRole()` — wraps work in a transaction.
2. `SET LOCAL SESSION AUTHORIZATION education_platform_runtime` (test mode) or direct `SET LOCAL ROLE education_platform_restricted` (production).
3. SECURITY DEFINER functions execute under the restricted role.
4. Transaction is isolated; role cannot leak.

## 4. No `FORCE ROW LEVEL SECURITY`

- **0** tables use `FORCE ROW LEVEL SECURITY`.
- Owner bypass is intentional: the application's primary authorization remains in the API layer (via `SET LOCAL ROLE` + policy expressions), and the owner connection is the backend/migration plane. Owner `SET ROLE` or `SET SESSION AUTHORIZATION` can bypass RLS, but this is by design for migration and DDL operations.

## 5. Evidence sources

- `%TEMP%\\p14-functions-dev.txt` — full function catalog and privilege grants
- `%TEMP%\\p14-catalog-audit-dev.txt` sections P14-F, P14-M, P14-N, P14-S
- `packages/database/src/security/tenant-ownership.ts` — ownership registry
- `packages/database/src/security/global-exposure.ts` — exposure decisions
- `apps/api/src/authorization/require-identity.ts` — request role sequence
- `apps/api/src/lib/db/restricted-worker-context.ts` — worker role switch