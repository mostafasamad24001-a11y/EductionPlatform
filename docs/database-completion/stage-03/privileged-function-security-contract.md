# Privileged Function Security Contract — Prompt 12

**Status:** `IMPLEMENTED` and `LOCALLY VERIFIED` for application-owned functions in the disposable PostgreSQL 18.4 target. Provider/extension functions remain `NOT VERIFIED`; comprehensive RLS interaction is `DEFERRED` to Stage 04.

This contract governs the current 69 application-owned functions: 68 in `app_security` and 1 trigger function in `public`. It does not grant new administrative capabilities and does not weaken existing authorization checks. The seven functions added by the preserved Prompt 11 migration `0055_due_work_materialization_access.sql` are included in the inventory and grant review.

## 1. Approved SECURITY DEFINER usage

`SECURITY DEFINER` is retained only where the function performs an operation that the request-scoped restricted role cannot perform directly but that has a bounded, verifiable authorization path:

| Group | Examples | Why elevation is required | Authorization boundary |
|---|---|---|---|
| Background due-work / worker workflows | `app_security.due_work_assert_worker_role()`, `due_work_claim_reminders(...)`, `due_work_record_provider_result(...)`, `due_work_reserve_reconciliation(...)` | Worker state transitions span tenant tables and must atomically close claims/leases. | Worker login identity guard, restricted-role context, scoped claim tokens, and bounded row limits where applicable. |
| Platform administration directory and lifecycle | `platform_user_page(...)`, `platform_institution_create(...)`, `platform_admin_revoke(...)`, `platform_audit_page(...)` | The runtime must not have direct table privileges on platform-administrator, institution, user, or audit tables. | `require_active_platform_admin()` or an equivalent verified active-administrator check before privileged access. |
| Request-bound identity and tenant helpers | `self_application_user_id()`, `validated_membership_institution()`, `request_tenant_context(...)`, `request_membership_authorization(...)` | Identity/tenant resolution needs to read membership tables that the caller is not allowed to query directly. | Identity and institution derived from verified JWT claims; no caller-supplied identity substitution was introduced. |
| Platform admin guard | `require_active_platform_admin()` | Centralizes the active-administrator check for the definer group. | Called only inside bounded definer operations; not made directly executable by the runtime login. |

The 11 `SECURITY INVOKER` helpers (`application_user_id()`, `auth_subject()`, `institution_id()`, `is_platform_admin()`, `jwt_claims()`, `jwt_source()`, `membership_id()`, `parse_claims(text)`, `request_role()`, `safe_uuid(text)`, `session_request_role()`) remain invoker mode. The audit trigger function remains invoker mode because PostgreSQL invokes the trigger through the trigger definition, not through a direct EXECUTE grant.

No definer function was converted to invoker during Prompt 12. This is `DOCUMENTED` and evidence-based: converting operation-specific functions would risk breaking verified platform-directory, tenant, and worker flows, and Prompt 12 prohibits broad compatibility grants or unrelated business-logic refactoring.

## 2. Required ownership boundaries

- All 69 application functions are owned by `education_platform_owner` (`LOCALLY VERIFIED`).
- No function is owned by `education_platform_runtime`, `education_platform_restricted`, `p10_cluster_admin`, a provider role, or an extension role in the verified database.
- `education_platform_owner` is a non-login, non-superuser role with no BYPASSRLS; the designated migrator has a SET-only membership and no inherited owner authority (`LOCALLY VERIFIED`).
- Migration `0054` contains ownership guards. It refuses to apply privilege changes if `app_security` or `audit_logs_append_only_fn()` has an unexpected owner while the expected application role exists.
- Hosted provider ownership boundaries remain `NOT VERIFIED`; no hosted object was contacted.

## 3. Required EXECUTE restrictions

| Caller identity | `app_security` functions (68) | `public.audit_logs_append_only_fn()` | Classification |
|---|---:|---:|---|
| `PUBLIC` | 0 | 0 | `LOCALLY VERIFIED` |
| `education_platform_restricted` | 68 | 0 | `LOCALLY VERIFIED` |
| `education_platform_runtime` (direct) | 0 | 0 | `LOCALLY VERIFIED` |
| `education_platform_authenticated` / `education_platform_anon` | 68 where provisioned | 0 | `LOCALLY VERIFIED`; 14 required, 54 overbroad residual (classified below) |
| `education_platform_migrator` (direct) | 0 | 0 | `LOCALLY VERIFIED` |

The runtime login accesses functions only through `SET LOCAL ROLE education_platform_restricted`; its membership is `SET` with `INHERIT=false`. The audit trigger function is deliberately not granted to the restricted role. Trigger behavior is still verified by the append-only rejection test and the trigger catalog inventory.

`0054` applied schema-wide EXECUTE to approved roles via `GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app_security` in a bounded conditional loop; `0055` used exact-signature grants for its seven new worker functions. The overloaded helper `owns_membership(uuid)` was explicitly checked: `PUBLIC` denied, restricted role allowed. The schema-wide request-role grant is classified below rather than silently broadened further.

## 4. Trusted search_path requirements

Required and final setting for every application-owned function:

```text
search_path=pg_catalog, pg_temp
```

Evidence (`LOCALLY VERIFIED`):

- SECURITY DEFINER `search_path` gaps: **0**.
- All 68 `app_security` functions pinned: **68/68**.
- The previously unpinned `public.audit_logs_append_only_fn()` is now pinned: **1/1**.
- A caller session with `search_path = pg_temp, public` and a temporary `application_users` sentinel did not alter `self_application_user_id()` or `application_user_id()` results.
- `pg_catalog` is retained for required catalog/type/operator resolution; `pg_temp` is placed last.
- No untrusted role has CREATE on schemas used by the pinned path. Database and `public` schema CREATE were verified false for PUBLIC, and low-privilege object creation attempts returned SQLSTATE `42501`.

## 5. Object qualification requirements

- Application object references in privileged functions are schema-qualified in the stored definitions; source-reference evidence is recorded in `privileged-function-inventory.md`.
- No views or materialized views exist in the inspected application schemas, so no view-based function exposure was found (`LOCALLY VERIFIED`).
- Two application triggers were cataloged. Both reference application-owned functions and remain owned by `education_platform_owner`.
- No unqualified reference was introduced by Prompt 12. The only stored function definition changed is the audit trigger function; its body was preserved and only a function-level `SET search_path` was added.
- Future definer functions must avoid unqualified application-object references and must not rely on caller-controlled session settings.

## 6. Dynamic SQL requirements

- Stored application function bodies in `app_security` and `public`: **0 dynamic SQL candidates** for `EXECUTE`, `format(`, `quote_ident(`, and `quote_literal(` patterns (`LOCALLY VERIFIED`).
- Trigger functions and definer functions use static SQL against known application objects.
- Migration `0054` uses dynamic SQL only inside ownership-guarded `DO` blocks for conditional role/default-ACL statements. It executes through the migration identity, is not exposed as an application function, and is not granted to runtime roles (`DOCUMENTED`).
- Future dynamic SQL in privileged functions is prohibited unless the object set is allowlisted and the implementation is reviewed in a forward-only migration with explicit tests. Identifier quoting alone is not treated as authorization.

## 7. Authorization boundaries

- Platform-admin operations call `require_active_platform_admin()` before reading or mutating privileged tables.
- Due-work operations check worker identity and use claim-token/lease state rather than trusting caller-supplied authorization.
- Request-bound helpers derive identity from verified claims. Prompt 12 did not add a caller-controlled identity or institution override path.
- No RLS policy was disabled, rewritten, or bypassed by Prompt 12 (`LOCALLY VERIFIED` for unchanged policy scope).
- Functions that intentionally read beyond ordinary caller table grants are treated as privileged and are restricted to the approved role path.
- Comprehensive proof that every function interacts correctly with all future RLS policies is `DEFERRED` to Stage 04.

## 8. Indirect execution restrictions

`LOCALLY VERIFIED` negative controls show that a low-privilege login cannot:

- directly execute invoker or definer helpers;
- execute the overloaded `owns_membership(uuid)` helper;
- read or write the migration ledger;
- create a function in `public`;
- create a trigger that binds the audit trigger function;
- create tables in `public` or `app_security`;
- alter application data through a forgotten PUBLIC grant.

The restricted runtime path cannot reach the migrator role, `drizzle` schema USAGE, or ledger SELECT after assuming the restricted role. The audit trigger remains effective for legitimate inserts and rejects UPDATE/DELETE, while its function EXECUTE is denied to PUBLIC and the restricted role.

## 9. Future function creation requirements

Every future application-owned function must:

1. be created through a forward-only migration or an explicitly approved repository mechanism;
2. be owned by `education_platform_owner` (or the approved actual creation identity);
3. inherit the no-PUBLIC default policy for both `education_platform_owner` and `education_platform_migrator`;
4. pin a trusted `search_path` if it is SECURITY DEFINER or privileged;
5. use exact schema-qualified object references;
6. receive explicit, minimal EXECUTE grants only to approved roles;
7. preserve overload-specific boundaries;
8. include positive and negative real-PostgreSQL tests before release.

Future objects created by either real creation identity were tested and denied to PUBLIC and an unprivileged probe (`LOCALLY VERIFIED`).

## 10. Failure-handling expectations

- Unauthorized execution fails with SQLSTATE `42501`; it must not silently return a masked value or fall back to an administrative connection.
- The append-only audit trigger raises an explicit `append-only` exception for UPDATE/DELETE and the transaction rolls back.
- Ownership guards raise an exception rather than hardening an unexpected object.
- Conditional role grants are skipped when a cluster-level role is absent; they do not create roles or broaden grants.
- A failed authorization test must remain a blocker; documentation of intent is not a substitute for a passing negative test.
- No credential, secret, or connection string is emitted by the migration, tests, contract, or report.

## 11. Request-role EXECUTE contract

`education_platform_authenticated` and `education_platform_anon` have EXECUTE on **68/68** `app_security` functions in the disposable cluster. These grants are not PUBLIC grants and were not broadened by Prompt 12.

| Class | Count | Contract disposition |
|---|---:|---|
| Required claim/policy helper | 14 | Retained. Exact set: `application_user_id()`, `auth_subject()`, `institution_id()`, `is_platform_admin()`, `jwt_claims()`, `jwt_source()`, `membership_id()`, `parse_claims(text)`, `request_role()`, `safe_uuid(text)`, `session_request_role()`, `validated_membership_institution()`, `owns_membership(uuid)`, `self_application_user_id()`. These are needed by RLS policy expressions and claim compatibility. |
| Overbroad residual | 54 | `DOCUMENTED`. Worker, platform-admin, request, and guard functions not referenced by RLS policies are unnecessarily executable by request roles. Repository call paths use them through `education_platform_restricted`. Worker/admin guards fail closed, but direct RPC exposure in a hosted provider remains `NEEDS VERIFICATION`. Forward-only narrowing is recommended as a separately authorized change; no such change was made in Prompt 12. |

`0055` demonstrates the intended pattern: its seven new worker functions were revoked from PUBLIC and direct runtime and granted only to `education_platform_restricted`.

## 12. Reviewer findings retained as verification notes

- No dynamic SQL, unsafe identifier construction, caller-controlled object names, or unqualified application-object references were found in the 69 stored function bodies.
- `due_work_retry_snapshot(requested_intent_id uuid, claim_token uuid)` places the claim-token comparison in a `LEFT JOIN ... ON` clause; a guarded worker with a stale token can still read intent/attempt metadata by ID while notification fields become NULL. `NEEDS VERIFICATION` authorization nuance.
- `due_work_materialize_reminder(...)` does not compare `p_institution_id` to `notification_reminder_schedules.institution_id`; the backend derives the value from the claimed row and composite FKs bound memberships. `NEEDS VERIFICATION` database-side tie.
- `self_application_user_id()` has a no-JWT branch returning `app_security.application_user_id` GUC without a paired subject check. It is safe only while GUC writes remain confined to the trusted claim bridge; negative tests must continue to cover this path.
- No function was classified as `unused` or purely `maintenance`; all 57 SECURITY DEFINER functions have a repository call path or policy/trigger role.

## 13. Classification summary

| Requirement | Classification |
|---|---|
| Approved definer categories | `DOCUMENTED` with catalog/source evidence |
| Definer ownership and no-superuser boundary | `LOCALLY VERIFIED` |
| EXECUTE restrictions and exact-overload checks | `LOCALLY VERIFIED` |
| Trusted `search_path` and temp-schema sentinel | `LOCALLY VERIFIED` |
| Static SQL / dynamic-SQL scan | `LOCALLY VERIFIED` |
| Indirect execution restrictions | `LOCALLY VERIFIED` |
| Request-role grant classification | `DOCUMENTED`: 14 required, 54 overbroad residual |
| Claim-token / tenant-tie / GUC nuances | `NEEDS VERIFICATION` and retained for follow-up |
| RLS interaction completeness | `DEFERRED` |
| Hosted provider/extension guarantees | `NOT VERIFIED` |
