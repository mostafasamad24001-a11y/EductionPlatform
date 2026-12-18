# PUBLIC and Privileged Function Verification Evidence — Prompt 12

**Status:** `LOCALLY VERIFIED` for the authorized disposable PostgreSQL 18.4 scope; `COMPLETE WITHIN VERIFIED LOCAL SCOPE` for Prompt 12; `NOT VERIFIED` for hosted provider/extension and production behavior.

All evidence below was produced on the explicitly marked disposable cluster recorded at `C:\Users\Lenovo\AppData\Local\Temp\p10-role-arch-p11final\role-architecture-cluster.json`. No production, staging, shared, protected, or historical-fingerprint-affected database was contacted. Evidence logs are local temporary files under `C:\Users\Lenovo\AppData\Local\Temp\p12-*` and contain no credentials.

## 1. Environment and identity evidence

- Disposable cluster: `p10_role_arch_p11final`, port `64642`, admin `p10_cluster_admin`, `disposable: true`, PostgreSQL `180004` (18.4), data directory under the approved temporary path.
- Databases inspected: `education_platform_dev` and `education_platform_test`.
- Final migration ledger: `55` rows; latest journal/migration `0055_due_work_materialization_access`.
- Audit trigger final state: `O` (enabled).
- Migration object role: `education_platform_owner`; migration login URL used for repeat verification: `DATABASE_MIGRATION_URL` with `DATABASE_MIGRATION_OBJECT_ROLE=education_platform_owner`.
- Runtime connection: `education_platform_runtime`, with SET-only membership in `education_platform_restricted`.
- Provider URL used only as a non-production placeholder for boot configuration: `https://supabase.example.invalid`; no real Supabase URL or credential was requested.

`LOCALLY VERIFIED` identity facts:

- Application roles: `education_platform_anon`, `education_platform_authenticated`, `education_platform_migrator`, `education_platform_owner`, `education_platform_restricted`, `education_platform_runtime`; the disposable admin and a test probe role are outside the application contract.
- No application role is superuser, CREATEDB, CREATEROLE, REPLICATION, or BYPASSRLS.
- Owner and restricted roles are NOLOGIN; migrator and runtime are LOGIN with `NOINHERIT`.
- Memberships remain exactly two SET-only edges: owner → migrator and restricted → runtime, both `set=t`, `inherit=false`, `admin_option=false`.
- Runtime gate recorded `session_user=education_platform_runtime`, `current_user=education_platform_restricted` after the approved SET context.

## 2. Positive verification

### 2.1 Restricted application startup and HTTP health

`LOCALLY VERIFIED` from `p12-runtime-gate-final.txt`:

- `GET /api/v1/health` → `200 {"status":"ok",...}`.
- `GET /api/v1/health/ready` → `200 {"status":"ready",...}`.
- PostgreSQL session identity before shutdown: `education_platform_runtime|postgres.js`.
- SIGTERM produced the expected `SIGTERM received - draining connections` log; process exit code `0`.
- Runtime sessions after exit: `0`.

### 2.2 Authorized database operations

`LOCALLY VERIFIED` in real PostgreSQL:

- Runtime login assumed the restricted role and executed approved claim/helper functions.
- Restricted role can execute all 68 `app_security` functions; runtime has 0 direct EXECUTE grants.
- The 57 new-and-existing SECURITY DEFINER functions are owner-owned and pinned; the seven `0055` worker functions are granted only to the restricted role.
- Explicit grants on newly created test table, sequence, view, and function were usable only through the restricted runtime path.
- The audit trigger permits legitimate INSERT and rejects UPDATE/DELETE with an append-only exception; final trigger state is `O`.

### 2.3 Test counts

| Gate | Result | Classification |
|---|---:|---|
| New Prompt 12 suites | 3 files, 14 tests passed | `LOCALLY VERIFIED` |
| Database integration | 37 files, 515 tests passed | `LOCALLY VERIFIED` |
| Database unit | 7 files, 113 tests passed | `LOCALLY VERIFIED` |
| Full API suite | 189 files, 3497 tests passed | `LOCALLY VERIFIED` |
| Web suite | 183 files, 2085 tests passed | `LOCALLY VERIFIED` |
| Role architecture | 1 file, 10 tests passed | `LOCALLY VERIFIED` |
| Migration runner/upgrade recheck | 2 files, 10 tests passed | `LOCALLY VERIFIED` |
| Migration validation | 1 file, 8 tests passed | `LOCALLY VERIFIED` |
| OpenAPI focused | 1 file, 16 tests passed | `LOCALLY VERIFIED` |
| Readiness manifest focused | 1 file, 9 tests passed | `LOCALLY VERIFIED` |
| Typecheck | all four workspace packages passed | `LOCALLY VERIFIED` |
| Lint | all four workspace packages passed | `LOCALLY VERIFIED` |
| Build | passed with explicit public placeholder web variables | `LOCALLY VERIFIED` |
| `db:check` | passed with three known timestamp-order warnings | `LOCALLY VERIFIED` with documented warnings |
| Formatting | no format/prettier script or dependency; `prettier` not installed | `NOT APPLICABLE` |

The prior stale Prompt 12 report claimed `15 failed files / 87 failed / 23 skipped` in the API suite. That result was superseded by the current tree's `189 files / 3497 tests passed`; no test was deleted, weakened, skipped, or suppressed to obtain the passing result.

## 3. Negative PUBLIC privilege verification

`LOCALLY VERIFIED` with a dedicated low-privilege LOGIN probe (`p12_public_probe`) in the disposable cluster:

| Attempt | Expected and observed result |
|---|---|
| Connect using probe credentials | succeeded, proving CONNECT is not application authorization |
| `SELECT` from `public.permissions` | SQLSTATE `42501` |
| `UPDATE public.permissions` | SQLSTATE `42501`; no persistent change |
| Execute invoker function `app_security.request_role()` | SQLSTATE `42501` |
| Execute definer function `app_security.platform_admin_count_active()` | SQLSTATE `42501` |
| `CREATE TABLE` in `public` | SQLSTATE `42501`; object absent afterward |
| `CREATE TABLE` in `app_security` | SQLSTATE `42501`; object absent afterward |
| PUBLIC privileges on application functions/tables/sequences | 0 each |
| `app_security` schema USAGE for PUBLIC | false |
| Database and `public` schema CREATE for PUBLIC | false |

Final catalog evidence:

- 64 relations, 0 PUBLIC-reachable.
- 1 sequence, 0 PUBLIC privileges.
- 69 functions, 0 PUBLIC EXECUTE.
- 4 default ACL rows, 0 PUBLIC entries.
- 0 explicit column ACLs.
- `app_security` USAGE false; `public` USAGE retained; database CONNECT/TEMPORARY retained.

## 4. Negative privileged-function verification

`LOCALLY VERIFIED` with `p12_function_probe`:

- Direct invoker execution: rejected.
- Direct definer execution: rejected.
- Overloaded `owns_membership(uuid)`: PUBLIC rejected; restricted role allowed.
- Migration ledger read and write: rejected.
- Unauthorized function creation: rejected; no function remained.
- Unauthorized trigger creation binding the audit function: rejected; no trigger remained.
- Restricted runtime has no migrator membership, no `drizzle` USAGE, and no ledger SELECT.
- Caller-created temporary `application_users` table with hostile `search_path = pg_temp, public` did not change `self_application_user_id()` or `application_user_id()` results.
- Final catalog: wrong-owner functions `0`, unpinned functions `0`, dynamic-SQL candidates `0`, pinned audit trigger `1`.
- No unauthorized persistent change was observed; ledger count remained `55`.

These are real PostgreSQL tests using valid SQL, existing target objects, expected positive controls, and SQLSTATE assertions. Missing objects, invalid SQL, and network failures were not counted as successful authorization enforcement.

## 5. Function ownership, modes, grants, and search_path

`LOCALLY VERIFIED` from `p12-final-function-audit-dev.txt` and `p12-final-function-audit-test.txt`:

| Schema | Total | SECURITY DEFINER | SECURITY INVOKER | PUBLIC EXECUTE | Restricted EXECUTE | Runtime direct | Pinned `search_path` |
|---|---:|---:|---:|---:|---:|---:|---:|
| `app_security` | 68 | 57 | 11 | 0 | 68 | 0 | 68/68 |
| `public` | 1 | 0 | 1 | 0 | 0 | 0 | 1/1 |
| `drizzle` / `auth` fixture | 0 | 0 | 0 | 0 | 0 | 0 | n/a |

- All 69 functions are owned by `education_platform_owner`.
- All 69 have `search_path=pg_catalog, pg_temp`; `pg_temp` is last.
- Two triggers were cataloged: `audit_logs_append_only_trigger` → pinned audit function, and `institution_configs_default_year_current` → pinned `ensure_default_year_is_current()`.
- Views/materialized views in inspected application schemas: 0.
- Stored function bodies contain no dynamic SQL candidates and no caller-controlled identifier construction.

## 6. Request-role EXECUTE classification

`education_platform_authenticated` and `education_platform_anon` have EXECUTE on 68/68 `app_security` functions in the disposable cluster. Prompt 12 classified them without broadening them:

- **Required (14 functions):** claim/policy helpers needed by RLS expressions and PostgREST compatibility — `application_user_id()`, `auth_subject()`, `institution_id()`, `is_platform_admin()`, `jwt_claims()`, `jwt_source()`, `membership_id()`, `parse_claims(text)`, `request_role()`, `safe_uuid(text)`, `session_request_role()`, `validated_membership_institution()`, `owns_membership(uuid)`, `self_application_user_id()`.
- **Overbroad residual (54 functions):** worker, platform-admin, request, and guard functions not referenced by RLS policy expressions. Worker functions are guarded by `due_work_assert_worker_role()`; platform operations by `require_active_platform_admin()`. Repository call paths use these through the restricted role, so direct request-role EXECUTE is unnecessary. Forward-only narrowing is recommended as a separately authorized change.

No hosted provider role names or ACLs were inspected; hosted `anon`/`authenticated` behavior is `NOT VERIFIED`.

## 7. Migration compatibility and safety

- Repeat development migration: `0 applied, 55 skipped (already applied)`.
- Role provisioning repeat: `already present education_platform_restricted (56 tenant tables + 1 read-only, 68 functions granted)`.
- Migration-runner and upgrade-recheck tests: 10/10 passed.
- Migration validation: 8/8 passed.
- `db:check` passed with existing warnings for journal pairs 0029/0030, 0042/0043, and 0044/0045. No new ordering warning was introduced.
- The PG18 ledger structure check was narrowed to `c.contype = 'p'`; ledger validation and migration safety protections remain active.
- Historical migration SQL, fingerprints, ledger rows, snapshots, and previous reports were not modified to conceal findings.
- Historical fingerprint remains provenance-unresolved and the affected historical database upgrade remains unapproved.

## 8. Readiness-manifest limitation

`infra/supabase/readiness-manifest.json` contains stale wording (“schema USAGE only, never table-level grants”) and a local-only provisioning step in its production deployment list. These contradictions were documented, not silently repaired, and the manifest was not treated as a production runbook. No provider configuration was changed.

## 9. Remaining limitations

- `DEFERRED`: comprehensive Stage 04 RLS/API integration security.
- `NOT VERIFIED`: hosted Supabase roles, provider defaults, extension-owned objects outside the inspected application schemas, and production behavior.
- `DOCUMENTED`: 54 request-role EXECUTE grants are broader than repository call paths require; fail-closed function guards reduce but do not eliminate direct-RPC exposure.
- `NOT APPLICABLE`: formatter check because the repository has no format script, no Prettier dependency, and `prettier` is not installed.
- Known pnpm tool noise (`pnpm.overrides` ignored, `No projects matched the filters`) was recorded but is not used as evidence of a security control.
- Production verification remains `0/19 NOT APPROVED`.

## 10. Evidence references

- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-inventory-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-inventory-test.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-function-audit-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-function-audit-test.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-final-state-dev.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-new-tests-final.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-db-test-final.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-api-test-final.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-web-test-final.txt`
- `C:\Users\Lenovo\AppData\Local\Temp\p12-runtime-gate-final.txt`
