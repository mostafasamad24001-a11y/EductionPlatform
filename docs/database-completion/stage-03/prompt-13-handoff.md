# Prompt 13 Handoff — Database Privilege Verification

**Target prompt:** `PROMPT 13/40 — DATABASE PRIVILEGE VERIFICATION`.
**Handoff status:** prepared and accepted from a completed Prompt 12.
**Prompt 13 readiness:** `YES` — Prompt 12 is `COMPLETE WITHIN VERIFIED LOCAL SCOPE`. Prompt 13 has not been executed and Stage 03 is not declared complete by this handoff.

This document separates `LOCALLY VERIFIED` facts from `DOCUMENTED` residuals, `DEFERRED` Stage 04 work, and `NOT VERIFIED` provider/production dependencies. It is based on the final Prompt 12 evidence on the marked disposable PostgreSQL 18.4 cluster.

## 1. Final database role architecture (`LOCALLY VERIFIED`)

| Role | Attributes | Purpose | Membership |
|---|---|---|---|
| `education_platform_owner` | NOLOGIN, non-superuser, no BYPASSRLS | Application object owner; definer owner | Granted to migrator with SET only, `INHERIT=false`, no ADMIN OPTION |
| `education_platform_migrator` | LOGIN, NOINHERIT, non-superuser | Migration executor and actual object-creation login | Member of owner with SET only |
| `education_platform_runtime` | LOGIN, NOINHERIT, non-superuser | Application API and worker connection | Member of restricted with SET only |
| `education_platform_restricted` | NOLOGIN, NOINHERIT, non-superuser | Request-scoped application role | Granted to runtime with SET only |
| `education_platform_authenticated` / `education_platform_anon` | NOLOGIN, non-superuser | PostgREST/claim compatibility roles where provisioned | No new Prompt 12 membership |
| `p10_cluster_admin` | Disposable cluster administrator, superuser | Provisioning/verification only | Not an application role |

Role architecture suite: **10/10 passed**. Memberships remained exactly two SET-only edges. Provisioning repeat reported `already present education_platform_restricted (56 tenant tables + 1 read-only, 68 functions granted)`.

## 2. Final ownership architecture (`LOCALLY VERIFIED`)

- 62 base tables, 68 `app_security` functions, and the one `public` trigger function are owned by `education_platform_owner`.
- 69/69 inspected functions are owner-owned.
- No application object was found owned by the runtime, restricted role, migrator login as a persistent owner, provider role, or extension role.
- No owner has BYPASSRLS. No RLS policy was changed by Prompt 12.
- `0054` contains ownership guards; `0055` functions were created under the same forward-only migration identity.
- Hosted ownership is `NOT VERIFIED`.

## 3. Runtime and migration connection identity (`LOCALLY VERIFIED`)

- Runtime gate used `DATABASE_URL=postgresql://education_platform_runtime@127.0.0.1:64642/education_platform_dev`.
- Migration repeat used `DATABASE_MIGRATION_URL` with `DATABASE_MIGRATION_OBJECT_ROLE=education_platform_owner`; result `0 applied, 55 skipped (already applied)`.
- Health and readiness returned `200`; session identity before shutdown was `education_platform_runtime|postgres.js`; graceful shutdown logged draining, exit code `0`; runtime sessions after exit `0`.
- No automatic privileged fallback exists. The runtime cannot inherit owner or migrator authority.
- Production connection identities remain `NOT VERIFIED` and are not approved.

## 4. Worker identities (`LOCALLY VERIFIED` / `DEFERRED`)

- Worker operations share the API runtime login but execute through the restricted SET context and fixed-argument definer functions.
- `0053` and `0055` worker functions require `session_user=education_platform_runtime` and `current_setting('role')=education_platform_restricted`.
- Seven `0055` initial-delivery functions are granted only to `education_platform_restricted`.
- Reviewer notes require follow-up verification for `due_work_retry_snapshot` claim-token placement, `due_work_materialize_reminder` institution-tie, and `self_application_user_id()` GUC branch.
- Provider retry/reconciliation in hosted environments is `NOT VERIFIED`.

## 5. Direct and effective runtime privileges (`LOCALLY VERIFIED`)

- Runtime direct EXECUTE on all 69 application functions: **0**.
- After `SET LOCAL ROLE education_platform_restricted`: 68 `app_security` EXECUTEs available.
- Restricted role has no migrator membership, no `drizzle` USAGE, and no migration-ledger SELECT.
- Low-privilege probe connections can connect but cannot read, write, execute, or create application objects.

## 6. Final application object privilege matrix

Authoritative matrix documents:

- `runtime-object-privilege-matrix.md` — operation-level runtime access.
- `runtime-privilege-verification.md` — positive/negative runtime evidence.
- `public-privilege-audit.md` — final PUBLIC catalog inventory.
- `privileged-function-inventory.md` — exact signatures and classifications.

Final Prompt 12 additions:

| Object class | Final state |
|---|---|
| 64 relations | 0 PUBLIC-reachable |
| 1 sequence | 0 PUBLIC privileges |
| 69 functions | 0 PUBLIC EXECUTE, 0 unpinned, 0 wrong-owner |
| `app_security` schema | PUBLIC USAGE false; approved roles conditional USAGE restored |
| Default ACLs | 4 rows, all creator self-grants; 0 PUBLIC entries |
| Audit trigger | enabled (`O`); append-only behavior preserved |
| Migration ledger | no PUBLIC/restricted/runtime access; 55 rows; migration identity only |

## 7. Remaining PUBLIC privileges and justifications (`DOCUMENTED`)

| Privilege | Boundary | Classification |
|---|---|---|
| Database CONNECT | Login only; object authorization remains enforced | Required infrastructure, locally verified |
| Database TEMPORARY | Session/workfile behavior; no application table access | Required infrastructure, locally verified |
| `public` schema USAGE | Schema visibility in supported PG18; CREATE is not granted | Required infrastructure, locally verified |
| `public.academic_year_lifecycle_status` USAGE | Implicit enum default for legitimate domain columns | Retained domain type; hosted behavior `NOT VERIFIED` |

No PUBLIC privilege on application tables, sequences, functions, restricted schemas, or the ledger is justified or retained.

## 8. Final default privilege configuration (`LOCALLY VERIFIED`)

- `ALTER DEFAULT PRIVILEGES ... REVOKE ALL ... FROM PUBLIC` for tables, sequences, functions, and types for the active identity and for both named creation roles.
- Final `pg_default_acl`: 4 rows, all creator self-grants; 0 PUBLIC entries.
- Future table, sequence, view, function, and enum objects denied PUBLIC and probe access until explicit minimal grants are applied.
- `0055` created seven functions after `0054` with 0 PUBLIC EXECUTE; this is replay evidence that the default policy works for later migrations.

## 9. Complete privileged function inventory (`LOCALLY VERIFIED`)

| Schema | Total | Definer | Invoker | PUBLIC EXECUTE | Restricted EXECUTE | Runtime direct | Pinned path |
|---|---:|---:|---:|---:|---:|---:|---:|
| `app_security` | 68 | 57 | 11 | 0 | 68 | 0 | 68/68 |
| `public` | 1 | 0 | 1 | 0 | 0 | 0 | 1/1 |
| `drizzle` / `auth` fixture | 0 | 0 | 0 | 0 | 0 | 0 | n/a |

Definer classification: 52 `required`, 3 `required / needs verification`, 2 `invoker sufficient`, 0 `unused`, 0 `maintenance`; `ensure_default_year_is_current()` is a `trigger` subclass of required. Dynamic SQL candidates in stored bodies: 0. Views/materialized views: 0. Two triggers, both pinned.

## 10. Request-role grant classification (`DOCUMENTED`)

Request roles have EXECUTE on 68/68 `app_security` functions.

- **Required (14):** claim and RLS policy helpers — `application_user_id()`, `auth_subject()`, `institution_id()`, `is_platform_admin()`, `jwt_claims()`, `jwt_source()`, `membership_id()`, `parse_claims(text)`, `request_role()`, `safe_uuid(text)`, `session_request_role()`, `validated_membership_institution()`, `owns_membership(uuid)`, `self_application_user_id()`.
- **Overbroad residual (54):** worker, platform-admin, request, and guard functions not referenced by RLS policies. Fail-closed guards reduce but do not eliminate direct-RPC exposure. Forward-only narrowing is recommended as a separately authorized change; no broadening was introduced by Prompt 12.

## 11. Positive verification evidence (`LOCALLY VERIFIED`)

- New Prompt 12 suites: 14/14.
- Database integration: 515/515.
- Database unit: 113/113.
- Full API: 3497/3497.
- Web: 2085/2085.
- Role architecture: 10/10.
- Migration runner/upgrade: 10/10.
- Migration validation: 8/8.
- OpenAPI: 16/16.
- Readiness manifest: 9/9.
- Typecheck, lint, build: passed.
- Runtime health, readiness, identity, graceful shutdown: passed.

## 12. Negative verification evidence (`LOCALLY VERIFIED`)

- Public probe denials with SQLSTATE `42501`: read, write, invoker execution, definer execution, object creation in two schemas.
- Function probe denials: direct/indirect execution, overload, ledger read/write, function creation, trigger creation.
- No unauthorized persistent change after negative attempts; ledger remained 55.
- Temp sentinel and hostile `search_path` did not alter resolution or identity.
- Restricted path cannot escalate to migrator, `drizzle`, or ledger access.

## 13. Migration compatibility evidence (`LOCALLY VERIFIED`)

- Repeat: `0 applied, 55 skipped (already applied)`; ledger 55.
- Role provisioning repeat: idempotent, 68 functions granted.
- `db:check` passed with three pre-existing timestamp-order warnings.
- Migration safety protections and ledger fingerprint rejection remain active.
- Historical fingerprint exception preserved; affected historical database upgrade remains unapproved.

## 14. Provider, extension, and manifest boundaries

- Hosted Supabase roles, policies, defaults, extension privileges, and configuration: `NOT VERIFIED`, untouched.
- Local `auth.users` fixture was synthetic; it is not evidence of hosted behavior.
- `infra/supabase/readiness-manifest.json` contains stale wording (“schema USAGE only, never table-level grants”) and a local-only `pnpm local:db:prepare-rls-role` production step. These were documented as limitations and not used as a production runbook.

## 15. Required final Stage 03 verification scenarios for Prompt 13

Prompt 13 must independently verify, without assuming this handoff is sufficient:

1. Prerequisite Prompt 12 local completion and a passing full API regression.
2. Fresh role provisioning on a new marked disposable cluster.
3. Fresh full 55-migration replay and clean repeat.
4. Final role/membership/ownership matrix against catalogs.
5. Complete PUBLIC privilege inventory, including implicit defaults.
6. Complete default-ACL inventory for every actual creation identity.
7. Complete 69-function inventory with exact signatures, grants, modes, owners, and `search_path`.
8. Positive restricted-runtime, health, readiness, and shutdown checks on a fresh database.
9. Negative PUBLIC and privileged-function paths with SQLSTATE and state assertions.
10. Worker/retry/reconciliation least-privilege verification, including the three retained `NEEDS VERIFICATION` nuances.
11. Migration-ledger and migration-safety negative controls.
12. Provider/extension boundary evidence; do not infer hosted guarantees from local evidence.
13. Historical fingerprint exception preservation.
14. Documented request-role narrow/retain decision for the 54-function residual.
15. Production verification remains unapproved until explicitly authorized.

## 16. Unresolved issues and limitations

- `DEFERRED`: comprehensive Stage 04 RLS/API integration security.
- `DOCUMENTED`: 54 overbroad request-role EXECUTE grants; forward narrowing recommended.
- `NEEDS VERIFICATION`: claim-token placement, institution-tie, GUC identity branch in three definer functions.
- `NOT VERIFIED`: hosted provider/extension behavior.
- Historical migration fingerprint: provenance unresolved.
- Production verification: `0/19 NOT APPROVED`.

## 17. Production-specific verification dependencies

- No production URL, credentials, hosted configuration, or provider role was requested or used.
- Production role ownership, provider defaults, extension privileges, RLS policies, and connection identities must be verified in a separately authorized production-readiness process.
- Do not reuse local placeholder credentials or local cluster roles as production evidence.

## 18. Work deferred to Stage 04

- Comprehensive Row-Level Security and API integration verification.
- Full cross-tenant authorization closure.
- Any RLS policy redesign or broad API authorization changes.
- Production rollout planning and hosted provider integration.

## 19. Prompt 13 readiness decision

`READY`. Prompt 12 is complete within the verified local scope and this handoff is precise. Start Prompt 13 only as a separate authorization; do not declare Stage 03 complete and do not begin Stage 04 from this handoff alone.
