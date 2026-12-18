# Deployment Guide — Education Platform

Operations documentation for Release Hardening V1 Phase P4 (plan §28, §46, §47).
Provider-neutral: hosting, TLS, and process-manager choices are `PLAN INPUT` slots (plan §81) and are never asserted as configured.

Related runbooks:

- Backup and restore: [`database-backup-restore.md`](database-backup-restore.md)
- Rollback and recovery: [`rollback.md`](rollback.md)
- Authoritative phase contracts: [`../RELEASE-HARDENING-PLAN.md`](../RELEASE-HARDENING-PLAN.md)

## 1. Topology

Three deployable pieces:

| Piece | Source | Build output | Runtime |
|---|---|---|---|
| Web SPA (static artifact) | `apps/web` | `dist/` (`tsc -b && vite build`) | Any static file server (PLAN INPUT) |
| API (Node service) | `apps/api` | `dist/` | `node dist/server.js` (Node >= 20, pinned locally by `.nvmrc` = 24.16.0) |
| Database | PostgreSQL | — | Replit development package: PostgreSQL 16; production major/provider not selected |

There is no Dockerfile, compose file, or infrastructure-as-code in this repository. The API serves no static files (JSON only); the web artifact must be served by a separate static host. The API's process manager (systemd, container orchestrator, PaaS, etc.) is a `PLAN INPUT` decision (plan §81 item 2).

```
DEPLOYMENT PROVIDER: NOT YET FROZEN
```

No hosting platform, process manager, TLS terminator, static host, or edge is selected (plan §81 items 1–3). Nothing in this document describes a configured or recommended provider; every provider-specific step is a `PLAN INPUT` slot for the operator.

## 2. Environment Contract

The API server entry (`apps/api/src/server.ts`) resolves the workspace-root `.env` **before** configuration validation through `apps/api/src/config/local-env.ts`: it fills only keys that are not already set and never overrides the process environment, so `NODE_ENV=production node dist/server.js` with no file present behaves exactly as before. A missing file is a normal condition, not an error (production images ship none). In production, set all API keys through your process manager / orchestrator. The web build reads the same root `.env` through `envDir` (`apps/web/vite.config.ts`) and inlines only `VITE_*` values at build time; the database CLIs resolve the file from their own module location, never from the current working directory.

Modes (`NODE_ENV`): `production` = strict fail-fast validation at startup; `development` = current defaults preserved; `test` = neutral (no new required keys).

| Key | Used by | Production rule | Default / notes |
|---|---|---|---|
| `NODE_ENV` | API | optional mode selector | `development` behavior when unset |
| `API_HOST` | API | optional | `0.0.0.0` |
| `API_PORT` | API | optional, integer 1–65535 | `3001` |
| `API_CORS_ORIGIN` | API | **required**; production requires a public HTTPS origin and rejects loopback hosts; startup aborts naming the key (fail-closed, no wildcard) | dev default `http://localhost:5173` |
| `LOG_LEVEL` | API | optional | `info` (validated against the pino level set) |
| `AUTH_MODE` | API | optional; production rejects `local` and must use the hosted identity provider | defaults to `supabase` |
| `AUTH_LOCAL_JWT_SECRET` | API | development-only secret; never a production auth fallback | supplied through the workspace secret bridge or a local secret store |
| `API_DOCS_ENABLED` | API | optional; production docs are off unless explicitly enabled | non-production defaults are documented in the API configuration |
| `DATABASE_URL` | API runtime | **required at startup** | Runtime-only connection string; production requires a remote PostgreSQL host and verified TLS; never logged |
| `DATABASE_MIGRATION_URL` | `db:migrate`, `drizzle.config.ts` | **required for production migrations** | Separate migration-only connection; use a direct or session-mode endpoint, never a transaction-mode pooler; local tooling may fall back to `DATABASE_URL` |
| `DATABASE_POOL_MAX` | API runtime | optional | `10` (existing postgres.js default); set against provider connection cap and instance count |
| `DATABASE_IDLE_TIMEOUT_SECONDS` | API runtime | optional | `30`; close idle pooled connections |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | API runtime | optional | `10`; bound connection attempts |
| `DATABASE_MAX_LIFETIME_SECONDS` | API runtime | optional | unset unless the target provider requires connection recycling |
| `USE_PREPARED_STATEMENTS` | API runtime | optional | `true` by default; set `false` only for a confirmed transaction-mode pooler |
| `DATABASE_STATEMENT_TIMEOUT_MS` | API runtime | optional | unset by default so legitimate reports and bulk operations are not cut off |
| `DATABASE_LOCK_TIMEOUT_MS` | API runtime | optional | unset unless a provider/workload-specific value is verified |
| `DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS` | API runtime | optional | unset until provider/pooler compatibility is confirmed |
| `SUPABASE_URL` | API (identity, content storage) | **required at startup** | dev/test may defer until first use |
| `SUPABASE_SERVICE_ROLE_KEY` | API (content storage) | **required at startup** | secret — never logged, never committed |
| `SUPABASE_STORAGE_BUCKET` | API (content storage) | optional | `content` |
| `STORAGE_PROVIDER` | API (private content storage) | production requires `supabase`; local filesystem provider is rejected | development may use `local` |
| `STORAGE_LOCAL_ROOT` | API (local file storage) | development-only | `.local-storage` when unset |
| `STORAGE_LOCAL_SIGNING_SECRET` | API (local file storage) | development-only secret; do not use for production storage | must be supplied when local storage requires signed URLs |
| `VITE_API_BASE_URL` | web (build time) | production requires an absolute HTTPS URL without credentials, query, or fragment; the app throws at runtime if missing or invalid | dev fallback `http://localhost:3001/api/v1` |
| `VITE_SUPABASE_URL` | web (build time) | required — web throws when absent; production must use HTTPS | set at build |
| `VITE_SUPABASE_ANON_KEY` | web (build time) | required — web throws when absent | set at build |
| `VITE_AUTH_MODE` | web (build time) | hosted builds must use the hosted auth provider; production builds reject `local` unless they are explicitly marked as the native development build | local development only |
| `VITE_BUILD_TARGET` | web (build time) | `development` is reserved for the native development sync flow; never set it for a release build | unset for ordinary web builds |
| `RATE_LIMIT_ENABLED` | API request protection | defaults on; production startup rejects `false` | `true` |
| `RATE_LIMIT_GENERAL_MAX`, `RATE_LIMIT_AUTH_MAX`, `RATE_LIMIT_MUTATION_MAX`, `RATE_LIMIT_EXPENSIVE_MAX`, `RATE_LIMIT_REALTIME_MAX`, `RATE_LIMIT_STORAGE_MAX` | API request protection | optional positive safe integers; malformed, zero, negative, fractional, exponent, and unsafe values fail startup | defaults are listed in §7 |
| `RATE_LIMIT_GENERAL_WINDOW_MS`, `RATE_LIMIT_AUTH_WINDOW_MS`, `RATE_LIMIT_MUTATION_WINDOW_MS`, `RATE_LIMIT_EXPENSIVE_WINDOW_MS`, `RATE_LIMIT_REALTIME_WINDOW_MS`, `RATE_LIMIT_STORAGE_WINDOW_MS` | API request protection | optional positive safe integers in milliseconds; malformed, zero, negative, fractional, exponent, and unsafe values fail startup | `60000` for each policy |
| `RATE_LIMIT_TRUST_PROXY` / `RATE_LIMIT_TRUST_PROXY_HOPS` | API | proxy trust is off by default; enabling it requires a verified hop count from 1 to 16 | set only after the selected host's proxy chain is verified |
| `TEST_DATABASE_URL` | test suites only | never set in production | must resolve to a **different**, loopback-local, non-production database than `DATABASE_URL` |
| `DB_TEST_CONFIRMATION` | test suites only | must equal `development` to run DB tests | safety guard (fail-closed) |
| `WEB_PORT` / `CAPACITOR_BUILD_TARGET` / `REPLIT_DEV_DOMAIN` | local development tooling | development-only; never release origins | used only for local server/sync behavior |
| `NOTIFICATION_PROVIDER_MODE` | API notification delivery | `fake` is development/test only; production rejects it | production defaults to `disabled`; local/test default to deterministic fakes |
| `EMAIL_PROVIDER` | API application-notification email | `disabled` or `resend`; unknown values fail startup | `disabled` |
| `RESEND_API_KEY` | API application-notification email | server secret; required only when `EMAIL_PROVIDER=resend` | unset |
| `EMAIL_FROM_ADDRESS` | API application-notification email | required and validated only when `EMAIL_PROVIDER=resend`; use a verified sender domain | unset |
| `EMAIL_PROVIDER_TIMEOUT_MS` | API application-notification email | optional integer from 1000 to 20000; values are never exposed | `10000` |
| `NOTIFICATION_WORKER_ENABLED` | API background worker | optional boolean; production defaults on, development/test default off | mode-dependent; explicit `false` in production logs a warning |
| `NOTIFICATION_WORKER_POLL_INTERVAL_MS` | API background worker | optional integer from 1000 to 300000 | `15000` |
| `NOTIFICATION_WORKER_BATCH_SIZE` | API background worker | optional integer from 1 to 100 | `25` |
| `SMOKE_API_BASE_URL` / `SMOKE_WEB_URL` | read-only smoke script | execution-only; supply the deliberate target at test time | not application runtime configuration |
| `PLATFORM_ADMIN_APPLICATION_USER_ID` | explicit admin seed command | seed-only; never set as deployment configuration | supplied only when an authorized local seed is run |
| `EDU_TEMPLATE_LOAD_ENV_PROBE` | database test harness | test-only | used by isolated environment-loading tests |
| `SESSION_SECRET` | Replit local-development secret bridge | secret input for local auth only; not a client value or production identity-provider replacement | mapped to `AUTH_LOCAL_JWT_SECRET` by the workspace adapter |
| `REPLIT_DEPLOYMENT` / `REPLIT_DEV_DOMAIN` | Replit platform integration | platform-owned; never treat a preview host as a production origin | used only to distinguish deployment/preview behavior |

Rules:

- This table consolidates the owning validators (`apps/api/src/config/env.ts`, `apps/api/src/ratelimit/config.ts`, and `apps/api/src/modules/notification-delivery/due-work.worker-config.ts`) — **do not create a second, divergent source of environment logic**. The key list with non-secret samples lives in `.env.example`.
- The server `AuthProvider` verifies the selected provider's bearer token before resolving the stable subject through `application_users.auth_user_id`. That value is not the application user primary key; there is no email fallback, automatic linking, or just-in-time academic-user creation.
- In local development, `AUTH_MODE=local` uses the allowlisted local personas and does not need Supabase auth credentials. Hosted auth is selected explicitly; merely having `SUPABASE_URL` does not switch a local app to hosted auth.
- The browser Supabase client uses only `VITE_SUPABASE_ANON_KEY` and memory-only session storage. The service-role key is server-only for storage operations and is never an authentication credential.
- Google and Apple sign-in credentials/callbacks, real Supabase provider connectivity, and production email delivery are not provisioned or verified by this repository setup; do not represent them as production-ready until they are configured and tested externally.
- Resend sends application notification email only. Supabase Auth remains responsible for password reset, verification, and authentication email; provider credentials and sender identity are server-side only.
- Error messages name the affected key only — never values, never connection strings.
- API responses under `/api/` default to `Cache-Control: private, no-store, max-age=0`; route-level directives are preserved only when they already include `no-store`.
- Production web CSP `connect-src` is derived from the exact HTTPS origins in `VITE_API_BASE_URL` and `VITE_SUPABASE_URL`; malformed/insecure values are not added. Vite preview uses this policy. A selected static host must still emit the same policy as a response header; no provider-specific header manifest is committed.
- Production password-reset requests omit browser-derived `redirectTo`; the Supabase project's verified Site URL and redirect allowlist must be configured externally. Development retains its local reset route.
- Production web startup rejects non-HTTPS or non-origin Supabase URLs. Capacitor builds default to no bridged debug logs; only the explicit native development sync marks them as development.
- Release environment classification: browser/native public values are the `VITE_*` client settings and app identifiers; server secrets are `DATABASE_URL`, `DATABASE_MIGRATION_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and local-only signing secrets; migration, seed, smoke, test, and development variables must not be bundled into client assets. This table and `.env.example` contain names/contracts only, never secret values.
- Apple App Site Association and Android asset-links files are intentionally absent until the official domain, iOS team/app identifiers, and Android signing fingerprint are known. A production static host must serve real `.well-known` files before any SPA fallback is enabled.
- Static hosting must serve existing asset and `.well-known` paths as real files (or 404), and apply SPA fallback only to application routes; it must never serve `index.html` as a fabricated association file.
- The Vite development and preview servers now return `404` for missing `.well-known`, manifest/service-worker, and extension-based static-resource paths while keeping extensionless application routes on the SPA fallback. The production static host must implement the same exclusions. No PWA manifest, service worker, or offline cache exists in the current app, so PWA behavior is **N/A** and private API/auth data has no service-worker cache.
- Runtime uses only `DATABASE_URL`; elevated migration credentials are not a runtime fallback. Production migration processes do not load the local root `.env`, require `DATABASE_MIGRATION_URL`, use TLS certificate/hostname verification, and hold a PostgreSQL advisory lock on one reserved connection. The migration endpoint must preserve that session (direct or session mode).
- Production connection defaults are bounded and configurable: pool max `10`, idle connection timeout `30s`, connect timeout `10s`. The driver opens connections on demand (no minimum pool setting). The API does not impose a global statement or transaction timeout by default, which avoids arbitrarily terminating long reports; optional server-side timeout variables require workload and pooler validation before production use.
- Pool sizing is an operator calculation, not a guessed deployment setting: API instance count × `DATABASE_POOL_MAX`, plus migration/other connections, must fit below the selected provider’s connection limit. The project’s production project, region, connection mode, role, and exact limit remain unprovisioned and are not inferred here.
- The current Drizzle journal contains three historical non-monotonic `when` values (entries 0030, 0043, 0045); `drizzle-kit check` reports them as warnings. Do not rewrite applied migration timestamps in place: the custom `db:migrate` runner is canonical, serializes through a session advisory lock, and applies journal entries in their recorded order using content hashes. Do not use Drizzle Kit’s built-in migrator for production.
- The Replit local development database currently authenticates the app as `runner`, which is a superuser with `BYPASSRLS`. This is a host-provided development limitation only; do not use that role in a deployed environment. Production must use a dedicated runtime role that is not superuser, does not bypass RLS, and does not own non-`FORCE ROW LEVEL SECURITY` tenant tables. The production role remains unverified until the provider project is provisioned.
- Root `.env` is the canonical **local** environment file (git-ignored, never a production mechanism). It carries the split-database contract: `DATABASE_URL` is the development target; `TEST_DATABASE_URL` + `DB_TEST_CONFIRMATION` are the test target. `pnpm local:env:check` fails closed unless both are present, loopback-local, non-production, and resolve to **different** databases; `pnpm local:db:prepare` creates, migrates and seeds the development database (including the `auth` schema prerequisite of §3).
- CI materializes a root `.env` with **two distinct databases** on its ephemeral PostgreSQL service (plan §44) — development and test are never the same target, and no CI value is ever pointed at a shared or production database.

## 3. Prerequisites for the Target Database

1. A PostgreSQL-compatible target. The workspace development package is PostgreSQL 16; production major version/provider is not selected and must be verified against the migrations before deployment.
2. A dedicated database and role with rights to create schema/tables (the migration runner owns DDL).
3. The identity-provider `auth` schema with an `auth.users` table must exist. Migration `0002_sweet_ricochet` adds a foreign key `application_users.auth_user_id → auth.users.id`, and migrations `0005`/`0019` also reference `auth.users`. On Supabase-managed databases this schema exists by default; on any other PostgreSQL you must provision it (or your identity provider's equivalent) **before** running migrations. The repository's own migration tests provision it the same way (`packages/database/tests/announcements-migration.db.test.ts`).
4. No other external schema/extension prerequisite is recorded here. Public tables and the `drizzle` tracking schema are created by the migration set. RBAC seed data is delivered through migrations; derive current table and permission sentinels from the release's verified database, not historical counts.

## 4. Deployment Workflow (plan §47)

Ordered steps; each step's failure stops the rollout.

### 4.0 Preflight — clean release input and migration preparation

Complete every item before step 1. Any `NO` stops the rollout.

| # | Preflight check | How |
|---|---|---|
| 1 | **CI-validated source revision.** A real deployment candidate must have authoritative CI evidence according to the approved release policy (plan §67). | `CI EVIDENCE: <run id / link>`. Current repository status: `REMOTE CI EVIDENCE: MISSING` — the local CI-equivalent passes, but no remote run exists yet. **The current tree is not deployment-authorized.** |
| 2 | Correct Node version | `node -v` matches `.nvmrc` (`24.16.0`) |
| 3 | Correct pnpm version | `pnpm -v` matches root `packageManager` (`9.15.4`, corepack) |
| 4 | Frozen lockfile install | `pnpm install --frozen-lockfile` exits `0` |
| 5 | Static gates green | `pnpm run typecheck`, `pnpm run lint`, `pnpm run build` all exit `0` |
| 6 | Schema gates green | `pnpm run db:check` exits `0` (`Everything's fine`) |
| 7 | No schema drift | `pnpm run db:generate` → `No schema changes, nothing to migrate` |
| 8 | Migration inventory reviewed | source journal currently has **47** entries, latest `0047_assignment_attachments_rls`; compare the target database with the exact release being deployed (`packages/database/drizzle/meta/_journal.json`) |
| 9 | Target environment confirmed | `NODE_ENV=production` for the API host; the intended database selected — **verify the target, do not guess** |
| 10 | Database credentials configured | `DATABASE_URL` (and `DATABASE_MIGRATION_URL` if used) present in the process environment of the migration step. **Never print `DATABASE_URL`.** |
| 11 | Backup requirement satisfied | a backup exists from before the first migration run of this release — see [`database-backup-restore.md`](database-backup-restore.md) section 2 |

1. **Build artifacts** on the pinned toolchain (`.nvmrc` = 24.16.0, `packageManager` pins pnpm 9.15.4):

   ```bash
   pnpm install --frozen-lockfile
   VITE_API_BASE_URL=https://<api-host>/api/v1 \
   VITE_SUPABASE_URL=https://<project>.supabase.co \
   VITE_SUPABASE_ANON_KEY=<anon-key> \
   pnpm run build
   ```

   Output: `apps/api/dist/`, `apps/web/dist/`. `pnpm run typecheck` and `pnpm run lint` should be green before build (they are CI gates).

2. **Provision/verify the database** (prerequisites in section 3), then run migrations as a **single one-off step before rolling the new API** — never as a side effect of app startup:

   ```bash
   DATABASE_MIGRATION_URL=<connection-string> pnpm --filter @education-template/database run db:migrate
   ```

   Exit-code contract (plan §43): exit `0` only if every pending migration succeeded; on failure the runner logs `FAIL <tag>` with a sanitized error, stops immediately (no further files are applied), and exits `1`. Treat any non-zero exit as a deployment failure and follow [`rollback.md`](rollback.md) / fix-forward. Re-running is idempotent (applied migrations are hash-skipped).

3. **Set production environment keys** (section 2) and start the API. A missing/invalid production key aborts startup with an error naming the key — that is a fail-closed feature, not a crash.

4. **Verify health endpoints:**

   - `GET /api/v1/health` → `200 {status:"ok", timestamp, version}` — process liveness only, no database dependency. Use for liveness probes (orchestrators must not couple liveness to the database).
   - `GET /api/v1/health/ready` → `200 {status:"ready", timestamp}` when `SELECT 1` succeeds within the bounded timeout, otherwise `503 {status:"unavailable"}` (never 500). Use for readiness/routing probes.

5. **Serve the web artifact** from the static host (PLAN INPUT) with the header responsibilities in section 6.

6. **Run the smoke check** against the live deployment (exit `0` required):

   ```bash
   SMOKE_API_BASE_URL=https://<api-host>/api/v1 \
   SMOKE_WEB_URL=https://<web-host> \
   node scripts/smoke.mjs
   ```

   Checks (plan §50): `/health` 200 `ok` + version; `/health/ready` 200 `ready`; `/platform/administrators` without credentials → 401; optional web root → 200 HTML containing `id="root"`. Read-only: no writes, no credentials, no database access. Any failure prints the named check and exits `1`.

7. **Record the artifact version** in the release checklist entry (the checklist itself is documented in plan §51 and produced by Phase P5).

### 4.1 Migration ownership and concurrency

- **MIGRATION OWNERSHIP:** migrations are applied by **one explicit release/operator step** (`db:migrate`, step 2 above) — never by API startup, never by a web build, never by a test run. No API process migrates on boot.
- **SINGLE MIGRATION EXECUTOR:** run one explicit `db:migrate` invocation per release, against one target database. Cooperating instances of this repository's runner serialize on a PostgreSQL advisory lock held by one reserved connection. The lock does not serialize external tools that ignore it, so retain one designated release executor and do not overlap release jobs.
- CI applies migrations only to its own ephemeral `postgres:18` service database (plan §44/§45) — never to a shared database.

### 4.2 Migration failure contract

```
db:migrate exits non-zero
  → the release step FAILS and the rollout STOPS here
  → the new API revision is NOT rolled out (no blind continuation)
  → the operator reads the named failing tag (FAIL <tag>: <sanitized error>)
  → the operator inspects the partial state (the runner guarantees that
     nothing after the failing migration was applied)
  → decide: fix-forward migration  or  restore per rollback.md
```

A non-zero exit is never ignored, retried in a loop, or "worked around" by re-running until it passes.

### 4.3 Post-migration verification (before rolling the API)

1. `db:migrate` exited `0`.
2. Journal complete — compare the target database against the exact release's `packages/database/drizzle/meta/_journal.json`. At this repository revision the source journal has 47 entries; a full-current-schema target should have 47 distinct migration hashes and include the SHA-256 of `0047_assignment_attachments_rls.sql` (`5f37f84a47172fd999114381d622060f0dce35e5ea2f258e80227ce9f7c7f267`). The no-op migration re-run count is release-specific.
   - **Never use `id`/`created_at` ordering to identify the latest migration.** The table stores no `tag` column (`id, hash, created_at` only; tags live solely in `_journal.json`), and row order is insertion order, not journal order — the Phase-4 validation database itself shows row `id = 21` carrying the hash of `0002_sweet_ricochet`. Verify by hash, not by position.
3. Verify permission, role-mapping, table, and RLS sentinels against the release-specific baseline recorded from a verified disposable database. Do not reuse older hard-coded counts from historical plan material.
4. Once the API is up: `GET /api/v1/health` → 200 and `GET /api/v1/health/ready` → 200 (readiness proves the database path).

The previous hard-coded journal and table counts came from an older repository snapshot. Re-derive every database sentinel from the release's migration journal and a verified disposable database before using this procedure; the dedicated test-database checks were skipped for this inventory.

Database security model (living note): row ownership classes live in `packages/database/src/security/tenant-ownership.ts`; every non-tenant table carries an explicit exposure decision in `packages/database/src/security/global-exposure.ts`. Derive current table counts and grants from the verified release schema. Tenant-isolation guarantees are covered by `direct-tenant-rls.db.test.ts`, `transitive-tenant-rls.db.test.ts` and `global-identity-security.db.test.ts`.

Claim compatibility (Phase 1, migration 0025, living note): the database **never verifies JWT signatures** — `request.jwt.claims` is a trusted-claims channel written only after a trusted gateway (Supabase Auth, PostgREST, or the local API verifier) has already verified signature, issuer, audience and expiry; the trusted claim bridge (`packages/database/src/security/claim-bridge.ts`) is the only supported writer, and it never accepts a raw bearer token. The `role` claim carries **database request semantics only** (`authenticated` | `anon`, provisioned as the NOLOGIN roles `education_platform_authenticated` / `education_platform_anon`) — never application RBAC; unknown or missing roles, claims/session role mismatches, and payloads above 16384 bytes all fail closed to no identity and no tenant scope. Subject mapping goes through `application_users.auth_user_id` (migration 0021); there is no `auth.uid()`. Proven by `postgrest-claim-compatibility.db.test.ts` and the API's `claim-bridge.live-db.integration.test.ts`.

These are read-only checks — no production writes are required to verify a migration.

### 4.4 Startup, origin agreement and graceful shutdown

- **Fail-closed startup:** with `NODE_ENV=production` the API validates its configuration before listening; a missing/invalid key aborts with an error naming the key (never the value).
- **Origin agreement (required):** the deployed Web origin must be **exactly** the origin configured in `API_CORS_ORIGIN`. They are two halves of one contract — deploying `https://app.example.com` while `API_CORS_ORIGIN` still says `http://localhost:5173` produces a broken app; setting `API_CORS_ORIGIN=*` is rejected by validation in every mode. **Never "fix" a CORS deployment failure with a wildcard** — correct the configured origin instead. CORS is not authentication.
- **Graceful shutdown:** on the process manager's stop signal (`SIGINT`/`SIGTERM` on POSIX-style runtimes) the API drains once: log → `app.close()` (closes the database pool) → exit `0`; a close failure logs and exits `1`; a 10 s force-exit timer prevents a hung drain; a second signal exits immediately. Give the process at least that grace period before killing it. How the hosting platform delivers the stop signal is provider-specific (`PLAN INPUT`) — this document makes no claim about any provider's signal behavior.

### Bootstrap notes

- Roles/permissions/mappings: created by migrations (section 3, item 4). Verify sentinels against the release baseline after migration; do not reuse historical counts.
- Platform administrator bootstrap is a separate, environment-gated CLI: `pnpm --filter @education-template/database run db:seed:platform-admin` (requires its own env gate; 0 rows by default in test data). Never run seed CLIs as part of automated rollout.

## 5. Health, Logging, Observability (decision record)

- Logging: structured pino logs, level from `LOG_LEVEL` (default `info`), request IDs via `x-request-id`, with automatic redaction of `authorization`/`cookie` headers and `set-cookie` responses. Production emits a small fixed number of application log lines plus Fastify per-request lines.
- The only telemetry in-repo is structured logs + request IDs + the readiness probe. No metrics/error-tracking SDK exists and none may be added without an explicit vendor decision (`PLAN INPUT`, plan §81 item 5). Integration points, when a vendor is chosen later: Fastify `app.log` error hook, the central error handler, and the shutdown fatal path.
- Errors returned over the wire are locked by regression tests: unknown errors → generic `500` without stack/message; missing token → `401` with its error code.

## 6. Edge, TLS, Headers, CSP (responsibilities)

Set by the API on every response (application layer, fixed set):

- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: no-referrer`
- `X-Frame-Options: DENY`
- `Cross-Origin-Opener-Policy: same-origin`
- `Cross-Origin-Resource-Policy: same-site`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`

Edge / static-host responsibilities (`PLAN INPUT`, plan §81 items 1 and 3):

- TLS termination and `Strict-Transport-Security` (HSTS) are owned by the edge — the app never sends HSTS.
- Static-host response headers for the web artifact (including any HSTS and caching policy).

**Content-Security-Policy — application builder plus host responsibility** (plan §17). The web preview derives an exact `connect-src` from configured HTTPS API/Supabase origins. The selected production static host must emit the generated policy as a response header; no host has been chosen, so that edge configuration remains external:

- `default-src 'self'`
- `script-src 'self'` — locale/RTL bootstrap is the external `apps/web/public/locale-boot.js` file
- `connect-src 'self'` + only the exact HTTPS API and Supabase origins configured for the web build; no wildcard
- `img-src 'self' data: blob:`
- `frame-ancestors 'none'`

Pre-enforcement checklist: confirm the selected static host emits the same generated policy; audit inline styles / evaluate `style-src-attr`; verify Supabase auth redirect flows (`detectSessionInUrl`) still pass; test the deployed SPA end-to-end. The repository preview policy is enforced, but this does not configure a production edge.

**Source-map policy** (plan §34): API `dist/` emits `.js.map` files build-side only — the API serves no static files, and any file-serving proxy in front of `dist/` must exclude `*.map` (source disclosure). The production web build keeps Vite source maps off (default).

## 7. Post-Deployment Verification (smoke)

`scripts/smoke.mjs` (Node built-ins only, zero dependencies) is the required post-deployment gate and the final step of both deployment and rollback:

```bash
SMOKE_API_BASE_URL=https://<api-host>/api/v1   # required
SMOKE_WEB_URL=https://<web-host>               # optional
node scripts/smoke.mjs
```

Exit `0` = all checks passed; exit `1` = a named check failed (printed to stderr). The script performs only `GET` requests against the target deployment's own URLs.

Smoke is **read-only by contract** (plan §50). It must never:

```
grant or revoke Platform Admin · create users · create institutions ·
publish announcements · create assignments · release grades ·
modify attendance · any POST/PUT/PATCH/DELETE · any credential use ·
any database access from the smoke runner
```

Missing `SMOKE_API_BASE_URL`, a non-http(s) URL, an unreachable base, a wrong status/body, or an unguarded route that returns anything other than `401` are all **mandatory failures** (exit `1`, check named). No secret value is ever printed.

**Configuration prerequisite for the `401` check:** the identity guard requires `SUPABASE_URL` to be set — without it the guard throws while building the expected-issuer value and the guarded route answers `500`, which smoke correctly treats as a failure. Production deployments always set it (§2), but a non-production preview used for smoke must set it too.

## 8. Backup / Rollback

- Backup and restore drill: [`database-backup-restore.md`](database-backup-restore.md) (schedule, storage, and retention are `PLAN INPUT` — plan §81 item 4).
- Rollback and forward-fix: [`rollback.md`](rollback.md).

## 9. Seeds, Bootstrap and Dangerous Commands

Four categories of "seed-like" data exist and they are **not** interchangeable.

| Category | What it is | When it runs |
|---|---|---|
| **Migration-embedded RBAC** | roles, permissions and role mappings arrive inside migrations `0007`/`0013`/`0019`/`0020` | automatically with `db:migrate` (that is why a migrated database is permission-seeded without a separate step) |
| **Canonical system seed** | `pnpm --filter @education-template/database run db:seed:system` — idempotent (`ON CONFLICT DO NOTHING`) re-declaration of the same system data | operator/maintenance action; **not** part of a normal deploy |
| **Platform Admin bootstrap** | `pnpm --filter @education-template/database run db:seed:platform-admin` — environment-gated CLI creating the first platform administrator | explicit operator bootstrap only |
| **Test fixtures / DB test suites** | synthetic data and scratch databases used by `db:test` and the API suite | development + CI only |

- **PLATFORM ADMIN BOOTSTRAP: SEED / CLI ONLY.** There is no HTTP bootstrap endpoint, and none may be added.
- **automatic Platform Admin seed during every deploy: NO.** Bootstrap is an operator action, not a rollout step.
- **Never instruct a production deployment to run test fixtures.** `TEST_DATABASE_URL` / `DB_TEST_CONFIRMATION=development` are development/CI guards and must stay unset in production.

**Dangerous-command audit (searched this phase):** the workspace scripts contain **no** `db:reset`, `db:drop`, `db:push`, `truncate`, or `wipe` command. The only destructive-looking script is `clean` (`rm -rf dist`), which deletes build output only.

```
NEVER USE IN PRODUCTION:  DROP TABLE / DROP SCHEMA / TRUNCATE / DELETE FROM
                          on application data, editing or deleting
                          packages/database/drizzle/** or rows in
                          drizzle.__drizzle_migrations, running DB test
                          suites against a shared/production database,
                          pointing TEST_DATABASE_URL at production
```

This document makes no production-readiness claim (plan §63).

## Phase 12 — Prompt 1: Production infrastructure inventory

**Result: COMPLETE for the repository inventory and development boundary.** This is not a production-readiness claim; no production deployment, database migration, DNS change, cloud resource, storage bucket, OAuth provider, mobile push configuration, or secret value was created or changed.

**Phase 11 prerequisite:** source-backed development work is complete. Physical-device validation is unavailable in this environment, and production-only setup remains deferred at the user's direction.

**Master Architecture reconciliation:** **SKIPPED AT THE USER'S DIRECTION.** No comparison or approval against the missing Master Architecture source is claimed.

| Area | Current repository evidence | Production status |
|---|---|---|
| Web | Vite SPA builds as a separate static artifact. | Static host, official domain, TLS termination, and edge headers are unselected — **BLOCKED**. |
| API | Fastify/Node service; `/health` is liveness and `/health/ready` checks the database. | Hosting provider, process manager, public API origin, and deployment region are unselected — **BLOCKED**. |
| Build toolchain | Repository pins Node `24.16.0` and pnpm `9.15.4`; this Replit session runs Node `24.22.1` and pnpm `10.26.1`. | Reconcile the release build image/CI with the checked-in pins before deployment — **BLOCKED**. |
| Database | Replit development package is PostgreSQL 16. The source migration journal currently has 47 entries, latest `0047_assignment_attachments_rls`. | Production provider, major version, connection/pooling mode, and migration target are unselected — **BLOCKED**. |
| Authentication | Local auth is for development; Supabase Auth/JWT verification is the hosted path in the code. Only the `VITE_*` URL/anon-key variables are intended for the browser. | The production Supabase project and callback origins are unselected. Server-only service-role configuration remains outside the client — **BLOCKED**. |
| File storage | Local development uses `.local-storage`; production startup requires the private Supabase provider and defaults to bucket `content`. See [production private file storage](./production-storage.md) for the bucket and signed-link contract. | The private bucket and exact CORS origins still need provisioning in the chosen production project; no live project or bucket was accessed — **DEFERRED**. |
| Realtime | Authenticated tenant-scoped SSE over HTTP; the current fan-out hub is in-process memory. | Multi-instance delivery/fan-out design is not selected — **BLOCKED**. |
| Push notifications | No APNs/FCM push delivery is implemented; the app uses in-app notifications. | **N/A** for this prompt. |
| Domain, TLS, and app links | Only development origins are present; no official production domain was supplied. | DNS, TLS provider, iOS Universal Links, Android App Links, and callback URLs are not guessed — **MISSING**. |
| Environment and secrets | Production config is fail-closed. Server variables include database and Supabase credentials; client build variables are `VITE_API_BASE_URL`, `VITE_AUTH_MODE`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY`. | No production values exist in this inventory, and none were created. Staging topology is also unconfirmed — **BLOCKED**. |
| CORS/CSP | API CORS uses configured `API_CORS_ORIGIN` plus the two existing Capacitor origins; API headers and web CSP are implemented. | Static-host header/CSP configuration and exact allowed origins depend on the unselected hosts/domains — **BLOCKED**. |
| Backup and rollback | Provider-neutral operator guides exist; backup/restore automation, destination, schedule, retention, and recovery targets are not configured. Runbooks now identify release-specific migration and data sentinels instead of stale numeric pins. | Production backup service and restore drill remain deferred — **DEFERRED**. |

The source-backed topology is therefore only a design baseline: **static web artifact + separate Fastify/Node API + PostgreSQL + private object storage**. It is not an approved production deployment plan. Target providers/domains and multi-instance realtime behavior remain release decisions intentionally deferred by the user, not blockers to continuing development. Production storage provisioning remains deferred; no production database or storage project was accessed.

## Phase 12 — Prompt 6: Repository-side readiness

**Result: COMPLETE for source-repository and development checks only.** This is not a production deployment or readiness certification.

- Production API CORS origins and web API URLs now fail closed unless they use HTTPS; loopback API CORS origins are rejected in production.
- Unbounded proxy trust is rejected; a positive hop count is required before enabling proxy trust.
- API responses default to private, non-cacheable handling.
- Web preview CSP uses only the configured HTTPS API and Supabase origins. Production password-reset redirects no longer trust the active browser hostname.
- Production web builds reject local demo authentication by default. The native development sync path is explicitly marked as development.
- Migration documentation now matches the runner's session-held advisory lock and clarifies that external migration tools do not participate in it.
- Provider selection, production secrets, DNS/TLS, static-host headers, Supabase Site URL/redirect configuration, CI release evidence, production migrations, backup/restore, and app-store signing remain **DEFERRED-EXTERNAL**. They require provider/domain/operator inputs and are outside the development environment.
- Master Architecture comparison is **SKIPPED per user request; not assessed**.

## Phase 12 — Prompt 7: Security and operations hardening

This section records repository-backed behavior only. It is not a production
deployment certification. The threat reference is [`../threat_model.md`](../threat_model.md).
The Master Architecture comparison remains **SKIPPED per user request**.

### Topology and honest limits

- Current source topology: static Vite web artifact, Fastify API, PostgreSQL,
  private object storage, Supabase Auth verification, and authenticated
  tenant-scoped SSE.
- The production host, region, provider projects, domains, and number of API
  instances are not selected. Do not claim HA, provider failover, or
  multi-instance safety.
- Route rate limits and the Realtime hub are process-local. The global limiter
  has a bounded 5,000-key local cache; named route-policy state is capped at
  5,000 active entries and rejects new buckets with 429 rather than evicting
  active security state. These limits are not shared between instances.
- APNs/FCM push delivery is not implemented; canonical in-app notifications
  are the only notification delivery path.

### Request and resource boundaries

Current default limits in `apps/api/src/ratelimit/config.ts`:

| Policy | Budget | Key |
|---|---:|---|
| General API | 300 / minute | Trusted client IP |
| Auth-sensitive | 20 / minute | Trusted client IP |
| Mutations | 60 / minute | Verified principal |
| Expensive reads/downloads/reports | 30 / minute | Verified principal |
| Realtime connections | 10 / minute | Verified principal |
| Storage operations | 30 / minute | Verified principal, or peer IP for capability-only local routes |

The global limit applies before route authentication. Local persona login and
local refresh/logout use the auth-sensitive policy. Hosted Supabase login,
password-reset, verification, and OAuth abuse controls are provider-side and
cannot be verified until a production project is selected. Do not interpret
rate-limiting as authorization.

- Production proxy trust is disabled unless explicitly configured with a
  positive hop count. The actual proxy chain is unselected; do not enable
  forwarded-header trust until it is verified at the host.
- The server uses Fastify's bounded default JSON body parser. Academic file
  content uploads use short-lived signed storage capabilities (maximum 50 MiB
  per content object); support attachments are limited to 5 MiB and the
  source-defined allowlist. Storage object uploads are not proxied through an
  unbounded API buffer.
- Report routes require authorized tenant/offering scope and bounded
  pagination. Synchronous CSV exports are limited to 1,000 rows, 128 columns,
  100,000 cells, 4,096 bytes per cell, and 5 MiB total output. An over-limit
  report is rejected; it is not silently truncated.
- Explicit expired-upload cleanup is dry-run by default, limited to at most
  500 database-tracked pending records per call, and deletes no ready academic
  files or untracked bucket objects. No automatic or bucket-wide purge is
  configured.

### Database and outage behavior

- API runtime pool defaults: maximum 10 connections per process, 30-second idle
  timeout, and 10-second connection timeout. Pool max is configurable from 1 to
  100; do not choose a production value until host/database connection budgets
  and instance count are known. Statement and transaction timeouts remain
  unset by default pending workload/provider validation.
- Readiness performs a bounded `SELECT 1` and reports 503 on failure; liveness
  is process-only. The readiness wait is 2 seconds; it bounds the probe
  response but does not cancel the underlying database query.
- Runtime uses only `DATABASE_URL`; migrations require their separate
  migration credential in production and hold the advisory lock on one
  reserved session. A failed migration stops rollout; recovery is forward-fix
  or an explicit isolated restore, never automatic production down-migration.
- Tenant/RLS, concurrency, report/export, and database behavior have existing
  repository integration tests. No production database saturation, private
  production data, or real provider-outage test is authorized or claimed here.

### Backup, recovery, secrets, and incidents

- The local synthetic restore drill recorded in
  [`database-backup-restore.md`](database-backup-restore.md) validated the
  restored schema, RLS/policies, functions/triggers, and a restricted-role
  access sentinel. This is not evidence of a configured production backup.
- Production backup provider, schedule, retention, PITR, storage-object backup,
  and actual restore destination are **DEFERRED-EXTERNAL / UNKNOWN** until
  selected and verified. Database backups do not include private storage
  objects. Recovery expectations for academic files must be decided with the
  selected provider before release.
- RTO and RPO are **UNDEFINED BY SOURCE**. No SLA or zero-data-loss claim is
  made. Actual single points of failure include the unselected single database,
  object-storage, and auth providers; API instance count is also unselected.
- Normal secret changes use environment/deployment configuration, not source
  edits: replace the secret in the provider secret store, roll/restart affected
  services, verify health/readiness and the affected flow, then revoke the old
  credential. Provider key-overlap and rotation steps are external operator
  procedures; never copy secret values into this repository.
- Incident order: contain exposure or unsafe writes; preserve logs/audit
  evidence; rotate/revoke affected credentials; restore only into an isolated
  target; validate schema, RLS, authorization, and domain sentinels; then make
  a controlled recovery decision. Do not downgrade TLS, fail open on identity,
  or retry non-idempotent mutations blindly.
- Existing runbooks: [deployment and graceful shutdown](deployment.md),
  [backup/restore](database-backup-restore.md), [rollback and forward-fix](rollback.md),
  and [private storage recovery boundaries](production-storage.md). DNS/TLS,
  provider outages, OAuth credentials, push credentials, and provider-side
  alerting require external provider selection and remain deferred.

### Operational status

Repository-side hardening for this prompt includes bounded route-policy memory
and regression tests for its saturation behavior. Dependency, SAST, and
privacy/dataflow scans found no findings in this run. No Redis, queue,
monitoring vendor, migration, or runtime dependency was added. Production
multi-instance rate-limit sharing, provider-backed restore, production secret
rotation, and live outage/load drills remain **DEFERRED-EXTERNAL**. See Prompt 8
for the final integrated closure gate; do not start it automatically.

Local verification for this prompt: `pnpm local:verify` passed 42 checks. Four
isolated PostgreSQL restore drills have now matched local source sentinels; the
latest also passed all 42 checks against the restored database.
On a separate restored local copy, a bounded report/API workload passed twice:
30/30 HTTP requests returned 200 in each round at concurrency 5. The rounds
covered readiness, local authentication, report catalog/offering, grades,
attendance, assignments, assessments, literal-special-character searches, and
grade/attendance CSV exports. P95 was 67.0 ms and 60.8 ms; maximum latency was
81.5 ms and 61.2 ms. Missing tenant context returned the expected 400. This is
local synthetic validation, not a production capacity or availability claim.
The complete workspace `pnpm test` passed: API 176 files / 3,306 tests,
database unit tests 5 files / 88 tests, database integration tests 32 files /
489 tests, and web 171 files / 2,008 tests. Database checks and restore drills
used local development/test databases only; no production database or provider
was accessed. Workspace typecheck, lint, build, and database generation also
passed; generation found no schema change. The frozen workspace install passed
using the Replit runtime (Node 24.22.1 / pnpm 10.26.1); the repository pins
pnpm 9.15.4, so exact release-CI toolchain alignment remains deferred until the
pre-release phase. `pnpm db:check` exits successfully but reports three
migration-journal timestamp-order warnings (entries 0030, 0043, and 0045).
Fresh full-chain migration tests pass; do not rewrite applied migration
history to silence these warnings.

The production web build succeeds, with Vite's non-blocking advisory for the
largest JavaScript chunk (1,048.25 kB minified / 289.30 kB gzip, above its
generic 500 kB advisory threshold). No source-backed bundle budget is defined;
review against target-device performance in the pre-release phase. Rollup also
reported two upstream Zod pure-annotation comments that it removed; these were
non-blocking and did not change the build result.
