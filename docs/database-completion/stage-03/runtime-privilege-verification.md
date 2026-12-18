# Runtime Privilege Verification — Prompt 11

**Result: LOCALLY VERIFIED WITHIN THE EXPLICITLY MARKED DISPOSABLE SCOPE.**
All observations below came from the fresh disposable PostgreSQL 18.4 cluster
`p10-role-arch-p11final`, loopback port `64642`, with marker file
`C:\Users\Lenovo\AppData\Local\Temp\p10-role-arch-p11final\role-architecture-cluster.json`.
The databases were `education_platform_dev` and `education_platform_test`, both
owned by `education_platform_owner`, both seeded only with synthetic data. No
production, staging, protected, shared, provider-managed or
historical-fingerprint-affected database was contacted. The root `.env` was not
read or dumped, and the historical `127.0.0.1:55432` URL was not used.

## 1. Expected results and actual results

| Category | Expected | Actual | Classification |
|---|---|---|---|
| Prompt 10 prerequisites | Complete within verified local scope | Verified from prompt-10-report and actual contracts; no unresolved architectural blocker | LOCALLY VERIFIED |
| Runtime identity | API and worker connect through `education_platform_runtime`, never owner/migrator | API `pg_stat_activity` observed `education_platform_runtime` / `postgres.js`; no owner or migrator fallback | LOCALLY VERIFIED |
| Runtime attributes | LOGIN/NOINHERIT; no SUPERUSER/CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS | `rolcanlogin=t`, `rolinherit=f`, all five administrative attributes `false` | LOCALLY VERIFIED |
| Memberships | Runtime → restricted SET-only/NOINHERIT; migrator → owner SET-only/NOINHERIT; no other relevant membership | `admin=false`, `inherit=false`, `set=true` for both; no runtime owner/migrator membership | LOCALLY VERIFIED |
| Direct runtime grants | 0 tables, 0 `app_security` EXECUTE, no `drizzle` USAGE | 0 direct table privileges, 0 direct function EXECUTE, `drizzle` USAGE=false | LOCALLY VERIFIED |
| Effective restricted grants | SELECT on 57 tenant tables, DML on 56; EXECUTE on 68 `app_security` functions | Catalog and provisioner both report the same counts; `application_users` is SELECT-only | LOCALLY VERIFIED |
| PUBLIC grants | No PUBLIC application-table privilege, no PUBLIC function EXECUTE | 0 PUBLIC table privileges, 0 PUBLIC function EXECUTE across 69 inspected functions | LOCALLY VERIFIED |
| Migration chain | 55 forward-only migrations; safe repeat | Fresh application `55 applied`; repeat `0 applied, 55 skipped`; ledger count 55 | LOCALLY VERIFIED |
| Full API suite | All tests pass | `189 files / 3497 tests passed`, 0 failed | LOCALLY VERIFIED |
| Full database PostgreSQL suite | All tests pass | `37 files / 515 tests passed`, 0 failed | LOCALLY VERIFIED |
| Full web suite | All tests pass | `183 files / 2085 tests passed`, 0 failed | LOCALLY VERIFIED |
| Database unit suite | All tests pass | `7 files / 113 tests passed`, 0 failed | LOCALLY VERIFIED |
| Typecheck / lint / production build | Pass | All passed; build used non-secret placeholder `VITE_*` values only | LOCALLY VERIFIED |
| Health / readiness | HTTP 200 | `/api/v1/health` and `/api/v1/health/ready` both HTTP 200 | LOCALLY VERIFIED |
| Graceful shutdown | Exit 0, graceful log, runtime sessions drained | Exit code 0, `SIGTERM received - draining connections`, runtime sessions 0 | LOCALLY VERIFIED |

## 2. Positive PostgreSQL and application evidence

- The API was built and started from `apps/api/dist/server.js` with
  `DATABASE_URL=postgresql://education_platform_runtime@127.0.0.1:64642/education_platform_dev`,
  `AUTH_MODE=supabase`, a non-secret local placeholder `SUPABASE_URL`, and the
  worker disabled for the startup gate. No migration URL was supplied to the API.
- `pg_stat_activity` immediately before shutdown reported
  `education_platform_runtime|postgres.js` for the API's database session.
  Health and readiness both returned HTTP 200 from the same process.
- The corrected in-process shutdown gate sent `SIGTERM` to the server process.
  The process exited with code 0, logged
  `SIGTERM received - draining connections`, and the runtime session count fell
  from 1 to 0. An earlier wrapper-level `child.kill("SIGTERM")` attempt did not
  deliver the signal to the application process; that harness variant was
  discarded, not counted as an application failure.
- The scheduled worker positive path uses the runtime login and then
  `withRestrictedWorkerRole()` / `SET LOCAL ROLE education_platform_restricted`.
  `due-work-least-privilege.db.test.ts` passed 2/2 tests, covering reminder
  materialization, recipient reads, schedule state transition, intent creation,
  attempt reservation, initial result recording, and delivery snapshot reads.
- Full API coverage includes authentication, authorization, tenant, platform
  administration, education/content, audit, notification and scheduled-session
  workflows; the final run had no skipped tests.
- Full database PostgreSQL coverage includes role architecture, direct and
  transitive tenant RLS, request-role claim compatibility, platform lifecycle,
  migration runner/safety/upgrade recheck, and effective privilege boundaries.

## 3. Negative privilege evidence

Real PostgreSQL attempts were executed against existing objects, with valid SQL
and an authorized positive control where applicable. The focused worker test
passed these negative checks with SQLSTATE `42501`:

- Calling `app_security.due_work_materialize_reminder` as the runtime login
  without the restricted role was rejected.
- Direct `UPDATE public.notifications` as the runtime login was rejected.

The full database suite additionally passed:

- `role-architecture.integration.ts`: runtime cannot create a database, own
  application data, authenticate as the NOLOGIN owner, assume the migrator or
  owner role, or trigger an administrative fallback when owner assumption fails.
- `global-identity-security.db.test.ts`: no PUBLIC table privilege, no PUBLIC
  schema CREATE, and only the expected default ACL rows.
- `migrate-runner.db.test.ts` and `migrate-runner-safety.db.test.ts`: distinct
  migration URL required; unknown fingerprints, duplicate/missing ledgers,
  ordering faults and uncertain commit outcomes fail closed.
- `privileged-function-boundaries.db.test.ts`, `direct-tenant-rls.db.test.ts`,
  `transitive-tenant-rls.db.test.ts`, `postgrest-claim-compatibility.db.test.ts`:
  function/search_path, RLS boundary and request-role context checks.

The audit append-only trigger was enabled (`O`) in both databases at final
inspection. During earlier runs, test cleanup temporarily disabled it; a DDL
event-trigger probe recorded the disable/enable sequence. The probe schema and
event trigger were removed, and a fresh disposable test database was rebuilt.
No test-only cleanup disabled RLS, weakened authorization, or changed
production behavior.

## 4. Effective privilege audit

Final catalog reads from `education_platform_dev`:

| Measurement | Value |
|---|---:|
| Base tables in `public` | 62 |
| RLS-enabled tables | 59 |
| Policies | 225 |
| Functions in `app_security` + `public` | 69 |
| SECURITY DEFINER functions in `app_security` | 57 |
| Functions pinned to `search_path=pg_catalog, pg_temp` | 69 |
| Functions owned by `education_platform_owner` | 69 |
| PUBLIC function EXECUTE | 0 |
| PUBLIC table SELECT/DML | 0 |
| `pg_default_acl` rows | 4 |
| Runtime direct table privileges | 0 |
| Runtime direct function EXECUTE | 0 |
| Restricted-role function EXECUTE | 68 |
| Runtime database CREATE | false |
| Runtime `public` schema CREATE | false |
| Runtime `drizzle` USAGE | false |

Catalog membership rows were exactly:

- `education_platform_owner <- education_platform_migrator`:
  `admin=false, inherit=false, set=true`.
- `education_platform_restricted <- education_platform_runtime`:
  `admin=false, inherit=false, set=true`.

Effective-privilege discrepancies and classification:

| Finding | Source | Impact | Owner | Blocks Prompt 11 |
|---|---|---|---|---|
| PUBLIC database CONNECT/TEMPORARY and schema `public` USAGE | PostgreSQL defaults | No application object access by themselves | Prompt 12 review | No |
| Four default ACL rows (migrator/owner function EXECUTE and type USAGE) | Migration/default configuration | No PUBLIC default; future-object review required | Prompt 12 review | No |
| `anon` and `authenticated` EXECUTE on all 68 `app_security` functions | Existing request-role grants | Must be reviewed together with function bodies | Prompt 12 review | No |
| 57 SECURITY DEFINER functions | Existing and Prompt 11/Prompt 12 migrations | Potential escalation paths require body/signature review | Prompt 12 | No |
| Unknown historical migration fingerprint | Stage 02 finding DB-MIG-002 | Affected historical database upgrade stays blocked | Separate provenance investigation | No |

No effective privilege was found that gives the runtime owner authority,
migrator authority, RLS bypass, migration-ledger access, or a privileged
connection fallback.

## 5. Migration compatibility evidence

- Fresh disposable databases applied all 55 migrations, ending at
  `0055_due_work_materialization_access`; journal `idx` is 55.
- `infra/supabase/readiness-manifest.json` reports count 55 and the same latest
  tag; `packages/database/src/migration-validation.test.ts` expects the same.
- Repeated `pnpm db:migrate` returned `Done: 0 applied, 55 skipped (already applied)`.
- `pnpm db:check` passed with only the three pre-existing timestamp warnings:
  `0030` after `0029`, `0043` after `0042`, and `0045` after `0044`.
- Repeated `prepare-rls-role.ts --database=TEST_DATABASE_URL` reported
  `already present ... (56 tenant tables + 1 read-only, 68 functions granted)`.
- Migration runner tests passed in the full database suite, including safe
  repeat, fingerprint/ordering rejection, uncertain-outcome handling, and
  rejection of migration execution under restricted runtime credentials.
- No historical migration SQL, checksum, fingerprint, ledger row or snapshot
  was modified. The affected historical database was not contacted.

## 6. Remaining dependencies

- Public grants and privileged-function hardening were completed by Prompt 12
  within the verified local scope. The earlier override attempt ended
  `NOT COMPLETE`; that stale result was superseded by the passing final gates in
  `prompt-12-report.md` and is not evidence of current failure. Prompt 11 remains
  independently evidenced by its own report.
- Production verification remains `0/19 — NOT APPROVED`; hosted provider ACLs
  and production connection behavior were not verified and no real Supabase URL
  or production credential was requested.
- The historical migration fingerprint remains provenance-unresolved and the
  affected historical database upgrade remains blocked.
- Stage 03 final verification (Prompt 13) and Stage 04 were not executed.
