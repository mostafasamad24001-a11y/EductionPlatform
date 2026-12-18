# Database Role Architecture — Prompt 10

## Status and scope

This document defines the role model established for Prompt 10/40. The local
role architecture is implemented and tested on disposable PostgreSQL 16.9
clusters. This does **not** implement the active API runtime cutover or the
object-level grant plan reserved for Prompt 11. Prompt 12 owns PUBLIC grants
and privileged-function hardening; Prompt 13 owns final privilege verification.
Stage 04 remains out of scope.

The role provisioner is intentionally not part of application startup or the
schema migration journal. PostgreSQL roles belong to a cluster, so provisioning
requires an explicitly marked, loopback-only disposable cluster. It refuses
the workspace's ordinary shared database port and never uses `DATABASE_URL` as
a provisioning fallback.

## Repository evidence

The design follows these source-backed behaviors:

- The API database client reads only `DATABASE_URL`. It deliberately does not
  fall back to `DATABASE_MIGRATION_URL`.
- The custom migration runner uses one reserved PostgreSQL session for its
  advisory lock, migration checks, SQL, ledger writes, and cleanup. Production
  migrations require `DATABASE_MIGRATION_URL`; local migrations retain the
  existing migration-URL-then-runtime-URL compatibility fallback when the new
  object-role option is absent.
- `DATABASE_MIGRATION_OBJECT_ROLE` is an opt-in for the custom migration
  runner only. It requires an explicit `DATABASE_MIGRATION_URL`, validates the
  role identifier, assumes the role on that same reserved session, and resets
  it before release. A failed assumption aborts the migration; it never retries
  with a more privileged identity. Drizzle Kit configuration is unchanged.
- The API's due-work worker receives the same `getDb()` handle as the API.
  There is no separate worker connection in the current server entry point.
- The namespaced `education_platform_anon`,
  `education_platform_authenticated`, `education_platform_restricted`, and
  `education_platform_rls_probe_role` identities are request-simulation or test
  principals. They are not database login identities or application RBAC
  accounts. Provisioning does not adopt, grant memberships to, or rewrite
  them.
- Student, teacher, administrator, and other domain roles remain application
  records and authorization rules. They are not PostgreSQL cluster roles.
- Prompt 09 documented 19 roles and three standard `pg_monitor` membership
  edges on the existing local cluster. It also documented that local
  `runner` is a superuser with `CREATEDB`, `CREATEROLE`, and `BYPASSRLS`, and
  that four `app_security` SECURITY DEFINER functions were owned by `runner`
  in a preserved synthetic database. Those are predecessor findings, not a
  Prompt 10 re-inventory of the shared cluster.

No hosted PostgreSQL or Supabase role catalog was inspected in Prompt 10.
Provider role behavior, production ownership, and production credentials
remain unverified.

In the isolated migrated `education_platform_dev` database, catalog inspection
found `public` owned by PostgreSQL's `pg_database_owner`, `drizzle` and
`app_security` owned by `education_platform_owner`, and
`drizzle.__drizzle_migrations` owned by `education_platform_owner`. The local
`auth` fixture remained owned by the temporary cluster administrator. Its
`pg_default_acl` catalog had no rows. A source scan also found no
`ALTER DEFAULT PRIVILEGES` statement in the application migration SQL. These
are local fixture/source findings, not evidence about a hosted provider.

## Target roles

### `education_platform_owner`

- **Purpose:** non-login owner of designated application database objects.
- **Login:** `NOLOGIN`.
- **Attributes:** no superuser, database creation, role creation,
  replication, or RLS-bypass capability; `NOINHERIT`.
- **Ownership:** may own an explicitly owner-created application database and
  objects in `public`, `drizzle`, and `app_security`. It must not own the
  external `auth` schema, unrelated databases, or unrelated schemas.
- **Membership:** no memberships. The migration executor may assume this role
  through one explicit `SET`-only membership.
- **Consumers:** only a controlled migration session after an explicit role
  assumption. Never an API or worker connection.
- **Credential source:** none; the role cannot log in.
- **Provisioning:** the guarded local role-provisioning command. Hosted
  provisioning requires a separately approved provider-specific procedure.
- **Boundary:** object ownership is not a runtime grant. PUBLIC execution,
  SECURITY DEFINER ownership, RLS bypass semantics, and the effective
  privileges of owned functions are deferred to Prompts 11–13.

### `education_platform_migrator`

- **Purpose:** dedicated login identity for controlled schema migration.
- **Login:** `LOGIN`.
- **Attributes:** no administrative capabilities; `NOINHERIT`; no object or
  database ownership.
- **Membership:** may `SET ROLE education_platform_owner`; no inheritance and
  no membership administration. No runtime, provider, or request-role
  memberships.
- **Consumers:** only the custom migration runner when both
  `DATABASE_MIGRATION_URL` and `DATABASE_MIGRATION_OBJECT_ROLE` are explicitly
  supplied.
- **Credential source:** a managed deployment secret in a future approved
  environment. The temporary local test cluster uses loopback `trust`
  authentication and sets no password.
- **Compatibility:** existing local migration behavior remains unchanged when
  the opt-in object-role variable is absent. Production is not auto-configured.

### `education_platform_runtime`

- **Purpose:** reserved login identity for normal API database operations.
- **Login:** `LOGIN`.
- **Attributes:** no superuser, `CREATEDB`, `CREATEROLE`, `REPLICATION`, or
  `BYPASSRLS`; `NOINHERIT`; no ownership.
- **Membership:** none. It cannot assume the owner or migrator role.
- **Consumers:** not yet activated by application configuration. The API
  continues to use its current `DATABASE_URL`.
- **Credential source:** a managed deployment secret after Prompt 11 approves
  a runtime cutover. No password is created or stored by Prompt 10.
- **Boundary:** detailed read/write grants and proof that every API path still
  works with them belong to Prompt 11. The role currently has no table grants
  in the isolated verification cluster.

## Other identities and their boundaries

### Worker identity

No distinct PostgreSQL worker role is created. The repository currently passes
the shared API `getDb()` client to the notification due-work worker, so a
separate login would not create a real security boundary without a code change.
Worker-specific identity and authorization tests are deferred to Prompt 19.

### Operational administrator

`p10_cluster_admin` exists only in each temporary Prompt 10 PostgreSQL cluster.
It is the disposable cluster's bootstrap superuser and is used to create the
three roles, databases, fixtures, and test snapshots. It is not an application
identity and is not a proposed production role. The role is removed with its
temporary cluster.

Hosted maintenance remains the responsibility of the database provider's
approved administrator path. Prompt 10 does not create or alter a hosted
administrator.

### Read-only verification

No broad read-only database login is created. A read-only role could still
expose sensitive application data, and this repository has no defined
row-scoped audit consumer. Prompt 13 should decide whether narrowly scoped
catalog-only verification is sufficient or whether a separately approved
identity is justified.

### Request-simulation roles

The four `education_platform_*` request/test principals documented above remain
distinct from owner, migrator, and runtime. They are expected to be `NOLOGIN`,
non-administrative, and members of no other role. Prompt 10 does not change
their RLS behavior or table grants.

### PostgreSQL and Supabase roles

System roles beginning with `pg_` and managed provider roles are not application
roles. The role provisioner accepts the normal `pg_*` catalog roles but fails
closed if it sees an unexpected non-system role. It never issues `ALTER ROLE`,
`DROP ROLE`, `GRANT`, or `REVOKE` against provider-managed identities. No
Supabase-managed role was contacted or verified.

## Role hierarchy

```text
p10_cluster_admin
  └─ temporary isolated-cluster administrator only

education_platform_migrator (LOGIN, NOINHERIT)
  └─ SET only ──> education_platform_owner (NOLOGIN, NOINHERIT)

education_platform_runtime (LOGIN, NOINHERIT)
  └─ no role memberships; object grants remain deferred to Prompt 11

education_platform_anon / authenticated / restricted / rls_probe_role
  └─ NOLOGIN request/test principals; no membership edges

student / teacher / administrator
  └─ application-level authorization records, not PostgreSQL roles
```

On PostgreSQL 16, the single membership is created with
`INHERIT FALSE, SET TRUE, ADMIN FALSE`. The executor itself is `NOINHERIT`.
Prompt 10 verifies both the catalog options and actual `SET ROLE` behavior.
For PostgreSQL 15, the provisioner uses ordinary membership syntax and relies
on the migrator's `NOINHERIT`; that compatibility branch was not exercised in
the local PostgreSQL 16.9 run.

## Ownership model

- The non-login owner is the only intended owner of newly migrated objects in
  `public`, `drizzle`, and `app_security` when the migration runner explicitly
  assumes it.
- The migrator and runtime roles must not own databases, schemas, relations,
  types, functions, or large objects.
- The owner may not own objects outside the three application schemas. The
  provisioner checks ownership in each allowlisted application database and
  refuses to perform blanket reassignment.
- `auth.users` is an externally managed identity object. A local migration
  fixture therefore grants the owner `USAGE` on `auth` and `SELECT` plus
  `REFERENCES` on `auth.users`; it does not transfer ownership. Equivalent
  hosted grants are a production dependency and are not verified.
- Existing SECURITY DEFINER functions and their PUBLIC ACLs are not rewritten
  by the role provisioner. Their hardening is reserved for Prompt 12.

## Connection identity configuration

| Responsibility | Configuration | Prompt 10 behavior |
|---|---|---|
| API runtime | `DATABASE_URL` | Unchanged. Migration credentials are not a runtime fallback. |
| Custom migration runner | `DATABASE_MIGRATION_URL` | Separate URL is required in production. Existing local fallback remains when the optional role is absent. |
| Migration object owner | `DATABASE_MIGRATION_OBJECT_ROLE` | Opt-in only; requires an explicit migration URL and assumes the named role on the reserved migration session. No fallback on failure. |
| Local cluster provisioning | `DATABASE_ROLE_PROVISIONING_URL`, `DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY` | Requires a password-free loopback URL to `postgres`, a private temporary PGDATA directory, and a matching marker, cluster name, port, version, administrator, and live server identity. |
| Test database | `TEST_DATABASE_URL` | Existing guard remains; tests use only the explicitly configured isolated test target. |

The workspace's current local launcher still uses its pre-existing shared local
`runner` connection. Prompt 10 did not activate the new runtime role or change
the launcher. This is an acknowledged local compatibility risk for Prompt 11,
not evidence of runtime least privilege.

## Security invariants

1. Role DDL is never part of normal app startup or the migration journal.
2. Provisioning requires a fresh disposable cluster proof; a loopback address
   or a disposable database name alone is insufficient.
3. The provisioner rejects default/shared ports, remote hosts, credentials in
   the provisioning URL, a non-`postgres` provisioning database, an unmarked
   or mismatched cluster, an unexpected database/role, unsafe role attributes,
   unsafe memberships, and unexpected ownership.
4. Existing safe definitions are verified, not silently repaired. Unsafe
   definitions are left intact and reported.
5. Runtime has no owner or migrator membership. Migration role assumption is
   explicit and failure is terminal.
6. No password is written, printed, or requested by Prompt 10.
7. Provider roles and production databases are not provisioned or altered.
8. Prompt 10 does not claim table-level runtime least privilege, RLS
   authorization, PUBLIC ACL safety, SECURITY DEFINER safety, or production
   readiness.

## Local verification evidence

The isolated PostgreSQL 16.9 role test creates a fresh marked cluster and
verifies safe repeat provisioning, role attributes, membership options,
forbidden assumptions, owner `NOLOGIN`, target guards, object ownership
boundaries, preservation of an unrelated sentinel object, role drift rejection,
the custom migration runner's 47-migration fresh install, and safe repeat.
See `prompt-10-report.md` for the exact commands and final results.

The local application runtime remains configured with the existing local
administrator connection for this prompt. The API health/readiness and local
behavior checks therefore verify compatibility, not runtime least privilege.

## Deferred work

- **Prompt 11:** inventory every API query/write, activate the restricted
  runtime connection, grant the required objects, remove unsafe local runtime
  compatibility where approved, and run positive/negative runtime tests.
- **Prompt 12:** inventory effective PUBLIC grants and harden SECURITY DEFINER
  ownership, search paths, and EXECUTE ACLs.
- **Prompt 13:** perform complete catalog-level permission verification using
  the real restricted identities.
- **Stage 04 / Prompt 19:** integrate trusted request context, RLS boundaries,
  and worker identity only where source behavior justifies a separate boundary.
- **Production:** verify provider role creation/ownership limitations, auth
  schema grants, credentials, TLS/pooler compatibility, and all production
  gates. Production verification remains 0/19; readiness is not approved.
