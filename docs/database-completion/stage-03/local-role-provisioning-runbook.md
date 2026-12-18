# Local Role Provisioning Runbook — Prompt 10

## Purpose and limits

Use this runbook only to establish or verify the Prompt 10 role architecture
inside a newly created, disposable local PostgreSQL cluster. PostgreSQL roles
are cluster-wide: a separate disposable database inside a shared cluster is
not safe enough.

This runbook is **not** a production, staging, shared-workspace, or Supabase
provisioning procedure. Do not point it at the workspace's normal local
database, `.env` connection targets, hosted databases, or any cluster that
contains protected databases.

The provisioning script does not read `.env`, does not fall back to
`DATABASE_URL`, does not set a password, does not delete roles, and does not
run during application startup.

## Prerequisites

- A PostgreSQL 16 installation for the verified path. The implementation has
  a PostgreSQL 15 membership fallback, but that branch was not exercised by the
  Prompt 10 verification.
- A local shell with `initdb`, `postgres`, `pg_ctl`, `psql`, `python3`, and
  Node.js available.
- A private temporary directory for the new cluster. Its canonical path must
  be under the operating system temporary directory and start with
  `p10-role-arch-`.
- An unused TCP port selected dynamically. Do not use `5432` or the shared
  workspace database port.
- No production credentials. The temporary cluster's local and host
  authentication uses `trust` only because the cluster is loopback-bound,
  private, disposable, and removed after verification.

## 1. Create a new disposable cluster

Run these commands in one shell session. Do not reuse an existing `PGDATA`
directory:

```bash
set -euo pipefail
P10_PGDATA="$(mktemp -d "${TMPDIR:-/tmp}/p10-role-arch-XXXXXX")"
P10_SUFFIX="$(basename "$P10_PGDATA" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9_')"
P10_CLUSTER_NAME="p10_role_arch_${P10_SUFFIX}"
P10_PORT="$(python3 - <<'PY'
import socket
while True:
    sock = socket.socket()
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
    sock.close()
    if port not in (5432, 55432):
        print(port)
        break
PY
)"

initdb -D "$P10_PGDATA" \
  --username=p10_cluster_admin \
  --auth-local=trust \
  --auth-host=trust \
  --encoding=UTF8 \
  --no-instructions

cat >> "$P10_PGDATA/postgresql.conf" <<EOF
listen_addresses = '127.0.0.1'
port = $P10_PORT
cluster_name = '$P10_CLUSTER_NAME'
unix_socket_directories = '/tmp'
EOF

P10_PGDATA_REAL="$(realpath "$P10_PGDATA")" \
P10_PORT="$P10_PORT" \
P10_CLUSTER_NAME="$P10_CLUSTER_NAME" \
node --input-type=module - <<'NODE'
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dataDirectory = process.env.P10_PGDATA_REAL;
const marker = {
  purpose: "education-platform-role-architecture",
  disposable: true,
  clusterName: process.env.P10_CLUSTER_NAME,
  adminRole: "p10_cluster_admin",
  port: Number(process.env.P10_PORT),
  dataDirectory,
};
writeFileSync(
  resolve(dataDirectory, "role-architecture-cluster.json"),
  `${JSON.stringify(marker, null, 2)}\n`,
  { mode: 0o600 },
);
NODE
```

Start the new server in a shell/session that remains alive during verification:

```bash
pg_ctl -D "$P10_PGDATA" -l "$P10_PGDATA/server.log" -w start
pg_isready -h 127.0.0.1 -p "$P10_PORT" -d postgres -U p10_cluster_admin
```

Confirm the version and cluster identity against the values just created. Do
not continue if the address, port, data directory, cluster name, administrator,
or version differs:

```bash
psql "postgresql://p10_cluster_admin@127.0.0.1:${P10_PORT}/postgres" \
  -v ON_ERROR_STOP=1 \
  -c "SELECT current_database(), current_user, host(inet_server_addr()), inet_server_port(), current_setting('data_directory'), current_setting('cluster_name'), current_setting('server_version');"
```

## 2. Provision or verify the role architecture

The exact environment variables identify the marked temporary cluster. The
URL is intentionally password-free:

```bash
export DATABASE_ROLE_PROVISIONING_URL="postgresql://p10_cluster_admin@127.0.0.1:${P10_PORT}/postgres"
export DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY="$(realpath "$P10_PGDATA")"
export NODE_ENV=test

pnpm --filter @education-template/database run local:db:provision-role-architecture
pnpm --filter @education-template/database run local:db:provision-role-architecture
```

Expected result:

- First run creates exactly `education_platform_owner`,
  `education_platform_migrator`, and `education_platform_runtime`, plus the
  single migration-to-owner `SET` membership.
- Second run verifies the same definitions without creating duplicate roles
  or changing safe existing definitions.
- Output contains role verification status, not a URL, password, or credential.
- Any unexpected non-system role, incompatible attributes or membership,
  unexpected database owner, or unexpected object owner stops the command
  before provisioning. Do not change the provisioner to auto-repair the
  conflict.

Allowed non-template application database names are
`education_platform_dev`, `education_platform_test`, and
`education_platform_migration_probe`. If one exists, it must be owned by
`education_platform_owner`. In each existing application database, the
provisioner allows this owner to own application objects only in `public`,
`drizzle`, and `app_security`; runtime and migrator must own no objects.

## 3. Verify real PostgreSQL role and migration behavior

Run the dedicated isolated integration suite while the cluster is running:

```bash
pnpm --filter @education-template/database run db:role-architecture:verify
```

The suite creates and removes only its own
`education_platform_migration_probe` database and sentinel schema. It verifies
role attributes, memberships, rejected assumptions, target rejection,
ownership checks, unrelated-object preservation, drift refusal, and the
custom migration runner's fresh 47-migration install and repeat.

The migration runner's optional owner assumption is restricted to the custom
runner. To exercise it manually on a local database that you created inside
this marked cluster, use explicit role URLs:

```bash
DATABASE_MIGRATION_URL="postgresql://education_platform_migrator@127.0.0.1:${P10_PORT}/education_platform_dev" \
DATABASE_MIGRATION_OBJECT_ROLE=education_platform_owner \
pnpm db:migrate
```

The application runtime continues to use `DATABASE_URL`; this runbook does not
activate `education_platform_runtime` in the API.

### External identity bootstrap dependency

The supported local migration chain references `auth.users`, which is outside
the application migration journal. In a disposable local database, the
provider/bootstrap administrator must create the existing local auth fixture
without transferring its ownership, then grant the migration owner only the
needed metadata/reference access:

```sql
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);
GRANT USAGE ON SCHEMA auth TO education_platform_owner;
GRANT SELECT, REFERENCES ON TABLE auth.users TO education_platform_owner;
```

For a manual disposable development database, create the database as its
intended non-login owner, then run the SQL above as the temporary cluster
administrator:

```bash
psql "postgresql://p10_cluster_admin@127.0.0.1:${P10_PORT}/postgres" \
  -v ON_ERROR_STOP=1 \
  -c "CREATE DATABASE education_platform_dev OWNER education_platform_owner"

psql "postgresql://p10_cluster_admin@127.0.0.1:${P10_PORT}/education_platform_dev" \
  -v ON_ERROR_STOP=1 <<'SQL'
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);
GRANT USAGE ON SCHEMA auth TO education_platform_owner;
GRANT SELECT, REFERENCES ON TABLE auth.users TO education_platform_owner;
SQL
```

This fixture is not a hosted Supabase instruction. A production provider's
`auth` schema ownership and supported grant procedure remain unverified and
must be reviewed separately before any production migration identity is
configured.

## Failure handling

- **Target or marker rejection:** stop. Do not retry against another address
  using the same marker. Confirm the cluster was freshly initialized and the
  URL, data directory, port, server address, and cluster name all match.
- **Unexpected role/database/ownership:** stop and preserve the diagnostic.
  The provisioner intentionally refuses to adopt or repair the conflict.
- **Migration `SET ROLE` failure:** the migration stops before any migration
  work. It does not substitute an administrative URL. Correct only the
  isolated test fixture or obtain an explicitly approved provider procedure.
- **Migration safety failure:** preserve the schema and ledger evidence.
  Follow the existing Stage 02 migration operations runbook; never edit an
  applied migration or its hash.
- **Uncertain process result:** do not blindly retry. Reconcile the migration
  ledger and object ownership in this disposable cluster first.

## Cleanup boundary

After saving test output and the Prompt 10 report, stop only the cluster created
above, then verify the exact temporary path and marker before removing it:

```bash
pg_ctl -D "$P10_PGDATA" -m fast -w stop
case "$P10_PGDATA" in
  "${TMPDIR:-/tmp}"/p10-role-arch-*) ;;
  *) echo "Refusing cleanup outside the Prompt 10 temporary directory" >&2; exit 1 ;;
esac
test -f "$P10_PGDATA/role-architecture-cluster.json"
rm -rf -- "$P10_PGDATA"
```

This cleanup command is for the exact temporary directory initialized by this
runbook. Never substitute a workspace path, shared data directory, or path
copied from `.env`.

## Prohibited environments

Do not use this provisioner or runbook against:

- The shared local PostgreSQL cluster or any pre-existing cluster.
- Production, staging, a protected database, a remote host, or a hosted
  Supabase/PostgreSQL service.
- A database URL copied from application `.env` configuration.
- An unmarked temporary database inside another cluster.
- A cluster whose data directory, port, server address, cluster name, or
  administrator cannot be independently confirmed.

No production execution procedure is approved by this document.
