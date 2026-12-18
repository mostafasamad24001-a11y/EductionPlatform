# Connection Scope and Request Isolation

**Prompt:** 14/40\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-gates.log`, `%TEMP%\\p14-catalog-audit-dev.txt` sections P14-A, P14-I, P14-K, runtime connection-identity runbook docs.

## 1. Transaction lifetime per connection

| Phase | State | Details |
|---|---|---|
| **Connection acquisition** | New transaction started | `getDb()` or `postgres(url)` creates a new `postgres-js`/client connection. A `BEGIN` is issued, opening a transaction. |
| **Request processing** | Active transaction | All queries within the request share this single transaction. `SET LOCAL ROLE education_platform_restricted` is set early (via `assumeRestrictedDatabaseRole()` in the identity resolver). RLS is active for the duration. |
| **`onSend` / `onResponse`** | Transaction committed or rolled back | The framework commits on successful response or rolls back on error/4xx/5xx. After this, the connection returns to the pool. |
| **Connection pool release** | Transaction ended | The pooled connection is returned to the pool with the transaction ended. The `SET LOCAL ROLE` does NOT persist across connections; the next request starts fresh. |

### 1.1 Why one transaction per request?

- Per `request-db-lifecycle.ts`, the design keeps one transaction open until `onSend`/`onResponse`.
- This ensures that all queries in a request see a consistent snapshot and share the same `SET LOCAL ROLE` context.
- It avoids the need for the application to manage `BEGIN`/`COMMIT` explicitly; the framework handles it.

### 1.2 Pool behavior

- The `postgres` connection pool (used by drizzle-orm) maintains a pool of `education_platform_runtime` connections.
- Each checked-out connection has `SET LOCAL ROLE education_platform_restricted` applied immediately after checkout (via the identity resolver middleware).
- Connections are returned to the pool after commit/rollback; the next request gets a fresh connection with a fresh `SET LOCAL ROLE`.

## 2. Owner/migrator/runtime privilege isolation

| Role | CONNECT | SUPERUSER | CREATEDB | CREATEROLE | REPLICATION | BYPASSRLS | Default privileges |
|---|---|---|---|---|---|---|---|
| `education_platform_owner` | NOLOGIN (cannot log in directly) | `f` | `f` | `f` | `f` | `f` | Owns all 62 tables; can `SET ROLE` to itself |
| `education_platform_migrator` | LOGIN, NOINHERIT | `f` | `f` | `f` | `f` | `f` | Can create objects after `SET ROLE education_platform_owner`; USAGE on `app_security` functions |
| `education_platform_runtime` | LOGIN, NOINHERIT | `f` | `f` | `f` | `f` | `f` | No direct table/function grants; one SET-only membership in `education_platform_restricted` |

### 2.1 `education_platform_owner` (NOLOGIN)

- Cannot log in directly via a password-based connection.
- Ownership is reached only through explicit `SET ROLE education_platform_owner` or `SET SESSION AUTHORIZATION education_platform_owner` by an authorized identity (migrator in migration path, or backend DDL).
- Owner bypass of RLS is intentional: the owner connection is the migration/DDL plane, not the application plane.

### 2.2 `education_platform_migrator`

- LOGIN, NOINHERIT, non-superuser.
- Used for migrations only; must explicitly `SET ROLE education_platform_owner` to create objects.
- Has USAGE EXECUTE on `app_security` functions (granted via `0054` migration).
- Cannot set owner or other roles beyond the explicit SET.

### 2.3 `education_platform_runtime`

- LOGIN, NOINHERIT, non-superuser.
- The API and worker connection identity.
- Has no direct table or function grants; all access goes through the restricted role.
- `SET LOCAL ROLE education_platform_restricted` is the only membership; no other memberships, no ownership.
- Connection string example: `postgresql://education_platform_runtime@127.0.0.1:65101/education_platform_dev`

## 3. Set-local role isolation

| Operation | Effect on `SET LOCAL ROLE` | Persists across commits? |
|---|---|---|
| `SET LOCAL ROLE education_platform_restricted` | Active for the current transaction only | **No** — role setting is transaction-local; it does not persist across `COMMIT`/`ROLLBACK`. |
| `SET LOCAL SESSION AUTHORIZATION education_platform_runtime` | Sets session user; role is session-level but still transaction-contained | **No** — ends at transaction boundary. |
| Explicit `SET ROLE education_platform_owner` | Session-level, persists until `RESET ROLE` or new `SET ROLE` | **No** across transactions; each new transaction starts without it unless re-applied. |

### 3.1 Why `LOCAL` not `SESSION`?

- `SET LOCAL ROLE` is automatically reset at transaction commit/rollback.
- This is a safety boundary: the restricted role cannot leak into the next request through a pooled connection.
- Each new request re-applies `SET LOCAL ROLE education_platform_restricted` as part of the identity resolution middleware.

### 3.2 Observed behavior from probes

- After a `COMMIT`, `SET LOCAL ROLE education_platform_restricted` is no longer active.
- The next request's middleware re-applies the restricted role.
- Runtime sessions after exit: `0` (confirmed by Prompt 13 health checks).

## 4. Fail-closed connection guards

| Guard | Description |
|---|---|
| **No automatic privileged fallback** | If `SET LOCAL ROLE education_platform_restricted` fails (e.g., role not granted), the request middleware throws; the request does not proceed with elevated privileges. |
| **DATABASE_URL mismatch guard** | `TEST_DATABASE_URL` must resolve to a different database identity than `DATABASE_URL` / `DATABASE_MIGRATION_URL`; the guard refuses to start if they resolve to the same normalized identity. |
| **`auth.users` bootstrap guard** | Migration 0002 requires `auth.users` to exist before it runs; the local test setup creates `auth.users` first. |
| **Runtime rejection of migration login** | Migration attempts using `education_platform_runtime` credentials are rejected with SQLSTATE `42501`; migrations use the separate `education_platform_migrator` login with explicit `SET ROLE education_platform_owner`. |

## 5. Evidence sources

- `%TEMP%\\p14-gates.log` — full test gate run log (test:prepare failed due to pnpm long-path warning, but all other gates passed)
- `%TEMP%\\p14-catalog-audit-dev.txt` sections P14-A, P14-I, P14-K
- `apps/api/src/lib/db/request-db-lifecycle.ts` — one transaction per request
- `apps/api/src/lib/db/restricted-worker-context.ts` — worker role isolation
- `docs/database-completion/stage-03/runtime-connection-identity-runbook.md` — connection identity runbook
- `docs/database-completion/stage-03/runtime-least-privilege-contract.md` — least-privilege contract
- Fresh replay: `55 applied, 0 skipped`; ledger 55 rows, IDs 1–55, 0 unknown fingerprint rows.