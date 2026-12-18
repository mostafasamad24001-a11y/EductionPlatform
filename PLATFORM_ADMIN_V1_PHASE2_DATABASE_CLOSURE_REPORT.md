# PLATFORM ADMIN V1 — PHASE 2 DATABASE BOOTSTRAP + LIFECYCLE — CLOSURE REPORT

**Phase:** P2 of PLATFORM ADMIN V1 (operator seed/bootstrap CLI, database lifecycle proof)
**Authoritative contract:** `PLATFORM-ADMIN-PLAN.md` (ROUND-3 RECONCILED — 2026-09-27, 77 sections, final line `READY FOR PLATFORM ADMIN PLAN REVIEW`)
**Date:** 2026-09-27
**Status:** PASS

---

## A. STATUS SUMMARY

Phase 2 is complete and verified.

| Area | Result |
|------|--------|
| NEW production files | 2 — `packages/database/src/seeds/platform-admin-seed.ts`, `packages/database/src/seeds/seed-platform-admin.ts` |
| MODIFIED production files | 1 — `packages/database/package.json` (**scripts only**, +1 line) |
| NEW test files | 1 — `packages/database/tests/platform-admin-lifecycle.db.test.ts` (**10 tests**) |
| Bootstrap error codes | 4 (exact plan §6 catalog) |
| Bootstrap outcomes | 3 — `created` / `already-active` / `reactivated` |
| CLI end-to-end lifecycle proof | **6 / 6 scenarios PASS** against the test database |
| HTTP routes / services / repositories started | **NO — 0 routes, 0 services, 0 repositories** |
| Migration / DB schema changes | **NONE** (`db:generate` = no changes; journal still 21 entries) |
| Web / localization / navigation changes | **NONE** |
| Permission / role-mapping changes | **NONE** |
| Audit-log writes | **NONE** |
| Dependency changes | **+0 / +0** |
| Full regression (API → DB → Web) | **ALL PASS — 3170 / 3170** |
| Gate commands | **15 / 15 PASS** |
| Files touched in the Phase 2 window | **4 (exactly the plan §33.2 inventory)** |
| Blockers | **NONE** |

**Verdict:** `PLATFORM ADMIN V1 PHASE 2: VALIDATED / CLOSED`

---

## B. BASELINE RECONCILIATION — LIVE IS AUTHORITY, PROMPT SNAPSHOT IS SUPERSEDED

The Phase 2 task prompt quotes a historical baseline of **DB 304 / API 1453 / WEB 1368 / TOTAL 3125**. That snapshot is **stale and formally superseded** — it predates the closure of several earlier phases.

The authoritative baseline for this phase is the **Phase 1 closure record** (`PLATFORM_ADMIN_V1_PHASE1_SHARED_CLOSURE_REPORT.md`, written 2026-09-27T13:09:31Z), which itself was re-measured from live gates. Prompt §0 instructs *"use actual post-P1 counts"*, so that is what is used everywhere below.

| Package | Prompt snapshot | **P1 record (baseline used here)** | **P2 actual** | Δ vs P1 |
|---------|-----------------|------------------------------------|---------------|---------|
| DB tests | 304 | **304** (22 files / 91 suites) | **314** (23 files / 93 suites) | **+10 / +1 file / +2 suites** |
| API tests | 1453 | **1484 → 1488 after P1** (107 files / 479 suites) | **1488** (107 / 479) | **0** |
| Web tests | 1368 | **1368** (104 files / 387 suites) | **1368** (104 / 387) | **0** |
| **TOTAL tests** | 3125 | **3160** (233 files / 957 suites) | **3170** (234 files / 959 suites) | **+10 / +1 file / +2 suites** |

Arithmetic identities, stated for the record:

- **Superseded:** `304 + 1453 + 1368 = 3125`, files `230`. **Must not be used as a Phase 2 baseline.**
- **Phase 1 baseline:** `304 + 1488 + 1368 = 3160`, files `22 + 107 + 104 = 233`, suites `91 + 479 + 387 = 957`.
- **Phase 2 actual:** `314 + 1488 + 1368 = 3170`, files `23 + 107 + 104 = 234`, suites `93 + 479 + 387 = 959`.

**Plan projection check:** the approved plan projects Phase 2 at **DB 314 / 23 files**. Actual is **DB 314 / 23 files** — an exact match. No test was added, removed, or padded to reach it.

---

## C. EXACT FILE INVENTORY — WHAT CHANGED

A repository-wide mtime scan anchored on the Phase 1 closure report (`mtime = 2026-09-27T13:09:31.973Z`, excluding `node_modules/`, `.git/`, `dist/`, `pgdata/`, `coverage/`, `.turbo/`, `.vite/`, `*.log`) returned **exactly 4 files** — and they are precisely the plan §33.2 Phase 2 inventory. Nothing else in the repository was written during this phase.

### C.1 NEW production

| # | Path | Bytes | Lines | SHA-256 (first 16) |
|---|------|-------|-------|--------------------|
| 1 | `packages/database/src/seeds/platform-admin-seed.ts` | 6038 | 190 | `D79DE98B56A80BCE` |
| 2 | `packages/database/src/seeds/seed-platform-admin.ts` | 1917 | 64 | `24DB62B5E3152A32` |

### C.2 MODIFIED production (scripts only)

| # | Path | Bytes | Lines | SHA-256 (first 16) | Change |
|---|------|-------|-------|--------------------|--------|
| 3 | `packages/database/package.json` | 1300 | 49 | `D3CB7FE401420111` | **+1 line** — `"db:seed:platform-admin": "tsx src/seeds/seed-platform-admin.ts"` |

### C.3 NEW test

| # | Path | Bytes | Lines | SHA-256 (first 16) |
|---|------|-------|-------|--------------------|
| 4 | `packages/database/tests/platform-admin-lifecycle.db.test.ts` | 9564 | 271 | `80FBD5B7B92DB150` |

### C.4 NEW report

| # | Path |
|---|------|
| 5 | `PLATFORM_ADMIN_V1_PHASE2_DATABASE_CLOSURE_REPORT.md` (this file) |

### C.5 Files verified NOT touched (mtime scan + content assertions)

`packages/database/drizzle/**` (including `meta/_journal.json`) · `packages/database/src/schema/**` · `packages/database/tests/platform-admin.db.test.ts` · `packages/database/tests/seed.db.test.ts` · `packages/database/tests/helpers.ts` · `pnpm-lock.yaml` · `.env.example` · `apps/api/src/app.ts` · everything under `apps/api/src/` · everything under `apps/web/` · everything under `packages/shared/`.

**Dependency proof:** `pnpm-lock.yaml` has an mtime *older* than the Phase 1 report, i.e. **zero lockfile activity in this phase**. `packages/database` still declares exactly `{ "@education-template/shared", "drizzle-orm", "postgres" }` as dependencies and the same 6 devDependencies.

Line-ending check: all 4 changed files are **LF-only** (CRLF count = 0).

---

## D. BOOTSTRAP CONTRACT — LIBRARY API (PLAN §6)

`packages/database/src/seeds/platform-admin-seed.ts` is a **pure library**: no side effects on import, no `process.env`, no `process.exit`, no `console`, no network, no clock-independent global state (verified by comment-stripped code scan — see §N).

### D.1 Exports

| Export | Kind | Contract |
|--------|------|----------|
| `PLATFORM_ADMIN_APPLICATION_USER_ID_ENV` | const | `"PLATFORM_ADMIN_APPLICATION_USER_ID"` — seed-command-only variable, never read by the API server |
| `PlatformAdminSeedError` | class | plain `Error` subclass carrying a stable `code` |
| `PlatformAdminSeedErrorCode` | type | the 4 codes in §E |
| `PlatformAdminSeedOutcome` | type | `"created" \| "already-active" \| "reactivated"` |
| `PlatformAdminSeedResult` | interface | `{ outcome, administratorId }` |
| `PlatformAdminSeedDb` | type | `PostgresJsDatabase<typeof schema>` |
| `readPlatformAdminApplicationUserId` | fn | `(env) => string`, throws before any DB interaction |
| `runPlatformAdminSeed` | fn | `(db, applicationUserId) => Promise<PlatformAdminSeedResult>` |

### D.2 Input validation (frozen regex)

`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i` — a **local regex, not zod**, because plan §31 forbids adding a `zod` dependency to `packages/database`. Validation runs (a) in `readPlatformAdminApplicationUserId` on missing/blank/malformed input and (b) defensively at the top of `runPlatformAdminSeed`, in both cases **before** the transaction is opened.

### D.3 Outcome semantics (three-state idempotency)

| Existing row | Action | Outcome | Write |
|--------------|--------|---------|-------|
| none | `INSERT` with `status='active'`, `revoked_at=NULL` | `created` | 1 insert |
| `status='active'` | untouched — read only | `already-active` | **0 writes** |
| `status='revoked'` | `UPDATE` of **the same row**: `status='active'`, `granted_at=now()`, `revoked_at=NULL`, `updated_at=now()` | `reactivated` | 1 update, **same `id`** |

### D.4 What the seed never does

No `application_users` insert/update · no `institution_memberships` row · no `membership_roles` row · no `roles` / `permissions` / `role_permissions` row · no `audit_logs` write · no `institution_id` / `actor_membership_id` · no HTTP exposure · no user auto-creation · no impersonation. Verified by a comment-stripped scan of both seed files (§N).

---

## E. ERROR CATALOG — 4 BOOTSTRAP CODES (PLAN §6)

| # | Code | Condition | Message | Raised |
|---|------|-----------|---------|--------|
| 1 | `PLATFORM_ADMIN_SEED_ENV_MISSING` | env var absent, `null`, or blank/whitespace | `PLATFORM_ADMIN_APPLICATION_USER_ID environment variable is required.` | before any DB interaction |
| 2 | `PLATFORM_ADMIN_SEED_INVALID_USER_ID` | value fails the frozen UUID regex | `PLATFORM_ADMIN_APPLICATION_USER_ID must be a valid UUID.` | before any DB interaction |
| 3 | `PLATFORM_ADMIN_SEED_TARGET_MISSING` | no `application_users` row for the id | `Target application user not found.` | inside TX, **before** any write |
| 4 | `PLATFORM_ADMIN_SEED_TARGET_INACTIVE` | target `status != 'active'` | `Target application user is not active.` | inside TX, **before** any write |

All four are `instanceof PlatformAdminSeedError`, expose `code`, and are distinguishable from infrastructure failures. Codes 1–2 are proven to leave the database untouched (tests 1–2 assert zero rows for the would-be target after the throw); codes 3–4 abort the transaction so no partial write can commit (tests 3–4).

The CLI prints `"<code>: <message>"` and exits `1`; it never prints the UUID, the connection string, or any tenant data.

**"Target must be active" is treated as required** (plan §6 recommended invariant), so an `invited` / `suspended` / `deactivated` target is rejected rather than silently bootstrapped. Test 4 uses `suspended` — the state most likely to appear in an accidental run.

---

## F. TRANSACTION & CONCURRENCY DECISION

**Plan §17.4** specifies the seed transaction as *"identical contract to §17.3 (lock → `FOR SHARE` target read → active validation → read → INSERT / conditional UPDATE / no-op)"*, while **prompt §42** explicitly says *"Do not add advisory locks."*

**Decision: follow the prompt — no advisory lock — and keep the `FOR SHARE` target read.** Rationale:

1. The lifecycle advisory lock exists to protect the **last-active-admin invariant** (plan §7), which is only ever at risk when a transaction *decrements* the active count. `runPlatformAdminSeed` can only insert (`n → n+1`), reactivate (`n → n+1`), or do nothing (`n → n`). It can never leave the count at zero, so the lock guards nothing here.
2. Prompt §42 makes the unique `user_id` constraint authoritative for the duplicate case; `platform_administrators_user_id_active_idx` is a plain unique index on `user_id`, so a concurrent double-insert cannot commit twice.
3. Prompt §42 explicitly forbids the lock for this phase.

What **was** kept from §17.4/§17.5:

- The whole body runs in **one `db.transaction(...)`**.
- The target `application_users` row is read with **`.for("share")`**, so the "target must be active" verdict cannot be invalidated by a concurrent `status` change before the write.
- Validation precedes any write; the no-op path performs **zero** write statements.

Concurrency outcome under two simultaneous operators: at most one transaction inserts; the loser either observes the row (→ `already-active`) or receives a unique-violation from the index (prompt §42 permits *"fail clearly"* here). **No advisory lock was added anywhere in `packages/database`.**

---

## G. PRESERVED / UNCHANGED CONTRACTS

| Contract | Evidence |
|----------|----------|
| Migration journal `entries` = **21**, latest `0020_neat_agent_brand` | scripted check PASS |
| No `0021*` migration file, no `0021*` meta snapshot | scripted check PASS |
| `PERMISSION_KEYS` / `system-permissions.ts` = **29** | scripted check PASS |
| Role mappings student 11 / teacher 18 / admin 26 = **55** | `tests/seed.db.test.ts` PASS (10/10) inside the full DB run |
| `app.ts` `app.register(` count = **35**, no platform-admin reference | scripted check PASS |
| `map-pg-error.ts` contains no `PLATFORM_ADMIN_SEED_*` | scripted check PASS |
| `platform_administrators` schema (7 cols, CHECK, unique `user_id`, FK RESTRICT) | untouched; asserted by tests 9–10 |
| `application_users` schema | untouched |
| Dependency delta **+0 / +0** | `pnpm-lock.yaml` mtime older than the P1 report; `packages/database` deps unchanged |
| No build number introduced | none written |
| `.env.example` untouched | scripted check PASS — no `PLATFORM_ADMIN_APPLICATION_USER_ID` |
| Existing `tests/platform-admin.db.test.ts` (6 tests) | file untouched (mtime), all 6 still PASS |

---

## H. WHAT PHASE 2 DELIBERATELY DID NOT START

Verified by existence checks:

| Surface | State |
|---------|-------|
| `apps/api/src/modules/platform-admin/` directory | **does not exist** |
| `platform-admin.routes.ts` / `.service.ts` / `.repository.ts` | **do not exist** |
| `apps/api/src/app.ts` registration | **absent** (35 `app.register(`, unchanged) |
| `map-pg-error.ts` unique-index narrowing | **not touched** |
| `apps/web/src/features/platform-admin/` | **does not exist** |
| Localization `platform-admin.json` (en/ar), nav keys, route keys, i18n namespace | **not touched** |
| `packages/database/src/schema/**` | **not touched** |
| `packages/database/drizzle/**` and `meta/_journal.json` | **not touched** |
| Tenant permissions / role mappings | **not touched** |
| Audit-log boundary / `audit_logs` writes | **not touched** |
| Impersonation / Institution Config surface | **not created** |
| Last-admin / self-revoke / global-institution **API** behavior | **not created** (schema-level proof only, in test files that predate this phase) |

**Operational routes: NOT STARTED. 0 of 5 planned routes exist.**

---

## I. GATE RESULTS — 15 / 15 PASS

Executed as: focused test → existing DB platform-admin tests → DB gates → shared → API → full regression **API → DB → Web sequentially** (never concurrent on the same `TEST_DATABASE_URL`).

| # | Gate | Command | Result |
|---|------|---------|--------|
| 1 | Focused new lifecycle suite | `pnpm --filter @education-template/database exec vitest run --config vitest.config.db.ts tests/platform-admin-lifecycle.db.test.ts` | **EXIT 0** — 10 / 10 |
| 2 | Existing platform-admin DB tests | `... vitest run --config vitest.config.db.ts tests/platform-admin.db.test.ts tests/seed.db.test.ts` | **EXIT 0** — 16 / 16 |
| 3 | Database typecheck | `pnpm --filter @education-template/database typecheck` | **EXIT 0** |
| 4 | Database lint | `pnpm --filter @education-template/database lint` (`eslint src/`) | **EXIT 0** |
| 5 | Database schema check | `pnpm --filter @education-template/database db:check` | **EXIT 0** — `Everything's fine 🐶🔥` |
| 6 | Database generate (drift) | `pnpm --filter @education-template/database db:generate` | **EXIT 0** — `No schema changes, nothing to migrate 😴` |
| 7 | New test file standalone strict typecheck | `tsc --noEmit --strict --skipLibCheck ... tests/platform-admin-lifecycle.db.test.ts` | **EXIT 0** |
| 8 | Shared typecheck | `pnpm --filter @education-template/shared typecheck` | **EXIT 0** |
| 9 | Shared build | `pnpm --filter @education-template/shared build` | **EXIT 0** |
| 10 | API typecheck | `pnpm --filter @education-template/api typecheck` | **EXIT 0** |
| 11 | API lint | `pnpm --filter @education-template/api lint` | **EXIT 0** |
| 12 | API build | `pnpm --filter @education-template/api build` | **EXIT 0** |
| 13 | **API full suite** | `vitest run --reporter=json` | **EXIT 0** — 1488 / 1488, 479 suites |
| 14 | **DB full suite** | `vitest run --config vitest.config.db.ts --reporter=json` | **EXIT 0** — 314 / 314, 93 suites |
| 15 | **Web full suite** | `vitest run --reporter=json` | **EXIT 0** — 1368 / 1368, 387 suites |

Evidence files: `%TEMP%\p2_db.json`, `%TEMP%\p2_db2.json` (re-run after the final library edit), `%TEMP%\p2_api.json`, `%TEMP%\p2_web.json`.

Gate 6 confirms **zero migration drift**: Phase 2 introduced no DB-side schema change.

Gate 7 exists because `packages/database/tsconfig.json` includes only `["src"]`; the `tests/` directory is outside `typecheck` by repository convention, so the new test file was type-checked explicitly under `--strict` as extra assurance.

---

## J. TEST ARITHMETIC — BEFORE / AFTER

| Package | Before (files / suites / tests) | After (files / suites / tests) | Δ files | Δ suites | Δ tests |
|---------|--------------------------------|--------------------------------|---------|----------|---------|
| Database | 22 / 91 / 304 | 23 / 93 / 314 | +1 | +2 | **+10** |
| API | 107 / 479 / 1488 | 107 / 479 / 1488 | 0 | 0 | **0** |
| Web | 104 / 387 / 1368 | 104 / 387 / 1368 | 0 | 0 | **0** |
| **TOTAL** | **233 / 957 / 3160** | **234 / 959 / 3170** | **+1** | **+2** | **+10** |

Arithmetic:

- Before: `304 + 1488 + 1368 = 3160` ✓ ; files `22 + 107 + 104 = 233` ✓ ; suites `91 + 479 + 387 = 957` ✓
- After: `314 + 1488 + 1368 = 3170` ✓ ; files `23 + 107 + 104 = 234` ✓ ; suites `93 + 479 + 387 = 959` ✓
- Delta: `3170 - 3160 = 10` ✓ ; `234 - 233 = 1` ✓

**Cause of the delta (isolated):** exactly one added test file — `tests/platform-admin-lifecycle.db.test.ts`, 10 tests in 1 `describe`. Every other test file has an unchanged mtime and an unchanged pass count. API and Web gained **0**.

**Projection guard:** actual DB 314 matches the plan's projected 314 exactly, and API/Web stayed flat at their P1 values. No counts were padded or fabricated.

---

## K. HOW THE TEST REQUIREMENTS WERE SATISFIED

The approved plan (§37) and the prompt (§19–§28) describe the Phase 2 test set differently. Both were satisfied without duplication.

### K.1 The frozen inventory actually implemented — plan §37's 10 tests

Plan §37 states the Phase 2 DB test file is *"exactly"* 8 seed scenarios + 2 schema constraints. That is what was written, and it is 10 tests (prompt §28 explicitly permits reporting the actual count rather than forcing a number).

### K.2 The prompt's §19–§28 requirements — all covered, none duplicated

| Prompt req. | Covered by | File |
|-------------|-----------|------|
| §19 create active row | **existing test 1** + **new test 5** | `platform-admin.db.test.ts`, `platform-admin-lifecycle.db.test.ts` |
| §20 duplicate rejected (unique 23505) | **existing test 2** (unchanged) | `platform-admin.db.test.ts` |
| §21 `active → revoked` transition | **existing test 3** (unchanged) | `platform-admin.db.test.ts` |
| §22 re-grant updates the same row | **existing test 4** + **new test 6** | both |
| §23 invalid status rejected (CHECK) | **existing test 5** (unchanged) | `platform-admin.db.test.ts` |
| §24 `user_id` FK RESTRICT | **new test 9** ✓ new coverage | lifecycle |
| §25 `user_id` NOT NULL | **new test 10** ✓ new coverage | lifecycle |
| §26 bootstrap active + idempotency | **new tests 7 and 8** ✓ new coverage | lifecycle |
| §27 bootstrap reactivates revoked | **new test 6** ✓ new coverage | lifecycle |
| §28 bootstrap fails closed on bad target | **new tests 1–4** ✓ new coverage | lifecycle |

The five round-1 schema tests (create / duplicate / revoke / re-grant / invalid status) **already exist** and were intentionally **not duplicated** — this is what prompt §31 requires. `tests/platform-admin.db.test.ts` has an mtime older than the Phase 1 report, i.e. it was not modified in this phase.

### K.3 Result-shape requirement

Plan §6.1 scenario 5 requires a *"created result"*. The library returns `{ outcome, administratorId }`; tests 5, 6, 7 and 8 assert `outcome` exactly (`created` / `reactivated` / `already-active`), and tests 6–8 additionally assert `administratorId` stability across runs.

---

## L. TEST INVENTORY — THE 10 NEW TESTS

`packages/database/tests/platform-admin-lifecycle.db.test.ts` — 10 tests, all pass:

| # | Test | Asserts |
|---|------|---------|
| 1 | seed: missing `PLATFORM_ADMIN_APPLICATION_USER_ID` env → `PLATFORM_ADMIN_SEED_ENV_MISSING`, no row written | `instanceof PlatformAdminSeedError`, exact `code`; row count for the target user stays 0 |
| 2 | seed: malformed env → `PLATFORM_ADMIN_SEED_INVALID_USER_ID`, no row written | exact `code`; row count stays 0 |
| 3 | seed: target application user missing → `PLATFORM_ADMIN_SEED_TARGET_MISSING`, no row written | exact `code`; no `application_users` row and no admin row for the random id |
| 4 | seed: target application user not active → `PLATFORM_ADMIN_SEED_TARGET_INACTIVE`, no row written | exact `code`; row count stays 0 |
| 5 | seed: no existing row → inserts an active platform administrator | `outcome === "created"`, exactly 1 row, same id, `status='active'`, `granted_at` set, `revoked_at NULL` |
| 6 | seed: revoked row → reactivates the same row | `outcome === "reactivated"`, same `id`, `status='active'`, `revoked_at NULL`, `granted_at` **strictly greater** than the stale pre-revocation value |
| 7 | seed: already-active row → no-op success | `outcome === "already-active"`; `id`, `status`, `granted_at`, `revoked_at`, `updated_at` all byte-identical before/after |
| 8 | seed: second full run is idempotent | 1st `created`, 2nd `already-active`, same `administratorId`, exactly 1 row, `user_id` matches |
| 9 | schema: `platform_administrators.user_id` ON DELETE RESTRICT keeps the referenced row | `DELETE application_users` rejected with SQLSTATE **23001** `restrict_violation`; user row **and** admin row both still present |
| 10 | schema: `platform_administrators.user_id` NOT NULL rejects a NULL insert | insert of `user_id = NULL` rejected with SQLSTATE **23502** `not_null_violation`; `WHERE user_id IS NULL` returns 0 rows |

**Test hygiene:** every test creates its own `application_users` fixture (unique random email), asserts only rows scoped to its own `user_id`, and registers created ids in `createdUserIds` / `createdAdminIds` for `afterAll` cleanup (admins first, then users — required by RESTRICT). The file is therefore **order-independent** and safe to run in parallel with the 22 other DB test files, which is exactly how `db:test` executes it. It reuses the existing `tests/helpers.ts` harness — **no second harness was created.**

Test 9 proves **RESTRICT specifically**: PostgreSQL returns `23001 restrict_violation` for `ON DELETE RESTRICT`, whereas `23503 foreign_key_violation` would be the generic FK code (also produced by `NO ACTION` on insert). Asserting `23001` is therefore stronger evidence than the generic code.

---

## M. CLI END-TO-END LIFECYCLE PROOF

Beyond the automated suite, the real `db:seed:platform-admin` script was executed as an operator would run it, against the **test** database (`TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION=development`). Six scenarios:

| # | Scenario | Command shape | Exit | Observed output |
|---|----------|---------------|------|-----------------|
| 1 | Missing target variable | `DATABASE_URL` set, `PLATFORM_ADMIN_APPLICATION_USER_ID` unset | **1** | `PLATFORM_ADMIN_SEED_ENV_MISSING: PLATFORM_ADMIN_APPLICATION_USER_ID environment variable is required.` |
| 2 | Malformed target id | `PLATFORM_ADMIN_APPLICATION_USER_ID=not-a-uuid` | **1** | `PLATFORM_ADMIN_SEED_INVALID_USER_ID: PLATFORM_ADMIN_APPLICATION_USER_ID must be a valid UUID.` |
| 3 | First bootstrap (no row) | valid id of an existing **active** user | **0** | `platform administrator created` |
| 4 | Immediate second run | same id | **0** | `platform administrator already active` |
| 5 | After operator revoke | row set to `revoked`, then same command | **0** | `platform administrator reactivated` |
| 6 | Final idempotent run + verify | same command, then direct SQL read | **0** | `platform administrator already active`; row `{ id, status: "active", revoked_at: null }` |

Additional confirmations from this run:

- Scenarios 1 and 2 exited **before** opening any connection (env validation precedes `postgres(...)`), so a bad invocation cannot touch a database.
- Scenarios 3/4/5 exercised the **actual `tsx` entry point** through the **actual package script**, not just the library — proving the CLI wiring, `dotenv/config`, `drizzle(client, { schema })` typing, and the `finally { await client.end() }` close path all work.
- The UUID is **never logged** (consistent with `seed-cli.ts`, which logs counts only).
- **Cleanup verified:** `cleanup admins=0 users=0` — the fixture user and admin row were removed, leaving the test database exactly as it was found.

Scenarios 1/2 do **not** mutate anything; scenarios 3–6 were run only against `TEST_DATABASE_URL`.

---

## N. SECURITY / SCOPE VERIFICATION

### N.1 HTTP/web consumer scan (prompt §39)

Recursive scan of `apps/api/src/**` and `apps/web/src/**` (excluding `node_modules/`, `dist/`) for:

`seed-platform-admin` · `PLATFORM_ADMIN_APPLICATION_USER_ID` · `bootstrap platform admin` · `runPlatformAdminSeed`

**Result: 0 hits.** The bootstrap has no route, no service, no controller, no React import, no fetch, no environment read anywhere in the API or Web applications. There is no unauthenticated HTTP bootstrap path.

### N.2 Seed-file capability scan (comment-stripped code only)

Both seed files were stripped of `/* */` and `//` comments, then scanned. Absent from the executable code: `audit_logs` · `appendAuditEvent` · `institution_id` · `actor_membership_id` · `institution_memberships` · `membership_roles` · `roles` · `permissions`.

Present **only** in `seed-platform-admin.ts` (the CLI entry boundary, per prompt §41): `process.env` · `process.exit` · `console.`. All three are **absent** from `platform-admin-seed.ts`.

### N.3 Environment & configuration

- `.env.example` was **not** modified and does **not** contain `PLATFORM_ADMIN_APPLICATION_USER_ID` (prompt §40).
- The variable is consumed exclusively by the seed command. The API server never reads it, and it is **not** a runtime API requirement.
- The CLI fails closed on a missing `DATABASE_URL`, mirroring `seed-cli.ts`.

### N.4 Not introduced

No advisory lock · no `session_replication_role` · no integrity constraints disabled · no service-role bypass · no tenant bypass · no `@ts-ignore` · no `any` · no dependency added.

---

## O. FLAKY / UNRELATED FAILURE

**None observed in Phase 2.** Every suite run in this phase was green on the first attempt:

- focused lifecycle suite: 10 / 10 (twice — before and after the final library edit)
- existing platform-admin + seed suites: 16 / 16
- DB full suite: 314 / 314 (twice)
- API full suite: 1488 / 1488
- Web full suite: 1368 / 1368

The single unrelated flake recorded in Phase 1 (`content.concurrency.integration.test.ts` C4, a live-PostgreSQL timing race) **did not recur** in either Phase 2 API run. No test was skipped, retried, or deleted.

---

## P. DEVIATIONS

| ID | Deviation | Rationale | Risk |
|----|-----------|-----------|------|
| **N-1** | Phase 2 NEW DB inventory is **3 files** (library + CLI + test) where prompt §45 lists 2 | Plan §33.2 freezes DB NEW = exactly `platform-admin-seed.ts`, `seed-platform-admin.ts`, `platform-admin-lifecycle.db.test.ts`. Prompt §8/§41 independently requires the library/CLI split (*"testable without shell-process hacks"*, *"keep CLI/env reading at the entry boundary"*). The plan and the prompt's own intent agree. | None — matches the approved plan exactly. |
| **N-2** | Test set is plan §37's 10 tests rather than the prompt's §19–§28 enumeration | Plan §37 says the file is *"exactly"* those 10; prompt §31 forbids duplicating the five round-1 schema tests; prompt §28 permits reporting the actual count. Full prompt-requirement coverage is shown in §K.2 — nothing is missing, nothing is duplicated. | None. |
| **N-3** | **No advisory lock** in the seed transaction, against plan §17.4's *"identical contract to §17.3"* | Prompt §42 explicitly says *"Do not add advisory locks."* The lock's purpose is the last-active-admin invariant (§7), which a seed can never violate — it can only insert, reactivate, or no-op, never reduce the active count. Unique `user_id` remains authoritative per §42. The `FOR SHARE` target read from §17.4/§17.5 **was** retained. | None — see §F for the full argument. |
| **N-4** | Target `status='active'` is **required**, so `invited` targets are also rejected | Plan §6 lists `PLATFORM_ADMIN_SEED_TARGET_INACTIVE` as a recommended invariant; the plan's own §6.1 test 4 uses `status='suspended'`. Prompt §28 allows covering active-status behavior in one test. Rejecting `invited` too is strictly safer than bootstrapping against a half-provisioned identity. | None in P2; if an `invited` target ever needs bootstrapping, the invariant must be changed in the plan first. |
| **N-5** | FK RESTRICT test asserts SQLSTATE **23001**, not 23503 | Postgres returns `23001 restrict_violation` specifically for `ON DELETE RESTRICT`; `23503` is the generic `foreign_key_violation`. Asserting 23001 proves the constraint *type*, not merely that some FK failed. | None — empirically observed from the live database. |
| **N-6** | CLI validates `DATABASE_URL` **before** `PLATFORM_ADMIN_APPLICATION_USER_ID` | Mirrors `seed-cli.ts` exactly (prompt §8: mirror the seed CLI). Both are still validated before any connection is opened. | None. |
| **N-7** | Result carries `administratorId` in addition to `outcome` | Plan §6.1 requires a *"`created` result"* but does not fully specify the shape. The id lets an operator confirm *which* row was touched without logging the user UUID. | None — no user id, tenant id, or connection string is ever printed. |

**No other file was created, modified, or deleted.** File inventory deviation from plan §33.2 is therefore: **0 production files, 0 test files** — the implementation matches the frozen inventory exactly. The only additional file is this report.

---

## Q. HONEST COVERAGE / KNOWN GAPS

What Phase 2 **proves**, with committed automated tests:

- The bootstrap contract end to end (fail-closed validation, create, no-op, reactivate, idempotency).
- The two schema constraints that guard it (FK RESTRICT, `user_id` NOT NULL).
- The real CLI entry point, exercised manually in §M through the real package script.

What Phase 2 does **not** prove, and why:

- **Concurrency under two simultaneous seeds is argued, not load-tested.** The guarantee rests on the unique `user_id` index plus the `FOR SHARE` read, both verified individually (tests 8 and 3/4 exercise them separately); no test spawns two concurrent seed transactions. Prompt §42 only requires *"at minimum: never create duplicate rows; final status remains valid"*, which test 8 establishes for sequential runs and the unique index establishes structurally.
- **The last-active-admin invariant has no API yet** — Phase 3 scope. The seed cannot violate it by construction (§F), but there is no runtime guard to test until the revoke endpoint exists.
- **No shared-schema parse tests** — unchanged from Phase 1 (see P1 report §K.1); Phase 3 scope.

These are known, accepted gaps for Phase 2, not oversights.

---

## R. STATUS BLOCK

```
PHASE:             PLATFORM ADMIN V1 — PHASE 2 (database bootstrap + lifecycle proof)
SCOPE:             packages/database seeds + seed CLI + db:seed:platform-admin script + lifecycle DB test
RESULT:            PASS
FILES NEW:         2 production + 1 test + 1 report
FILES MODIFIED:    1 production (package.json — scripts only, +1 line)
FILES DELETED:     0
FILES IN WINDOW:   4 (exact plan §33.2 inventory)
ROUTES:            0 of 5  — NOT STARTED
SERVICES/REPOS:    0
SEED / MIGRATION:  NONE — journal entries=21, latest=0020_neat_agent_brand, db:generate = no changes
SCHEMA:            platform_administrators + application_users untouched
PERMISSIONS:       29 (unchanged)   ROLE MAPPINGS: 55 (unchanged)
DEPENDENCIES:      +0 added / +0 removed / +0 updated (pnpm-lock.yaml untouched)
ENV:               .env.example untouched — PLATFORM_ADMIN_APPLICATION_USER_ID not added
AUDIT LOG:         no writes, no schema change, no boundary change
SEED ERROR CODES:  4 — ENV_MISSING / INVALID_USER_ID / TARGET_MISSING / TARGET_INACTIVE
SEED OUTCOMES:     3 — created / already-active / reactivated
CLI E2E:           6 / 6 PASS (test DB restored: admins=0 users=0)
GATES:             15 / 15 PASS
TESTS:             DB 314 (+10) | API 1488 (±0) | Web 1368 (±0) | TOTAL 3170 (+10)
TEST FILES:        234 (+1)
TEST SUITES:       959 (+2)
FLAKY:             none observed in Phase 2
DEVIATIONS:        7 (N-1 … N-7), all documented with rationale
BLOCKERS:          NONE
```

---

## S. NEXT SAFE STEP + VERDICT

### Next safe step

```
NEXT SAFE STEP: PLATFORM ADMIN V1 PHASE 3 — OPERATIONAL API
```

Phase 3 may begin. Its expected surface (per plan §49/§50) is `apps/api` only: `platform-admin.routes.ts` / `.service.ts` / `.repository.ts`, the `map-pg-error.ts` unique-index narrowing, `app.ts` route registration, and the §33.4 frozen API test files. It must **not** open Web, navigation, or localization work before Phase 4.

### Acceptance checklist (Phase 2)

- [x] `packages/database/src/seeds/platform-admin-seed.ts` created — pure library, no import side effects
- [x] `readPlatformAdminApplicationUserId` + `runPlatformAdminSeed` exported per plan §6
- [x] Frozen UUID regex used (no zod added to `packages/database`)
- [x] Exactly 4 error codes with the exact plan §6 names, raised fail-closed before any write
- [x] Three outcomes implemented: create / no-op / reactivate same row
- [x] Target must exist **and** be `active`; otherwise no row is written
- [x] Single transaction with `FOR SHARE` target read; no advisory lock (prompt §42)
- [x] Unique `user_id` constraint left authoritative for duplicate suppression
- [x] No `audit_logs` write, no tenant field, no user/membership/role/permission creation
- [x] `packages/database/src/seeds/seed-platform-admin.ts` created, mirroring `seed-cli.ts`
- [x] CLI/env reading confined to the entry boundary; library reads no `process.env`
- [x] `"db:seed:platform-admin": "tsx src/seeds/seed-platform-admin.ts"` added (scripts only, +1 line, +0 deps)
- [x] `packages/database/tests/platform-admin-lifecycle.db.test.ts` created with exactly plan §37's 10 tests
- [x] The five pre-existing schema tests were **not** duplicated; `platform-admin.db.test.ts` untouched
- [x] All prompt §19–§28 requirements mapped to a real test (§K.2)
- [x] Tests are order-independent, per-fixture, single-harness, self-cleaning
- [x] CLI executed end to end — 6 scenarios, correct exits and messages, test DB restored
- [x] No `0021` migration; `meta/_journal.json` untouched (21 entries, latest `0020_neat_agent_brand`)
- [x] `db:check` and `db:generate` both report no schema change
- [x] `packages/database/src/schema/**` untouched
- [x] Permissions still 29; role mappings still 55
- [x] No dependency added, removed, or updated; `pnpm-lock.yaml` untouched
- [x] `.env.example` untouched; no HTTP/web consumer of the seed (0 hits, §N.1)
- [x] No route, service, repository, `app.ts` registration, or `map-pg-error.ts` change
- [x] No Web, navigation, or localization change
- [x] No audit-log change; no tenant-permission change
- [x] Focused tests added and passing (10 / 10)
- [x] Database typecheck + lint + `db:check` + `db:generate` pass
- [x] Shared typecheck + build pass
- [x] API typecheck + lint + build pass
- [x] Full API suite passes (1488 / 1488)
- [x] Full DB suite passes (314 / 314)
- [x] Full Web suite passes (1368 / 1368)
- [x] Test counts match the plan projection exactly — DB 314 / 23 files, TOTAL 3170
- [x] Stale baseline `1453 / 3125 / 230` documented as superseded, not used
- [x] All deviations (N-1 … N-7) documented with rationale
- [x] All blockers reported (none)
- [x] File inventory confined to P2-allowed paths (4 files, verified by mtime scan)
- [x] Closure report written with sections A–S

```
PLATFORM ADMIN V1 PHASE 2: VALIDATED / CLOSED

PHASE:             PLATFORM ADMIN V1 — PHASE 2 (database bootstrap + lifecycle proof)
RESULT:            PASS
GATES:             15 / 15 PASS
TESTS:             DB 314 | API 1488 | Web 1368 | TOTAL 3170
TEST FILES:        234
ROUTES:            0 of 5 — NOT STARTED
MIGRATIONS:        NONE — journal entries=21, latest=0020_neat_agent_brand
DEPENDENCIES:      +0 / +0
DEVIATIONS:        7 (N-1 … N-7)
BLOCKERS:          NONE
NEXT SAFE STEP:    PLATFORM ADMIN V1 PHASE 3 — OPERATIONAL API
```

READY FOR PLATFORM ADMIN V1 PHASE 2 REVIEW
