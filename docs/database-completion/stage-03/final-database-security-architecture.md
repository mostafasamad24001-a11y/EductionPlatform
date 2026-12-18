# Final Database Security Architecture — Stage 03

**Status:** `LOCALLY VERIFIED` within the explicitly isolated disposable PostgreSQL 18.4 clusters used by Prompt 13.
**Scope:** final architecture after Prompts 10–12 and the single narrow Prompt 13 Category B migration-lifecycle correction.
**Production status:** `NOT VERIFIED`; production verification ledger remains `0/19 — NOT APPROVED`.

## 1. Approved database identities

| Identity | Attributes (final local catalog) | Purpose | Membership / SET path |
|---|---|---|---|
| `education_platform_owner` | NOLOGIN, NOINHERIT, non-superuser, no CREATEDB/CREATEROLE/REPLICATION/BYPASSRLS | Application object owner and SECURITY DEFINER owner | Granted to migrator with `ADMIN FALSE, INHERIT FALSE, SET TRUE` only |
| `education_platform_migrator` | LOGIN, NOINHERIT, non-superuser | Migration executor and object-creation login | Member of owner with SET only; no inherited owner authority |
| `education_platform_runtime` | LOGIN, NOINHERIT, non-superuser | API and worker connection identity | Member of restricted with `ADMIN FALSE, INHERIT FALSE, SET TRUE` only |
| `education_platform_restricted` | NOLOGIN, NOINHERIT, non-superuser | Request-scoped application role and worker guard context | Granted to runtime with SET only; no migrator/owner membership |
| `education_platform_authenticated` | NOLOGIN, NOINHERIT, non-superuser | PostgREST/claim compatibility simulation | No administrative membership |
| `education_platform_anon` | NOLOGIN, NOINHERIT, non-superuser | Anonymous claim compatibility simulation | No administrative membership |
| `p10_cluster_admin` | Disposable cluster administrator, superuser | Provisioning/verification only | Not an application identity; never used by application runtime |

Catalog evidence: `P13-A` and `P13-B` in `p13-catalog-audit-dev-postremediation.txt`. Exactly two application memberships exist and both are SET-only.

## 2. Role hierarchy

```text
p10_cluster_admin (disposable cluster admin; not an application identity)
        | provisions
        v
education_platform_owner (NOLOGIN object owner)
        ^  SET ONLY, INHERIT FALSE, ADMIN FALSE
        |
education_platform_migrator (LOGIN migration executor)

education_platform_runtime (LOGIN API/worker identity)
        |  SET ONLY, INHERIT FALSE, ADMIN FALSE
        v
education_platform_restricted (NOLOGIN request/worker context)

education_platform_authenticated / education_platform_anon: request-role compatibility only
```

No inherited privilege path exists between runtime and owner/migrator. Effective `SET ROLE` behavior was probed with real authenticated sessions: runtime can assume restricted only; owner, migrator, and cluster admin SET attempts produce SQLSTATE `42501`.

## 3. Ownership boundaries

Final local catalog after fresh replay and repeat reconciliation:

| Object class | Owner | Count / evidence |
|---|---:|---|
| Application base/partitioned tables | `education_platform_owner` | 62 tables in `public`; 59 RLS-enabled, 0 FORCE RLS |
| `app_security` functions | `education_platform_owner` | 68 functions; 57 SECURITY DEFINER, 11 invoker |
| `public` trigger function | `education_platform_owner` | 1 function; invoker; 0 PUBLIC EXECUTE |
| Migration ledger and sequence | `education_platform_owner` | `drizzle.__drizzle_migrations` + sequence; no runtime/restricted/PUBLIC access |
| `app_security` schema | `education_platform_owner` | USAGE only to approved request roles; no PUBLIC USAGE |
| `auth.users` local fixture | `p10_cluster_admin` | Synthetic fixture only; not a hosted/provider object |
| Extensions | PostgreSQL-managed | `plpgsql` only; extension-owned objects untouched |

Ownership was unchanged by repeated migration, repeated privilege reconciliation, and the post-remediation full regression run.

## 4. Runtime connection architecture

- Application runtime: `postgresql://education_platform_runtime@127.0.0.1:65001/education_platform_dev` on the marked disposable cluster `p10_role_arch_p13_final`.
- Runtime gate used placeholder Supabase origin `https://supabase.example.invalid`; no real hosted URL or credential was requested or used.
- Health and readiness returned HTTP `200`.
- PostgreSQL session identity before shutdown: `education_platform_runtime|postgres.js`.
- Graceful shutdown: SIGTERM draining observed, exit code `0`, `0` runtime sessions after exit.
- No automatic privileged fallback exists. Missing or invalid restricted configuration fails closed through repository guards rather than selecting owner/migrator credentials.

## 5. Migration connection architecture

- Migration identity: `education_platform_migrator` with explicit `DATABASE_MIGRATION_OBJECT_ROLE=education_platform_owner`.
- Fresh replay on the final disposable cluster: `55 applied, 0 skipped`.
- Repeat replay: `0 applied, 55 skipped (already applied)`.
- Ledger: 55 rows, IDs 1–55, 0 unknown fingerprint rows.
- The historical fingerprint `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` remains provenance-unresolved; the affected historical database remains `NOT APPROVED FOR UPGRADE`.
- Runtime credentials cannot execute migrations or read/modify the ledger.

## 6. Worker identities

- Workers share the runtime login and enter the restricted context via fixed `SET ROLE education_platform_restricted`.
- Seven 0055 initial-delivery functions are restricted-only and protected by `app_security.due_work_assert_worker_role()`.
- Positive control: restricted-session worker guard succeeds.
- Negative control: non-runtime session calling the guard fails with SQLSTATE `42501` and message `restricted worker role required`.
- Retained nuances requiring Stage 04 verification: `due_work_materialize_reminder` tenant-tie, `due_work_retry_snapshot` claim-token placement in `LEFT JOIN`, and `self_application_user_id()` bare GUC branch.

## 7. Effective privilege architecture

Final effective matrix (catalog `P13-F`, `P13-G`, `P13-J`):

| Identity | Table privileges on 62 tables | `app_security` EXECUTE |
|---|---|---|
| runtime | 0 SELECT / 0 INSERT / 0 UPDATE / 0 DELETE / 0 TRUNCATE | 0/68 direct |
| restricted | 57 SELECT, 56 INSERT/UPDATE/DELETE | 68/68 |
| authenticated | 57 SELECT, 56 INSERT/UPDATE/DELETE | 68/68 |
| anon | 4 SELECT, 0 writes | 68/68 |
| owner | full object ownership | 68/68 |
| migrator | 0 table privileges | 0/68 |
| PUBLIC | 0 table privileges | 0/68 |

Default ACLs: 4 rows, all creator self-grants, 0 PUBLIC entries.

## 8. PUBLIC privilege policy

- 0 PUBLIC EXECUTE on all 69 application functions.
- 0 PUBLIC privileges on application tables, restricted schemas, or migration ledger.
- Retained infrastructure privileges: database CONNECT and TEMPORARY, `public` schema USAGE without CREATE, and implicit enum USAGE for `public.academic_year_lifecycle_status`. Each is justified and does not expose application data or privileged execution.
- Provider-managed and extension-owned PUBLIC behavior remains `NOT VERIFIED`.

## 9. Privileged function security architecture

- Complete inventory: 68 `app_security` functions + 1 `public` trigger function; no views or materialized views.
- 57 SECURITY DEFINER functions are owner-owned, justified, and pinned to `search_path=pg_catalog, pg_temp`.
- 0 wrong-owner functions, 0 unpinned functions, 0 dynamic SQL/unsafe identifier construction, 0 views, and 0 unqualified application-object references in stored bodies.
- Two enabled triggers: audit append-only (`O`, invoker function) and default-year trigger (`O`, definer function).

## 10. Environment restrictions and production limitations

- Only explicitly marked disposable clusters and databases were used. The final cluster identity was verified as `180004|p10_role_arch_p13_final|C:/Users/Lenovo/AppData/Local/Temp/p10-role-arch-p13-final`.
- No production, staging, protected, shared, unidentified, or historically fingerprint-affected database was accessed.
- No provider role, hosted configuration, extension-owned object, historical migration, fingerprint, ledger row, snapshot, or prior report was modified.
- Hosted Supabase roles, defaults, ownership restrictions, pooling behavior, RLS behavior, and production ACLs require separate owner-authorized verification.
- `infra/supabase/readiness-manifest.json` retains documented stale wording and a local-only step; it is not a production runbook.

## 11. Prompt 13 Category B correction

A fresh role-architecture replay initially failed at migration 0055 with SQLSTATE `42704` because seven `GRANT ... TO "education_platform_restricted"` statements assumed a cluster-level role that the approved provisioning contract creates only after migrations. This was classified as a narrow Category B migration-lifecycle defect, not a new architecture. The seven grants were placed in a conditional `DO` block that preserves the same final grants when the role exists and allows fresh replay when it does not. File SHA-256 changed from `851C2F2C1CA304C2819ECD324D77F62D7ED5C498FA63035AC3B098501AA03704` to `A0DFA207879B40DB49E6DE1082A32B104B44BCFC3F03027F648E4C23060230E4`. All affected gates were rerun and passed.
