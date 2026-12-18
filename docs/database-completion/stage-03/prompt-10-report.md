# Prompt 10/40 — Database Role Architecture — Completion Report

## 1. Executive summary

Prompt 10's role architecture, guarded local provisioning, migration-role
support, isolated PostgreSQL tests, and required documentation are implemented
and **COMPLETE WITHIN VERIFIED LOCAL SCOPE**. After the user reviewed the
possible effects of the earlier verifier retry and authorized another isolated
check, a fresh marked PostgreSQL cluster and a dedicated, previously unbound
API port were used. Provisioning passed twice, all 47 migrations applied and
then safely repeated, and `pnpm local:verify` started and stopped its own
temporary API server and passed **42/42 checks**. The role suite passed
**10/10 tests** on a separate fresh marked cluster. The earlier shared-cluster
metadata connection and unknown-target API reuse remain documented historical
deviations; the clean final retry does not retroactively establish the target
or effects of the earlier API run.

The earlier attempt's separate, metadata-only PostgreSQL connection to
`127.0.0.1:55432` also remains recorded below; it is not hidden by this
final isolated retry. Direct role DDL, migrations, and automated database tests
in the final retry used only disposable, explicitly marked PostgreSQL clusters.
Production and staging endpoints were not directly contacted. Prompt 11 and
Stage 04 were not started.

## 2. Initial repository and working-tree state

- The P09 baseline was recorded at `a58d8546674afb1a1f5b2d064463db40705eee34`
  with a clean working tree.
- The supplied prompt's abbreviated `6347621…` HEAD was not the current
  repository HEAD when this verification was performed. Read-only Git history
  showed `a58d854` followed by `b0aac3dd21516167e11c1e737491ff19a5945dbb`,
  whose existing commit message is “Implement database role provisioning
  architecture and tests.”
- This final isolated verification began from `ca5b2a9` on `main` with a clean
  working tree; the implementation was
  already present. No Git mutation was performed. The report and status
  records were updated to preserve the verification result and incident.

## 3. Previous-stage evidence reviewed

Reviewed:

- `stage-02/prompt-09-report.md`
- `stage-02/stage-02-completion-report.md`
- Stage 02 migration safety contract, operations runbook, future migration
  authoring guide, and historical exception register.
- Relevant Stage 01 baseline, architecture, and environment reports.
- Current connection, migration, worker, security-role, environment, and
  migration-test source.

Prompt 09 reports 47 recognized migrations, safe repeat execution, four
synthetic upgrade prefixes, and a 411-file/6,165-test full-suite pass. Its
historical fingerprint remains unresolved and the affected historical database
remains upgrade-blocked. Prompt 10 did not modify that finding, migration
history, migration SQL, snapshots, or previous verification reports.

## 4. Database identity and ownership findings

- The API runtime client reads `DATABASE_URL`; it does not fall back to
  `DATABASE_MIGRATION_URL`.
- The custom migration runner uses a reserved session for migration work and
  its advisory lock. Production migration configuration remains explicit.
- The current API due-work worker receives the API's shared `getDb()` handle;
  a second worker login would not currently create a meaningful boundary.
- P09's historical local role inventory records 19 roles, three standard
  `pg_monitor` membership edges, no education-platform membership edges,
  `runner` as a superuser with `CREATEDB`, `CREATEROLE`, and `BYPASSRLS`, and
  four SECURITY DEFINER functions owned by `runner` in a preserved synthetic
  database. Prompt 10 did not re-query those catalogs on the shared cluster.
- Local source and disposable-cluster tests distinguish request-simulation
  principals (`education_platform_anon`,
  `education_platform_authenticated`, `education_platform_restricted`, and
  `education_platform_rls_probe_role`) from login identities and application
  RBAC records.
- Source search found no `ALTER DEFAULT PRIVILEGES` in the application
  migration SQL. In isolated `education_platform_dev`, read-only catalog
  inspection found no `pg_default_acl` rows; `public` was owned by
  `pg_database_owner`, `drizzle` and `app_security` by
  `education_platform_owner`, and `drizzle.__drizzle_migrations` by the
  non-login owner. The local `auth` fixture remained owned by the temporary
  administrator.
- Supabase/provider-managed roles and production ownership remain unverified.

### Earlier shared-cluster connection deviation

The earlier attempt made one metadata-only `psql` connection to
`postgresql://runner@127.0.0.1:55432/postgres`. It ran:

```sql
SELECT version();
SELECT current_setting('data_directory');
SELECT inet_server_addr(), inet_server_port();
```

It returned PostgreSQL 16.9, the local data-directory path, and loopback port
55432. It did not query application tables, role membership or attributes,
password hashes, migration ledgers, or database ownership, and it made no
changes. That attempt's direct connection violated the boundary even though it
was read-only.

### Earlier re-attempt API-target deviation

On 2026-11-27, `pnpm local:verify` completed its environment, seed, migration,
and seed-stability phases using explicit URLs for the isolated retry cluster.
Its API phase detected a healthy server at
`http://127.0.0.1:3001/api/v1` and reused it instead of launching the temporary
server. The process was not started by this command, and its database target
could not be established. The smoke phase issued API health/readiness, local
authentication, configuration, lifecycle create/transition, user-directory,
and realtime requests. The check reported 40/42 passing, with
`lifecycle-audit-rows` expecting at least four rows but finding zero, and
`realtime-schedule-isolation` receiving 403 instead of 200. Lifecycle cleanup
reported `institutionsRemoved=0`; realtime cleanup reported one sandbox
membership and institution removed. Since the API's database was unknown, these
results do not prove the API checks were isolated and possible state changes
cannot be ruled out. The user subsequently confirmed reviewing those possible
effects and authorized a new isolated verification. No further request was
sent to that API and its database was not inspected.

### Final user-authorized isolated verification

The final retry used a newly initialized, explicitly marked PostgreSQL 16.9
cluster under a private `/tmp/p10-role-arch-*` directory. Role provisioning
created exactly the three intended roles and the migration-to-owner `SET`
membership, then a second invocation verified them without changes. The
development and test databases were created with the designated owner; the
development auth fixture received only the documented migration-owner grants.
All 47 migrations applied through the migrator's owner assumption, and the
repeat applied 0 while skipping 47.

Before `pnpm local:verify`, the separate API port was confirmed unbound. The
verifier logged `starting a temporary API server`—not its reuse path—and later
`temporary API server stopped`. It passed **42/42 checks**, including health,
readiness, local authentication, lifecycle and directory checks, realtime
tenant checks, and cleanup. The dedicated role suite then passed **10/10** on
a separate newly marked cluster. Both final temporary clusters were stopped
and removed after their markers and target directories were verified.

## 5. Existing role architecture

The active local application remains configured through its existing
`DATABASE_URL` identity. The local launcher points at a shared `runner`
connection; P09 documents that identity as excessively privileged. The API
runtime was not switched to `education_platform_runtime`. Application roles
such as student, teacher, and administrator remain application records rather
than PostgreSQL login roles.

## 6. Target role architecture

The architecture is documented in
[`database-role-architecture.md`](database-role-architecture.md):

- `education_platform_owner`: `NOLOGIN`, `NOINHERIT`, no administrative
  attributes; owns only designated application objects.
- `education_platform_migrator`: `LOGIN`, `NOINHERIT`, no ownership or
  administrative attributes; one explicit `SET`-only membership to the owner.
- `education_platform_runtime`: reserved `LOGIN`, `NOINHERIT` identity without
  administrative attributes, ownership, or role memberships. It is not
  activated and has no application table grants in the isolated fixture.
- No separate worker role, because the current worker shares the API pool.
- No broad read-only audit login, because no row-safe consumer scope is
  established.
- `p10_cluster_admin` is a bootstrap superuser only inside each disposable
  Prompt 10 cluster; it is not an application or production role.

## 7. Final locally implemented role matrix

The full matrix, including existing state, target state, login/attribute
boundaries, ownership, memberships, consumers, local status, and production
status, is in [`database-role-matrix.md`](database-role-matrix.md). Only the
three target roles above are provisioned. Request-simulation roles,
PostgreSQL system roles, provider roles, and application authorization records
are preserved and remain separate.

## 8. Role membership and privilege hierarchy

On the verified PostgreSQL 16.9 cluster:

```text
education_platform_migrator (LOGIN, NOINHERIT)
  └─ SET only, ADMIN FALSE ──> education_platform_owner (NOLOGIN, NOINHERIT)

education_platform_runtime (LOGIN, NOINHERIT)
  └─ no membership; cannot SET ROLE to owner or migrator

request-simulation roles
  └─ NOLOGIN, non-administrative, no membership changes
```

Tests verified the membership options and rejected forbidden assumptions.
PostgreSQL 15's `NOINHERIT` compatibility branch is documented but was not
tested in this run.

## 9. Local role provisioning implementation

The separately invoked provisioner requires explicit
`DATABASE_ROLE_PROVISIONING_URL` and
`DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY`. It verifies a private,
same-user, marked temporary cluster; password-free loopback target; exact
cluster name, server address/port, data directory, administrator, version, and
database; and expected role, membership, database-owner, schema-owner, and
object-owner boundaries.

It creates only the three named roles and the one migration membership. It
does not run on app startup; delete or reassignment DDL is absent; unsafe
drift is refused instead of repaired. It preserves an unrelated sentinel
schema/table and verifies repeat provisioning both before and after fresh
migrations.

## 10. Connection identity architecture

- Runtime remains `DATABASE_URL`; no runtime cutover occurred.
- Migration remains `DATABASE_MIGRATION_URL`. The optional
  `DATABASE_MIGRATION_OBJECT_ROLE` requires an explicitly supplied migration
  URL and assumes the role on the same reserved migration session. Failure
  stops; no administrative fallback is attempted.
- Existing local migration URL/runtime URL compatibility remains when the
  optional object role is absent. Production behavior is not auto-configured.
- The repo's local `auth.users` fixture is external to the application
  migration journal. The isolated migration-owner fixture granted `USAGE` on
  `auth` and `SELECT, REFERENCES` on `auth.users` without transferring
  ownership. Equivalent provider grants are not verified.
- The workspace's standard local launcher configuration was not changed.

## 11. Security guarantees established

**IMPLEMENTED and LOCALLY VERIFIED:** role attributes, owner `NOLOGIN`, the
single migration-only `SET ROLE` edge, runtime inability to assume privileged
roles, absence of runtime database creation/table access in the isolated
fixture, fail-closed role/database/cluster/ownership checks, repeat safety,
secret-free provisioner output, preservation of unrelated sentinel objects,
and migration-object-role failure without fallback.

**NOT CLAIMED:** active least-privilege API runtime, complete table/function
grants, effective RLS, PUBLIC ACL safety, SECURITY DEFINER hardening, production
provider compatibility, or production readiness.

## 12. Positive verification results

- Fresh marked PostgreSQL 16.9 role integration: **10/10 tests passed**.
- Isolated role provisioner CLI invoked twice: the first run created the
  intended three roles and one migration-to-owner membership; the second
  verified them without changes.
- Full custom migration chain through the migration role: **47 applied, 0
  skipped**, followed by **0 applied, 47 skipped**.
- `pnpm local:env:check`: **3/3 checks passed** against explicit isolated
  targets.
- `pnpm local:verify` passed **42/42 checks** against the final isolated
  development/test databases and its own temporary API server on a dedicated
  port. Its full run covered all seven phases and shut down the temporary API.
- The separate fresh-cluster role suite passed **1 file / 10 tests**.

## 13. Negative verification results

The isolated PostgreSQL suite rejected:

- Direct login to the `NOLOGIN` owner.
- Runtime `SET ROLE` to owner or migrator.
- Runtime database creation and protected application-table access.
- Unsafe role drift and an unexpected custom cluster role.
- Wrong database, wrong marker, and mismatched cluster/data-directory targets.
- Migration role assumption failure, with the migration ledger unchanged.

The suite also confirmed that unrelated PostgreSQL system roles and the
sentinel object remained unchanged.

The first additional role-suite invocation during the final retry was run after
the three roles had already been provisioned in that same cluster. The suite
expects a fresh cluster and therefore failed its first-role-creation assertion
(all 10 tests were skipped). The command was rerun on a separate fresh marked
cluster and passed **10/10**. No product code was changed to work around this
test setup requirement.

## 14. Migration compatibility verification

- Fresh 47-migration install and repeat passed with the explicit migrator
  connection and owner assumption.
- The complete repository database integration suite passed **501 tests**,
  including migration-runner tests; fresh-test preparation also completed.
- Existing journal order, fingerprints, historical aliases, and commit-outcome
  safety were not rewritten or weakened.
- The unidentified historical fingerprint remains unresolved and its affected
  database remains upgrade-blocked.
- No migration SQL, migration journal, snapshots, or previous verification
  evidence were changed.

## 15. Full regression test results

The final successful `pnpm test` run passed **412 test files and 6,185 tests**:

| Package suite | Files | Tests |
|---|---:|---:|
| API | 188 | 3,486 |
| Database unit tests | 7 | 113 |
| Database PostgreSQL integration tests | 34 | 501 |
| Web | 183 | 2,085 |
| **Total full repository suite** | **412** | **6,185** |

The separate Prompt 10 PostgreSQL role suite adds one more test file and 10
additional passed tests; it is not included in the root-suite total. The final
fresh-cluster role integration invocation passed **1 file / 10 tests**.

## 16. Exact commands executed and outcomes

The successful commands included:

```text
pnpm --filter @education-template/database typecheck                 PASS
pnpm --filter @education-template/database test                       PASS — 7 files / 113 tests
pnpm --filter @education-template/database lint                       PASS
pnpm --filter @education-template/database run db:role-architecture:verify
                                                                       PASS — 1 file / 10 tests on fresh cluster
pnpm --filter @education-template/database run local:db:provision-role-architecture
                                                                       PASS — created, then verified
pnpm db:migrate                                                     PASS — 47 applied, then 0 applied / 47 skipped
pnpm db:seed:system and pnpm db:seed:demo                            PASS
pnpm local:verify                                                   PASS — 42/42; own API started/stopped
pnpm test                                                              PASS — 412 files / 6,185 tests
pnpm typecheck                                                         PASS
pnpm lint                                                              PASS
VITE_AUTH_MODE=local VITE_BUILD_TARGET=development VITE_API_BASE_URL=/api/v1 pnpm build
                                                                       PASS — non-blocking dependency/chunk warnings
pnpm --filter @education-template/api exec vitest run src/openapi/openapi-contract.test.ts
                                                                       PASS — 1 file / 16 tests
pnpm db:check                                                          PASS — three known timestamp-order warnings
git diff --check                                                       PASS
```

`pnpm local:env:check` passed 3/3. For the final retry, `pnpm db:migrate`
applied 47/47 migrations through the migration role; `pnpm db:seed:system` and
`pnpm db:seed:demo` established the local frozen fixture. The dedicated API
port was verified unbound immediately before `pnpm local:verify`; the verifier
started its own temporary API and passed **42/42 checks**, then stopped it.
The earlier 40/42 run on the unknown port-3001 server remains documented in
Section 4 and is not represented as isolated evidence.

Two non-final full-suite attempts were not counted as passes: one command was
stopped at its five-minute foreground timeout before a summary; a later
preflight rejected a test setup where the migration and test URLs were
identical. The corrected, isolated full-suite run above completed successfully.
The final retry's role provisioning, migration, seeds, and API checks targeted
only the marked temporary cluster. This does not establish the database target
used by the earlier reused API process.

No separate formatter command exists in the root workspace scripts; ESLint,
TypeScript, and `git diff --check` were used. `pnpm build` passed with
non-blocking Rollup annotation and large-chunk warnings from the existing web
dependency bundle.

## 17. Files created and delivered as Prompt 10 implementation

The role implementation was already present at the start of the earlier retry
(`959e0dd`). Its Prompt 10 source/test files are:

- `packages/database/src/roles/database-role-contract.ts`
- `packages/database/src/roles/database-role-contract.test.ts`
- `packages/database/src/roles/role-provisioning.ts`
- `packages/database/src/roles/provision-role-architecture.ts`
- `packages/database/tests/role-architecture.integration.ts`
- `packages/database/vitest.config.role-architecture.ts`
- `docs/database-completion/stage-03/database-role-architecture.md`
- `docs/database-completion/stage-03/database-role-matrix.md`
- `docs/database-completion/stage-03/local-role-provisioning-runbook.md`
- `docs/database-completion/stage-03/prompt-10-report.md`

The existing migration runner, its regression test, and database package
scripts were updated during the original Prompt 10 implementation.

## 18. Files modified

### Prompt 10 implementation files already present at re-attempt start

- `packages/database/src/roles/database-role-contract.ts`
- `packages/database/src/roles/role-provisioning.ts`
- `packages/database/tests/role-architecture.integration.ts`
- `packages/database/package.json`

### Status records updated after the isolated verification

- `docs/database-completion/README.md`
- `docs/database-completion/progress-tracker.md`
- `docs/database-completion/master-checklist.md`
- `docs/database-completion/findings-register.md`
- `docs/database-completion/dependency-ledger.md`

No source code, migration SQL, migration journals, snapshots, or earlier prompt
completion reports were changed during the final isolated verification.

## 19. Database environments used and isolation evidence

- Role integration and CLI checks used explicitly marked, loopback-only
  disposable PostgreSQL 16.9 clusters under private `/tmp/p10-role-arch-*`
  directories, with dynamically selected ports and no passwords. One role
  suite attempt against an already-provisioned cluster did not meet its
  fresh-cluster precondition; the final 10/10 run used a separate fresh cluster.
- The final migration, seeds, and `pnpm local:verify` run used the explicitly
  addressed, marked temporary cluster. The verifier started its own API on a
  dedicated port that was confirmed unbound beforehand.
- The final role integration suite used a separate fresh marked cluster and
  its own `education_platform_migration_probe` database.
- The earlier direct shared-cluster connection and the retry's API reuse
  deviation are detailed in Section 4. The API process's database target is
  unknown; no further requests or database inspection followed. No
  production/staging database endpoint or credential was used directly.

## 20. Temporary resources created and removed

The final local-verification cluster and separate role-suite cluster were
stopped and removed after verifying their private marker files. Their
disposable databases and fixtures were therefore removed. The API reused during
the earlier retry was not the temporary server and its database target remains
unknown; no claim is made that its data was unchanged. The user reviewed the
possible effects. The final run's own temporary API shut down cleanly.

## 21. Unresolved issues and limitations

- **HISTORICAL DEVIATIONS:** The earlier attempt made a metadata-only connection
  to a prohibited shared PostgreSQL cluster. A later retry reused an API on
  port 3001 with an unverified database target and included state-changing
  requests. The user reviewed the possible effects and authorized a fresh
  isolated retry. The earlier target and effects remain unverified; the final
  retry establishes Prompt 10's local acceptance evidence but does not erase
  either historical record.
- **DEFERRED:** API runtime still uses the prior local connection identity;
  least-privilege runtime activation and grants belong to Prompt 11.
- **DEFERRED:** PUBLIC grants and SECURITY DEFINER functions belong to
  Prompt 12.
- **DEFERRED:** final effective database privilege verification belongs to
  Prompt 13.
- **NOT VERIFIED:** provider-managed role behavior, hosted `auth` grants,
  production role creation, and production runtime/migration separation.
- **NOT VERIFIED:** PostgreSQL 15 membership fallback in a live test.
- **OPEN:** DB-SEC-001 and DB-SEC-002; effective RLS and inherited PUBLIC TEMP
  remain unverified.
- **OPEN:** historical migration fingerprint provenance; the affected
  historical database remains upgrade-blocked.
- **NOT APPROVED:** production database readiness and all production
  verification (0/19).
- **KNOWN:** `pnpm db:check` emits the three inherited timestamp-order
  warnings: `0029` and `0030` share a timestamp; `0043` follows `0042` with an
  earlier timestamp; and `0045` follows `0044` with an earlier timestamp.
  The repository's prior evidence calls these timestamp-order warnings;
  Prompt 10's supplied text calls them “timing warnings.” No migration or
  journal change was made.

## 22. Deferred work for Prompts 11–13

- **Prompt 11:** enumerate runtime queries and writes, determine minimum schema,
  table, sequence, and function grants, activate the runtime identity only
  after positive/negative coverage, remove unsafe compatibility behavior
  where approved, and test every API operation and the shared worker behavior.
- **Prompt 12:** inspect effective PUBLIC grants and harden SECURITY DEFINER
  ownership, search paths, and EXECUTE ACLs.
- **Prompt 13:** verify effective privileges with the actual restricted
  identities and complete a read/write/DDL boundary matrix.
- Stage 04 RLS/context work and Prompt 19 worker identity remain untouched.

## 23. Production verification status

**0/19 — NOT VERIFIED.** Production database readiness remains **NOT
APPROVED**. No production credentials were requested and no provider
configuration was changed.

## 24. Final Git and working-tree status

- `HEAD` at final isolated verification start: `ca5b2a9` (`main`), with a
  clean working tree.
- No Git mutation was performed.
- Final `git diff --check` passed after updating the completion and status
  records.

## 25. Prompt 11 readiness decision

**YES — Prompt 11 is eligible but has not started.** Prompt 10's local
acceptance checks passed on fresh isolated clusters, including a 42/42 runtime
verification using the verifier's own temporary API. The historical deviations
remain recorded, and the earlier API target was not inspected. Prompt 11 and
Stage 04 remain unstarted and require separate authorization.

---

PROMPT 10/40 — COMPLETE WITHIN VERIFIED LOCAL SCOPE

Verified locally: isolated role provisioning and membership boundaries,
migration compatibility, full repository regression suite, and local
application health/readiness and API checks. Historical boundary deviations
are documented; possible effects of the earlier unknown-target API run were
reviewed by the user. Production and hosted-provider behavior remain
unverified. Prompt 11 is eligible but not started; Stage 03 and Stage 04 are
not complete.
