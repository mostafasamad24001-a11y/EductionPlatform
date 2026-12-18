# Database Architecture Contract

**Evidence date:** 2026-11-26 (Asia/Baghdad)  
**Scope:** Source-backed local architecture for the Database Completion Program.  
**Production readiness:** NOT APPROVED. Hosted infrastructure and effective
production privileges were not inspected.

## 1. Executive contract

This repository is a pnpm monorepo with a Fastify API, a Vite/React web
application, a shared contract package, and a PostgreSQL/Drizzle database
package. PostgreSQL schema and security are not represented by Drizzle alone:
SQL migrations own policies, functions, triggers, and two intentional Phase 8
tables. The custom migration runner owns migration execution. The API owns
request authentication and application authorization, while an existing
database Claim Bridge is not currently called from ordinary API request paths.

The current API opens one lazy process-wide `postgres.js` pool through
`packages/database`; API requests and the optional due-work worker share it.
The migration runner uses a separate migration URL and reserved PostgreSQL
session. Tests select a distinct guarded local database. Future restricted
runtime roles, per-request trusted transaction context, and effective RLS in
normal API execution are requirements, not established runtime facts.

## 2. Technology inventory

| Component | Declared/source contract | Observed local or installed version | Production version |
|---|---|---|---|
| PostgreSQL | PostgreSQL protocol/database | Local server and client 16.9; isolated test target reported 16.9 | NOT VERIFIED |
| Drizzle ORM | `packages/database` schema/query layer | 0.45.4 installed | NOT VERIFIED |
| Drizzle Kit | Schema tooling and metadata generation | 0.31.11 installed | Not applicable to hosted runtime; production tooling NOT VERIFIED |
| PostgreSQL driver | `postgres` / postgres.js | 3.4.9 installed | NOT VERIFIED |
| API framework | Fastify | 5.12.6 installed | NOT VERIFIED |
| Runtime | `.nvmrc` pins Node 24.16.0; workspace engine applies | Node 24.22.3 | NOT VERIFIED |
| Package manager | Root `packageManager` pins pnpm 9.15.4 via Corepack | `corepack pnpm --version` 9.15.4; shell and nested `pnpm` 10.26.1 | NOT VERIFIED |
| Database tests | Vitest, package scripts | Vitest 5.0.5 installed | Not applicable |
| Migration tooling | Drizzle metadata plus custom journal-order runner | `packages/database/migrate.mjs` | NOT VERIFIED |
| Supabase | Optional hosted auth/storage providers and future readiness manifest | Source integration exists; no hosted project contacted | NOT VERIFIED |

Installed package values are the versions present in this workspace at the
evidence date; they do not establish a deployed version. The shell/nested pnpm
version differs from the Corepack pin. This is an environment reproducibility
observation, not a reason to upgrade packages within Prompt 04.

## 3. Repository ownership map

| Path | Actual responsibility |
|---|---|
| `apps/api` | Fastify routes/services, identity verification and application authorization, API database singleton, notification due-work worker |
| `apps/web` | Vite/React client and browser-side auth/API integration; no database schema or direct PostgreSQL ownership |
| `packages/database` | Drizzle definitions, SQL migrations and journal metadata, migration runner/configuration, database client, security helpers, storage provider abstraction, seeds, test helpers and database tooling |
| `packages/shared` | Shared validation schemas, API contracts and common types; no database connection or schema authority |
| `infra/supabase` | Declarative readiness manifest for a potential hosted Supabase configuration; it does not prove that hosted resources exist or are configured |

### Canonical ownership matrix

| Object category | Canonical source | Implementation owner | Verification method |
|---|---|---|---|
| Drizzle tables and columns | `packages/database/src/schema/**` and schema exports | Database package maintainers | Drizzle schema tests, `db:check`, isolated live catalog comparison |
| SQL-owned application tables | Migrations 0038/0039; ownership registry in `packages/database/src/security/tenant-ownership.ts` | Database package maintainers | Ownership registry test and live migration/RLS integration tests |
| Foreign keys, unique and CHECK constraints | Migration SQL (with related Drizzle declarations where represented) | Database package maintainers | Migration review, schema check and targeted integration tests |
| Indexes | Migration SQL and Drizzle declarations where represented | Database package maintainers | Schema check, catalog evidence and later workload-based verification |
| RLS policies | Versioned SQL migration files | Database package maintainers | Restricted-role tests and later complete policy audit |
| Security functions and triggers | Versioned SQL migration files | Database package maintainers | Migration review, catalog inspection and restricted-role regression tests |
| PostgreSQL roles | `packages/database/src/security/request-roles.ts`, `restricted-role.ts`, `prepare-rls-role.ts` and operator provisioning | Database/security owners; cluster roles are outside ordinary database migrations | Read-only role/grant catalog checks and isolated least-privilege tests |
| Migration execution order and hashes | `packages/database/drizzle/meta/_journal.json`, `packages/database/migrate.mjs`, alias file and `drizzle.__drizzle_migrations` | Database package migration tooling | `db:check`, fresh installation and representative upgrade verification |
| Migration snapshots | `packages/database/drizzle/meta/**` | Drizzle Kit metadata, reviewed with SQL migrations | Snapshot/journal consistency checks; snapshots are not a complete security-object inventory |
| Shared application contracts | `packages/shared` and API route schemas | API/shared package owners | Typecheck, API contract tests and OpenAPI verification |

### SQL-owned exceptions

`attendance_alerts` and `attendance_risk_policies` are intentional SQL-owned
Phase 8 tables introduced by migrations 0038/0039. Their migration history has
no corresponding Drizzle snapshots. Adding ordinary Drizzle declarations
without reconciling the migration/snapshot history could cause `db:generate` to
propose duplicate table creation. `tenant-ownership.test.ts` explicitly
documents these two tables as the only schemaless exceptions; source tests
currently verify 60 Drizzle table declarations and a 62-entry ownership
registry. Keep these exceptions as documented ownership, not presumed drift.
Future changes must verify their migration, grants and RLS compatibility
without converting them automatically.

### Historical discovery counts and separate local observations

The earlier discovery audit recorded the following historical inventory. These
values are preserved as historical evidence, not asserted as fixed targets:

| Historical audit measure | Historical count |
|---|---:|
| Application tables | 62 |
| Columns | 596 |
| Primary keys | 62 |
| Foreign keys | 157 |
| Unique constraints | 9 |
| CHECK constraints | 165 |
| Indexes | 246 |
| Unique indexes | 176 |
| RLS-enabled tables | 59 |
| RLS policies | 225 |
| Functions (audit scope) | 16 |
| Triggers | 2 |
| SQL migration files | 47 |
| Migration journal entries | 47 |
| Migration snapshots | 35 |

The Prompt 03 local catalog inspection separately observed 62 public tables,
59 RLS-enabled tables, 225 policies, one public-schema function, two
public-schema triggers, and 47 distinct applied migration hashes/rows on its
isolated target. “16 functions” came from a broader historical audit scope,
whereas “one function” is explicitly the public schema; do not compare them as
like-for-like totals. Prompt 04's new database was created from the 47 current
migration files; read-only post-suite verification again observed 62 public
tables, 59 RLS-enabled tables, 225 policies, one public-schema function, two
public-schema triggers, and 47 of 47 distinct migration hashes. The four
`education_platform_*` roles were non-login and lacked SUPERUSER, CREATEDB,
CREATEROLE, BYPASSRLS and REPLICATION attributes, had no membership edges to or
from one another, and owned no user relations in the test database. The local
`runner` role was superuser and owned the prepared objects; it remains an
elevated preparation/test identity, not a runtime security proof. Full target
identity and query output are recorded in the Prompt 04 report.

The current tenant-ownership source test asserts 62 registered tables:
51 `DIRECT_TENANT`, five `TRANSITIVE_TENANT`, one `TENANT_ROOT`, one
`IDENTITY_GLOBAL`, one `PLATFORM_GLOBAL`, and three `SYSTEM_CATALOG`. This is an
ownership registry, not a one-to-one RLS-policy count. The historical
discovery's 56 institution-scoped RLS tables and the local 59 RLS-enabled
tables include a different object classification.

## 4. Migration architecture

- SQL migrations are under `packages/database/drizzle/`; the journal is
  `packages/database/drizzle/meta/_journal.json`; snapshots are under
  `packages/database/drizzle/meta/`.
- The current source contains 47 SQL migration files, 47 journal entries and
  35 snapshots.
- `packages/database/migrate.mjs` runs in journal order, computes SHA-256
  fingerprints, records applied hashes in `drizzle.__drizzle_migrations`,
  and skips already recognized hashes or an explicitly mapped legacy hash.
- `packages/database/migration-hash-aliases.mjs` currently maps one observed
  legacy hash to `0041_notification_retry_scheduling`; aliases are narrow and
  must not be generalized without evidence.
- Migration execution uses `DATABASE_MIGRATION_URL` when configured. Local
  execution may fall back to `DATABASE_URL`; production requires the dedicated
  migration URL, a remote PostgreSQL target and TLS.
- The runner acquires a session advisory lock on a reserved postgres.js
  connection, and each migration runs in a transaction with its ledger insert.
  Keep advisory locking and transaction control on the same pinned session.
- The runner uses one connection and disables prepared statements. Its lock and
  pinned-session behavior require a direct or session-pooled connection; a
  transaction-mode pooler is not established as compatible for migrations.
- API startup does not run migrations. Migration execution, ordinary runtime,
  test preparation, and recovery remain separate operations.

Known Stage 02 handoff items remain open: timestamp ordering warnings for
0030/0029, 0043/0042 and 0045/0044; the journal numbering gap from 0033 to
0035; and a historical development database fingerprint not represented by a
current migration. Do not assume the unknown fingerprint is migration 0034.
Prompt 04 did not repair or further investigate these items.

## 5. Current connections and transaction boundaries

### Observed connection ownership

| Workload | Current owner and connection behavior |
|---|---|
| Normal API | `apps/api/src/lib/db/database.ts` lazily creates one process singleton through `createDatabase`; all ordinary API modules obtain `getDb()` |
| Pool/client | `packages/database/src/client/database-client.ts` wraps postgres.js and Drizzle; configured values include pool maximum (default 10), idle timeout (30s), connection timeout (10s), optional lifetime and statement/lock/idle-transaction timeouts |
| API shutdown | Fastify close calls `closeDb()` to drain the process pool |
| Worker | Optional due-work worker is started after API listen and receives the same `getDb()` handle; shutdown stops worker before closing Fastify/database resources |
| Test API | Under Vitest, API DB environment is redirected to guarded `TEST_DATABASE_URL`; ordinary `DATABASE_URL` remains the distinct local guard target |
| Database tests | `getTestDb()` requires the guarded local test URL and confirmation value |
| Migrations | Separate node process/runner with `DATABASE_MIGRATION_URL`, its own single reserved session and advisory lock |
| Maintenance | Local database scripts use an explicit purpose and safe-target guard; no hosted maintenance connection was used here |

Transaction boundaries are business-operation-specific. Source contains
explicit transactions for multi-row academic enrollment/year rollover,
attendance, assignments and attempts, grade workflows, notification
persistence, and content/file metadata lifecycle. This is not a contract to
wrap every HTTP request in one transaction. External email and object-storage
effects are not atomically committed with PostgreSQL; flows persist lifecycle
states and must handle retries/reconciliation explicitly.

### Pooler compatibility limits

Runtime `USE_PREPARED_STATEMENTS` defaults to enabled and may be set false for
transaction-mode poolers that do not support prepared statements. Runtime
production URLs require verified TLS (`sslmode=disable` is rejected). Those
source rules alone do not verify any particular provider or hosted pooler.
Transaction-local context settings used by the security helpers are different
from session-level migration advisory locks. Before a hosted pooler is
approved, verify its mode, role switching, transaction locality, prepared
statement behavior, timeouts, cancellation and connection budget against the
actual configuration.

## 6. Current security architecture

### Application authorization

The API first verifies an identity through its configured provider, maps the
external subject to an application user, checks active membership and
institution context, then applies capability/RBAC and resource-level rules.
These application checks remain required even when database RLS is present.
Examples such as student ownership, teacher offering scope, grade release,
assessment visibility, support-note privacy, file authorization and platform
administration are not replaced by a generic tenant RLS predicate.

### Roles and RLS

Source names the request roles `education_platform_anon` and
`education_platform_authenticated`, the restricted role
`education_platform_restricted`, and the test/security probe role
`education_platform_rls_probe_role`. The request roles model PostgreSQL request
semantics, not application RBAC. The restricted-role provisioner documents a
NOLOGIN principal without elevated attributes, no owned relations or role
membership, with grants derived from ownership/exposure registries. Its
presence and source design do not by themselves establish the privileges of
the API's normal connection.

Historical discovery classified 56 directly or transitively institution-scoped
RLS tables, one identity-scoped `application_users` table, two platform-related
RLS-enabled tables without ordinary policies, and three system reference
tables without RLS. Safe local metadata during the baseline observed 62 public
tables, 59 with RLS enabled and 225 policies. These counts describe distinct
scopes and are not a claim that all RLS policies enforce the same behavior.
Effective production grants, role ownership, `FORCE ROW LEVEL SECURITY`,
normal API runtime RLS and hosted data are NOT VERIFIED.

### Claim Bridge and trusted context gap

`packages/database/src/security/claim-bridge.ts` accepts minimized
`VerifiedDatabaseClaims` from an identity verifier; it never verifies a token
or trusts a raw bearer token. It can map an external subject through
`application_users.auth_user_id`, validate an active application user,
membership and institution, write transaction-local claims/context, set a
request role with `SET LOCAL ROLE`, then hand off the transaction with normal
commit/rollback semantics. Errors fail closed. Existing bridge tests cover its
helpers. A source search found no ordinary API call site invoking the bridge;
`getDb()` remains a shared pool abstraction. Thus `DB-SEC-001` stays open and
the repository does not establish effective RLS in ordinary API request
execution.

The future trusted path is:

```text
verified token → server-mapped identity → active membership/institution
→ restricted transaction → transaction-local trusted claims/context
→ RLS + database constraints → application-authorized operation
```

Client-provided user, membership or institution identifiers are only requests
for context until the server validates them. Context must clear on transaction
completion and rollback; no privileged fallback may be used if setup fails.
The application must continue enforcing fine-grained resource authorization.

### Platform and identity bootstrap boundaries

Platform administration is not blanket access to tenant academic records.
Platform-scoped operations need separate, narrow authorization and execution
paths. Identity mapping, account/membership discovery, institution selection,
invitation acceptance and platform-admin discovery can occur before a full
tenant context exists; future implementation needs explicit restricted
bootstrap paths rather than a universal privileged client. These are future
requirements, not changes made in Prompt 04.

The historical local database/test connection used `runner`, which is elevated
(including SUPERUSER/BYPASSRLS and table ownership). It is suitable only for
explicit local preparation and tests that require administrative setup. It is
not evidence of normal-runtime isolation and must not become a security
workaround.

### Proposed responsibility matrix for Stage 03

These are responsibility categories, not approval to create a set of new
PostgreSQL roles. Prompt 10 owns final role design and reuse decisions.

| Responsibility | Required access (target) | Prohibited access (target) | Future verification |
|---|---|---|---|
| Migration authority | Explicit DDL and migration ledger operations, controlled per operation | Routine request serving or unrelated cluster administration | Migration-only principal, exact grants, fresh/upgrade and lock tests |
| API runtime | Minimum data operations required by approved APIs | SUPERUSER, BYPASSRLS, ownership, role/database/schema creation, unrestricted migration access | Actual login attributes, ownership, grants and API integration |
| Restricted tenant execution | Approved tenant tables and security helpers under RLS | Cross-tenant bypass, arbitrary DDL, privileged fallback | Direct restricted-role positive/negative tests |
| Identity bootstrap | Narrow identity/membership lookup and necessary invitation flows | Broad academic-table access | Pre-tenant-context flow tests |
| Platform administration | Narrow platform metadata/actions explicitly authorized | Automatic unrestricted tenant academic access | Platform-only boundary tests |
| Background worker | Only durable delivery/lease tables and operations it needs | Inherited tenant claims or broad tenant access without a validated identity | Worker role, claim behavior, leasing and restart/retry tests |
| Maintenance | Explicit bounded maintenance/recovery operations | Normal request-serving credentials | Audited operation-specific capability and target guard |
| Test preparation | Create/prepare disposable local test resources | Production/staging targets or uncontrolled shared database mutation | Target guard, database identity and isolated test evidence |
| Restricted security testing | Controlled local impersonation/probe privileges, separated from runtime | API runtime use or production activation by default | Role attributes, grants, cleanup and scope tests |

## 7. Worker persistence and storage boundary

The due-work/notification worker shares the API database client. Source-backed
processing stores delivery intent/attempt and reminder state in PostgreSQL,
uses row locking with `FOR UPDATE SKIP LOCKED`, and tracks leases with token
and expiry fields to support restart/retry behavior. The worker is system-wide;
it must not inherit ordinary tenant-user claims without source-backed identity
and authorization. Worker-specific restricted access is deferred to Stage 04
and the persistence/concurrency work in Stage 06.

PostgreSQL owns application metadata, ownership, lifecycle, and authorization
state. Object bytes are handled through `packages/database/src/storage/`'s
provider abstraction, using local filesystem storage or a configured Supabase
private-storage provider. Upload/read access is represented by short-lived
signed capabilities; a PostgreSQL transaction cannot atomically commit an
external object-store action. Existing pending-upload lifecycle and cleanup
windows therefore require explicit idempotency and reconciliation. No live
storage provider was contacted.

## 8. Current vs. proposed architecture

### Diagram A — current observed architecture

```mermaid
flowchart LR
  Browser["Browser client (apps/web)"] -->|HTTP + verified identity token| API["Fastify API (apps/api)"]
  API --> Auth["Provider verifier + app identity, membership, RBAC/resource checks"]
  Auth --> DBAPI["getDb(): one lazy process pool"]
  DBAPI -->|DATABASE_URL| PG[("PostgreSQL")]
  Worker["Optional due-work worker"] -->|same getDb() pool| DBAPI
  API -. "Claim Bridge exists; no ordinary request call site found" .-> Bridge["packages/database Claim Bridge"]
  API --> Storage["Storage provider abstraction"]
  Storage -->|metadata/lifecycle| PG
  Storage --> Bytes["Local filesystem or configured Supabase object storage"]
  Migrator["Custom migration runner"] -->|DATABASE_MIGRATION_URL; reserved session + advisory lock| PG
  Tests["Vitest/API and DB tests"] -->|guarded TEST_DATABASE_URL| PG
```

The diagram represents source-level ownership. The hosted Supabase endpoint,
production role, pooler and production schema are not verified.

### Diagram B — proposed secure runtime architecture (not implemented)

```mermaid
flowchart LR
  Token["Request token"] --> Verify["Trusted API identity verifier"]
  Verify --> Map["Map external subject to active application identity"]
  Map --> Membership["Authorize active membership + institution + capability"]
  Membership --> Tx["Open transaction on restricted runtime connection"]
  Tx --> Claims["Apply minimized trusted claims + validated tenant context locally"]
  Claims --> Role["SET LOCAL approved restricted request role"]
  Role --> RLS["RLS + constraints as database defense in depth"]
  RLS --> Data["Only authorized rows/operations"]
  Data --> AppCheck["Retain application resource-level checks"]
  AppCheck --> Result["Return authorized result"]
  Tx -. "commit / rollback clears transaction-local state" .-> Clean["No pooled context leakage"]
  Verify -. "identity/bootstrap path only" .-> Bootstrap["Separate narrowly authorized bootstrap operations"]
  Verify -. "platform-only path" .-> Platform["Platform operations do not imply tenant-wide access"]
  Worker["Worker: separate restricted capability; no user claims by default"] --> WorkerDB["Only required durable-work tables"]
  Migrator["Migration authority: explicit controlled command"] -. "not runtime" .-> Schema["Schema changes under migration journal"]
```

This target is a design contract. The API integration, final roles, grants,
RLS audit and pool isolation are still assigned to later prompts.

### Diagram C — environment separation

```mermaid
flowchart TB
  Dev["Development: local-only DATABASE_URL"] --> Guard["Local environment checks"]
  Guard --> Test["Disposable integration tests: distinct TEST_DATABASE_URL"]
  Test --> Migrate["Canonical test preparation: local create + migrations + system seed"]
  Fresh["Fresh migration rehearsal: future disposable target"] --> Migrate
  Upgrade["Historical upgrade rehearsal: future synthetic state"] --> Migrate
  Restricted["Security verification: isolated role provisioning and RLS tests"] --> Test
  Restore["Restore rehearsal: future new disposable target only"] --> Test
  Staging["Staging: not verified/configured by Prompt 04"] -. "separate approval + explicit target" .-> Production["Production: not contacted; future authorized verification"]
  Dev -. "never implicit fallback for tests" .-> Test
  Production -. "no local test or restore writes" .-> Restore
```

## 9. Environment and production boundary

See [Database Environment Contract](database-environment-contract.md) for the
canonical environment matrix, supported variables, precedence, safe test
allocation, and secret classifications. The repository also contains
`infra/supabase/readiness-manifest.json`, a declarative future readiness
contract. Its presence is not a live Supabase configuration.

`docs/database-backup-restore.md` documents provider-neutral procedures and
synthetic/local restore guidance. The inherited audit recorded local synthetic
restore exercises as historical evidence, but the runbook explicitly states
that backup/restore automation and provider schedule/storage/retention are not
configured. No fresh restore rehearsal occurred for Prompt 04. There is no
current production backup coverage evidence, approved RPO/RTO, or verified
object-storage recovery. Production backup/recovery and storage retention are
Stage 08 responsibilities; staging, production connectivity and effective
hosted security remain NOT VERIFIED and are tracked independently.

## 10. Cross-stage responsibility

| Future stage | Architectural responsibility | Required foundation |
|---|---|---|
| Stage 02 | Migration integrity and upgrade safety | Schema/migration ownership, journal/hash and safe test contract |
| Stage 03 | Database roles and least privilege | Current role inventory and proposed responsibility matrix |
| Stage 04 | RLS and API integration | Trusted-context, bootstrap, platform and connection-isolation contract |
| Stage 05 | Relational and historical integrity | Schema ownership and application/database responsibility boundaries |
| Stage 06 | Concurrency and durable persistence | Transaction, worker, file metadata and retry boundaries |
| Stage 07 | Database performance | Query and connection architecture; measured workloads |
| Stage 08 | Backup, recovery and retention | Database/object-storage boundary and explicit recovery requirements |
| Stage 09 | Integration and quality | Complete environment/security contracts and restricted runtime tests |
| Stage 10 | Independent final audit | Persistent evidence from all prior stages |

## 11. Architecture verification limits

- The source map, versions, table ownership, migration mechanism, API singleton,
  Claim Bridge behavior, worker wiring, storage abstraction and transaction
  examples are source-verified.
- Local PostgreSQL 16.9 catalog observations apply only to the explicitly
  isolated test target used in the documented verification.
- The local `runner` role is elevated; tests using it do not independently
  establish ordinary API runtime RLS.
- The 62-table/59-RLS-table/225-policy observation is local and should not be
  conflated with historical discovery counts at different times or scopes.
- No production schema, privileges, backups, storage, pooler or Supabase
  configuration was inspected.
- Do not run destructive schema synchronization. A discrepancy is an intended
  exception only when supported by current source/tests/migration ownership;
  it is confirmed drift only after compatible source and live metadata
  comparisons; otherwise retain it as historical or unverified.

## 12. Future schema-change and drift contract

Before any separately authorized database-object change, record:

1. Canonical source and migration owner.
2. Affected tables, relationships, constraints, indexes and security objects.
3. Security, tenant-boundary and application authorization implications.
4. Existing-data compatibility and required data repair/backfill, if any.
5. Fresh-installation behavior.
6. Upgrade behavior from representative supported states.
7. Required regression and failure/retry tests.

No persistent object may exist only in a manually modified local database.
Version-controlled schema/migration sources must reproduce the approved
change.

Classify future source-to-database differences explicitly:

| Classification | Minimum evidence |
|---|---|
| Intentional exception | Documented owner, rationale, migration provenance and source/test coverage (as for the two SQL-owned tables) |
| Historical compatibility | Identified prior behavior/hash and evidence explaining why the current representation differs |
| Confirmed schema drift | Same-scope comparison of current canonical source/migration intent with safe live metadata, with the discrepancy reproduced and no intentional exception |
| Unverified discrepancy | Insufficient, mismatched-scope or historical-only evidence; preserve as open and do not repair destructively |

Drizzle definitions, SQL-owned objects, migration-generated objects, local
catalogs and unknown production schemas are separate evidence sets. Never use
destructive schema synchronization to force them into agreement.

