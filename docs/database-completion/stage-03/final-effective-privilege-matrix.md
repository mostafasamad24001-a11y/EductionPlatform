# Final Effective Privilege Matrix — Stage 03

**Classification:** `LOCALLY VERIFIED` on the final marked disposable cluster `p10_role_arch_p13_final`, PostgreSQL 18.4.
**Evidence:** `p13-catalog-audit-dev-postremediation.txt` sections `P13-C` through `P13-K`; `p13-runtime-probes-dev-postremediation.txt`; `p13-runtime-gate.log`.
**Production:** `NOT VERIFIED`. These values must not be treated as hosted/production evidence.

## 1. Identity-by-object-class matrix

| Identity | Database CONNECT / TEMP / CREATE | Schema access | 62 application tables | 68 `app_security` functions | Migration ledger | Forbidden privileges |
|---|---|---|---|---|---|---|
| `education_platform_runtime` | CONNECT `t`, TEMPORARY `t`, CREATE `f` | `app_security` USAGE `f`; `public` USAGE `t`, CREATE `f`; `drizzle` USAGE `f` | 0/0/0/0/0 (SELECT/INSERT/UPDATE/DELETE/TRUNCATE) | 0 direct EXECUTE | No USAGE/SELECT | owner/migrator SET, DDL, ledger, direct function execution |
| `education_platform_restricted` | CONNECT `t`, TEMPORARY `t`, CREATE `f` | `app_security` USAGE `t`; `drizzle` USAGE `f`; `public` CREATE `f` | 57 SELECT; 56 INSERT/UPDATE/DELETE; 0 TRUNCATE | 68/68 EXECUTE | SQLSTATE `42501` | migrator/owner membership, DDL, ledger read/write |
| `education_platform_authenticated` | CONNECT `t`, TEMPORARY `t`, CREATE `f` | `app_security` USAGE `t`; `drizzle` USAGE `f` | 57 SELECT; 56 INSERT/UPDATE/DELETE | 68/68 EXECUTE | No access | DDL, ledger, admin roles |
| `education_platform_anon` | CONNECT `t`, TEMPORARY `t`, CREATE `f` | `app_security` USAGE `t`; `drizzle` USAGE `f` | 4 SELECT; 0 writes | 68/68 EXECUTE | No access | DDL, writes, ledger, admin roles |
| `education_platform_owner` | CONNECT `t`, TEMPORARY `t`, CREATE `t` (DB owner) | `app_security` USAGE/CREATE `t`; `auth` USAGE `t` | Owns all 62; full DML/DDL via ownership | 68/68 | Owns ledger | Direct login (NOLOGIN) |
| `education_platform_migrator` | CONNECT `t`, TEMPORARY `t`, CREATE `f` | `app_security` USAGE `f`; `drizzle` ownership via owner SET | 0 direct privileges | 0 direct EXECUTE | Migration only via owner SET | Runtime application access, persistent object ownership |
| `public` | CONNECT `t`, TEMPORARY `t`, CREATE `f` | `public` USAGE `t`, CREATE `f`; `app_security` USAGE `f`; `drizzle` USAGE `f` | 0 privileges | 0 EXECUTE | No access | Application data, privileged functions, ledger |

## 2. Privilege sources

| Source | Final state |
|---|---|
| Direct grants | Restricted/authenticated: 57 SELECT + 56 DML on 62 tables; anon: 4 SELECT; request roles: 68/68 function EXECUTE |
| Role memberships | Exactly two SET-only edges: migrator→owner and runtime→restricted; `INHERIT=false`, `ADMIN=false` |
| Inheritance | No inherited owner/migrator authority for runtime |
| Object ownership | All application tables/functions/ledger owned by `education_platform_owner`; no runtime/restricted ownership |
| PUBLIC grants | 0 application-owned data/function grants; retained CONNECT/TEMPORARY/public-schema USAGE/enum USAGE only |
| Default privileges | 4 rows (creator self-grants), 0 PUBLIC entries |
| Predefined roles | No application membership in predefined administrative roles |
| Privileged functions | 57 owner-owned SECURITY DEFINER functions, all pinned; fail-closed worker guard |
| Views/indirect paths | 0 views/materialized views; 2 enabled triggers; no indirect execution bypass found |

## 3. Required vs forbidden runtime privileges

| Operation | Expected | Actual | Evidence |
|---|---|---|---|
| Runtime direct table read | Denied | SQLSTATE `42501` on `public.institutions` | P13-P2 |
| Runtime direct function execute | Denied | SQLSTATE `42501` on `app_security` schema | P13-P3 |
| Runtime direct DDL | Denied | SQLSTATE `42501` on `public` schema | P13-P4 |
| Runtime SET ROLE owner/migrator | Denied | SQLSTATE `42501` | P13-P5/P13-P6 |
| Runtime SET ROLE restricted | Allowed | `current_user=education_platform_restricted` | P13-P7 |
| Restricted table read under RLS | Allowed | `visible_academic_years=0` (synthetic empty fixture) | P13-P8 |
| Restricted ledger read | Denied | SQLSTATE `42501` on `drizzle` schema | P13-P9 |
| Restricted DDL | Denied | SQLSTATE `42501` on `public` schema | P13-P10 |
| Restricted worker guard | Allowed | `worker_guard_ok` | P13-P11 |
| Restricted helper execution | Allowed | `app_user_id` returned | P13-P12 |
| Non-runtime worker guard | Denied | SQLSTATE `42501`, `restricted worker role required` | P13-P14 |

## 4. Function-level evidence

| Metric | Final value |
|---|---:|
| `app_security` functions | 68 |
| `public` functions | 1 |
| SECURITY DEFINER | 57 |
| SECURITY INVOKER | 12 total (11 `app_security` + 1 `public`) |
| PUBLIC EXECUTE | 0 |
| Restricted EXECUTE | 68/68 |
| Anonymous EXECUTE | 68/68 |
| Authenticated EXECUTE | 68/68 |
| Runtime direct EXECUTE | 0/68 |
| Wrong owner | 0 |
| Unpinned `search_path` | 0 |

## 5. Justifications and limitations

- Request roles intentionally receive EXECUTE on all 68 helpers because RLS policies call a mix of claim/context helpers; 54 of these grants are retained as an overbroad residual pending a separate authorized narrowing change.
- Owner database CREATE and owner schema CREATE are ownership-derived and are not available to runtime, migrator login directly, request roles, or PUBLIC.
- Local `auth.users` is synthetic and is not evidence of hosted provider behavior.
- Column-level privilege exceptions, sequence-specific grants, and provider defaults were inspected through the same catalogs; no additional application-owned exception was found.
- Hosted/production effective privileges remain `NOT VERIFIED` and are owner-action dependencies.
