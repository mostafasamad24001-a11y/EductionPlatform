# Current RLS Baseline

**Prompt:** 14/40
**Stage:** 04 — Row-Level Security & API Integration
**Evidence class:** `LOCAL RUNTIME VERIFIED` against a disposable PostgreSQL 18.4 cluster
**Audit status:** read-only catalog inspection; no object was created, altered, or dropped

## 1. Environment identity

| Item | Verified value |
|---|---|
| PostgreSQL version | `180004` (18.4) |
| Cluster marker | `p10_role_arch_p14_audit` |
| Data directory | `%TEMP%\p10-role-arch-p14-audit` |
| Endpoint | `127.0.0.1:65101` |
| Database audited | `education_platform_dev` |
| Audit session identity | `p10_cluster_admin` on the disposable cluster only |
| Application object owner | `education_platform_owner` |
| Other databases present | `education_platform_test`, `education_platform_migration_probe` |

The cluster was created for Prompt 14, carried a `disposable: true` marker, and
was used only for this audit. No production, staging, shared, protected,
unidentified, or historical-fingerprint-affected database was contacted.

## 2. Table inventory

PostgreSQL catalogs report **62** relations of kind `r`/`p` in schema
`public`, all owned by `education_platform_owner`.

| RLS state | Tables |
|---|---:|
| RLS enabled (`relrowsecurity = true`) | **59** |
| RLS disabled (`relrowsecurity = false`) | **3** |
| `FORCE ROW LEVEL SECURITY` | **0** |

The three RLS-disabled tables are `roles`, `permissions`, and
`role_permissions` (system catalog metadata; backend-only).

## 3. Policy inventory

| Metric | Count |
|---|---:|
| Total policies | **225** |
| `SELECT` policies (`polcmd = r`) | **57** |
| `INSERT` policies (`polcmd = a`) | **56** |
| `UPDATE` policies (`polcmd = w`) | **56** |
| `DELETE` policies (`polcmd = d`) | **56** |
| `ALL` policies | **0** |
| Permissive policies | **225** |
| Restrictive policies | **0** |
| Policies targeting `PUBLIC` | **225** |
| Policies targeting a named role | **0** |

The historical figures `225` policies and `59` RLS-enabled tables are
independently confirmed by `pg_policy`, `pg_class`, and `pg_policies`; they
were not accepted from prior reports.

## 4. Tables and policy counts

- **56 tables** carry exactly four policies each (`SELECT`, `INSERT`,
  `UPDATE`, `DELETE`) = **224** policies.
- **`application_users`** carries one `SELECT`-only policy = **1** policy.
- `224 + 1 = 225` policies in total.
- **2 tables** have RLS enabled and **zero** policies: `institutions` and
  `platform_administrators`.
- **3 tables** have RLS disabled and zero policies: `roles`, `permissions`,
  `role_permissions`.

`application_users` has `SELECT` only. Its privilege layer also grants only
`SELECT`, so no write policy is missing at the policy layer: writes are denied
by the absence of a table privilege.

## 5. Relation ownership and bypass

- All 62 `public` tables, the synthetic `auth.users` table, and the `drizzle`
  ledger objects are owned by `education_platform_owner`.
- No application role has `BYPASSRLS`.
- `education_platform_owner` is `NOLOGIN`; owner bypass is therefore reachable
  only through explicit `SET ROLE`/`SET SESSION AUTHORIZATION` by an authorized
  migration or backend identity.
- `0` tables use `FORCE ROW LEVEL SECURITY`. Owner bypass is intentional: the
  application's primary authorization remains in the API layer, and the owner
  connection is the backend/migration plane.

## 6. Effective table privileges

| Role | SELECT | INSERT | UPDATE | DELETE | Other |
|---|---:|---:|---:|---:|---|
| `education_platform_runtime` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_restricted` | 57 | 56 | 56 | 56 | 0 |
| `education_platform_authenticated` | 57 | 56 | 56 | 56 | 0 |
| `education_platform_anon` | 4 | 0 | 0 | 0 | 0 |
| `public` | 0 | 0 | 0 | 0 | 0 |
| `education_platform_owner` | 62 | 62 | 62 | 62 | owner-derived |

The `57 SELECT` / `56 DML` split is explained by `institutions`: both request
roles have `SELECT` and DML on the 56 tenant tables plus `SELECT` on
`application_users` (total 57 SELECT), while `institutions` and
`platform_administrators` have no request-role table privilege.

Anon holds `SELECT` on `application_users`, `invitations`,
`platform_administrators`, and `rooms`; RLS returns zero rows for all four
under a correctly paired anon claim (section 12 of `probe-evidence.md`).

## 7. Function baseline

| Schema | Functions | SECURITY DEFINER | SECURITY INVOKER | PUBLIC EXECUTE | Wrong owner | Unpinned `search_path` |
|---|---:|---:|---:|---:|---:|---:|
| `app_security` | 68 | 57 | 11 | 0 | 0 | 0 |
| `public` | 1 | 0 | 1 | 0 | 0 | 0 |

All `app_security` functions are executable by `education_platform_restricted`,
`education_platform_authenticated`, and `education_platform_anon`; none is
executable by `PUBLIC`. Every function is owned by
`education_platform_owner` and pinned to `search_path = pg_catalog, pg_temp`.

## 8. Triggers, views, extensions, ledger

| Item | Verified value |
|---|---|
| Enabled triggers | 2 |
| Trigger detail | `audit_logs_append_only_trigger` (invoker) and `institution_configs_default_year_current` (definer) |
| Views / materialized views | 0 |
| Extensions | `plpgsql` only |
| Migration ledger rows | 55 (`id` 1–55) |
| Unknown-fingerprint ledger rows | 0 |
| Default ACL rows | 4 (creator self-grants); 0 `PUBLIC` |

## 9. Foreign-key baseline

- **157** foreign-key edges exist among application tables.
- **51** edges reference `institutions` directly.
- **69** FK edges are single-column; **88** are composite.
- Only **6** of the 51 direct-tenant tables include `institution_id` in a
  primary key or unique constraint:
  `assessment_attempt_answer_choices`, `attendance_risk_policies`,
  `content_attachments`, `content_items`, `institution_configs`,
  `support_case_number_counters`.
- The remaining 45 direct-tenant tables have no database-level unique key that
  binds their identity to `institution_id`; tenant consistency for those tables
  is enforced by RLS plus application predicates, not by composite keys.
  This is recorded as a Stage 05 relational-integrity dependency, not a
  Prompt 14 remediation.

## 10. What this baseline does and does not establish

**Established:** the current table, policy, role, ownership, privilege,
function, trigger, view, extension, ledger, and FK baseline of the disposable
database, from PostgreSQL catalogs and controlled probes.

**Not established:** production or hosted-provider behavior; production ACLs;
provider-managed roles/defaults/RLS; connection-pooler behavior; historical
fingerprint resolution. Those remain `NOT VERIFIED` and out of Prompt 14 scope.

## 11. Evidence sources

- `%TEMP%\p14-catalog-audit.sql` and `%TEMP%\p14-catalog-audit-dev.txt`
  (sections P14-A…P14-Z).
- `%TEMP%\p14-policy-matrix.csv` (230 rows: 225 policies + 5 zero-policy rows).
- `%TEMP%\p14-coverage-matrix.csv` and
  `docs/database-completion/stage-04/rls-coverage-matrix.csv` (62 rows).
- `%TEMP%\p14-policies-dev.txt`, `%TEMP%\p14-functions-dev.txt`,
  `%TEMP%\p14-fk-edges.txt`, `%TEMP%\p14-keys.txt`.
- `docs/database-completion/stage-04/rls-policy-inventory.json`.
