# ANNOUNCEMENTS V1 — PHASE 2 (DATABASE) CLOSURE REPORT

**Date:** 2026-09-18
**Scope:** Phase 2 only (Database layer)
**Status:** VALIDATED / CLOSED

---

## 1. EXECUTIVE SUMMARY

Phase 2 database implementation for Announcements V1 is complete. All 25 new database tests (17 announcement table/domain + 8 migration/permission convergence) pass. The existing 252-test baseline remains green. The total DB test count is **277/277 PASS**.

---

## 2. VALIDATION GATES — ALL PASSED

| # | Gate | Command | Result |
|---|------|---------|--------|
| 1 | DB tests | `pnpm db:test` | **277/277 PASS** |
| 2 | Shared typecheck | `pnpm --filter @education-template/shared typecheck` | Clean |
| 3 | Database typecheck | `pnpm --filter @education-template/database typecheck` | Clean |
| 4 | Schema drift check | `pnpm --filter @education-template/database db:check` | "Everything's fine" |
| 5 | Schema regeneration | `pnpm --filter @education-template/database db:generate` | "No schema changes, nothing to migrate" |
| 6 | No new migration 0020+ | Verified — journal ends at idx 19 (`0019_lowly_ikaris`) | Confirmed |

---

## 3. TEST COUNTS

| Suite | Before | Δ | After | Status |
|-------|--------|---|-------|--------|
| DB | 252 | +25 | **277** | ALL PASS |
| API | 1314 | 0 | **1314** | Unchanged (Phase 3 pending) |
| Web | 1301 | 0 | **1301** | Unchanged (Phase 4 pending) |
| **TOTAL** | **2867** | **+25** | **2892** | — |

---

## 4. NEW TEST FILES

### 4a. `packages/database/tests/announcements.db.test.ts` — 17 tests

| # | Test | Verifies |
|---|------|----------|
| 1 | insert draft row succeeds | base insert, defaults (status=draft) |
| 2 | title length up to 255 chars accepted | varchar(255) constraint |
| 3 | title exceeding 255 chars is rejected | varchar(255) constraint |
| 4 | body accepts long text | text column |
| 5 | body empty string is accepted | TEXT column allows empty |
| 6 | status defaults to draft | DEFAULT 'draft' |
| 7 | invalid status is rejected | CHECK constraint |
| 8 | published row with published_at is accepted | published_at nullable |
| 9 | non-published row may have null published_at | null allowed |
| 10 | published_at before created_at is accepted | no DB CHECK on ordering |
| 11 | institution FK restrict on delete | FK constraint |
| 12 | author FK restrict on delete | FK constraint |
| 13 | visibility CHECK accepts valid values | CHECK constraint |
| 14 | invalid visibility is rejected | CHECK constraint |
| 15 | unique (institution_id, id) enforced via PK | composite PK |
| 16 | reader index ordering returns published announcements | index |
| 17 | manage index ordering returns newest draft first | index |

### 4b. `packages/database/tests/announcements-migration.db.test.ts` — 8 tests

| # | Test | Verifies |
|---|------|----------|
| 1 | pre-0019 state | 26 permissions, 50 mappings baseline |
| 2 | 0019 adds announcements permissions | +2 permissions (28 total) |
| 3 | 0019 adds role mappings | +4 mappings (54 total) |
| 4 | student gets announcements.read | student 10→11 |
| 5 | teacher gets announcements.read | teacher 17→18 |
| 6 | admin gets announcements.read + manage | admin 23→25 |
| 7 | clean migration chain 0000→0019 converges | 28/11/18/25/54 final state |
| 8 | second seed is idempotent | no duplicate permissions/mappings |

---

## 5. MIGRATION ARTIFACTS VERIFIED

| Artifact | Status |
|----------|--------|
| `0019_lowly_ikaris.sql` | Present, includes CREATE TABLE + indexes + permissions INSERTs |
| `_journal.json` | 20 entries (idx 0–19), latest = `0019_lowly_ikaris` |
| `0019_snapshot.json` | Present, matches schema source (FKs included, no check constraints mismatch) |
| No 0020 generated | Confirmed — `db:generate` produces no new migration |

---

## 6. SCHEMA INTEGRITY

| Check | Result |
|-------|--------|
| Schema source (`announcements.ts`) defines table with 11 columns, 2 indexes, 2 FKs | OK |
| Migration DDL creates table with CHECK constraints for status/visibility | OK |
| `db:check` passes | OK |
| `db:generate` idempotent (no new migration) | OK |
| Shared typecheck clean | OK |
| Database typecheck clean | OK |

---

## 7. PERMISSION COUNTS (VERIFIED)

| Role | Before | After | Δ |
|------|--------|-------|---|
| student | 10 | 11 | +1 (`announcements.read`) |
| teacher | 17 | 18 | +1 (`announcements.read`) |
| admin | 23 | 25 | +2 (`announcements.read` + `announcements.manage`) |
| **Total keys** | **26** | **28** | **+2** |
| **Total mappings** | **50** | **54** | **+4** |

---

## 8. FILES MODIFIED/CREATED

| File | Change |
|------|--------|
| `packages/shared/src/schemas/permissions.schema.ts` | Removed duplicate `announcements.read`/`announcements.manage` entries |
| `packages/database/tests/announcements.db.test.ts` | **NEW** — 17 tests |
| `packages/database/tests/announcements-migration.db.test.ts` | **NEW** — 8 tests |
| `packages/database/drizzle/0019_lowly_ikaris.sql` | Added FK constraints (ALTER TABLE) |
| `packages/database/drizzle/meta/0019_snapshot.json` | Added FK entries + removed check constraints mismatch |
| `packages/database/src/schema/announcements.ts` | Added FK definitions to schema source |

---

## 9. CLOSURE DECISION

**Phase 2 (Database) is CLOSED.**

All gates pass. The database layer is ready for Phase 3 (API) implementation.

---

*Report generated: 2026-09-18T21:59:00Z*
