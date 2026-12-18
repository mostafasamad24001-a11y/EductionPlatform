# Repository Baseline — Prompt 01/40

**Capture type:** read-only repository and source inspection.  
**Captured at:** start of Prompt 01, before authorized documentation changes.  
**Current runtime database:** NOT INSPECTED in Prompt 01.

## Git baseline

| Item | Historical observation | Prompt 01 starting state |
|---|---|---|
| Repository root | Not separately recorded in the supplied audit summary | `/home/runner/workspace` |
| Branch | `main` | `main` |
| HEAD | `d032f7b53d3a65fcc82c23d7d2a50eeedfc50eaf` | `d032f7b53d3a65fcc82c23d7d2a50eeedfc50eaf` |
| Working tree | Clean | Clean: no staged, unstaged, or untracked files |
| Upstream relationship | Not part of the earlier audit summary | Local status reports `main...origin/main [ahead 114]`; local ahead/behind count `0 114` |
| Recent history | Not captured in earlier summary | `d032f7b Refactor rate limiting and update server configuration`; `33e52f1 Add integration tests for report exports and update link bridge tests`; `9c3162d Add integration tests for report repository and service`; `5bfcbd4 Refactor announcement service and expand integration test coverage`; `0260bca Refactor announcement, audit log, and notification modules` |

No network fetch was performed. `origin/main` is a locally available tracking
reference; the 114-commit relationship is not a remote freshness check.

The historical branch and HEAD reported by the Final Backend Audit and Database
Discovery Audit match the Prompt 01 starting state.

## Source architecture observed

| Area | Current source location | Evidence |
|---|---|---|
| Database workspace package | `packages/database/` | SOURCE VERIFIED |
| Canonical Drizzle schemas | `packages/database/src/schema/` | 60 `pgTable` declarations counted from source |
| SQL-owned exceptions | `attendance_alerts`, `attendance_risk_policies`; ownership registry in `packages/database/src/security/tenant-ownership.ts` | SOURCE VERIFIED |
| SQL migrations | `packages/database/drizzle/` | 47 `.sql` files |
| Migration journal | `packages/database/drizzle/meta/_journal.json` | 47 entries |
| Migration snapshots | `packages/database/drizzle/meta/` | 35 JSON snapshots excluding journal |
| Migration configuration | `packages/database/drizzle.config.ts` | Drizzle Kit PostgreSQL config, schema source, environment resolution |
| Custom migration runner | `packages/database/migrate.mjs` | Present; not executed |
| Migration hash aliases | `packages/database/migration-hash-aliases.mjs` | Present; not modified |
| ORM and driver | `packages/database/src/client/database-client.ts` | Drizzle ORM with `postgres.js` pool |
| API database abstraction | `apps/api/src/lib/db/database.ts` | Lazy process-level database singleton using package client |
| Database security | `packages/database/src/security/` | Claim bridge, context, role, ownership and exposure modules |
| Database tests | `packages/database/tests/` | Integration/unit test files present; not run in Prompt 01 |
| API claim-bridge integration test | `apps/api/src/auth/claim-bridge.live-db.integration.test.ts` | Present; not run in Prompt 01 |
| Supabase readiness contract | `infra/supabase/readiness-manifest.json` | Local-first manifest; hosted Supabase required for production only |
| Backup/restore runbook | `docs/database-backup-restore.md` | Documentation only; runbook states no backup/restore automation |
| Storage contract | `docs/production-storage.md` | Provider contract and cleanup limitations documented |

The source search in Prompt 01 found bridge exports and definitions but no
ordinary API call site for `withRestrictedRequestContext`,
`applyVerifiedDatabaseClaims`, transaction context setters, or `SET LOCAL ROLE`.
This is a source observation, not a live database or request test.

## Historical environment observations — not freshly verified

The earlier discovery summary records local PostgreSQL 16.9 at
`127.0.0.1:55432`, development database `education_platform_dev`, and a
historical isolated test database `campus_phase05_test_20261123`. Prompt 01 did
not connect to any of them. The supplied plan also says the default `.env` was
previously reported to contain a remote target; this was not inspected or
verified here.

**DATABASE-MUTATING VERIFICATION MUST NEVER USE AN UNVERIFIED DEFAULT DATABASE
TARGET.** Future environment preparation belongs to Prompt 02. Do not use or
print values from `.env`, `DATABASE_URL`, or `DATABASE_MIGRATION_URL` in
documentation.

## Prompt 01 final Git state

After Prompt 01, branch and HEAD must remain unchanged. Expected changes are
authorized documentation only: an update to `docs/README.md` and new files
under `docs/database-completion/`. The actual final status is recorded in
`stage-01/prompt-01-report.md`; do not treat documentation-only untracked files
as a clean working tree.
