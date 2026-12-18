# PUBLIC Privilege Audit — Prompt 12

**Status:** `COMPLETE WITHIN VERIFIED LOCAL SCOPE` for application-owned PUBLIC hardening; `LOCALLY VERIFIED` on the marked disposable PostgreSQL 18.4 cluster; `DOCUMENTED` for retained infrastructure privileges, request-role grant classification, and provider/extension boundaries.

This audit is evidence-based and local-first. No production, staging, shared, protected, or historical-fingerprint-affected database was contacted. No provider-managed role, hosted configuration, extension-owned object, historical migration SQL, migration fingerprint, ledger row, snapshot, RLS policy, or prior completion report was modified to conceal a finding. No Git staging, commit, push, reset, checkout, clean, stash, or rebase was performed.

## 1. Evidence environment

- Disposable cluster marker: `C:\Users\Lenovo\AppData\Local\Temp\p10-role-arch-p11final\role-architecture-cluster.json`.
- Cluster identity: `p10_role_arch_p11final`, port `64642`, admin `p10_cluster_admin`, `disposable: true`, PostgreSQL `180004` (18.4).
- Databases inspected: `education_platform_dev` and `education_platform_test`.
- Migration ledger final count: `55`; latest journal entry: `0055_due_work_materialization_access`.
- Audit trigger final state: `O` (enabled).
- Final catalog evidence: `p12-final-inventory-dev.txt`, `p12-final-inventory-test.txt`, `p12-final-function-audit-dev.txt`, `p12-final-function-audit-test.txt`, `p12-final-state-dev.txt`.
- All evidence logs are local temporary artifacts outside the repository and contain no credentials.

The Prompt 11 baseline is preserved: `0053_due_work_claim_access.sql` and `0055_due_work_materialization_access.sql` remain untracked working-tree artifacts from the completed local Prompt 11 pass. Prompt 12 added only `0054_public_privilege_hardening.sql` and did not edit historical migration SQL, fingerprints, or ledger rows.

## 2. Baseline PUBLIC privilege inventory

Baseline was captured before `0054` on the 54-migration catalog. It is a historical baseline, not the final object count.

| Object class | Baseline observation | Classification |
|---|---|---|
| Database `education_platform_dev` | `CONNECT=t`, `CREATE=f`, `TEMPORARY=t` | Category C for CONNECT/TEMPORARY; CREATE already denied |
| Schema `app_security` | `USAGE=t`, `CREATE=f`, explicit ACL present | Category A |
| Schema `public` | `USAGE=t`, `CREATE=f`, explicit ACL present | Category C/F |
| Schema `auth` | Local synthetic fixture owned by `p10_cluster_admin`; no PUBLIC USAGE | Category D in hosted target; fixture-only locally |
| Schema `drizzle` | No PUBLIC USAGE or CREATE | Category C/protected ledger boundary |
| 64 relations in inspected schemas | 0 with PUBLIC SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER | No remediation needed |
| 1 sequence (`drizzle.__drizzle_migrations_id_seq`) | 0 PUBLIC USAGE/SELECT/UPDATE | No remediation needed |
| `app_security` functions | 61 total, 50 SECURITY DEFINER, 15 explicit PUBLIC EXECUTE | Category A |
| `public.audit_logs_append_only_fn()` | 1 function, implicit PUBLIC EXECUTE, no `search_path` setting | Category A plus object-resolution hardening |
| Function PUBLIC EXECUTE not owned by app roles | 0 | No provider/extension remediation |
| Type `public.academic_year_lifecycle_status` | PUBLIC USAGE, implicit default, owner `education_platform_owner` | Category C/F |
| `pg_default_acl` rows | 0 | Built-in PUBLIC defaults applied implicitly |
| Explicit column ACLs | 0 | No remediation needed |

Total PUBLIC-executable functions at baseline: **16** (15 explicit `app_security` grants plus one implicit audit-trigger grant).

## 3. Implicit defaults and effective access

A NULL ACL was not treated as “no privilege”. The inventory used `has_*_privilege('public', ...)` and `aclexplode()` so PostgreSQL built-in defaults were evaluated.

- PUBLIC may connect and create temporary objects unless explicitly revoked; database CONNECT/TEMPORARY were reviewed and retained as infrastructure privileges.
- The `public` schema grants USAGE but not CREATE in the supported PG18 target.
- New functions receive implicit PUBLIC EXECUTE unless default ACLs are changed.
- New application-owned enum types receive implicit PUBLIC USAGE where applicable.
- Schema-level REVOKEs alone would not prevent future PUBLIC-capable objects; global default-privilege changes were required.

## 4. Classification

### Category A — unauthorized application privileges — remediated

- `app_security` schema PUBLIC USAGE.
- PUBLIC EXECUTE on 15 `app_security` functions:
  `application_user_id()`, `auth_subject()`, `ensure_default_year_is_current()`, `institution_id()`, `is_platform_admin()`, `jwt_claims()`, `jwt_source()`, `membership_id()`, `owns_membership(uuid)`, `parse_claims(text)`, `request_role()`, `safe_uuid(text)`, `self_application_user_id()`, `session_request_role()`, `validated_membership_institution()`.
- Implicit PUBLIC EXECUTE on `public.audit_logs_append_only_fn()`.
- Implicit future PUBLIC EXECUTE and type USAGE for objects created by either creation identity.

### Category B — required application privileges — replaced with explicit grants

- The restricted runtime path needs `app_security` function execution. `0054` conditionally restored schema USAGE and EXECUTE only to the already-approved `education_platform_restricted`, `education_platform_authenticated`, and `education_platform_anon` roles when those cluster-level roles exist.
- The runtime login `education_platform_runtime` has no direct EXECUTE and no inherited access; it uses its approved SET-only membership in `education_platform_restricted`.
- `0055` revoked PUBLIC and direct runtime EXECUTE from the seven new worker functions and granted EXECUTE only to `education_platform_restricted`.
- The audit trigger function is not granted to the restricted runtime; PostgreSQL trigger execution is preserved through the existing trigger definition.

### Category C — PostgreSQL infrastructure privileges — retained with justification

| Privilege | Why retained | Local verification | Classification |
|---|---|---|---|
| Database CONNECT for PUBLIC | Login/bootstrap only; object authorization remains enforced. | Low-privilege probe connected but all protected operations returned `42501`. | `LOCALLY VERIFIED` / required infrastructure |
| Database TEMPORARY for PUBLIC | PostgreSQL session/workfile behavior; no application table access. | Temporary sentinel did not alter pinned definer resolution. | `LOCALLY VERIFIED` / required infrastructure |
| `public` schema USAGE for PUBLIC | Required schema visibility in the supported PG18 target; CREATE remains denied. | Probe `CREATE` attempts returned `42501`. | `LOCALLY VERIFIED` / required infrastructure |
| PUBLIC USAGE on `public.academic_year_lifecycle_status` | Implicit default on an owner-owned enum used by legitimate domain columns; no DML or administrative capability. | Verified locally; hosted behavior `NOT VERIFIED`. | `DOCUMENTED` / retained domain type |

### Category D — provider-managed privileges — untouched

The local `auth` fixture was synthetic and owned by the disposable cluster administrator. No hosted Supabase role, schema, policy, object, or configuration was contacted or changed. Hosted provider defaults remain `NOT VERIFIED` and are a production-specific dependency.

### Category E — extension-managed privileges — no blanket change

No extension-owned object in the inspected application schemas was modified. No extension-owned function with PUBLIC EXECUTE was found in `public`, `app_security`, `drizzle`, or the local `auth` fixture. Hosted extension behavior remains outside local verification.

### Category F — intentionally accessible objects — documented

The retained Category C privileges are the only retained PUBLIC capabilities in the verified local target. No PUBLIC privilege on application tables, sequences, functions, restricted schemas, or the migration ledger is justified or retained.

## 5. Remediation implementation

Forward-only migration `packages/database/drizzle/0054_public_privilege_hardening.sql`:

1. guards `app_security` and audit-trigger ownership before any privilege change;
2. `REVOKE USAGE ON SCHEMA app_security FROM PUBLIC`;
3. `REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app_security FROM PUBLIC`;
4. `REVOKE ALL ON FUNCTION public.audit_logs_append_only_fn() FROM PUBLIC`;
5. pins the audit trigger function to `search_path=pg_catalog, pg_temp` without changing its signature, owner, body behavior, or trigger binding;
6. conditionally restores only the approved role grants;
7. installs global no-PUBLIC default ACLs for tables, sequences, functions, and types for both real creation identities (`education_platform_owner` and `education_platform_migrator`).

Historical migration files `0001`–`0053`, fingerprints, ledger rows, snapshots, and prior reports were not edited. Journal entries `idx 53`–`idx 55` belong to the preserved Prompt 11 baseline; Prompt 12 appended only `idx 54` at the time it ran and did not renumber or rewrite earlier entries.

## 6. Final PUBLIC privilege inventory

Final catalog on both `education_platform_dev` and `education_platform_test`:

| Measurement | Baseline (54-migration catalog) | Final (55-migration catalog) |
|---|---:|---:|
| `app_security` PUBLIC USAGE | true | false |
| PUBLIC-executable `app_security` functions | 15 | 0 |
| PUBLIC-executable `public` functions | 1 | 0 |
| Total inspected functions | 62 | 69 |
| SECURITY DEFINER functions | 50 | 57 |
| Relations with PUBLIC DML/SELECT | 0 | 0 |
| Sequences with PUBLIC privileges | 0 | 0 |
| `pg_default_acl` rows | 0 | 4 |
| PUBLIC entries in default ACLs | implicit built-in defaults | 0 |
| Explicit column ACLs | 0 | 0 |
| `public` schema PUBLIC CREATE | false | false |
| Database PUBLIC CREATE | false | false |
| Audit trigger state | enabled | enabled (`O`) |

The four final default ACL rows are self-grants for the two object-creation identities: USAGE on tables (object type `T`) and EXECUTE on functions (object type `f`) for `education_platform_owner` and `education_platform_migrator`.

## 7. Request-role EXECUTE classification

`education_platform_authenticated` and `education_platform_anon` have EXECUTE on **68/68** `app_security` functions in the disposable cluster. These are not PUBLIC grants, and Prompt 12 did not broaden them. They are classified as follows:

| Class | Functions | Count | Disposition |
|---|---|---:|---|
| Required claim/policy helper grant | `application_user_id()`, `auth_subject()`, `institution_id()`, `is_platform_admin()`, `jwt_claims()`, `jwt_source()`, `membership_id()`, `parse_claims(text)`, `request_role()`, `safe_uuid(text)`, `session_request_role()`, `validated_membership_institution()`, `owns_membership(uuid)`, `self_application_user_id()` | 14 | `LOCALLY VERIFIED` / required for RLS policy and claim compatibility paths |
| Overbroad residual | All remaining `app_security` functions, including worker, platform-admin, request, and guard functions not referenced by RLS policy expressions | 54 | `DOCUMENTED` residual; not required by repository call paths; fail-closed guards reduce but do not eliminate direct-RPC exposure; forward-only narrowing recommended as a separately authorized change |

Evidence: `0054` granted EXECUTE on all `app_security` functions to the request roles; `0055` correctly granted its seven new worker functions only to `education_platform_restricted`. Repository inspection found no `.rpc()` calls in the web app; API and worker code invokes privileged functions under the restricted role. Worker functions additionally require `session_user=education_platform_runtime` and `current_setting('role')=education_platform_restricted`; platform functions require `require_active_platform_admin()`. Neither guard was weakened by Prompt 12.

Hosted provider role names and grants are `NOT VERIFIED`; the names `anon`/`authenticated` in Supabase must not be assumed identical to the local namespaced roles.

## 8. Readiness-manifest contradictions

`infra/supabase/readiness-manifest.json` is not a production runbook and was not relied upon as one. Two contradictions were reviewed and left as documented limitations:

1. `roleGrantPolicy` says “schema USAGE only, never table-level grants”, while the verified local architecture intentionally grants explicit tenant table DML/SELECT to `education_platform_restricted` and `education_platform_authenticated`.
2. The deployment steps include `pnpm local:db:prepare-rls-role`, a local-only provisioning script, as though it were a production step. Hosted role provisioning remains `NOT VERIFIED`.

No provider-owned configuration was changed to conceal these contradictions.

## 9. Security findings and results

- **Finding:** PUBLIC could execute 16 application functions. **Result:** `LOCALLY VERIFIED` removed; direct attempts by a low-privilege login returned SQLSTATE `42501`.
- **Finding:** future functions would regain implicit PUBLIC EXECUTE. **Result:** `LOCALLY VERIFIED` denied for objects created under both object-creation identities.
- **Finding:** audit trigger function had no pinned search path. **Result:** `LOCALLY VERIFIED` pinned; trigger remains enabled (`O`) and append-only behavior is preserved.
- **Finding:** a successful connection could be mistaken for application authorization. **Result:** `LOCALLY VERIFIED` a low-privilege login connected but could not read, write, create objects, read the ledger, or execute functions.
- **Finding:** request-role EXECUTE is broader than repository call paths require. **Result:** `DOCUMENTED` 14 required grants and 54 overbroad residuals; no broadening was introduced in Prompt 12.
- **Residual:** hosted provider and extension behavior remains `NOT VERIFIED`.

## 10. Evidence references

- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-inventory-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-inventory-test.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-function-audit-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-function-audit-test.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-state-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-new-tests-final.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-migration-repeat-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-role-prep-repeat.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-runtime-gate-final.txt`
