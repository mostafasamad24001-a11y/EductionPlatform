# Prompt 14 Closeout (2026-12-04) — RLS Policy Audit (Actual Evidence)

## Status
- **Prompt 14 technical closeout:** PASS (with documented residual findings assigned to Prompts 15-20; no security weakening performed)
- **Date (local):** 2026-12-04 20:07:31 +03:00
- **Source-state fingerprint:** `6ca94b38de5321e2043e3e6d365695e0d4d73a7a` (`git rev-parse HEAD`)
- **Workspace note:** worktree was already dirty with many pre-existing unrelated changes; no application/schema/migration/test-assertion files were modified by this closeout. Only disposable-cluster local auth/role-membership setup was adjusted and then fixture-preserving config restored (details below).

## Scope / constraints honored
- No Prompt 15 started. No production/Supabase access. No commit/push.
- No app implementation, security policy, historical migration, or test assertion changes.
- Historical reports preserved (`prompt-14-report.md` from 2026-05-30 remains unchanged).
- Full integration suite was **not rerun** in this closeout because no material code/schema changes were made after the successful run; previous successful evidence was preserved.

## Verified disposable PostgreSQL environment (actual)
- Host/port: `127.0.0.1:52551` (loopback)
- PostgreSQL: `PostgreSQL 18.4, compiled by Visual C++ build 1944, 64-bit`
- DB: `education_platform_test`
- Cluster name: `p10_role_arch_p10rolearch7cd84d5eccd6`
- Data dir: `C:\Users\Lenovo\AppData\Local\Temp\opencode\p14-pg\p10-role-arch-7cd84d5eccd6`
- Marker: `role-architecture-cluster.json` present (role-architecture disposable cluster)
- Isolation: dirty/invalid cluster `127.0.0.1:65101` (`education_platform_dev`, `C:\pgdata18`) left untouched/listening.

## Migration / schema evidence (actual)
- `drizzle.__drizzle_migrations` rows: **55**
- Migration apply evidence (prior execution, preserved): `pnpm db:migrate` => `Done: 55 applied, 0 skipped (already applied)`; re-run => `Done: 0 applied, 55 skipped (already applied)`.
- Public base tables: **62**
- Public RLS policies (`pg_policies`, schemaname=public): **225**
- `app_security` functions: **68** (57 SECURITY DEFINER, 11 SECURITY INVOKER); public schema function: 1 (`validated_membership_institution` wrapper not present as public? actual count from prior check = 1 public function total; app_security owns 68). All app_security functions owner=`education_platform_owner`.
- RLS enabled tables: 59; RLS disabled: 3 (`permissions`, `role_permissions`, `roles`).

## Integration test baseline (actual, preserved)
- Command: `pnpm --filter @education-template/database db:test`
- Environment (legitimate guarded test env): `TEST_DATABASE_URL=postgresql://p10_cluster_admin@127.0.0.1:52551/education_platform_test`, `DATABASE_URL=postgresql://education_platform_runtime:<pgpass>@127.0.0.1:52551/education_platform_dev_unused` (unused name, guard-satisfying), `DATABASE_MIGRATION_URL=postgresql://p10_cluster_admin@127.0.0.1:52551/education_platform_dev_unused2` (unused), `DB_TEST_CONFIRMATION=development`, `NODE_ENV=test`.
- Result log: `C:\Users\Lenovo\AppData\Local\Temp\p14-dbtest-full-afterfix-20261204.txt`
- Result: **Test Files 37 passed (37), Tests 515 passed (515), 0 failed, 0 skipped**, Duration 64.02s, **exit 0**.
- Prior failing run (root-cause evidence): `C:\Users\Lenovo\AppData\Local\Temp\p14-dbtest-full-20261204.txt` showed 7 failed / 505 passed / 3 skipped due to disposable-cluster auth/role-membership setup mismatch (28P01/password auth failures for migrator/runtime/probe roles; then SET ROLE membership missing). No app/RLS/policy defect was evidenced.

## 1) Actual authentication verification (SCRAM)

### What was verified
Temporary pg_hba change on disposable cluster only (loopback): switched to `scram-sha-256` for non-admin roles, reloaded config (`pg_reload_conf()` = true), executed SCRAM-auth checks, then restored trust hba for local disposable fixture compatibility and reloaded config. No production auth requirement weakened.

### Results (psql, real connections)
- Correct runtime password (`education_platform_runtime`, password from local pgpass_runtime.conf): `SELECT current_user, session_user` => `education_platform_runtime|education_platform_runtime`, **exit 0**.
- Wrong runtime password: `FATAL: password authentication failed for user "education_platform_runtime"`, **exit 2**.
- Correct migrator password (`education_platform_migrator`): `current_user=education_platform_migrator`, **exit 0**.
- Wrong migrator password: `FATAL: password authentication failed for user "education_platform_migrator"`, **exit 2**.

### Role assumption / boundaries (runtime session, SCRAM-authenticated)
- `SET LOCAL ROLE education_platform_restricted` as `education_platform_runtime`: **allowed** (`current_user=education_platform_restricted`, `session_user=education_platform_runtime`).
- `SET LOCAL ROLE education_platform_owner` as runtime: **denied** (`permission denied to set role "education_platform_owner"`).
- `SET LOCAL ROLE education_platform_migrator` as runtime: **denied** (`permission denied to set role "education_platform_migrator"`).

### Role flags / memberships (catalog)
- `education_platform_runtime`: login=true, inherit=false, super=false, bypassrls=false, createrole=false, createdb=false, replication=false.
- `education_platform_migrator`: login=true, inherit=false, bypassrls=false.
- `education_platform_owner`: login=false, inherit=false.
- `education_platform_restricted`: login=false, inherit=true (nolegacy role), bypassrls=false.
- `education_platform_authenticated`/`education_platform_anon`: login=false, inherit=true.
- Memberships (pg_auth_members): `education_platform_migrator -> education_platform_owner` (admin_option=false, inherit_option=false, set_option=true). `education_platform_runtime -> education_platform_restricted` (admin_option=false, inherit_option=false, set_option=true). No other runtime memberships to owner/migrator.

## 2) Outstanding SECURITY DEFINER concerns (investigated)

### A. `due_work_retry_snapshot` (claim-token placement and authorization)
- Source: `packages/database/drizzle/0053_due_work_claim_access.sql` (function created in migration 0053).
- Security attributes: `SECURITY DEFINER`, `STABLE`, `SET search_path = pg_catalog, pg_temp`, owner `education_platform_owner`.
- Authorization gate: first statement `PERFORM app_security.due_work_assert_worker_role();` which enforces `session_user = 'education_platform_runtime'` AND `current_setting('role', true) = 'education_platform_restricted'` else raises 42501.
- Claim-token placement: query selects from `notification_delivery_intents intent` filtered by `WHERE intent.id = requested_intent_id` (only). `claim_token` is compared in `LEFT JOIN` condition: `AND intent.lease_token = claim_token` (on notification join) and propagated to dependent joins. It is **not** required in the WHERE clause for the intent row.
- Actual behavior (focused probe, runtime+restricted role, rolled back): calling with random/nonexistent intent id returns 0 rows. Code-path review confirms: for an existing intent with mismatched claim token, the intent row can still be selected while notification/recipient/user joins collapse to NULL (because join predicate includes token match) and `has_in_progress_attempt/max_attempt_number` are computed from intent id; this leaks intent existence/status/timing metadata relative to a strict claim-token gate and makes token ineffective as an authorization predicate on the base row. This confirms **F-14** as a real concern (LOW/MEDIUM boundary; no cross-tenant data row returned beyond intent metadata shape, but claim-token binding is weaker than intended).
- Defect classification: **confirmed design/authorization weakness** (existing finding F-14), assigned Prompt 20.

### B. `due_work_materialize_reminder` (institution binding and tenant consistency)
- Source: `packages/database/drizzle/0055_due_work_materialization_access.sql`.
- Security attributes: `SECURITY DEFINER`, `VOLATILE`, `SET search_path = pg_catalog, pg_temp`, owner `education_platform_owner`.
- Authorization gate: `PERFORM app_security.due_work_assert_worker_role();` present.
- Input validation: checks null/length/cardinality (recipient ids <= 500) but **does not validate `p_institution_id` against the locked schedule's institution**, nor validates that `p_recipient_membership_ids` belong to `p_institution_id`, nor binds source entity to institution. It locks schedule by `id` only (`FOR UPDATE`) and checks `state='processing'` + `lease_token` match.
- Actual behavior (focused probe, runtime+restricted role, rolled back): nonexistent schedule returns `outcome=stale, notification_id=null` (no mutation). Code confirms stale path is based on schedule state/lease only; materialization path inserts notification with caller-supplied `p_institution_id` and inserts recipients for that institution id without membership-institution consistency check.
- Defect classification: **confirmed input-trust / tenant-binding weakness** (existing finding F-13), assigned Prompt 20. RLS/constraints may block some inconsistent writes, but function contract is not institution-bound.

### C. "Bare-GUC authorization branch" (previously reported)
- Source inspected: `packages/database/drizzle/0021_database_security_context.sql` and `0022_direct_tenant_row_level_security.sql` / `0048_trusted_request_tenant_context.sql`.
- Actual mechanism: no authorization-granting "bare GUC branch". `validated_membership_institution()` is SECURITY DEFINER but returns institution only when membership/user/institution are active and match (`m.id = app_security.membership_id()` and `m.user_id = app_security.application_user_id()` and `m.institution_id = app_security.institution_id()`; all active). `app_security.*_id()` helpers read transaction-local GUCs only in local plane and reject JWT-plane tenant scope; malformed/non-UUID inputs become NULL via safe parsing (`safe_uuid`/NULLIF). `request_tenant_context()` additionally requires `request_role()='authenticated'` and membership belongs to mapped application user and requested institution.
- Focused probes (runtime+restricted, rolled back):
  - valid A context => `validated_membership_institution()` returns tenant A; own memberships visible=4; other tenant=0.
  - institution switched to B while membership/user remain A => `validated_membership_institution()` NULL; tenant A rows 0, tenant B rows 0 (fail-closed).
  - malformed institution (`not-a-uuid`) => NULL.
  - empty institution => NULL.
  - cross-user/mismatched membership (user B + institution A + membership A) => NULL; rows visible 0.
- Distinction: this is **simple GUC mismatch rejection / fail-closed context validation** (and it also rejects malformed/empty/cross-user mismatches), not a complete trusted-context integrity guarantee against a caller who can set arbitrary GUCs inside an already-authorized restricted DB session. The trust boundary remains: GUC writer is privileged within the restricted session (F-12). Assignment remains Prompt 19/18 boundary controls.

## 3) RLS audit completion (remaining items)

### FORCE RLS classification (table-by-table summary)
- All 62 public tables classified by actual catalog state:
  - 59 tables: `relrowsecurity=true`, `relforcerowsecurity=false` (RLS enabled, FORCE RLS not enabled). This includes all 51 tenant-scoped tables (direct/transitive/identity as previously classified) and also `institutions` and `platform_administrators` (RLS enabled, zero policies = intentional deny-by-default for non-owner roles absent policies; access path is controlled/backend functions).
  - 3 tables: `relrowsecurity=false`, `relforcerowsecurity=false` — `permissions`, `role_permissions`, `roles` (system catalogs; protected by privilege denial; no RLS).
- FORCE RLS requirement: **not enabled anywhere (0 tables)**. Assessment: acceptable for current model where owner/migrator are controlled and runtime is NOINHERIT/NOBYPASSRLS with restricted role; FORCE RLS would be a hardening consideration for owner-bypass risk (Prompt 18/17 review) but not a Prompt 14 defect to remediate.

### Privileges of the 3 tables without RLS
- `roles`, `permissions`, `role_permissions`: grants present only to `education_platform_owner` (SELECT/INSERT/UPDATE/DELETE/TRIGGER/REFERENCES/TRUNCATE). No grants to runtime/restricted/authenticated/anon/public. Confirmed by `information_schema.role_table_grants`.

### 54 overbroad request-role EXECUTE grants (preserved finding)
- Actual: `education_platform_authenticated` and `education_platform_anon` have EXECUTE on 68/68 `app_security` functions; `education_platform_runtime` has 0; `education_platform_restricted` has 68; PUBLIC has 0. This preserves the documented Stage 03 exception (68 granted vs 14 minimum required = 54 overbroad request-role EXECUTE grants). No remediation in Prompt 14.

### Tenant-isolation probes (focused, actual)
- Positive (same-tenant, valid context): own membership rows visible = 4 for Tenant A context. PASS.
- Negative cross-tenant read: other tenant membership rows visible = 0. PASS.
- Cross-tenant insert (RLS WITH CHECK): insert into `notifications` with Tenant B institution under Tenant A context => `ERROR: new row violates row-level security policy for table "notifications"`, rolled back. PASS.
- Cross-tenant update: update Tenant B membership rows under Tenant A context => `UPDATE 0`. PASS.
- GUC mismatch/malformed/empty/cross-user: all fail closed (NULL/0). PASS.
- Distinction recorded: fail-closed GUC mismatch != proof of complete trusted-context integrity against arbitrary in-session GUC writers (F-12 trust boundary remains).

### Security requirements dependent on Prompts 15-20
- Prompt 15: review/reduce anon SELECT surface on `application_users`/`platform_administrators` (F-01/F-02) while preserving bootstrap flow.
- Prompt 16: confirm/handle zero-policy RLS-enabled `institutions`/`platform_administrators` and restricted no-SELECT expectations (F-03/F-04/F-15/F-16) as intentional/back-end-only.
- Prompt 17: system-catalog no-RLS reliance and tenant-key integrity/composite FK gaps (F-05/F-06/F-10).
- Prompt 18: narrow overbroad request-role EXECUTE grants; FORCE RLS decision; role/policy target hardening (F-07/F-08/F-11 and 54-grant exception).
- Prompt 19: request transaction boundary / GUC writer trust boundary / worker isolation hardening (F-09/F-12).
- Prompt 20: due-work function tenant binding / claim-token predicate hardening (`due_work_materialize_reminder`, `due_work_retry_snapshot`) (F-13/F-14).

## Final acceptance
- Prompt 14 original audit requirements: **satisfied for closeout evidence on this disposable migrated environment**.
- Confirmed security defects/weaknesses: **none newly introduced by this run**; existing concerns F-13/F-14/F-12 remain documented and assigned.
- Blocking defects preventing Prompt 14 closeout: **none**.
- Prompt 15: **not started**.
