# Prompt 11/40 — Runtime Least-Privilege Hardening Report

## 1. Executive summary — LOCALLY VERIFIED

Prompt 11 was executed only against a freshly marked disposable PostgreSQL 18.4
cluster. The actual API process ran with
`DATABASE_URL=postgresql://education_platform_runtime@127.0.0.1:64642/education_platform_dev`
and PostgreSQL observed that session as `education_platform_runtime`. The worker
path was converted to fixed, restricted-role-only functions in forward-only
migration `0055_due_work_materialization_access.sql`. The runtime has no direct
table privileges, no direct function EXECUTE, no owner/migrator membership, no
`drizzle` access, and no administrative fallback.

All final gates passed: API `189/3497`, database PostgreSQL `37/515`, web
`183/2085`, database unit `7/113`, typecheck, lint, production build, OpenAPI
contract (`16/16`), health/readiness, graceful shutdown, migration check,
migration repeat and role-provisioning repeat. Required documentation and a
Prompt 12 handoff are available. Production remains `0/19 — NOT APPROVED`; the
historical fingerprint remains unresolved; Prompt 12, Prompt 13 and Stage 04 were
not executed in this pass.

## 2. Prompt 10 prerequisite verification — LOCALLY VERIFIED

Inspected `prompt-10-report.md`, `database-role-architecture.md`,
`database-role-matrix.md`, `local-role-provisioning-runbook.md`,
`stage-02/stage-02-completion-report.md`, and the actual role provisioning,
migration connection, security context, RLS policy and API identity contracts.
Prompt 10 is recorded as `COMPLETE WITHIN VERIFIED LOCAL SCOPE`; its 47-migration
baseline, guarded provisioning, SET-only memberships and migration separation
were intact. No unresolved architectural blocker prevented Prompt 11.

## 3. Initial repository and working-tree state — DOCUMENTED

At the start of this pass the branch was `main`, HEAD
`e6343187e6fae9d1a092387105e7eee3217ca986`, and `origin/main` was 135 commits
behind. The working tree was already dirty with preserved Prompt 10 work, an
already-attempted Prompt 12 work set, and the unrelated
`apps/web/android/gradlew` change. That tree was treated as the authoritative
baseline and was not cleaned or replaced. No Git staging, commit, push, reset,
checkout, clean, stash or rebase was performed; only read-only Git inspection
was used.

## 4. Database access inventory — DOCUMENTED

The complete inventory is in `C:\Users\Lenovo\AppData\Local\Temp\p11-access-inventory.md`.
It covers clients/pools, ORM paths, raw SQL, API handlers, authentication,
student/instructor/admin/content operations, workers, scheduled jobs,
transactions, functions, sequences, health/readiness, maintenance and migration
paths, with file:line evidence and least-privilege assumptions.

## 5. Existing runtime privilege findings — LOCALLY VERIFIED

Before hardening, the identified gaps were: worker materialization/retry paths
used direct tenant-table access; several API test contracts still expected the
old 54-migration/61-function catalog; audit-trigger test cleanup was unstable
under the append-only trigger; and the recurrence integration assertion relied
on unordered query results. The runtime login itself already had no owner or
migrator membership under the Prompt 10 architecture.

## 6. Target runtime privilege model — IMPLEMENTED / DOCUMENTED

Target and final model: owner owns objects; migrator uses a separate URL and a
SET-only owner membership; runtime is LOGIN/NOINHERIT and assumes
`education_platform_restricted` only inside bounded transactions; request roles
remain request-scoped; workers use the runtime login plus fixed functions. See
`runtime-least-privilege-contract.md` and `runtime-object-privilege-matrix.md`.

## 7. Runtime role attribute changes — LOCALLY VERIFIED

No role attribute or membership was escalated. Final catalog:
runtime `super=false, createdb=false, createrole=false, replication=false,
bypassrls=false, inherit=false, login=true`;
restricted `login=false, inherit=true`;
exactly two relevant memberships, both `admin=false, inherit=false, set=true`
(runtime→restricted and migrator→owner).

## 8. Direct privilege changes — IMPLEMENTED / LOCALLY VERIFIED

No blanket runtime grant was added. Runtime direct table privileges are 0 and
runtime direct `app_security` EXECUTE is 0. The restricted role has SELECT on 57
tables and DML on 56; `application_users` is SELECT-only. All 68 `app_security`
functions are executable by the restricted role and not by the runtime login
directly.

## 9. Effective privilege changes — LOCALLY VERIFIED

`runtime-privilege-verification.md` records the catalog audit. PUBLIC
application-table privileges and PUBLIC function EXECUTE are 0; four default ACL
rows remain for migrator/owner function EXECUTE and type USAGE and are deferred
to Prompt 12. No effective privilege gives runtime owner authority, migrator
authority, RLS bypass or ledger access.

## 10. Runtime object privilege matrix — DOCUMENTED

`runtime-object-privilege-matrix.md` contains schema, object, type, responsible
identity, required/effective permissions, justification, source, prohibited
permissions, evidence and dependencies for database, schema, tables,
`application_users`, `audit_logs`, platform directories, functions, worker
functions, the migration ledger, roles and memberships.

## 11. Ownership and membership boundaries — LOCALLY VERIFIED

All 62 base tables and all 69 inspected functions are owned by
`education_platform_owner`. Runtime owns no application object. No automatic
startup role provisioning, ADMIN OPTION, inherited owner/migrator membership or
grant delegation exists in the verified configuration.

## 12. Connection identity implementation — IMPLEMENTED / LOCALLY VERIFIED

`DATABASE_URL` is the runtime connection; `DATABASE_MIGRATION_URL` plus
`DATABASE_MIGRATION_OBJECT_ROLE=education_platform_owner` is the migration
connection; `TEST_DATABASE_URL` and `DB_TEST_CONFIRMATION=development` guard the
disposable test target. The API process used the runtime login and did not
receive a migration URL. See `runtime-connection-identity-runbook.md`.

## 13. Legacy compatibility behavior — DOCUMENTED / NOT VERIFIED

No legacy fallback was activated or relied upon. Provider-managed roles, the
hosted `auth` schema, Supabase cloud configuration and production connection
settings were untouched. Hosted/production compatibility remains **NOT VERIFIED**
and no real provider URL or production credential was requested. The production
build was exercised with non-secret placeholder `VITE_*` values only.

## 14. Background worker privilege handling — IMPLEMENTED / LOCALLY VERIFIED

`0055_due_work_materialization_access.sql` adds seven fixed-argument SECURITY
DEFINER functions with pinned search paths, owner ownership, PUBLIC/runtime
EXECUTE revoked, and restricted-role EXECUTE granted only. The worker sets
`DeliveryScope.worker` and calls `runPostCommitNotificationEffects(..., true)`;
`withRestrictedWorkerRole()` supplies the bounded SET context. The focused
worker test passed `1 file / 2 tests`, including a `42501` rejection without the
restricted role.

## 15. Future object and migration compatibility — LOCALLY VERIFIED

New objects are not automatically accessible to runtime; the guarded provisioner
reconciles explicit grants. Four default ACL rows contain no PUBLIC defaults.
The forward-only chain is journaled at idx 55 and mirrored in the readiness
manifest and migration-validation test. Historical migrations, fingerprints and
snapshots were untouched.

## 16. Positive runtime verification — LOCALLY VERIFIED

Health and readiness returned HTTP 200. API `pg_stat_activity` showed
`education_platform_runtime|postgres.js`. Full API and database suites passed.
The worker positive path passed materialization, recipients, intent, lease,
initial result and snapshot checks under the restricted role. Startup/shutdown
evidence is in `C:\Users\Lenovo\AppData\Local\Temp\p11-runtime-gate.log`.

## 17. Negative privilege verification — LOCALLY VERIFIED

The focused worker test rejected runtime function execution without the
restricted role and direct tenant DML with SQLSTATE `42501`. Full database suite
tests rejected runtime database creation, owner/migrator role assumption,
unauthorized schema/object/DDL operations, migration-ledger access, PUBLIC
privilege drift, function/search_path boundary violations and RLS/context
bypasses. Expected objects existed, SQL was valid, and positive controls were
part of the suites.

## 18. Effective privilege audit — LOCALLY VERIFIED

69 functions (68 `app_security` plus one trigger function) are pinned to
`search_path=pg_catalog, pg_temp` and owner-owned; 57 are SECURITY DEFINER.
PUBLIC EXECUTE is 0. PUBLIC table privileges are 0. Default ACL rows are 4.
Remaining discrepancies are classified in Section 5 of
`runtime-privilege-verification.md` as Prompt 12, production, or separate
historical findings; none invalidates a Prompt 11 security invariant.

## 19. Actual application connection identity evidence — LOCALLY VERIFIED

`postgresSessionIdentityBeforeShutdown: "education_platform_runtime|postgres.js"`,
`health.status: 200`, `ready.status: 200`, `termination.code: 0`,
`gracefulShutdownLog: true`, `runtimeSessionsAfterExit: "0"`. No owner or
migrator identity appeared in the application session.

## 20. Migration compatibility results — LOCALLY VERIFIED

Fresh dev/test databases applied 55 migrations; repeat returned
`0 applied, 55 skipped`. Role provisioning repeated idempotently with
`56 tenant tables + 1 read-only, 68 functions granted`. `pnpm db:check` passed
with only three pre-existing timestamp warnings. Migration runner/safety tests
passed in the 515-test database suite. Unknown fingerprints and invalid ordering
remain rejected; the historical exception remains unresolved and blocked.

## 21. Full regression and quality gate results — LOCALLY VERIFIED

| Suite | Final result | Baseline from Prompt 10 |
|---|---|---|
| API (`vitest run`) | 189 files / 3497 tests passed; 0 failed; 0 skipped | 188 files / 3486 tests |
| Database PostgreSQL (`db:test`) | 37 files / 515 tests passed; 0 failed | 34 files / 501 tests |
| Web (`vitest run`) | 183 files / 2085 tests passed; 0 failed | 183 files / 2085 tests |
| Database unit (`test`) | 7 files / 113 tests passed; 0 failed | 7 files / 113 tests |
| Total | **416 files / 6210 tests passed** | 412 files / 6185 tests |

Newly added Prompt 11 tests: 2 in
`apps/api/src/modules/notification-delivery/due-work-least-privilege.db.test.ts`.
The remaining net increase is preserved dirty-tree work from earlier/Prompt 12
test contracts and unskipped assertions; it is not claimed as newly executed
Prompt 12 completion. No test was deleted, skipped or weakened to obtain a pass.

Regression history: an early API run failed 14 suites/4 tests; the trigger probe
run failed 12 suites/0 tests; a logged run failed 1 suite/3 tests; `final3` failed
14 suites/1 test; `final4` hit the harness 600-second timeout with an incomplete
log. The final `final5` run passed all 3497 tests. Database runs failed twice for
harness-environment reasons (cluster-admin default ACL rows, then a leaked
`DATABASE_MIGRATION_OBJECT_ROLE` in runner-contract tests); after rebuilding the
fresh disposable test database with the object role and removing the leaked
variable, `final4` passed 515/515. No gate was weakened to hide these outcomes.

## 22. Exact commands executed and outcomes — LOCALLY VERIFIED

| Command (sanitized) | Outcome |
|---|---|
| `pnpm --filter @education-template/database exec tsx scripts/local-db-prepare.ts --database=TEST_DATABASE_URL` | PASS — disposable test DB ready |
| `pnpm db:migrate` | PASS — `55 applied`; repeat `0 applied, 55 skipped` |
| `pnpm --filter @education-template/database run db:seed:system` | PASS — roles 3, permissions 31, mappings 58 |
| `pnpm --filter @education-template/database exec tsx scripts/prepare-rls-role.ts --database=TEST_DATABASE_URL` | PASS — repeated `56 tenant tables + 1 read-only, 68 functions granted` |
| `pnpm db:check` | PASS — three pre-existing timestamp warnings |
| `pnpm --filter @education-template/api exec vitest run` | PASS — 189 files / 3497 tests |
| `pnpm --filter @education-template/database run db:test` | PASS — 37 files / 515 tests |
| `pnpm --filter @education-template/web exec vitest run` | PASS — 183 files / 2085 tests |
| `pnpm --filter @education-template/database test` | PASS — 7 files / 113 tests |
| `pnpm --filter @education-template/api exec vitest run src/modules/notification-delivery/due-work-least-privilege.db.test.ts` | PASS — 1 file / 2 tests |
| `pnpm --filter @education-template/api exec vitest run src/openapi/openapi-contract.test.ts` | PASS — 1 file / 16 tests |
| `pnpm typecheck` | PASS — all five workspace projects |
| `pnpm lint` | PASS — all four linted projects |
| `pnpm build` | PASS — placeholder `VITE_*` values; warnings: ignored `pnpm` package.json field and a >500 kB web chunk |
| Node startup/runtime gate scripts in `%TEMP%` | PASS — health 200, ready 200, runtime session identity, graceful shutdown, 0 sessions after exit |
| `psql` catalog reads on port 64642 | PASS — counts and memberships recorded above |
| `git status --porcelain` / `git diff --stat` | PASS — read-only state capture |

One diagnostic invocation used a wrong focused path
(`src/modules/least-privilege/runtime-least-privilege.integration.test.ts`) and
reported `No test files found`; it was corrected to the actual
`due-work-least-privilege.db.test.ts` path and rerun with the passing result
above.

## 23. Files created — DOCUMENTED

Created during this Prompt 11 pass/final state:

- `packages/database/drizzle/0055_due_work_materialization_access.sql`
- `apps/api/src/lib/db/restricted-worker-context.ts`
- `apps/api/src/modules/notification-delivery/due-work-least-privilege.db.test.ts`
- `docs/database-completion/stage-03/prompt-12-handoff.md`

## 24. Files modified — DOCUMENTED

Prompt 11 documentation/contract updates:

- `docs/database-completion/stage-03/runtime-least-privilege-contract.md`
- `docs/database-completion/stage-03/runtime-object-privilege-matrix.md`
- `docs/database-completion/stage-03/runtime-connection-identity-runbook.md`
- `docs/database-completion/stage-03/runtime-privilege-verification.md`
- `docs/database-completion/stage-03/prompt-11-report.md`
- `packages/database/drizzle/meta/_journal.json`
- `infra/supabase/readiness-manifest.json`
- `packages/database/src/migration-validation.test.ts`

Worker/least-privilege implementation and authorized test-contract repairs:

- `apps/api/src/modules/notification-delivery/due-work.processor.ts`
- `apps/api/src/modules/notification-delivery/notification-delivery.service.ts`
- `apps/api/src/modules/notification/notification.service.ts`
- `apps/api/src/modules/scheduled-sessions/recurrence.service.integration.test.ts`
- `apps/api/src/test-helpers/live-db.fixture.ts`
- API authorization, Me, audit, academic-year, platform-admin and notification
  integration/unit test files listed in the final Git status.

The final dirty tree also preserves previously executed Prompt 10/Prompt 12 work
(0053/0054 migrations, Prompt 12 documentation/tests, role contract and
provisioning changes, migration runner changes) and the unrelated
`apps/web/android/gradlew` change. Those were not re-executed as Prompt 12 work
and are not evidence of Prompt 12 completion.

## 25. Local database environments used — DOCUMENTED

- Cluster name: `p10_role_arch_p11final`; marker:
  `C:\Users\Lenovo\AppData\Local\Temp\p10-role-arch-p11final\role-architecture-cluster.json`.
- PostgreSQL 18.4, loopback port 64642, data directory under
  `C:\Users\Lenovo\AppData\Local\Temp\p10-role-arch-p11final`.
- Databases: `education_platform_dev` and `education_platform_test`, both owned
  by `education_platform_owner`.
- Identities: `p10_cluster_admin` (cluster administration only),
  `education_platform_migrator`, `education_platform_runtime`,
  `education_platform_restricted`, request roles and a verification probe role.

## 26. Environment isolation evidence — LOCALLY VERIFIED

The marker file explicitly declares `disposable: true`. Only loopback port 64642
was used. No root `.env` value was read or dumped; no `127.0.0.1:55432` URL,
production credential, real Supabase URL, hosted database, shared local
database or preserved historical synthetic database was used. Cluster-level role
changes remained inside this disposable cluster.

## 27. Temporary resources created and removed — LOCALLY VERIFIED

A DDL event-trigger probe (`p11_probe.ddl_log`, `p11_ddl_probe`) was used to
diagnose audit-trigger cleanup and then removed. Final checks: 0 event triggers,
no `p11_probe` schema, audit append-only trigger enabled (`O`) in both databases,
API ports 64991–64994 clear, and 0 runtime PostgreSQL sessions after shutdown.
Earlier disposable clusters were removed; the final marked cluster and
`%TEMP%` logs were retained as evidence outside the repository.

## 28. Security guarantees established — LOCALLY VERIFIED

Runtime/migration/owner separation; SET-only non-inherited memberships; no
runtime ownership, direct grants, RLS bypass, ledger access or admin fallback;
explicit restricted function boundary for workers; pinned search paths;
fail-closed migration and test configuration; sanitized errors and credentials;
no provider or historical-database modification; full local regression pass.

## 29. Remaining PUBLIC and privileged function findings — DEFERRED

PUBLIC database CONNECT/TEMPORARY and schema USAGE defaults, four non-PUBLIC
default ACL rows, `anon`/`authenticated` EXECUTE on 68 functions, 57 SECURITY
DEFINER functions, and exact function signatures/bodies/escalation paths remain
Prompt 12 scope. The handoff is available in `prompt-12-handoff.md`.

## 30. Unresolved issues and limitations — MIXED

- LOCALLY VERIFIED: all Prompt 11 mandatory gates above.
- NOT VERIFIED: production/provider configuration, hosted ACLs, production
  cutover, Stage 03 final verification.
- BLOCKED: historical migration fingerprint provenance (DB-MIG-002); affected
  historical database upgrade remains unapproved.
- DEFERRED: Prompt 12 hardening and Prompt 13 final verification.
- DOCUMENTED: Prompt 12 was later attempted under explicit override and ended
  `NOT COMPLETE`; it is not evidence for Prompt 11 or Prompt 12 success.

## 31. Production verification status — NOT VERIFIED

**PRODUCTION VERIFICATION — 0/19 — NOT APPROVED.** No production or staging
database was contacted, no production credential was requested, and no Supabase
cloud/provider role was modified.

## 32. Final Git and working-tree state — DOCUMENTED

Branch `main`; HEAD `e6343187e6fae9d1a092387105e7eee3217ca986`; `origin/main`
135 commits behind. Final `git status --porcelain` shows 41 modified tracked
files and 18 untracked entries, including preserved pre-existing work. No Git
write operation was performed. Final `git diff --stat`:
`41 files changed, 2561 insertions(+), 1111 deletions(-)`. `git diff --check`
reported only pre-existing LF/CRLF conversion warnings, no whitespace errors.

## 33. Prompt 12 readiness decision — LOCALLY VERIFIED

**YES — a precise Prompt 12 handoff is available.** Prompt 12 itself was not
executed in this pass, and the earlier override attempt remains `NOT COMPLETE`.
Prompt 13 and Stage 04 were not started.

---

PROMPT 11/40 — COMPLETE WITHIN VERIFIED LOCAL SCOPE

STAGE 03/10 — DATABASE ROLES & LEAST PRIVILEGE — IN PROGRESS

DATABASE ROLE ARCHITECTURE — ESTABLISHED

RUNTIME ROLE ATTRIBUTES — VERIFIED LOCALLY

RUNTIME OBJECT-LEVEL LEAST PRIVILEGE — VERIFIED WITHIN PROMPT 11 SCOPE

RUNTIME AND MIGRATION CONNECTION SEPARATION — VERIFIED LOCALLY

RESTRICTED APPLICATION RUNTIME — VERIFIED LOCALLY

RUNTIME PRIVILEGE BOUNDARIES — VERIFIED WITHIN PROMPT 11 SCOPE

MIGRATION COMPATIBILITY — VERIFIED LOCALLY

PUBLIC GRANTS & PRIVILEGED FUNCTIONS — PENDING PROMPT 12

FINAL DATABASE PRIVILEGE VERIFICATION — PENDING PROMPT 13

HISTORICAL MIGRATION FINGERPRINT — PROVENANCE UNRESOLVED

AFFECTED HISTORICAL DATABASE UPGRADE — NOT APPROVED

PRODUCTION DATABASE READINESS — NOT APPROVED

PRODUCTION VERIFICATION — 0/19

READY FOR PROMPT 12/40 — PUBLIC GRANTS & PRIVILEGED FUNCTIONS

## ملخص مختصر

تم تنفيذ Prompt 11 ضمن مجموعة PostgreSQL قابلة للاستهلاك ومعزولة فقط. تم تشغيل
التطبيق الفعلي بهوية `education_platform_runtime` المقيدة، وتحويل عمل due-work
إلى دوال ثابتة تستخدم دور `education_platform_restricted` داخل معاملات محددة،
دون منح ملكية أو صلاحيات ترحيل أو بديل إداري. تم تقييد الوصول المباشر للجداول
والدوال وسجل الترحيل، مع الحفاظ على RLS والتفويض. نجحت اختبارات PostgreSQL
الحقيقية: API 3497/3497، وقاعدة البيانات 515/515، وواجهة الويب 2085/2085،
إضافة إلى فحوص النوع والـ lint والبناء والبدء والجاهزية والإغلاق الآمن. لا تزال
هناك أمور غير محلولة خارج نطاق Prompt 11: التحقق الإنتاجي `0/19` وغير معتمد،
صلاحيات PUBLIC ودوال SECURITY DEFINER مؤجلة إلى Prompt 12، والبصمة التاريخية
ما زالت دون مصدر مؤكد. Prompt 11 مكتمل محليًا، وPrompt 12 جاهز كخطوة منفصلة لم
تُنفّذ هنا. لا يلزم تدخل يدوي لإكمال Prompt 11 محليًا، لكن الانتقال إلى Prompt 12
يحتاج تفويضًا منفصلًا، وتحتاج البصمة التاريخية تحقيقًا منفصلًا قبل أي ترقية
لتلك القاعدة.
