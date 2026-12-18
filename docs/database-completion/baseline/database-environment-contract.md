# Database Environment Contract

**Evidence date:** 2026-11-26 (Asia/Baghdad)  
**Production readiness:** NOT APPROVED. No remote database, hosted Supabase,
production storage, or production environment was contacted.

## 1. Environment matrix

| Environment | Purpose | Current availability | Safety status | Future requirement |
|---|---|---|---|---|
| Development | Local API/database work | Repository supports local PostgreSQL; `DATABASE_URL` is source-configured; Prompt 04 used a local-only guard identity, not this target for verification writes | Must explicitly prove loopback/non-production before mutating commands; local auth requires loopback | Keep separate from integration test and hosted targets |
| Integration testing | API and database suites | Verified local PostgreSQL 16.9 on `127.0.0.1:55432`; Prompt 04 allocated fresh isolated `campus_db_stage01_final_20261126` using canonical preparation | Guarded `TEST_DATABASE_URL`, confirmed distinct from database and migration URL; synthetic data only | Allocate a new named disposable target for each fresh final baseline; no implicit dev fallback |
| Fresh migration | New empty target install | The Prompt 04 test target was created empty and canonical test preparation applied all 47 current migrations | Local disposable only; it is now a test-evidence target and must not be confused with production | Stage 02 must record exact object/data sentinels and fresh-install result |
| Historical upgrade | Upgrade from representative old schema/data states | No separate historical-state rehearsal performed in Prompt 04 | Not verified; use synthetic disposable copies/fixtures only | Stage 02 must test representative upgrades and existing-data compatibility |
| Restricted security | Privilege/RLS and context tests | Existing local restricted-role integration tests are part of the suite | Isolated DB; `runner` performs preparation and is elevated, so ordinary API RLS is not proven | Stages 03–04 need real restricted identities and context isolation |
| Performance | Query plans, workload, pool capacity | No representative benchmark environment used | Not verified | Stage 07 must use synthetic representative workload and capture repeatable plans/measurements |
| Restore rehearsal | Recovery tests | Runbook exists; no Prompt 04 restore was performed | Not verified; any future restore targets a new disposable database, never live | Stage 08 requires approved backup source, restore target, sentinels and owner-approved RPO/RTO |
| Staging | Production-like provider verification | Not established by Prompt 04; no hosted endpoint contacted | NOT VERIFIED | Separate authorized environment, safe data, explicit provider and role verification |
| Production | Live service | Not accessed | NOT VERIFIED; no connectivity attempted | Separate explicit authorization and operational approval; never infer from local configuration |

The repository's `infra/supabase/readiness-manifest.json` is a declarative
future deployment contract, not proof that Supabase resources are configured.

## 2. Configuration precedence and loading

The API startup loads the repository-root `.env` as a fill-in source; an
existing process environment variable wins and the file does not overwrite it.
The migration runner and local database scripts use the same process-over-file
principle. Workspace scripts may spawn nested `pnpm` processes and explicitly
pass database target overrides for test preparation. Tests must verify the
effective target through their guards rather than assume which shell or file
supplied a value.

Secrets and complete connection URLs must not be printed, logged, copied into
reports, committed, or exposed to browser variables. Configuration failures
should name the missing/invalid key without returning its value. No secret
value was read or exposed for this contract.

## 3. Source-supported configuration

| Variable | Purpose | Environment | Required | Secret classification |
|---|---|---|---|---|
| `DATABASE_URL` | Normal API connection and local application target | API runtime; local scripts | Required for API runtime and production | Secret connection string |
| `DATABASE_MIGRATION_URL` | Dedicated migration/Drizzle Kit target; production runner requires it | Migration operation | Optional fallback to `DATABASE_URL` locally; required in production | Secret connection string |
| `TEST_DATABASE_URL` | Explicit, isolated database for API and database tests | Test preparation and Vitest | Required by guarded integration tests | Secret connection string |
| `DB_TEST_CONFIRMATION` | Must equal the local development confirmation accepted by the test guard | Test only | Required for DB integration target | Non-secret guard value |
| `DATABASE_POOL_MAX` | Runtime pool maximum (default 10; 1–100) | API runtime | Optional | Non-secret tuning |
| `DATABASE_IDLE_TIMEOUT_SECONDS` | Idle pool connection timeout (default 30; 1–3600) | API runtime | Optional | Non-secret tuning |
| `DATABASE_CONNECT_TIMEOUT_SECONDS` | Connection attempt timeout (default 10; 1–120) | API runtime | Optional | Non-secret tuning |
| `DATABASE_MAX_LIFETIME_SECONDS` | Optional connection recycling limit (1–86400) | API runtime | Optional | Non-secret tuning |
| `DATABASE_STATEMENT_TIMEOUT_MS` | Optional server-side statement timeout (1–3600000) | API runtime | Optional | Non-secret tuning |
| `DATABASE_LOCK_TIMEOUT_MS` | Optional lock wait timeout (1–300000) | API runtime | Optional | Non-secret tuning |
| `DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS` | Optional idle transaction timeout (1–3600000) | API runtime | Optional | Non-secret tuning |
| `USE_PREPARED_STATEMENTS` | Enables prepared statements unless `false`; disable for transaction-mode poolers | API runtime | Optional | Non-secret behavior flag |
| `NODE_ENV` | Selects development/test/production validation mode | API and migration tooling | Optional locally; production operations must set intentionally | Non-secret mode |
| `AUTH_MODE` | Selects `supabase`, `local`, or `none` authentication mode | API runtime | Defaults to Supabase mode | Non-secret mode |
| `AUTH_LOCAL_JWT_SECRET` | Signs/verifies local development tokens; minimum length enforced | Local development only | Required when `AUTH_MODE=local`; local mode is rejected in production | Secret |
| `SUPABASE_URL` | Supabase Auth/storage endpoint configuration | Hosted auth/storage | Required by production config | Public endpoint URL (not a credential) |
| `SUPABASE_SERVICE_ROLE_KEY` | Privileged server-side Supabase access | Server only | Required by current production config | Secret; never expose to browser |
| `SUPABASE_STORAGE_BUCKET` | Supabase object storage bucket selection | Storage provider | Required by configured Supabase storage | Non-secret resource name |
| `STORAGE_PROVIDER` | Selects local or Supabase provider | API runtime | Optional/defaulted by provider config; explicit for production | Non-secret mode |
| `STORAGE_LOCAL_ROOT` | Filesystem root for local storage | Local development/test | Optional | Local path; do not publish |
| `STORAGE_LOCAL_SIGNING_SECRET` | Signs local storage capabilities | Local development/test | Required by relevant local storage configuration | Secret |
| `VITE_API_BASE_URL` | Web client API base URL; required as absolute HTTPS for production builds | Web build/browser | Required for production web build | Public URL |
| `VITE_AUTH_MODE` | Web build authentication mode | Web build | Production build requires `supabase`; local mode requires explicit development build target | Non-secret mode |
| `VITE_SUPABASE_URL` | Browser Supabase endpoint | Web build/browser | Required when using hosted browser auth | Public endpoint URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase browser anon key | Web build/browser | Required for configured Supabase browser auth | Public client key; not a service-role secret |
| `VITE_BUILD_TARGET` | Explicit development-only web build selection for local auth | Web build | Optional; set to `development` for documented local-auth production-config path | Non-secret mode |
| `API_HOST` | API bind host | API runtime | Optional | Non-secret |
| `API_PORT` | API listen port | API runtime | Optional | Non-secret |
| `API_CORS_ORIGIN` | API allowed origin; production requires a public HTTPS origin | API runtime | Required in production | Public URL |
| `LOG_LEVEL` | Fastify log verbosity | API runtime | Optional | Non-secret |
| `API_DOCS_ENABLED` | Explicitly enables/disables API documentation routes in production; non-production defaults are source-defined | API runtime | Optional | Non-secret flag |
| `RATE_LIMIT_ENABLED` | Enables rate limiting; production cannot disable it | API runtime | Optional | Non-secret flag |
| `RATE_LIMIT_TRUST_PROXY` | Opts into trusted proxy address handling | API runtime | Optional; defaults safely off | Non-secret flag |
| `RATE_LIMIT_TRUST_PROXY_HOPS` | Required hop count when proxy trust is enabled | API runtime | Conditional | Non-secret tuning |
| `RATE_LIMIT_GENERAL_MAX`, `RATE_LIMIT_GENERAL_WINDOW_MS` | Optional general rate-limit override | API runtime | Optional | Non-secret tuning |
| `RATE_LIMIT_AUTH_MAX`, `RATE_LIMIT_AUTH_WINDOW_MS` | Optional authentication rate-limit override | API runtime | Optional | Non-secret tuning |
| `RATE_LIMIT_MUTATION_MAX`, `RATE_LIMIT_MUTATION_WINDOW_MS` | Optional mutation rate-limit override | API runtime | Optional | Non-secret tuning |
| `RATE_LIMIT_EXPENSIVE_MAX`, `RATE_LIMIT_EXPENSIVE_WINDOW_MS` | Optional expensive-request rate-limit override | API runtime | Optional | Non-secret tuning |
| `RATE_LIMIT_REALTIME_MAX`, `RATE_LIMIT_REALTIME_WINDOW_MS` | Optional realtime rate-limit override | API runtime | Optional | Non-secret tuning |
| `RATE_LIMIT_STORAGE_MAX`, `RATE_LIMIT_STORAGE_WINDOW_MS` | Optional storage rate-limit override | API runtime | Optional | Non-secret tuning |
| `NOTIFICATION_PROVIDER_MODE` | Chooses notification provider behavior including disabled/local modes | API runtime/test | Optional, resolved by provider configuration | Non-secret mode |
| `EMAIL_PROVIDER` | Selects email provider | API runtime/test | Optional, resolved by provider configuration | Non-secret mode |
| `RESEND_API_KEY` | Authenticates email API requests when Resend is selected | Server only | Required for Resend provider | Secret |
| `EMAIL_FROM_ADDRESS` | Configured sender identity | Email provider | Required for enabled provider configuration | Public address / operational config |
| `EMAIL_PROVIDER_TIMEOUT_MS` | Bounds provider request timeout | Email provider | Optional | Non-secret tuning |
| `VITEST` | Detects test runtime so API DB uses guarded test target | Test process | Set by test runner | Non-secret runtime marker |

This is the source-verified set needed to describe database, identity, storage,
and runtime boundaries, including supported rate-limit control families. It is
not an exhaustive inventory of every application environment key. No values
are recorded here.

## 4. Connection and privilege contract

### API runtime

- Runtime uses `DATABASE_URL`; the database client deliberately does not fall
  back to `DATABASE_MIGRATION_URL`.
- The API pool is lazy and process-wide. Defaults are max 10 connections,
  30-second idle timeout and 10-second connect timeout.
- Runtime production configuration validates PostgreSQL URL shape, rejects
  loopback and `sslmode=disable`, and requires TLS verification (`verify-full`)
  in client configuration.
- Production API startup does not run database migrations.
- The local `runner` identity is elevated; it is not an acceptable proof of
  least-privilege runtime behavior.

### Migration operation

- Production Drizzle Kit and migration runner require
  `DATABASE_MIGRATION_URL`; local migration may use it or fall back to
  `DATABASE_URL`.
- The migration runner validates production target/TLS rules, uses one
  connection, holds a reserved session advisory lock and executes each
  migration with its ledger record in a transaction.
- Direct or session-mode connectivity is the supported migration design until
  a concrete transaction-pooler configuration is verified.
- Migration authority must remain operationally separate from request serving.

### Test preparation

- `DATABASE_URL`, `DATABASE_MIGRATION_URL` and `TEST_DATABASE_URL` must resolve
  to safe, local, non-production targets; the test URL must be distinct from
  both other database identities.
- `DB_TEST_CONFIRMATION=development` is required by the guard.
- The canonical `test:prepare` chain selects only `TEST_DATABASE_URL`, creates
  the explicitly named disposable target if absent, ensures the auth schema,
  applies the migration journal, and seeds system roles/permissions. It does
  not seed demo tenants.
- Under Vitest the API singleton redirects to `TEST_DATABASE_URL`; direct
  database helpers use the same guarded test target.
- Do not invoke the standalone database preparation command without its
  explicit test-target option. Never use a remote or production URL for this
  process.

## 5. Provider and secret isolation

The local verification workflow used local storage and disabled notification
and email providers. It did not contact Supabase or send communications.
Production configuration requires separate hosted auth/storage and API origin
settings; their presence in source does not establish provider setup.

Server secrets include database URLs, `AUTH_LOCAL_JWT_SECRET`,
`SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_LOCAL_SIGNING_SECRET`, and
`RESEND_API_KEY`. They must remain in the workspace/environment secret store
or another approved server-side secret manager. Never expose server credentials
through `VITE_*`, client bundles, logs, test reports, screenshots or committed
environment files. `VITE_SUPABASE_ANON_KEY` is explicitly a browser client
key and is not interchangeable with the service-role secret.

## 6. Production verification boundary

The production verification ledger remains **19/19 NOT VERIFIED**. Local source
inspection and tests cannot establish the hosted PostgreSQL version, actual
role attributes or grants, production schema/history, pooler mode, RLS behavior,
provider backup schedule, RPO/RTO, restore success, private storage policy or
deployment prerequisites. These facts require a separately authorized
production-equivalent verification stage. No production credentials are
requested or recorded by Prompt 04.

