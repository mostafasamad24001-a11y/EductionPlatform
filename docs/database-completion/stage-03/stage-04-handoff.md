# Stage 04 Handoff — Row-Level Security & API Integration

**Handoff status:** `COMPLETE` from Stage 03 with all mandatory local Stage 03 controls passing.
**Authorization boundary:** this document is an evidence-based handoff only. It does not implement Prompt 14, add RLS policies, redesign API authorization, or authorize Stage 04 work to begin.

## A. Verified database foundation

- Role architecture: owner (NOLOGIN), migrator (LOGIN), runtime (LOGIN), restricted (NOLOGIN), request simulation roles; exactly two SET-only memberships.
- Runtime identity: `education_platform_runtime`; restricted context via SET-only membership; health/readiness `200`; graceful shutdown 0 sessions.
- Migration identity: `education_platform_migrator` with explicit `DATABASE_MIGRATION_OBJECT_ROLE=education_platform_owner`; 55 migrations applied and repeat-verified.
- Worker identity: runtime login in restricted context; seven 0055 initial-delivery functions restricted-only and worker-guard protected.
- Object ownership: 62 tables, 69 functions, and ledger owned by `education_platform_owner`.
- Effective privileges: runtime 0 direct table/function privileges; restricted/authenticated 57 SELECT + 56 DML; anon 4 SELECT; 0 PUBLIC EXECUTE.
- PUBLIC policy: 0 application-owned PUBLIC data/function privileges; retained infrastructure privileges documented.
- Default policy: 4 default ACL rows, 0 PUBLIC entries; 0055 replay demonstrated future-object hardening.
- Privileged functions: 57 justified owner-owned SECURITY DEFINER functions, all pinned.
- Prompt 13 Category B correction: 0055 grants now conditional on restricted-role existence; all gates rerun and passed.

## B. Existing RLS inventory

| Item | Verified local state |
|---|---|
| RLS-enabled application tables | 59 of 62 |
| Tables without RLS | 3 (catalog count only; policy assessment deferred) |
| FORCE ROW LEVEL SECURITY | 0 |
| Policies | `r=57`, `a=56`, `w=56`, `d=56` |
| Owner-related RLS behavior | Owner owns all tables/functions; roles have no BYPASSRLS; owner NOLOGIN |
| BYPASSRLS dependencies | None among application roles |
| Privileged-function interaction | 57 definer functions with pinned `search_path`; RLS interaction preserved, not redesigned |
| View-related RLS behavior | 0 views/materialized views |
| Triggers | 2 enabled: audit append-only (`O`, invoker) and default-year (`O`, definer) |

This is an inventory, not authorization to implement new policies.

## C. Existing API authorization context

- Authentication mode in verified local runs: `AUTH_MODE=supabase` with placeholder `https://supabase.example.invalid`; no real provider was contacted.
- Application user identity flows through claim helpers (`application_user_id`, `auth_subject`, `institution_id`, `membership_id`, `request_role`, `session_request_role`, `jwt_claims`).
- Application roles/permissions: seeded locally as 3 roles, 31 permissions, 58 role-permission mappings.
- Permission middleware, tenant context, platform-admin authorization, and live-DB integration suites passed within the full API suite (3497/3497).
- Database authorization context uses request-local settings and the restricted SET role; no automatic privileged fallback.
- Transaction/connection boundaries: application uses direct session-mode PostgreSQL URL; migration tooling requires direct session-mode and a separate migration URL.
- Connection pooling implications: transaction-mode poolers are unsupported by the hash-validated migration runner and must be assessed for hosted runtime behavior.
- Existing API authorization tests: full API suite, OpenAPI 16/16, readiness 9/9, DB integration 515/515.

## D. Stage 04 dependencies and concerns

| Area | Dependency / concern | Classification |
|---|---|---|
| 3 tables without RLS | Policy-coverage assessment required | `DEFERRED` — inventory only |
| 57 definer functions | Confirm RLS interaction under real hosted roles and claim settings | `NEEDS VERIFICATION` |
| `due_work_materialize_reminder` | Tenant-tie verification | `NEEDS VERIFICATION` |
| `due_work_retry_snapshot` | Claim-token placement in `LEFT JOIN` | `NEEDS VERIFICATION` |
| `self_application_user_id()` | Bare GUC branch verification | `NEEDS VERIFICATION` |
| 54 overbroad request-role EXECUTE grants | Decide forward-only narrowing separately | `DOCUMENTED` residual |
| Provider roles/defaults/RLS | Hosted verification required | `NOT VERIFIED` |
| Cross-user/cross-tenant isolation | Required integration and negative tests in Stage 04 | `DEFERRED` |
| Connection pooling | Confirm direct/session-mode requirements in hosted runtime | `NOT VERIFIED` |

Confirmed findings from Stage 03: role/membership/ownership/privilege boundaries pass locally; no confirmed unauthorized indirect privilege escalation path remains. Items above are investigation dependencies, not confirmed Stage 04 defects.

## E. Explicit non-actions

- No Prompt 14 execution.
- No new or modified RLS policy.
- No API authorization architecture change.
- No hosted configuration change.
- No production or protected database access.
- No modification of historical migrations, fingerprints, ledger rows, snapshots, prior reports, or preserved Prompt 08 fixtures.
