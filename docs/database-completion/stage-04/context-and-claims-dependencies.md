# Context and Claims Dependencies

**Prompt:** 14/40\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-context-probes-out.txt`, `%TEMP%\\p14-extra-probes-out.txt`, `%TEMP%\\p14-functions-dev.txt`, `%TEMP%\\p14-catalog-audit-dev.txt` sections P14-C, P14-E, P14-F, P14-G, P14-H, P14-J, P14-L, P14-O, P14-R, P14-Z.

## 1. Context function inventory

| Function | Type | Owner | SECURITY | Args | `search_path` | Executable by |
|---|---|---|---|---|---|---|
| `validated_membership_institution()` | SECURITY DEFINER, STABLE | `education_platform_owner` | 57 request roles + anon | none | pg_catalog, pg_temp | restricted, authenticated, anon, PUBLIC (0 EXECUTE) |
| `self_application_user_id()` | SECURITY DEFINER, STABLE | `education_platform_owner` | all roles | none | pg_catalog, pg_temp | all |
| `owns_membership(uuid)` | SECURITY DEFINER, STABLE | `education_platform_owner` | request roles | membership_id | pg_catalog, pg_temp | restricted, authenticated, anon |
| `request_tenant_context(uuid, uuid)` | EXECUTE | varies | runtime, restricted | institution_id, membership_id | pg_catalog, pg_temp | **runtime: f**, restricted/authenticated/anon: t, PUBLIC: f |
| `request_role()` | SECURITY INVOKER, STABLE | `education_platform_owner` | none | none | pg_catalog, pg_temp | all (reads JWT claims) |
| `jwt_source()` | function | — | — | — | — | — |
| `jwt_claims()` | function | — | — | — | — | — |
| `platform_admin_list(...)` | — | `app_security` | — | — | — | — |
| `platform_institution_page(...)` | — | `app_security` | — | — | — | — |
| `platform_audit_page(...)` | — | `app_security` | — | — | — | — |
| `request_my_institutions()` | — | `app_security` | — | — | — | — |
| `due_work_claim_retries(...)` | — | `app_security` | — | — | — | — |

All `app_security` functions are owned by `education_platform_owner`, pinned to `search_path = pg_catalog, pg_temp`, and have **0** `PUBLIC EXECUTE` grant. Functions are executable by `education_platform_restricted`, `education_platform_authenticated`, and `education_platform_anon`.

## 2. Claim plane (JWT / JWT-claims mediated)

| Claim | Value | Effect on RLS | Notes |
|---|---|---|---|
| `role = "anon"` | JWT role=anon | Anon policy context; RLS evaluated under anon grants | anon SELECT on `application_users`, `invitations`, `platform_administrators`, `rooms`; returns 0 rows when claims are correctly paired |
| `role = "authenticated"` | JWT role=authenticated | Authenticated policy context | Same RLS rules as anon but with authenticated subject |
| `role = "restricted"` | restricted role SET LOCAL | Restricted role policy context | 57 SELECT + 56 INSERT/UPDATE/DELETE on tenant tables |
| `sub = "a0000000-...-0001"` | authenticated sub | Used by `request_tenant_context()` resolver | Correct tenant only with valid marker+context |
| `sub = ""` / missing | no sub | No tenant context | `request_tenant_context` returns NULL |

**Fail-closed gates:**
- `request_tenant_context` with NULL or invalid parameters → `NULL` rows, policy returns 0 rows
- `validated_membership_institution()` with missing/invalid membership context → fail-closed, zero rows
- `owns_membership()` with non-existent membership → `false`, policy denies
- JWT role miss/non-string → `request_role()` returns NULL, policies targeting PUBLIC still apply but RLS may return 0 rows

## 3. Local plane (session-level SET configurations)

| Configuration | Value | Effect | Probe evidence |
|---|---|---|---|
| `app_security.application_user_id` | uuid string | Sets caller's application_user_id for `self_application_user_id()` | restricted bare user GUC: SELECT on `application_users` sees only own row |
| `app_security.auth_subject` | string | Sets auth subject for context resolution | empty string → identity self only |
| `app_security.institution_id` | string | Sets institution context | empty → no tenant isolation |
| `app_security.membership_id` | string | Sets membership context | empty → no membership isolation |
| `app_security.tenant_source` | string | Sets tenant source flag | empty → default |
| `request.jwt.claims` | jsonb | Overrides JWT claims for probe testing | `{"role":"anon"}` → anon context; `{"role":"authenticated","sub":"..."}` → auth context |
| `request.session.auth_role` | string | Tracks session role | restricted → restricted-role RLS context |

**GUC-writer impersonation:** A session can `SET LOCAL ROLE education_platform_restricted` and then set GUCs. Probes show:
- Restricted identity read: sees only own row (`other=0`, `all=1`) on `application_users`
- Malformed UUID context → 0 rows, NULL from policy layer
- Local tenant + JWT anon → `NULL`/`0` at policy layer

## 4. Policy expression dependencies

### 4.1 Direct-tenant policies (51 tables, 204 policies)

All depend on: `app_security.validated_membership_institution()`

The expression is evaluated under the policy's execution role (the calling session role). If the calling role has no validated membership, the expression returns NULL/empty and the USING/WHERE clause filters out all rows.

### 4.2 Transitive EXISTS policies (3 tables, 12 policies)

Depend on `EXISTS` sub-queries walking to parent tables. The parent is also RLS-governed, so the existence check is itself subject to the parent table's RLS policies. Fail-closed: if the parent returns zero rows (no valid membership), the EXISTS is false and the policy denies access.

### 4.3 Transitive ownership policies (2 tables, 8 policies)

Depends on `app_security.owns_membership(membership_id)`:
- `invitations`: requires BOTH `owns_membership(membership_id)` AND `owns_membership(created_by_membership_id)`. Both must be true for access.
- `membership_roles`: single `owns_membership(membership_id)` check.

Fail-closed: if the membership does not belong to the caller, the policy returns false and denies access.

### 4.4 Identity self policy (1 table, 1 policy)

Depends on `app_security.self_application_user_id()`. The function resolves the caller's own application user id. If the caller has no application_user_id set (or it's set to another user's id), the policy filters out all rows.

## 5. Request-roles and policy interaction

| Role | SELECT on tenant tables | INSERT/UPDATE/DELETE on tenant tables | SELECT on `application_users` | SELECT on `institutions` | SELECT on `platform_administrators` |
|---|---|---|---|---|---|
| `education_platform_runtime` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_restricted` | 57 | 56/56/56 | 0 | 0 | 0 |
| `education_platform_authenticated` | 57 | 56/56/56 | 57 (includes application_users) | 0 | 0 |
| `education_platform_anon` | 4 | 0 | 4 (on application_users/invitations/platform_administrators/rooms) | 0 | 4 |

**Key observations:**
- `education_platform_runtime` has **zero** table privileges. All access goes through SECURITY DEFINER function evaluation under RLS.
- `education_platform_restricted` holds the full DML complement (57 SELECT + 56 each of INSERT/UPDATE/DELETE) on the 56 direct-tenant tables.
- `education_platform_authenticated` holds the same DML as restricted, plus SELECT on `application_users`.
- `education_platform_anon` holds SELECT on 4 tables only (`application_users`, `invitations`, `platform_administrators`, `rooms`), and returns 0 rows under correctly paired anon claims.

## 6. Fail-closed summary

| Scenario | Result |
|---|---|
| No context (empty institution_id, membership_id, auth_subject) | Policy returns 0 rows; fail-closed |
| Invalid/missing JWT role | `request_role()` = NULL; policies still evaluate but under default PUBLIC/anon context |
| `validated_membership_institution()` with no valid membership | Returns NULL/empty → policy denies |
| `owns_membership()` on non-existent membership | Returns false → policy denies |
| GUC manipulation without role switch | No RLS effect; owner bypass only via explicit `SET ROLE education_platform_owner` |
| `SET LOCAL ROLE education_platform_restricted` + GUCs | RLS active with restricted-role policy set; limited to granted commands/tables |

## 7. Evidence sources

- `%TEMP%\\p14-context-probes-out.txt` — context resolver probes (same-tenant, cross-tenant, anon, malformed UUID, etc.)
- `%TEMP%\\p14-extra-probes-out.txt` — extra context and role-transition probes
- `%TEMP%\\p14-functions-dev.txt` — function baseline and EXECUTE grants
- `%TEMP%\\p14-catalog-audit-dev.txt` sections P14-C, P14-E, P14-F, P14-G, P14-H, P14-J, P14-L, P14-O, P14-R, P14-Z
- `packages/database/src/security/claim-bridge.ts` — claim validation and `SET LOCAL ROLE` path
- `apps/api/src/authorization/require-identity.ts` — request transaction + claims + restricted role sequence