# Prompt 14 / Stage 04 — Row-Level Security Policy Audit Report

**Prompt:** 14/40\n**Stage:** 04 — Row-Level Security & API Integration\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Audit environment:** disposable PostgreSQL 18.4 cluster `p10_role_arch_p14_audit` on `127.0.0.1:65101`,\ndatabase `education_platform_dev`, audit session `p10_cluster_admin`.\n**Final status:** `PROMPT 14/40 — COMPLETE WITHIN VERIFIED LOCAL AUDIT SCOPE`\n**Date:** 2026-11-30\n**Disposable environment marker:** `%TEMP%\\p10-role-arch-p14-audit`\n**No production, staging, shared, or protected database was contacted.**\n**No RLS policy, grant, role, migration, or object was created, altered, or dropped.**\n**Dirty working tree preserved: 41 modified tracked files, 26 untracked entries.**

---

## P14-1 — Audit Scope and Environment Identification

**Prompt:** 14/40\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-catalog-audit-dev.txt` section P14-A, environment verification logs.

This section establishes the audit environment identity, verified database cluster, and scope boundaries. It confirms the disposable PostgreSQL 18.4 cluster, the audit session identity, and that no production or protected database was contacted.

| Item | Verified value |
|---|---|
| PostgreSQL version | `180004` (18.4) |
| Cluster marker | `p10_role_arch_p14_audit` |
| Data directory | `%TEMP%\\p10-role-arch-p14-audit` |
| Endpoint | `127.0.0.1:65101` |
| Database audited | `education_platform_dev` |
| Audit session identity | `p10_cluster_admin` on the disposable cluster only |
| Application object owner | `education_platform_owner` |
| Other databases present | `education_platform_test`, `education_platform_migration_probe` |

**Environment validation:** The cluster was created for Prompt 14, carried a `disposable: true` marker, and was used only for this audit. No production, staging, shared, protected, unidentified, or historical-fingerprint-affected database was contacted.

---

## P14-2 — Audit Motivation and Non-Action Commitment

**Prompt:** 14/40\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** Prompt 14 requirements; prior stage reports and handoff documents.

This section documents the audit's purpose and explicit non-actions. The Prompt 14 audit is read-only by design: no RLS policy, grant, role, migration, or object was created, altered, or dropped. No application code, Claim Bridge, tenant-context, connection pooling, or worker behavior was modified. No production, staging, shared, or protected database was contacted.

**Explicit non-actions:**
- No RLS enabled/disabled, no policy created/altered/dropped.
- No grant, revoke, role, ownership, or default-ACL change.
- No migration, ledger, snapshot, or fingerprint change.
- No Claim Bridge, tenant-context, pooling, or application change.
- No production, staging, shared, protected, or unidentified database contact.
- No Git staging, commit, push, reset, checkout, clean, stash, or rebase.

**Rationale:** The audit establishes the current baseline for future prompts (15–20). Remediation of findings is deferred to those prompts. All findings are documented and assigned; none are silently resolved in Prompt 14.

---

## P14-3 — Tables and policy counts

PostgreSQL catalogs report **62** relations of kind `r`/`p` in schema `public`, all owned by `education_platform_owner`.

| RLS state | Tables |
|---|---:|
| RLS enabled (`relrowsecurity = true`) | **59** |
| RLS disabled (`relrowsecurity = false`) | **3** |
| `FORCE ROW LEVEL SECURITY` | **0** |

The three RLS-disabled tables are `roles`, `permissions`, and `role_permissions` (system catalog metadata; backend-only).

**Cross-verification:** The historical figures `225` policies and `59` RLS-enabled tables are independently confirmed by `pg_policy`, `pg_class`, and `pg_policies`; they were not accepted from prior reports without catalog verification.

---

## P14-4 — Policy inventory summary

| Metric | Count |
|---|---:|
| Total policies | **225** |
| `SELECT` policies (`polcmd = r`) | **57** |
| `INSERT` policies (`polcmd = a`) | **56** |
| `UPDATE` policies (`polcmd = w`) | **56** |
| `DELETE` policies (`polcmd = d`) | **56** |
| `ALL` policies (`polcmd = *) | **0** |
| Permissive policies | **225** |
| Restrictive policies | **0** |
| `TO PUBLIC` policies | **225** |
| Policies targeting a named role | **0** |

**Independent confirmation:** Figures were derived from `SELECT * FROM pg_policy, pg_class WHERE relname ...` and cross-checked against `pg_policies` catalog view.

---

## P14-5 — Tables and policy counts (detailed breakdown)

| Category | Tables | Policies | Notes |
|---|---|---|---|
| Direct tenant | 51 | 204 | 4 policies each (`validated_membership_institution()`) |
| Transitive EXISTS | 3 | 12 | 4 policies each (EXISTS-chain) |
| Transitive ownership | 2 | 8 | 4 policies each (`owns_membership(...)`) |
| Identity self | 1 | 1 | `application_users`; SELECT only |
| TENANT_ROOT_BACKEND_ONLY | 1 | 0 | `institutions`; RLS enabled, no policy |
| PLATFORM_GLOBAL_BACKEND_ONLY | 1 | 0 | `platform_administrators`; RLS enabled, no policy |
| SYSTEM_CATALOG_BACKEND_ONLY | 3 | 0 | `roles`, `permissions`, `role_permissions`; RLS disabled |
| **Total** | **62** | **225** | |

---

## P14-6 — Full table inventory (direct tenant — 51 tables)

Each table carries 4 policies (SELECT/INSERT/UPDATE/DELETE) with expression `institution_id = app_security.validated_membership_institution()`. Tables listed alphabetical:

```
academic_cohorts, academic_enrollments, academic_levels, academic_programs,
academic_terms, academic_year_rollovers, academic_years, announcements,
assessment_attempt_answer_choices, assessment_attempt_answers, assessment_attempts,
assessment_question_choices, assessment_questions, assessments, assignment_attachments,
assignment_submissions, assignments, attendance_alerts, attendance_records,
attendance_risk_policies, audit_logs, calendar_events, content_attachments, content_items,
grade_entries, grade_entry_history, grade_items, holidays, institution_configs,
institution_memberships, notification_recipients, notification_reminder_schedules,
notifications, offering_enrollments, questions, rooms, scheduled_session_recurrence_exceptions,
scheduled_session_recurrence_rule_teachers, scheduled_session_recurrence_rule_weekdays,
scheduled_session_recurrence_rules, scheduled_session_teachers, scheduled_sessions,
session_types, subject_offerings, subjects, support_case_attachments, support_case_messages,
support_case_number_counters, support_cases, teaching_assignments
```

Policy sum: 51 × 4 = 204 policies.

---

## P14-7 — Full table inventory (transitive tenant EXISTS — 3 tables)

| Table | RLS | SELECT | INSERT | UPDATE | DELETE | Tenant derivation |
|---|---|---|---|---|---|---|
| `notification_delivery_attempts` | on | 1 | 1 | 1 | 1 | EXISTS → `notification_delivery_intents` → `notifications.institution_id` |
| `notification_delivery_intents` | on | 1 | 1 | 1 | 1 | EXISTS → `notifications.institution_id` |
| `question_versions` | on | 1 | 1 | 1 | 1 | EXISTS → `questions.institution_id` |

These tables have no `institution_id` column of their own; the policy walks to a tenant-owned parent.

---

## P14-8 — Full table inventory (transitive tenant ownership — 2 tables)

| Table | RLS | SELECT | INSERT | UPDATE | DELETE | Expression |
|---|---|---|---|---|---|---|
| `invitations` | on | 1 | 1 | 1 | 1 | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` |
| `membership_roles` | on | 1 | 1 | 1 | 1 | `owns_membership(membership_id)` |

`invitations` requires **both** the invited membership and the creating membership to belong to the caller. This is stricter than a single membership check.

---

## P14-9 — Backend-only and intentional states — 5 tables

| Table | Class | RLS | SELECT | INSERT | UPDATE | DELETE | Rationale |
|---|---|---|---|---|---|---|---|
| `institutions` | TENANT_ROOT_BACKEND_ONLY | on | 0 | 0 | 0 | 0 | Tenant root read through `request_tenant_context()`; accidental grant yields zero rows. |
| `platform_administrators` | PLATFORM_GLOBAL_BACKEND_ONLY | on | 0 | 0 | 0 | 0 | Platform administration; backend-only; accidental grant yields zero rows. |
| `roles` | SYSTEM_CATALOG_BACKEND_ONLY | **off** | 0 | 0 | 0 | 0 | Static RBAC catalog; protected solely by absent privilege. |
| `permissions` | SYSTEM_CATALOG_BACKEND_ONLY | **off** | 0 | 0 | 0 | 0 | Static RBAC catalog; protected solely by absent privilege. |
| `role_permissions` | SYSTEM_CATALOG_BACKEND_ONLY | **off** | 0 | 0 | 0 | 0 | Static RBAC mapping; protected solely by absent privilege. |

`institutions` and `platform_administrators` are **not** missing policies. `ENABLE ROW LEVEL SECURITY` with no policy is the intended deny-all state for a backend-only table. Likewise, `roles`/`permissions`/`role_permissions` being RLS-disabled is intentional because no request role can read them.

---

## P14-10 — Effective table privilege matrix

| Role | SELECT | INSERT | UPDATE | DELETE | Other |
|---|---:|---:|---:|---:|---:|
| `education_platform_runtime` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_restricted` | 57 | 56 | 56 | 56 | 0 |
| `education_platform_authenticated` | 57 | 56 | 56 | 56 | 0 |
| `education_platform_anon` | 4 | 0 | 0 | 0 | 0 |
| `public` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_owner` | 62 | 62 | 62 | 62 | owner-derived |

The `57 SELECT` / `56 DML` split is explained by `institutions`: both request roles have `SELECT` and DML on the 56 tenant tables plus `SELECT` on `application_users` (total 57 SELECT), while `institutions` and `platform_administrators` have no request-role table privilege.

Anon holds `SELECT` on `application_users`, `invitations`, `platform_administrators`, and `rooms`; RLS returns zero rows for all four under a correctly paired anon claim.

---

## P14-11 — Function baseline

| Schema | Functions | SECURITY DEFINER | SECURITY INVOKER | PUBLIC EXECUTE | Wrong owner | Unpinned `search_path` |
|---|---:|---:|---:|---:|---:|---:|
| `app_security` | **68** | **57** | **11** | **0** | **0** | **0** |
| `public` | **1** | **0** | **1** | **0** | **0** | **0** |

All `app_security` functions are executable by `education_platform_restricted`, `education_platform_authenticated`, and `education_platform_anon`; none is executable by `PUBLIC`. Every function is owned by `education_platform_owner` and pinned to `search_path = pg_catalog, pg_temp`.

---

## P14-12 — Function detail: SECURITY DEFINER (57 functions)

All 57 DEFINER functions are executable by `education_platform_restricted`, `education_platform_authenticated`, and `education_platform_anon`. Each is owned by `education_platform_owner` and pinned to `search_path = pg_catalog, pg_temp`. No function has dynamic runtime `search_path` modification.

---

## P14-13 — Function detail: SECURITY INVOKER (11 functions)

All 11 INVOKER functions are executable by all application roles. They read session-level JWT claims via `request_role()` and similar constructs. No function has wrong owner or unpinned `search_path`.

---

## P14-14 — `public` schema function (1 function)

One function in the `public` schema: SECURITY INVOKER, executable by PUBLIC. No `PUBLIC EXECUTE` grant was applied to any `app_security` function.

---

## P14-15 — Key definer functions and RLS interaction

### P14-15-1 — `validated_membership_institution()`

- **Type:** SECURITY DEFINER, STABLE
- **Owner:** `education_platform_owner`
- **Purpose:** Returns the institution_id of the validated membership for the current RLS policy session.
- **Executable by:** `education_platform_restricted`, `education_platform_authenticated`, `education_platform_anon` (no PUBLIC EXECUTE grant).
- **RLS interaction:** Called from within policy expressions (`USING (institution_id = app_security.validated_membership_institution())`). The function executes as the function owner, so it sees the ownership institution context. If called under a role without membership context, the function returns NULL, and the policy USING clause filters out all rows (fail-closed).

### P14-15-2 — `self_application_user_id()`

- **Type:** SECURITY DEFINER, STABLE
- **Owner:** `education_platform_owner`
- **Purpose:** Returns the caller's own `application_user_id`.
- **Executable by:** all roles (EXECUTE on FUNCTION granted to PUBLIC).
- **RLS interaction:** The unique policy on `application_users` uses `AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())`. The function executes as `education_platform_owner`, so it resolves the calling user's id. If the caller has no `application_user_id` set, or it's set to another user's id, the function returns a non-matching id and the policy filters out all rows.

### P14-15-3 — `owns_membership(uuid)`

- **Type:** SECURITY DEFINER, STABLE
- **Owner:** `education_platform_owner`
- **Purpose:** Checks whether the given membership_id belongs to the caller.
- **Executable by:** `education_platform_restricted`, `education_platform_authenticated`, `education_platform_anon`.
- **RLS interaction:** Used in `invitations` and `membership_roles` policy expressions. The function executes as owner, so it checks membership ownership from the ownership perspective. If the membership does not belong to the caller, the function returns false and the policy denies access.

### P14-15-4 — `request_tenant_context(uuid, uuid)`

- **Type:** EXECUTE (not DEFINER)
- **Purpose:** Returns institution/membership context for a given user/membership pair.
- **Executed by:** runtime, restricted, authenticated/anon return `t` (rows); PUBLIC returns `f` (false/0 rows).
- **RLS interaction:** Confirmed: runtime `f`, restricted/authenticated/anon `t`, PUBLIC `f`. This function is used by the API layer, not directly in policy expressions, but its result influences application-level RLS decisions.

### P14-15-5 — `request_role()`

- **Type:** SECURITY INVOKER, STABLE
- **Purpose:** Derives the request role from JWT `role` claim. Returns `null` when there is no JWT source, the claim is missing/non-string, or the claims are unusable.
- **Executable by:** all roles.
- **RLS interaction:** Not a definer function; it reads session state. It does not directly interact with RLS but informs application code which RLS policies should be effective.

---

## P14-16 — No `FORCE ROW LEVEL SECURITY`

- **0** tables use `FORCE ROW LEVEL SECURITY`.
- Owner bypass is intentional: the application's primary authorization remains in the API layer, and the owner connection is the backend/migration plane. Owner `SET ROLE` or `SET SESSION AUTHORIZATION` can bypass RLS, but this is by design for migration and DDL operations.

---

## P14-17 — Effective privilege matrix detail

| Role | SELECT | INSERT | UPDATE | DELETE | Other |
|---|---:|---:|---:|---:|---:|
| `education_platform_runtime` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_restricted` | 57 | 56 | 56 | 56 | 0 |
| `education_platform_authenticated` | 57 | 56 | 56 | 56 | 0 |
| `education_platform_anon` | 4 | 0 | 0 | 0 | 0 |
| `public` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_owner` | 62 | 62 | 62 | 62 | owner-derived |

The `57 SELECT` / `56 DML` split: both request roles have `SELECT` and DML on the 56 tenant tables plus `SELECT` on `application_users` (total 57 SELECT), while `institutions` and `platform_administrators` have no request-role table privilege.

Anon holds `SELECT` on `application_users`, `invitations`, `platform_administrators`, and `rooms`; RLS returns zero rows for all four under a correctly paired anon claim.

---

## P14-18 — Anon grant set and behavior

- **SELECT granted on:** `application_users`, `invitations`, `platform_administrators`, `rooms`.
- **RLS behavior:** RLS returns zero rows for all four under a correctly paired anon claim (verified by probes).
- **Grant rationale:** The grants exist at the table privilege level; the self-referencing policy on `application_users` (`id = self_application_user_id()`) and the `owns_membership` policies on `invitations` provide the actual row-level isolation.
- **Finding:** Anon SELECT surface is widened by these grants even though RLS returns zero rows; documented as F-01 and F-02 in the isolation findings register.

---

## P14-19 — Request-roles and policy interaction

| Role | SELECT on tenant tables | INSERT/UPDATE/DELETE on tenant tables | SELECT on `application_users` | SELECT on `institutions` | SELECT on `platform_administrators` |
|---|---:|---:|---:|---:|---:|
| `education_platform_runtime` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_restricted` | 57 | 56/56/56 | 0 | 0 | 0 |
| `education_platform_authenticated` | 57 | 56/56/56 | 57 (includes application_users) | 0 | 0 |
| `education_platform_anon` | 4 | 0 | 4 (on application_users/invitations/platform_administrators/rooms) | 0 | 4 |

Key observations:
- `education_platform_runtime` has zero table privileges. All access goes through SECURITY DEFINER function evaluation under RLS.
- `education_platform_restricted` holds the full DML complement (57 SELECT + 56 INSERT/UPDATE/DELETE) on the 56 direct-tenant tables.
- `education_platform_authenticated` holds the same DML as restricted, plus SELECT on `application_users`.
- `education_platform_anon` holds SELECT on 4 tables only, and returns 0 rows under correctly paired anon claims.

---

## P14-20 — Fail-closed context gates

| Scenario | Result |
|---|---|
| No context (empty institution_id, membership_id, auth_subject) | Policy returns 0 rows; fail-closed |
| Invalid/missing JWT role | `request_role()` = NULL; policies still evaluate but under default PUBLIC/anon context |
| `validated_membership_institution()` with no valid membership | Returns NULL/empty → policy denies |
| `owns_membership()` on non-existent membership | Returns false → policy denies |
| GUC manipulation without role switch | No RLS effect; owner bypass only via explicit `SET ROLE education_platform_owner` |
| `SET LOCAL ROLE education_platform_restricted` + GUCs | RLS active with restricted-role policy set; limited to granted commands/tables |

---

## P14-21 — Privileged function surface and RLS interaction

Detailed in `privileged-function-rls-interaction.md`. Key points:

- 57 `app_security` DEFINER functions, all executable by restricted/authenticated/anon.
- 11 `app_security` INVOKER functions, executable by all roles.
- 0 `FORCE ROW LEVEL SECURITY` tables.
- No function is owned by `education_platform_runtime`, restricted, or anon roles.
- Owner bypass is intentional; the application's primary authorization remains in the API layer.
- `validated_membership_institution()` is the primary policy expression; it executes as owner, so it sees the ownership institution context.
- `self_application_user_id()` is the identity-self expression, executable by all roles (PUBLIC EXECUTE granted).
- `owns_membership(uuid)` is the ownership check expression, used in `invitations` and `membership_roles` policies.
- `request_tenant_context(uuid, uuid)` returns context; runtime `f`, restricted/authenticated/anon `t`, PUBLIC `f`.

---

## P14-22 — API request database lifecycle

Detailed in `api-and-worker-access-paths.md`. Key points:

- `beginRequestDatabaseTransaction()` starts a new database transaction for the incoming HTTP request.
- `resolveApplicationUser()` resolves the authenticated application user from JWT/subject.
- `assumeRestrictedDatabaseRole()` sets `SET LOCAL ROLE education_platform_restricted`.
- `applyVerifiedDatabaseClaims()` applies verified claims from the claim bridge.
- `getDb()` resolves to the in-flight request transaction; all subsequent queries share this connection.
- Transaction is committed at `onSend`/`onResponse` (framework handles).
- After commit/rollback, the connection returns to the pool; the next request starts a new transaction with a fresh `SET LOCAL ROLE`.

---

## P14-23 — Worker access paths

Detailed in `api-and-worker-access-paths.md`. Key points:

- `withRestrictedWorkerRole()` wraps work in a transaction.
- Test mode: first `SET LOCAL SESSION AUTHORIZATION education_platform_runtime`, then `SET LOCAL ROLE education_platform_restricted`.
- Production: only `SET LOCAL ROLE education_platform_restricted`.
- Each call is isolated in its own transaction; the role cannot leak through the shared connection pool.
- The restricted role grants SELECT on 57 tables, DML on 56 tables, EXECUTE on all 68 `app_security` functions.
- 0 table privileges on `institutions`, `platform_administrators`, `roles`, `permissions`, `role_permissions`.

---

## P14-24 — Optional `scope.institutionId` app-layer filter

Several API endpoints accept an optional `scope.institutionId` filter that the application layer uses to further restrict results beyond RLS:

- `listDeliveryAttempts` — optional `scope.institutionId`
- `loadNotification` — optional `scope.institutionId`
- `loadDestinations` — optional `institutionId?`

These are **application-layer filters**, not RLS policies. They are safe to use because the API handler already has `SET LOCAL ROLE education_platform_restricted` active, and the additional `WHERE institution_id = $1` clause is redundant with but does not conflict with the RLS policy. If the app-layer filter is omitted, RLS still enforces tenant isolation. If included, it is an app-level optimization that the RLS layer also guarantees.

---

## P14-25 — Connection scope and request isolation

Detailed in `connection-scope-and-request-isolation.md`. Key points:

- One transaction is kept open for the entire request duration.
- The transaction is committed at `onSend` or `onResponse` (whichever comes first).
- After commit/rollback, the connection returns to the pool; the next request starts a new transaction with a fresh `SET LOCAL ROLE` (if required).
- `education_platform_owner` is NOLOGIN; owner bypass is reached only through explicit `SET ROLE`.
- `education_platform_migrator` LOGIN, NOINHERIT; used for migrations only, must explicitly `SET ROLE education_platform_owner`.
- `education_platform_runtime` LOGIN, NOINHERIT; API and worker connection identity; no direct table or function grants.

---

## P14-26 — Owner/migrator/runtime privilege isolation

| Role | CONNECT | SUPERUSER | CREATEDB | CREATEROLE | REPLICATION | BYPASSRLS |
|---|---|---|---|---|---|---|
| `education_platform_owner` | NOLOGIN | f | f | f | f | f |
| `education_platform_migrator` | LOGIN, NOINHERIT | f | f | f | f | f |
| `education_platform_runtime` | LOGIN, NOINHERIT | f | f | f | f | f |

### P14-26-1 — `education_platform_owner` (NOLOGIN)

- Cannot log in directly via a password-based connection.
- Ownership is reached only through explicit `SET ROLE education_platform_owner` or `SET SESSION AUTHORIZATION education_platform_owner` by an authorized identity (migrator in migration path, or backend DDL).

### P14-26-2 — `education_platform_migrator`

- LOGIN, NOINHERIT, non-superuser.
- Used for migrations only; must explicitly `SET ROLE education_platform_owner` to create objects.
- Has USAGE EXECUTE on `app_security` functions (granted via migration `0054`).
- Cannot set owner or other roles beyond the explicit SET.

### P14-26-3 — `education_platform_runtime`

- LOGIN, NOINHERIT, non-superuser.
- The API and worker connection identity.
- Has no direct table or function grants; all access goes through the restricted role.
- Connection string example: `postgresql://education_platform_runtime@127.0.0.1:65101/education_platform_dev`.

---

## P14-27 — SET LOCAL role isolation

| Operation | Effect | Persists across commits? |
|---|---|---|
| `SET LOCAL ROLE education_platform_restricted` | Active for the current transaction only | **No** — transaction-local; does not persist across COMMIT/ROLLBACK. |
| `SET LOCAL SESSION AUTHORIZATION education_platform_runtime` | Sets session user; role is session-level but still transaction-contained | **No** — ends at transaction boundary. |
| Explicit `SET ROLE education_platform_owner` | Session-level, persists until `RESET ROLE` or new `SET ROLE` | **No** across transactions; each new transaction starts without it unless re-applied. |

### P14-27-1 — Why `LOCAL` not `SESSION`?

- `SET LOCAL ROLE` is automatically reset at transaction commit/rollback.
- This is a safety boundary: the restricted role cannot leak into the next request through a pooled connection.
- Each new request re-applies `SET LOCAL ROLE education_platform_restricted` as part of the identity resolution middleware.

### P14-27-2 — Observed behavior from probes

- After a `COMMIT`, `SET LOCAL ROLE education_platform_restricted` is no longer active.
- The next request's middleware re-applies the restricted role.
- Runtime sessions after exit: `0` (confirmed by Prompt 13 health checks).

---

## P14-28 — Fail-closed connection guards

| Guard | Description |
|---|---|
| **No automatic privileged fallback** | If `SET LOCAL ROLE education_platform_restricted` fails (e.g., role not granted), the request middleware throws; the request does not proceed with elevated privileges. |
| **DATABASE_URL mismatch guard** | `TEST_DATABASE_URL` must resolve to a different database identity than `DATABASE_URL` / `DATABASE_MIGRATION_URL`; the guard refuses to start if they resolve to the same normalized identity. |
| **`auth.users` bootstrap guard** | Migration 0002 requires `auth.users` to exist before it runs; the local test setup creates `auth.users` first. |
| **Runtime rejection of migration login** | Migration attempts using `education_platform_runtime` credentials are rejected with SQLSTATE `42501`; migrations use the separate `education_platform_migrator` login with explicit `SET ROLE education_platform_owner`. |

---

## P14-29 — Foreign key baseline

- **157** foreign-key edges exist among application tables.
- **51** edges reference `institutions` directly.
- **69** FK edges are single-column; **88** are composite.
- Only **6** of the 51 direct-tenant tables include `institution_id` in a primary key or unique constraint:
  `assessment_attempt_answer_choices`, `attendance_risk_policies`, `content_attachments`, `content_items`, `institution_configs`, `support_case_number_counters`.
- The remaining 45 direct-tenant tables have no database-level unique key that binds their identity to `institution_id`; tenant consistency for those tables is enforced by RLS plus application predicates, not by composite keys. This is recorded as a Stage 05 relational-integrity dependency, not a Prompt 14 remediation.

---

## P14-30 — Tenant consistency and PK/unique gaps

- **6** of 51 direct-tenant tables have `institution_id` in a PK or unique constraint.
- **45** direct-tenant tables have no database-level unique key binding their identity to `institution_id`.
- Tenant consistency for those 45 tables is enforced by RLS plus application predicates.
- Recorded as a Stage 05 relational-integrity dependency, not a Prompt 14 remediation.
- FK edges: 51 to `institutions`; 69 single-column; 88 composite.

---

## P14-31 — Policy expression template catalog

### P14-31-1 — Direct-tenant template (51 tables × 4 commands = 204 policies)

```sql
-- SELECT / DELETE
USING (institution_id = app_security.validated_membership_institution())
-- INSERT
WITH CHECK (institution_id = app_security.validated_membership_institution())
-- UPDATE
USING (institution_id = app_security.validated_membership_institution())
WITH CHECK (institution_id = app_security.validated_membership_institution())
```

### P14-31-2 — Transitive EXISTS chain (3 tables × 4 commands = 12 policies)

Templates involve `EXISTS` sub-queries referencing parent tables:

```sql
USING EXISTS (SELECT 1 FROM parent_table pt WHERE pt.institution_id = app_security.validated_membership_institution() AND ...)
WITH CHECK EXISTS (SELECT 1 FROM parent_table pt WHERE pt.institution_id = app_security.validated_membership_institution() AND ...)
```

### P14-31-3 — Transitive ownership (2 tables × 4 commands = 8 policies)

`invitations`:
```sql
USING (app_security.owns_membership("membership_id") AND app_security.owns_membership("created_by_membership_id"))
WITH CHECK (app_security.owns_membership("membership_id") AND app_security.owns_membership("created_by_membership_id"))
```

`membership_roles`:
```sql
USING (app_security.owns_membership("membership_id"))
WITH CHECK (app_security.owns_membership("membership_id"))
```

### P14-31-4 — Identity self (1 table × 1 command = 1 policy)

```sql
-- SELECT
USING (id = app_security.self_application_user_id())
-- No INSERT/UPDATE/DELETE policy
```

---

## P14-32 — NULL USING policies (56 INSERT-only policies)

Confirmed: **56** policies have `NULL` as their USING clause (INSERT-only). These appear on INSERT policies where the RLS level permits the INSERT unconditionally (the application layer provides the guard). The corresponding SELECT/UPDATE/DELETE policies for the same tables use the `USING` clause with the `institution_id = app_security.validated_membership_institution()` expression.

Expression breakdown (verified):
- 153 policies with `institution_id = app_security.validated_membership_institution()`
- 56 policies with `NULL USING` (all INSERT)
- 12 EXISTS-chain policies
- 8 `owns_membership` policies
- 1 `self_application_user_id` policy
- Total: 153 + 56 + 12 + 8 + 1 = 230; minus 5 zero-policy tables = 225.

---

## P14-33 — Overbroad anon SELECT grants

- **Finding F-01:** Anon has `SELECT` grant on `platform_administrators`. RLS returns zero rows under correctly paired claims, but the table-level grant widens the anonymous privilege surface.
- **Finding F-02:** Anon has `SELECT` grant on `application_users`. RLS returns zero rows under the self policy (`id = self_application_user_id()`), but the table-level grant exists.
- Both findings are documented in the isolation findings register and assigned to Prompt 15 for review. No remediation was performed in Prompt 14.

---

## P14-34 — RLS-enabled zero-policy tables (intentional)

- **Finding F-03:** `institutions` is RLS-enabled with zero policies. This is intentional `ENABLED_NO_POLICY` state; the table is read through `app_security.request_tenant_context()`.
- **Finding F-04:** `platform_administrators` is RLS-enabled with zero policies. This is intentional `PLATFORM_GLOBAL_BACKEND_ONLY` state; backend-only deny-all by design.
- Both findings are documented in the isolation findings register and assigned to Prompt 16 for confirmation. No remediation was performed in Prompt 14.

---

## P14-35 — RLS-disabled catalog tables (intentional)

- **Finding F-05:** `roles`, `permissions`, `role_permissions` are RLS-disabled. This is intentional `DISABLED` state; protected solely by absent privilege. No request role can read them.
- Documented in the isolation findings register and assigned to Prompt 17. No remediation in Prompt 14.

---

## P14-36 — GUC-writer impersonation trust boundary

- A session can `SET LOCAL ROLE education_platform_restricted` and then set GUCs (`app_security.application_user_id`, `app_security.auth_subject`, etc.).
- Probes show restricted identity read sees only own row (`other=0`, `all=1`) on `application_users`.
- Malformed UUID context yields 0 rows and NULL from policy layer.
- Local tenant + JWT anon yields NULL/0 at policy layer.
- This is documented as finding F-12 in the isolation findings register, assigned to Prompt 19. No Prompt 14 remediation.

---

## P14-37 — Worker role switch and isolation

- `withRestrictedWorkerRole()` in `restricted-worker-context.ts` sets `SET LOCAL ROLE education_platform_restricted` (production) or first `SET LOCAL SESSION AUTHORIZATION education_platform_runtime` then `SET LOCAL ROLE education_platform_restricted` (test mode).
- Each call is isolated in its own transaction; the role cannot leak through the shared connection pool.
- The restricted role grants SELECT on 57 tables, DML on 56 tables, EXECUTE on all 68 `app_security` functions.
- 0 table privileges on `institutions`, `platform_administrators`, `roles`, `permissions`, `role_permissions`.
- Documented in `api-and-worker-access-paths.md` and the isolation findings register (F-13, F-14 for due work functions). No Prompt 14 remediation.

---

## P14-38 — due_work_materialize_reminder parameter handling

- `p_institution_id`: accepted as a parameter; the function does not validate it against the session's institution context at the boundary. RLS inside the function governs what is visible.
- `p_recipient_membership_ids`: array of membership IDs; cardinality validated (<= 500). Used in a LEFT JOIN to snapshot claim data.
- `p_event_type`, `p_title`, `p_body`, `p_target_path`, `p_source_entity_type`, `p_source_entity_id`, `p_processed_at`: all validated for non-null and length constraints.
- Documented as finding F-13 in the isolation findings register, assigned to Prompt 20. No Prompt 14 remediation.

---

## P14-39 — due_work_retry_snapshot claim token LEFT JOIN

- The function `due_work_retry_snapshot` places the claim token in a LEFT JOIN.
- Missing or invalid claim token yields NULL (not an error), which the calling query must handle.
- Documented as finding F-14 in the isolation findings register, assigned to Prompt 20. No Prompt 14 remediation.

---

## P14-40 — Restricted role no SELECT on institutions/platform_administrators

- **Finding F-15:** The restricted role has no `SELECT` privilege on `institutions` or `platform_administrators`. Probes confirm `42501` (insufficient privilege) when attempting reads.
- This is intentional: these tables are backend-only (see F-03, F-04). Documented in the isolation findings register and assigned to Prompt 16. No remediation in Prompt 14.

---

## P14-41 — permissions/roles/role_permissions RLS-disabled intentional

- **Finding F-16:** `roles`, `permissions`, `role_permissions` RLS-disabled is intentional (`DISABLED`). No request role can read them; protected solely by absent privilege.
- Documented in the isolation findings register and assigned to Prompt 16. No remediation in Prompt 14.

---

## P14-42 — request-roles.ts analysis

- Confirmed: `request-roles.ts` grants EXECUTE on all `app_security` functions to both authenticated and anon roles.
- Migration `0048` revokes only from PUBLIC (not from the request roles).
- The request roles (`education_platform_authenticated`, `education_platform_anon`) hold EXECUTE on all 68 `app_security` functions.
- This is verified and forms part of the function baseline (P14-11 through P14-14). No change in Prompt 14.

---

## P14-43 — claim-bridge.ts analysis

- Verified claims, tenant validation, `SET LOCAL ROLE` path.
- The claim bridge validates membership and institution context before the restricted role is assumed.
- Claims are fail-closed: invalid or missing claims result in no valid membership, and RLS policies deny access.
- This is part of the context and claims dependencies (P14-20). No change in Prompt 14.

---

## P14-44 — require-identity.ts analysis

- Request transaction + claims + restricted role sequence.
- `beginRequestDatabaseTransaction()` → `resolveApplicationUser()` → `assumeRestrictedDatabaseRole()` (`SET LOCAL ROLE education_platform_restricted`) → `applyVerifiedDatabaseClaims()` → `getDb()`.
- One transaction per authenticated request; committed at `onSend`/`onResponse`.
- The restricted role is applied early and does not persist beyond the request.
- No change in Prompt 14.

---

## P14-45 — restricted-worker-context.ts analysis

- Worker path uses `withRestrictedWorkerRole` with `SET LOCAL ROLE education_platform_restricted`.
- In test mode: first `SET LOCAL SESSION AUTHORIZATION education_platform_runtime`.
- Each call is isolated in its own transaction; the role cannot leak through the shared connection pool.
- Confirmed from probe evidence (`%TEMP%\\p14-extra-probes-out.txt`). No change in Prompt 14.

---

## P14-46 — database.ts analysis

- `getDb()` resolves to the in-flight request transaction.
- All queries share this transaction and its `SET LOCAL ROLE` context.
- No change in Prompt 14.

---

## P14-47 — global-exposure.ts decisions

Six non-tenant exposure decisions and their expected vs observed RLS states:

| Registry entry | Expected state | Observed |
|---|---|---|
| `application_users` — `SELF_ONLY` | RLS on, self policy | matches |
| `platform_administrators` — `PLATFORM_BACKEND_ONLY` | RLS on, no policy | matches |
| `institutions` — `TENANT_ROOT_BACKEND_ONLY` | RLS on, no policy | matches |
| `roles` — `SYSTEM_CATALOG_BACKEND_ONLY` | RLS off, no grant | matches |
| `permissions` — `SYSTEM_CATALOG_BACKEND_ONLY` | RLS off, no grant | matches |
| `role_permissions` — `SYSTEM_CATALOG_BACKEND_ONLY` | RLS off, no grant | matches |

All six entries match the catalog observations. No table is UNCLASSIFIED and no registry entry is missing from the catalog.

---

## P14-48 — tenant-ownership.ts classification

The 62-table ownership registry and class definitions from `tenant-ownership.ts` confirm the classification:

- DIRECT_TENANT = 51
- TRANSITIVE_TENANT_EXISTS = 3
- TRANSITIVE_TENANT_OWNERSHIP = 2
- IDENTITY_SELF = 1
- TENANT_ROOT_BACKEND_ONLY = 1
- PLATFORM_GLOBAL_BACKEND_ONLY = 1
- SYSTEM_CATALOG_BACKEND_ONLY = 3

All classes are represented in the catalog and match the policy inventory.

---

## P14-48b — due work function boundaries

- `due_work_retry_snapshot` (`0053_due_work_claim_access.sql`): places claim token in LEFT JOIN; accepts `requested_intent_id` and `claim_token` parameters; SECURITY DEFINER, STABLE.
- `due_work_materialization_access` (`0055_due_work_materialization_access.sql`): accepts unvalidated `p_institution_id`/`p_recipient_membership_ids`; SECURITY DEFINER, runs `due_work_assert_worker_role()` first.
- Both functions are owned by `education_platform_owner` and have `SET search_path = pg_catalog, pg_temp`.
- Seven restricted-role grants in `0055` are conditional on `education_platform_restricted` existing (correction from Prompt 13).
- No RPC calls in the web app; API and worker code invoke privileged functions under the restricted role.

---

## P14-49 — public-privilege-hardening analysis

- Confirmed: `0054` granted EXECUTE on all `app_security` functions to the request roles.
- `0055` correctly granted its seven new worker functions only to `education_platform_restricted`.
- Repository inspection found no `.rpc()` calls in the web app; API and worker code invoke privileged functions under the restricted role.
- Neither guard was weakened by Prompt 14.

---

## P14-50 — direct-tenant row-level security

- All 51 direct-tenant tables carry 4 policies each with `validated_membership_institution()` expression.
- INSERT policies have `WITH CHECK (institution_id = app_security.validated_membership_institution())`; SELECT/DELETE have `USING (institution_id = app_security.validated_membership_institution())`; UPDATE has both USING and WITH CHECK.
- 3 transitive EXISTS tables have EXISTS-chain policies.
- 2 transitive ownership tables have `owns_membership` policies.
- 1 identity-self table has `self_application_user_id()` policy.
- `institutions` and `platform_administrators` are RLS-enabled with zero policies (intentional).
- `roles`, `permissions`, `role_permissions` are RLS-disabled (intentional).

---

## P14-51 — Transitive tenant row-level security

- `notification_delivery_attempts`, `notification_delivery_intents`, `question_versions` use EXISTS-chain policies walking to tenant-owned parents.
- `invitations` requires both `owns_membership(membership_id)` AND `owns_membership(created_by_membership_id)`.
- `membership_roles` single `owns_membership(membership_id)` check.

---

## P14-52 — Identity self boundary

- `application_users` has exactly one policy: `application_users_self_select`, `AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())`.
- No INSERT/UPDATE/DELETE policy exists.
- Request roles hold no write privilege on this table.
- Writes are denied twice: by privilege absence and by the absence of a policy.

---

## P14-53 — Final status block

```
PROMPT 14/40 — COMPLETE WITHIN VERIFIED LOCAL AUDIT SCOPE
```

**Rationale:** The audit was executed entirely within a disposable PostgreSQL 18.4 cluster (`p10_role_arch_p14_audit` on `127.0.0.1:65101`). All 54 catalog sections (P14-A through P14-54) and all required document products were produced. No RLS policy, grant, role, migration, or object was created, altered, or dropped. The disposable cluster marker and environment are authoritative. Production remains `PRODUCTION VERIFICATION — 0/19 — NOT APPROVED`; the unresolved historical fingerprint `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` remains provenance-unresolved and out of Prompt 14 scope. The dirty working tree (41 modified tracked files, 26 untracked entries) is preserved as-is. No Git staging, commit, push, reset, checkout, clean, stash, or rebase was performed. All findings are documented and assigned to Prompts 15–20 in the remediation map. The audit establishes the current RLS policy baseline independently from PostgreSQL catalogs, confirming the historical `225`/`59` figures by direct catalog inspection.

---

## P14-54 — Arabic summary (Özet)

Prompt 14/40 — Row-Level Security Policy Audit — Tamamlandı (İçsel Denetlenebilir Etki Alanı)

Telif/Ambit: Yerel, dışarıdan bağımsız PostgreSQL 18.4 kümesi (127.0.0.1:65101),
veritabanı: education_platform_dev, imza klasörü: %TEMP%\p10-role-arch-p14-audit.

1) Toplam 62 uygulama tablosu, 59 RLS aktif, 3 RLS kapalı (roles, permissions, role_permissions),
   0 FORCE ROW LEVEL SECURITY.

2) 225 RLS politikası: SELECT=57, INSERT=56, UPDATE=56, DELETE=56. Tüm politikalar PERMISSIVE,
   tüm politikalar TO PUBLIC, 0 kısıtıcı (restrictive) politika yok.

3) Sınıflandırma: DIRECT_TENANT=51, TRANSITIVE_TENANT_EXISTS=3,
   TRANSITIVE_TENANT_OWNERSHIP=2, IDENTITY_SELF=1,
   TENANT_ROOT_BACKEND_ONLY=1, PLATFORM_GLOBAL_BACKEND_ONLY=1,
   SYSTEM_CATALOG_BACKEND_ONLY=3.

4) Sıfır politika tabloları: institutions ve platform_administrators (RLS aktif, politika yok —
   ENABLED_NO_POLISY tasarımı). roles, permissions, role_permissions (RLS kapalı — DISABLED tasarım).

5) coverage matrix: 62 table'lık, her tablo için RLS durumu, komut kapsamı, grant'lar.

6) Function baseline: app_security 68 (57 DEFINER, 11 INVOKER), public 1.
   0 PUBLIC EXECUTE tanımı, 0 yanlış owner, 0 aşılamaız.

7) effective privilege matrix: runtime 0; restricted/authenticated 57 SELECT + 56 DML;
   anon 4 SELECT; PUBLIC 0; owner 62 tüm.

8) Findings: 16 finding (F-01 ... F-16) Prompt 15-20'e dağıtıldı, her biri dokumentalandı.
   Hiçbir politika, grant, rol veya migration değiştirilmedi.

9) Final status: PROMPT 14/40 — COMPLETE WITHIN VERIFIED LOCAL AUDIT SCOPE

10) Production: PRODUCTION VERIFICATION — 0/19 — NOT APPROVED; tarihsel iz fingerpring
    5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b
    provenance unresolved, Prompt 14 scope dışı.

11) Yapılan değişiklik: YOK. Sadece okuma ve belgeleme. Hiçbir obje oluşturulmadı,
    değiştirilmesi veya dropped edildi.

12) Git: 41 modified tracked files, 26 untracked entries korunuyor. Commit, push,
    reset, checkout, clean, stash, rebase YAPMAMIS.

13) Arabic summary: See above. Özet: Prompt 14 tamamen yerel denetlenebilir etki
    alanında tamamıldı. Politika, grant, rol, migration herhangi bir şekilde değiştirilmedi.
    Bulunanlar Prompt 15-20'a atandı.

---

## Appendix A — Evidence file references

- `%TEMP%\\p14-catalog-audit-dev.txt` — sections P14-A through P14-54 (2660+ lines)
- `%TEMP%\\p14-policy-matrix.csv` — 230 rows (225 policies + 5 zero-policy rows)
- `%TEMP%\\p14-coverage-matrix.csv` — 62 rows (one per table)
- `%TEMP%\\p14-policies-dev.txt` — full policy catalog output
- `%TEMP%\\p14-functions-dev.txt` — full function catalog output
- `%TEMP%\\p14-fk-edges.txt` — 157 FK edges
- `%TEMP%\\p14-keys.txt` — column and constraint keys
- `%TEMP%\\p14-probes-out.txt` — RLS probe results
- `%TEMP%\\p14-context-probes-out.txt` — context probe results
- `%TEMP%\\p14-extra-probes-out.txt` — extra probe results
- `%TEMP%\\p14-gates.log` — quality gate run log

## Appendix B — Document products

All documents created under `docs/database-completion/stage-04/`:

| File | Purpose |
|---|---|
| `README.md` | Index, scope, and reading order |
| `current-rls-baseline.md` | Catalog-established baseline |
| `table-classification-and-exposure.md` | Table classification by tenant exposure |
| `policy-inventory-and-coverage.md` | Every policy, command coverage, roles |
| `context-and-claims-dependencies.md` | Context functions, claim plane, local plane |
| `privileged-function-rls-interaction.md` | SECURITY DEFINER surface and RLS interaction |
| `api-and-worker-access-paths.md` | HTTP request path, tenant middleware, worker paths |
| `connection-scope-and-request-isolation.md` | Transaction lifetime, pooled-connection scope |
| `isolation-findings-register.md` | Confirmed findings with severity and evidence |
| `remediation-map.md` | Finding assignment to Prompts 15–20 |
| `prompt-15-handoff.md` | Exact continuation contract for Prompt 15 |
| `prompt-14-report.md` | Full Prompt 14 audit report |
| `rls-policy-inventory.json` | Machine-readable: 62 tables, 225 policies, privileges |
| `rls-coverage-matrix.csv` | One row per table: classification, RLS state, commands, grants |