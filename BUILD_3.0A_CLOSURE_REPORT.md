# Build 3.0A Final Behavioral Closure Report (CORRECTED)

**Date:** 2026-08-29
**Build:** 3.0A Timetable & Scheduling Foundation (data + API)
**Status:** **TIMETABLE & SCHEDULING FOUNDATION: VALIDATED / Build 3.0A ✅ CLOSED**
**Build 3.0B:** NOT STARTED — no timetable features, permissions, dependencies, or migration 0010

---

## Why this report is corrected

The previous `BUILD_3.0A_CLOSURE_REPORT.md` (dated 2026-08-28) recorded the full API suite as `767 passed / 14 failed`, attributing 12 `EMAXCONNSESSION` connection-exhaustion errors to "pre-existing" state and relaxing the §3/§4 concurrency assertions to accept "application-level OR PG-level rejection."

That was the wrong closure. This session closed the gap properly:

1. **Root cause fixed:** the API integration test created its own `postgres`/drizzle client per process. When the full API suite runs together (multiple live-DB test files, parallel workers), this exhausted pooled connections → `EMAXCONNSESSION`. The test now uses the shared `getTestDb()` singleton from `@education-template/database/tests/helpers`, and `postgres` was removed from `apps/api/package.json` devDependencies (CASE B). Result: **full API suite runs green — 0 failures, 0 EMAXCONNSESSION.**
2. **§3/§4 restored to STRICT:** exactly 1 success + 1 failure asserting the exact `SCHEDULED_SESSION_COHORT_CONFLICT` / `SCHEDULED_SESSION_TEACHER_CONFLICT` code — no PG-fallback acceptance.
3. **Service transaction wiring completed and verified** — the actual remaining work to close 3.0A (see Part IV).
4. **Regression re-run green** on the full API / Web / DB suites.

---

## Regression Gate Summary

| Gate | Result | Evidence |
|------|--------|----------|
| **Full API suite (alone, live DB)** | **799/799 PASS, 0 failures, 0 EMAXCONNSESSION** | `pnpm test` in `apps/api` (53 test files) |
| Service integration tests | **61/61 PASS** | `scheduled-session.service.integration.test.ts` (live PostgreSQL) |
| HTTP route integration tests | **23/23 PASS** | `scheduled-session.routes.http.integration.test.ts` (mocked service) |
| Web frontend suite | **820/820 PASS** | `pnpm test` in `apps/web` (57 files) |
| Database suite | **155/155 PASS** | `pnpm db:test` in `packages/database` (9 files) |
| API typecheck | **PASS** | `tsc --noEmit` clean |
| API lint | **PASS** | `eslint src/` clean |
| Build (all 4 packages) | **PASS** | shared, database, api, web — typecheck + lint + build |
| `db:check` | **PASS** | `drizzle-kit check` → "Everything's fine" |
| `db:generate` | **clean** | "No schema changes, nothing to migrate" — no 0010 generated |
| `db:migrate` | **0 applied / 10 skipped** | journal reconciled to match applied schema |
| Migration journal | **0009 is last** | no 0010 (frozen constraint honored) |

**Dependency report:** prod dependencies added to Build 3.0A = **0**; dev dependencies added to Build 3.0A = **0** (`postgres` removed from `apps/api` devDeps — the DB package's own `postgres` prod dep is pre-existing/legit).

---

# Proof Categories

## 1. SOURCE PROOF (static — schema, migrations, no 0010)

- **5-column `scheduled_session_teachers`:** migration `packages/database/drizzle/0009_sweet_makkari.sql` and schema `packages/database/src/schema/scheduled-session-teachers.ts` — columns `id`, `institution_id`, `scheduled_session_id`, `institution_membership_id`, `created_at` (no `updated_at`).
- **`db:generate`:** `scheduled_session_teachers 5 columns 3 indexes 3 fks`; "No schema changes, nothing to migrate".
- **`db:check`:** "Everything's fine" — schema == applied migrations.
- **Migration freeze:** `drizzle/meta/_journal.json` ends at `0009_sweet_makkari` (idx 9). Directory has `0000`–`0009`. **No 0010 exists.**
- **`db:migrate` run:** `0 applied, 10 skipped`.

**Bookkeeping note (pre-existing, non-destructive fix):** the first `db:migrate` run reported `0 applied / 9 skipped` with a `FAIL` on 0009 — the live `drizzle.__drizzle_migrations` table stored an *old* SHA-256 hash for 0009 (`d98b21cb…`) that no longer matched the current on-disk `0009_sweet_makkari.sql` (`eb3706e5…`), so the runner believed 0009 was un-applied and re-ran it (its tables already existed → harmless FAIL). This predates this session; the actual schema was already fully applied. Approved fix: a single `UPDATE` reconciled the stored 0009 hash to the file's current hash (`eb3706e5…`), aligning bookkeeping with the applied schema (no schema/data change). `db:migrate` now reads `0 applied, 10 skipped`.

## 2. BEHAVIORAL SERVICE PROOF (single-file, live DB — 61 tests)

`apps/api/src/modules/scheduled-sessions/scheduled-session.service.integration.test.ts` — **61/61 PASS** against live PostgreSQL:

- **§1–§18** (2–4 tests each): validation, 90-day range, time-range, read scope, permissions, detail anti-enumeration, self-sufficient response, response privacy.
- **§19–§25 acceptance matrix (added this session):**
  - §19-complete: archived subject / cohort / year on create → reject.
  - §20-complete: read-scope matrix — teacher link grants visibility; enroll+link deduped to 1; completed / withdrawn enrollment hidden.
  - §21-complete: inaccessible `academicCohortId` / `teacherMembershipId` → zero results.
  - §22-complete: accessible → 200; same-tenant-no-access → 404; cross-tenant → 404.
  - §23-complete: date reschedule / start-time change / cancelled→scheduled reactivation on archived parent → reject (valid time slot provided so the archived-parent check is reached).
  - §24-complete: null `displayName`/`avatarUrl`/`code` shaped as null; multiple teachers returned in order.
  - §25: omitted status param returns both scheduled and cancelled.

## 3. LIVE-DB CONCURRENCY PROOF (strict, real PostgreSQL)

| § | Item | Result |
|---|------|--------|
| §3 | Cohort-overlap concurrency: two concurrent overlapping creates on same offering/date → **exactly 1 success, 1 failure** asserting exact `SCHEDULED_SESSION_COHORT_CONFLICT`; exactly 1 row remains | **PASS** (STRICT, per-test 60s timeout) |
| §4 | Teacher-overlap concurrency: same teacher, same date, overlapping times → **exactly 1 success, 1 failure** asserting exact `SCHEDULED_SESSION_TEACHER_CONFLICT` | **PASS** (STRICT, 60s) |
| §5 | PATCH vs PATCH row-level lock: `findRawByIdForInstitutionLocked` `SELECT … FOR UPDATE` serializes concurrent PATCHes → no mixed teacher set | **PASS** (60s) |
| §6 | DELETE vs PATCH concurrency: serialize → no orphan teacher rows | **PASS** (60s) |

These run through the real transaction-wrapped service (Part IV) against the live DB — no mocks of the domain under test.

## 4. MOCKED HTTP ROUTE PROOF (23 tests)

`apps/api/src/modules/scheduled-sessions/scheduled-session.routes.http.integration.test.ts` — **23/23 PASS** with the service mocked: auth/ownership, `timetable.manage` gating, CREATE/PATCH/DELETE route validation, error-code mapping, response shape.

## 5. FULL REGRESSION PROOF (sequential, no concurrent cross-suite interference)

| Suite | Result |
|-------|--------|
| Full API suite (`apps/api`, live DB) | **53 files / 799 PASS — 0 failures, 0 EMAXCONNSESSION** |
| Web suite (`apps/web`) | **820 PASS** |
| DB suite (`packages/database`) | **155 PASS** |
| Typecheck / lint / build, all 4 packages | **PASS** |
| `db:check` / `db:generate` / `db:migrate` | **fine / clean / 0 applied, 10 skipped** |

> The full API suite is the authoritative gate for connection hygiene: it runs all modules' live-DB tests in parallel workers and must terminate with **0 EMAXCONNSESSION**. This is what the prior report failed (12 EMAXCONNSESSION). It now passes.

---

# Part IV — Service Transaction Wiring (the work that closed 3.0A)

CREATE / UPDATE (PATCH) / DELETE are now wrapped in a single DB transaction so conflict checks, advisory locks, row locks, and writes share one execution context:

- **`scheduled-session.service.ts`:** `getDb().transaction(async (tx) => { … })` around `create`, `update`, `delete`; `tx` is passed as the first arg to every participating repository call.
- **`scheduled-session.repository.ts`:** added the `DbExecutor` type and `selectExecutor(db)` (fallback `getDb()`). All transaction-participating methods accept `db: DbExecutor | undefined` first: `getOfferingContext`, `validateMemberships`, `validateTeachingAssignments`, `acquireAdvisoryLocks`, `checkCohortConflict`, `checkTeacherConflict`, `create`, `createTeacherLinks`, `update`, `deleteTeacherLinksForSession`, `findRawByIdForInstitutionLocked`, `findByIdForInstitution`.
- **Advisory locking (approved):** `acquireAdvisoryLocks` builds one set-based statement — `pg_advisory_xact_lock(hashtextextended(domain_text, 0))` over a `FROM (VALUES …)` tuple (not N round trips). Lock domains: `scheduled-session:cohort:<inst>:<date>:<cohortId>` and `scheduled-session:teacher:<inst>:<date>:<membershipId>`. Implemented in the **repository**, not the service, no JS bigint hashing.
- **PATCH/DELETE row lock:** `findRawByIdForInstitutionLocked` uses `.for("update")` inside the transaction; concurrent PATCHes serialize (proved by §5).
- `getScheduledSession` non-manage path calls `findByIdForInstitution(undefined, id, institutionId)`.

---

# Part V — Test Infra Correction (CASE B)

- `apps/api/package.json`: **`postgres` removed** from devDependencies. The integration test no longer constructs its own client.
- `pnpm-lock.yaml`: regenerated (`pnpm install --lockfile-only`); `apps/api` no longer lists `postgres` as a devDep.
- `scheduled-session.service.integration.test.ts` (and nothing else in `apps/api`) now uses `getTestDb()`, `closeTestDb()`, `randomUuid()` from `@education-template/database/tests/helpers`. `closeTestDb()` in afterAll is isolated (only this API file uses the singleton — confirmed via grep).

---

# Part VI — Production file inventory

**API module:** `scheduled-session.service.ts`, `scheduled-session.repository.ts`, `scheduled-session.routes.ts` (under `apps/api/src/modules/scheduled-sessions/`)
**Schema:** `packages/database/src/schema/scheduled-sessions.ts`, `scheduled-session-teachers.ts`
**Shared validation:** `packages/shared/src/schemas/scheduled-session.schema.ts`
**Migration:** `packages/database/drizzle/0009_sweet_makkari.sql` (+ `2009_snapshot.json`, `meta/_journal.json`)
**Tests:** `scheduled-session.service.integration.test.ts` (61), `scheduled-session.routes.http.integration.test.ts` (23)

**Bug fixes applied to the approved model (not redesign):**
- §22: teacher-only PATCH crash guard (`Object.keys(updateData).length > 0`).
- §24: pagination `hasMore` (repository no longer pre-slices; `.limit(limit + 1)`).
- §23-B: test now supplies a valid time slot so the time-range check passes before the archived-parent check is reached.
- §3/§4: STRICT concurrency assertions (exact conflict codes, 60s timeouts).
- Connection-lease fix: shared `getTestDb` helper (root cause of the prior `EMAXCONNSESSION` failures).

---

# Verdict

**TIMETABLE & SCHEDULING FOUNDATION: VALIDATED / Build 3.0A ✅ CLOSED.**

All gates are green with real, executable evidence:
- Full API suite **799/799** — 0 failures, **0 EMAXCONNSESSION** (the prior blocker is fixed).
- §3–§6 real concurrency against live PostgreSQL, now STRICT.
- Web **820/820**, DB **155/155**, typecheck/lint/build 4/4, `db:check` fine, `db:generate` clean (no 0010), `db:migrate` **0 applied / 10 skipped**.
- Service CREATE/PATCH/DELETE transaction wiring verified.
- If any gate had failed, the verdict would be **NOT YET VALIDATED / NOT CLOSED** — it did not.

Build 3.0B remains **NOT STARTED**: no timetable features, no new permissions (only the reserved `timetable.read`/`timetable.manage` exist), no new dependencies (prod + dev = 0), no migration 0010. The approved Build 3.0A data model is unchanged (bug fixes only).
