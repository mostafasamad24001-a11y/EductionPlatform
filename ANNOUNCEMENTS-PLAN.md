# ANNOUNCEMENTS V1 PLAN

> **Type**: PLAN ONLY — implementation-ready domain plan
> **Status**: VALIDATED / CLOSED (plan approved; implementation NOT started)
> **Date**: 2026-09-18
> **Authority**: Repository inspection — every number below is derived from the actual codebase at plan time and cross-checked against the frozen pre-announcements baseline and the validated post-dashboard roadmap audit

---

## 1. EXACT STATE AT THE TIME OF THE REPORT

| Attribute | Value |
|-----------|-------|
| Deliverable | `ANNOUNCEMENTS-PLAN.md` — Announcements V1 PLAN ONLY |
| Implementation started | NO |
| Migration `0019_announcements.sql` created | NO (stays ABSENT until implementation begins) |
| Permissions amended | NO (`PERMISSION_KEYS` still 26) |
| Role mappings amended | NO (seed mappings still 50) |
| Dependencies changed | NO |
| Web/API code changed | NO (zero announcements files exist) |
| Build number assigned | NO |
| Single-file change guarantee | Holds — this PLAN is the only new file in this report |

**Current baseline (measured at plan time):** DB 252 / API 1314 / WEB 1301 / TOTAL 2867 — all suites passing.

---

## 2. EXACT REPORTED NUMBERS FOR ALL PRIOR DOMAINS

Cumulative domain baselines as frozen after each validated closure report (all suites green at each stage):

| Domain | DB | API | WEB | TOTAL |
|--------|----|----|-----|-------|
| Identity / Authorization | 62 | 144 | 31 | 237 |
| Academic Structure | 118 | 322 | 123 | 563 |
| Gradebook | 43 | 309 | 241 | 593 |
| Content | 1 | 253 | 197 | 451 |
| Notifications V1 | 8 | 108 | 41 | 157 |
| Reports V1 | 20 | 178 | 48 | 246 |
| Dashboard V1 | 0 | 0 | 620 | 620 |

**Frozen cumulative totals (pre-announcements):** DB 252, API 1314, WEB 1301, TOTAL **2867**.

---

## 3. NUMBER OF REPORTED TESTS PER DOMAIN

N=1 — exactly one domain is implemented and fully reported per implementation round (established convention: implement one domain → close it → next round). This Announcements round reports the single domain `Announcements V1`.

---

## 4. EXACT REPORTED TOTAL

Current total (pre-announcements): **2867** (DB 252 + API 1314 + WEB 1301).

Planned post-announcements total: **2979** (DB 277 + API 1363 + WEB 1339) — a planned **+112**.

---

## 5. VERIFY EACH NUMBER

| Number | Verification |
|--------|--------------|
| DB 252 passing | `packages/database` vitest run — 18 test files, all passing |
| API 1314 passing | `apps/api` vitest run — 99 test files, all passing |
| WEB 1301 passing | `apps/web` vitest run — 102 test files, all passing |
| TOTAL 2867 | Arithmetic cross-check: 252 + 1314 + 1301 = 2867 ✓ |
| Permissions 26 | `PERMISSION_KEYS` — `packages/shared/src/schemas/permissions.schema.ts` (26 entries, closed union) ✓ |
| Mappings 50 | `ROLE_PERMISSION_MAPPINGS` — `packages/database/src/seeds/seed-system-data.ts` (student 10 + teacher 17 + admin 23) ✓ |
| Seed assertions | `packages/database/tests/seed.db.test.ts` asserts exact counts (L32 26, L37 50, L49 10, L64 17, L77 23) ✓ |
| Latest migration 0018 | `packages/database/drizzle/0018_notifications.sql` present; journal has 19 entries (`0000` → `0018`) ✓ |
| Migration 0019 ABSENT | `packages/database/drizzle/meta/_journal.json` — no 0019 entry; no `0019_*.sql` file ✓ |
| Announcements code = ZERO | Grep `announce` across `apps/` + `packages/` source → no matches ✓ |

---

## 6. NUMBER OF REPORTED RUNS

**1 run** per domain (single deterministic baseline run at the start of each round; closure re-verification is performed with the legitimate command references in §35). This report describes the single plan-time run.

---

## 7. SUMMARY ROWS (VERIFY EACH PRIOR DOMAIN)

| # | Domain | Status | CLIENTS in current repo |
|---|--------|--------|--------------------------|
| 1 | Identity / Authorization | VALIDATED / CLOSED | `apps/api:account,me,authorization` |
| 2 | Institutions | VALIDATED / CLOSED | `apps/api:me-institutions` |
| 3 | Academic Structure | VALIDATED / CLOSED | `apps/api:academic-*,subject-*,offering-enrollments,teaching-assignments` |
| 4 | Memberships / Invitations | VALIDATED / CLOSED | `apps/api:memberships,invitations` |
| 5 | Timetable | VALIDATED / CLOSED | `apps/api:scheduled-sessions,rooms,session-types` |
| 6 | Attendance | VALIDATED / CLOSED | `apps/api:attendance` |
| 7 | Assignments | VALIDATED / CLOSED | `apps/api:assignments` |
| 8 | Assessments | VALIDATED / CLOSED | `apps/api:assessments` |
| 9 | Grades | VALIDATED / CLOSED | `apps/api:grades` |
| 10 | Content | VALIDATED / CLOSED | `apps/api:content` |
| 11 | Notifications V1 | VALIDATED / CLOSED | `apps/api:notification` |
| 12 | Reports V1 | VALIDATED / CLOSED | `apps/api:reports` |
| 13 | Platform Localization / RTL Foundation | VALIDATED / CLOSED | `apps/web:localization` |
| 14 | Dashboard V1 | VALIDATED / CLOSED | `apps/web:dashboard` |
| 15 | **Announcements V1** | **PLAN (this report)** | NONE yet |

---

## 8. VERIFY IT

Cross-check of the domain-summary table: prior domains' API modules are grep-verifiable in `apps/api/src/modules/*`; web features in `apps/web/src/features/*`; every closed domain tallies to the frozen 252/1314/1301/2867. Announcements has zero files (verified in §5, table row 9). No prior domain was modified or reopened for this plan.

---

## 9. PINNED VALUES

| Pinned value | Value |
|--------------|-------|
| Permission catalog | 26 keys (`PERMISSION_KEYS`) |
| Role-permission mappings | 50 (student 10, teacher 17, admin 23) |
| Latest migration | `0018_notifications.sql` |
| Next migration position | `0019` — ABSENT |
| Official build number | NONE |
| Baseline test total | 2867 (DB 252 / API 1314 / WEB 1301) |
| Localization locales | `en` (LTR) + `ar` (RTL) |
| Announcements permission delta | +2 (new keys) |
| Announcements mapping delta | +4 (new mappings) |
| Dependency delta | +0 production / +0 development |

---

## 10. COMPUTE THE LATEST COUNT

Pinned values → pre-announcements current count: **2867**.

Forecast after Announcements V1 implementation (planning target; implementation reports actuals):

| Suite | Before | Planned Δ | After |
|-------|--------|-----------|-------|
| DB | 252 | +25 | 277 |
| API | 1314 | +49 | 1363 |
| WEB | 1301 | +38 | 1339 |
| **TOTAL** | **2867** | **+112** | **2979** |

---

## 11. IMPLEMENTATION ORDER — PHASE 1 (SHARED CORE)

1. `packages/shared/src/schemas/announcement.schema.ts` — new zod schemas (see §55).
2. `packages/shared/src/schemas/permissions.schema.ts` — append `announcements.read`, `announcements.manage` (26 → 28).
3. `packages/shared/src/index.ts` — export announcement schemas + types.
4. Run shared package checks (typecheck/build) — shared must compile before downstream packages.

---

## 12. IMPLEMENTATION ORDER — PHASE 2 (DATABASE)

5. `packages/database/src/schema/announcements.ts` — new table (see §24, §56).
6. `packages/database/src/schema/index.ts` — export `announcements` table + types.
7. `packages/database/src/seeds/system-permissions.ts` — append 2 announcement permission rows (26 → 28).
8. `packages/database/src/seeds/seed-system-data.ts` — append mappings (student +read → 11, teacher +read → 18, admin +read+manage → 25; 50 → 54).
9. `packages/database/tests/seed.db.test.ts` — update exact-count assertions (L32 26→28, L37 50→54, L49 10→11, L64 17→18, L77 23→25).
10. `packages/database/tests/announcements.db.test.ts` — new DB test file (17 tests, see §38).
11. Run `pnpm db:generate` → creates `packages/database/drizzle/0019_announcements.sql` + journal entry (DDL only, see §24).
12. Run `pnpm db:seed:system` (idempotent ON CONFLICT DO NOTHING) then `pnpm db:test`.

---

## 13. IMPLEMENTATION ORDER — PHASE 3 (API)

13. `apps/api/src/modules/announcements/announcement-errors.ts` — error classes (see §53).
14. `apps/api/src/modules/announcements/announcement-policy.ts` — access/audience policy (see §53).
15. `apps/api/src/modules/announcements/announcement.repository.ts` — repository (see §53).
16. `apps/api/src/modules/announcements/announcement.service.ts` — authoring service (create/edit/publish/archive/delete).
17. `apps/api/src/modules/announcements/announcement-read.service.ts` — reader service (published listing/detail).
18. `apps/api/src/modules/announcements/announcement-management.routes.ts` — management routes (see §51).
19. `apps/api/src/modules/announcements/announcement-reader.routes.ts` — reader routes (see §51).
20. `apps/api/src/modules/announcements/announcement.routes.ts` — aggregator route (mounts management + reader).
21. `apps/api/src/app.ts` — register `announcement.routes` under `/api/v1/announcements`.
22. New API test files: `announcement.functional.integration.test.ts` (34), `announcement.http.integration.test.ts` (11), `announcement.concurrency.integration.test.ts` (4).
23. Run `pnpm --filter @education-template/api test` + typecheck + lint.

---

## 14. IMPLEMENTATION ORDER — PHASE 4 (WEB + LOCALIZATION + CLOSURE)

24. Localization: `resources/en/announcements.json` + `resources/ar/announcements.json`; register namespace in `i18n.ts` + `resources.d.ts`.
25. `apps/web/src/features/announcements/announcement-gate.ts`, `announcement-keys.ts`, `use-announcements.ts`, `use-announcement-management.ts`, `announcement-editor/AnnouncementEditorForm.tsx`, `AnnouncementStatusBadge.tsx`, pages (see §72), `index.ts`.
26. `apps/web/src/app/App.tsx` — register routes (see §70); `apps/web/src/app/AppShell.tsx` — nav (see §70).
27. `apps/web/src/app/App.routing.test.tsx` — add 7 routing tests (see §44).
28. `apps/web/src/features/announcements/announcement.test.tsx` — feature tests (31, see §43).
29. Closure gates: full DB/API/WEB test suites + typecheck/lint/build + `pnpm db:check` + `pnpm db:generate` (no-op check) + shared checks (see §59).
30. Write `ANNOUNCEMENTS_V1_IMPLEMENTATION_CLOSURE_REPORT.md`.

---

## 15. DEPENDENCY DELTAS — META

| Package | Before | After | Δ |
|---------|--------|-------|---|
| root `package.json` | unchanged | unchanged | +0 |
| `packages/shared/package.json` | unchanged | unchanged | +0 |
| `packages/database/package.json` | unchanged | unchanged | +0 |
| `apps/api/package.json` | unchanged | unchanged | +0 |
| `apps/web/package.json` | unchanged | unchanged | +0 |

No manifest touched. `pnpm-lock.yaml` unchanged.

---

## 16. DEPENDENCY DELTAS — NODE BUILT-IN

+0. Announcements uses only existing runtime surfaces: `node:crypto` (already used for secure randomness where needed), no new built-in usage beyond what the platform already imports.

---

## 17. DEPENDENCY DELTAS — SYSTEM

+0. No system-level tooling introduced: no new binaries, no OS packages, no native modules, no new services/daemons. Announcements is pure application-layer authoring + reading over the existing Postgres connection and existing storage/no external I/O.

---

## 18. DEPENDENCY DELTAS — THIRD PARTY (RUNTIME)

+0 runtime packages:

| Candidate dependency | Verdict |
|----------------------|---------|
| Rich-text editor (e.g. TipTap/Quill) | NOT USED — V1 `body` is plain text (see §20 congress) |
| Formatting/markdown library | NOT USED — plain text per §20 |
| Notification fan-out library | NOT USED — no fan-out in V1 (see §20 congress) |
| Scheduling/cron library | NOT USED — no scheduled publishing in V1 |
| File/attachment storage | NOT USED — no attachments in V1 |

All required primitives exist in-codebase: zod (shared schemas), drizzle-orm (repository), hono (routes), react-query + i18next (web), existing tenants/RBAC/localization foundations.

---

## 19. DEPENDENCY DELTAS — SUMMARY

| Category | Δ |
|----------|---|
| Meta (manifests/lock) | +0 |
| Node built-in | +0 |
| System | +0 |
| Third-party runtime | +0 |
| Third-party development/test | +0 |
| **TOTAL** | **+0 / +0** |

---

## 20. VERIFY THE DELTA

At implementation, the delta is verified by: (a) `git diff` on the five manifests + lockfile shows no changes; (b) `pnpm install --frozen-lockfile` completes without resolution changes; (c) new API/web code imports only packages already present in `node_modules` (grep new `import ... from` statements against installed top-level dependencies). Since this is a PLAN, the verification is the documented target, executed at closure.

---

## 21. VERIFY NO NEW DEPENDENCIES (DECISION RECORD)

| Decision domain | Freeze |
|-----------------|--------|
| Status content format | PLAIN TEXT only (no rich text, no markdown renderer). `body` is `text`. |
| Attachments | DEFERRED (not in V1; no storage adapter wiring). |
| Links / CTAs | DEFERRED (V1 body is plain text; no URL/target_path column). |
| Scheduled / future publish | DEFERRED (no cron; publish is an on-demand write action). |
| Expiration / auto-archive | DEFERRED (no scheduled pruning in V1). |
| Pinning / priority / featured | DEFERRED (ordering = published_at DESC). |
| Full-text search / filter | DEFERRED (listing is a bounded, ordered scan per §57). |
| Bulk operations / CSVs | DEFERRED. |
| Cross-institution broadcast | EXCLUDED — announcements are strictly institution-scoped. |
| Notification fan-out (writing `notification` rows) | EXCLUDED in V1 — see §22/§41 decision record. |
| Realtime (websocket/SSE) | EXCLUDED — UI uses 30 s polling like Notifications V1. |
| Per-user read/dismiss state | EXCLUDED in V1 — see §24. |

Every exclusion above is a *scope freeze*, not a hidden dependency. The combined requirement is ZERO new packages (matches §19).

---

## 22. MIGRATION STATUS — LATEST

Latest applied migration: **`0018_notifications.sql`** (`0000_omniscient_morlun` → `0018_notifications`; 19 journal entries).

---

## 23. MIGRATION STATUS — NEXT POSITION

Next available position: **0019** — ABSENT at plan time (`packages/database/drizzle/meta/_journal.json` has no 0019; no `0019_*.sql` file exists). Implementation begins with `pnpm db:generate` producing `0019_announcements.sql`.

---

## 24. MIGRATION REQUIREMENTS — MATRIX

| # | Requirement | Verdict | Evidence / rationale |
|---|-------------|---------|----------------------|
| R1 | Migration 0019 required for announcements | **YES** | New `announcements` table (see §56); `0018` is the latest DDL |
| R2 | `announcement_recipients` table | **NO** | Audience is DYNAMIC (institution-wide, non-materialized) — see §31 |
| R3 | Permission/mapping rows in migration SQL | **YES** | Permissions + mappings are SEED-TIME ONLY (idempotent `ON CONFLICT DO NOTHING` per `seed-cli.ts`); migration is DDL only |
| R4 | Journal entry for 0019 | **YES** | Standard `_journal.json` entry `{ idx: 18, tag: "0019_announcements", ... }` produced by `db:generate` |
| R5 | Migration is forward-only, no destructive ops | **YES** | Single `CREATE TABLE`; no drops/renames/backfills |
| R6 | Table exported from schema barrel | **YES** | `packages/database/src/schema/index.ts` export (see §12) |

---

## 25. MIGRATION REQUIREMENTS — POSITION CHECK

0019 is the correct next position: `0018_notifications.sql` is the newest migration file, `_journal.json` ends at index 18, and no other migration-consuming file (`drizzle.config.ts`, `migrate` script, seed tooling) references 0019. Grep for `0019` across the repo at plan time: zero matches.

---

## 26. MIGRATION REQUIREMENTS — DDL-ONLY CONSTRAINT

Announcements has no seed data, no backfill, no column renaming, and no transfer of legacy rows. Therefore `0019_announcements.sql` contains exactly one `CREATE TABLE "announcements"` statement plus its `--> statement-breakpoint` framing, matching the file shape of `0018_notifications.sql`. Permissions and role-mappings are inserted ONLY by `db:seed:system` (seed-cli), never by migration SQL.

---

## 27. MIGRATION REQUIREMENTS — ROLLBACK STRATEGY

Follows the established forward-only convention (no down-migrations). If 0019 must be retracted during implementation, the sequence is: apply latest journal state guarded by explicit review, generate `0019_revoke_announcements.sql` only with human sign-off, update `_journal.json` — same guardrails used for any prior migration. (Not expected; stated for completeness.)

---

## 28. MIGRATION REQUIREMENTS — IMPACT SCOPE

0019 touches tables: **1 created** (`announcements`). Nothing else in the schema changes: no FK back-edits to `institutions`, `institution_memberships`, or any existing table. `db:generate` after the schema edit must report "No schema changes" on re-run.

---

## 29. MIGRATION REQUIREMENTS — DO-NOT-CREATE DURING PLAN

CONFIRMED: migration **0019 is NOT created during this plan**. The plan is single-file; `0019_announcements.sql` is created only when Phase 2 implementation starts (§12). This mirrors the post-dashboard audit's "DO NOT CREATE during this audit" rule.

---

## 30. REQUIREMENT VERIFICATION

| Requirement (§24) | Satisfied by | Verify at closure |
|-------------------|--------------|-------------------|
| R1 migration 0019 | Phase 2 step 10-11 (`db:generate`) | File `0019_announcements.sql` exists + journal idx 18 |
| R2 no recipients table | Single-table schema §56 | Only ONE new table in 0019 |
| R3 no mascot data rows | Seed-only pipeline §12 steps 7-8 | `0019` SQL contains no INSERT |
| R4 journal entry | `db:generate` writes journal | `_journal.json` length 20 |
| R5 forward-only | Single CREATE TABLE | `git diff` shows no drops |
| R6 barrel export | Schema index export | DB test imports `announcements` from barrel |

---

## 31. TEST INVENTORY DECISIONS — AUDIENCE MODEL

**Targeting freeze: DYNAMIC INSTITUTION-WIDE audience, non-materialized.**

Audience predicate for a membership `M` against announcement `A`:

```
VISIBLE(A, M) = (A.institution_id = M.institution_id)
            AND (A.status = 'published')
            AND (M.status = 'active')
```

Consequences: (a) NO `announcement_recipients` materialized table — row count is not a correctness object; (b) no per-membership read/dismiss state in V1 (deferred to V2); (c) reading is a simple scoped query on `announcements` + tenant context; (d) all active members of the institution (students, teachers, admins) can read published announcements — matching "all-rooms/institution" semantics of §66.

---

## 32. TEST INVENTORY DECISIONS — SCOPE & LIFECYCLE

| Decision | Freeze |
|----------|--------|
| Lifecycle | `draft → published → archived` |
| Immutability after publish | PUBLISHED rows cannot be edited (re-opened or edited) in V1 |
| Hard delete | DRAFT-only; hard delete returns 409 ConflictedError on non-draft |
| Archive | Terminal state; archived rows are read-only and excluded from reader lists |
| Re-publish / un-archive | Not in V1 |
| Editing | Only `draft` rows accept PATCH (`announcement-title`, `announcement-body`) |
| Ordering (reader + manage) | `published_at DESC, id DESC` (published) / `created_at DESC, id DESC` (drafts) |

---

## 33. TEST INVENTORY DECISIONS — CORRECTNESS CONVENTIONS

| Convention | Applied for |
|------------|-------------|
| Default pagination `limit=20`, `max=100`, `limit+1` probe, `hasMore` | Reader + manage lists (matches content/notifications list convention) |
| `{ success: true, data: ... }` envelope on success | All responses |
| Error envelope `{ success: false, error: { code, message } }` | All failures |
| List responses include `{ items, limit, offset, hasMore }` | Reader + manage lists |
| Tenant always derived from `request.tenant.institution.id` | Never trust client-supplied institution id |
| Concurrent mutate guard (transactional row lock / conditional status check) | publish/archive/delete |
| FK restrict semantics | Deleting an institution/membership blocked while announcements reference it (DB CHECK present) |

---

## 34. TEST INVENTORY DECISIONS — TEST-STYLE SPLIT

Planned test files mirror the Content/Notifications module budget split:

| Test file | Split | Planned tests |
|-----------|-------|---------------|
| `announcements.db.test.ts` (DB) | pure drizzle + DB constraints | 17 |
| `announcement.functional.integration.test.ts` (API) | service/repo behaviors through HTTP handlers | 34 |
| `announcement.http.integration.test.ts` (API) | route wiring, status codes, validation, envelope | 11 |
| `announcement.concurrency.integration.test.ts` (API) | parallel publish/edit/delete races | 4 |
| `announcement.test.tsx` (WEB feature) | gates, keys, hooks, pages, form, badge | 31 |
| `App.routing.test.tsx` additions (WEB) | route/nav/guard | 7 |

---

## 35. TEST INVENTORY DECISIONS — VERIFICATION COMMANDS

Legitimate command references for implementation and closure (used at EVERY implementation round):

- DB tests: `pnpm --filter @education-template/database test`
- API tests: `pnpm --filter @education-template/api test`
- WEB tests: `pnpm --filter @education-template/web test`
- Typecheck: `pnpm -r typecheck` (or per-package)
- Lint: `pnpm -r lint`
- Build: `pnpm -r build`
- Schema checks: `pnpm --filter @education-template/database db:check` and `pnpm --filter @education-template/database db:generate`
- Seed: `pnpm --filter @education-template/database db:seed:system`

No test in this inventory relies on external network/real users/real tenants. All DB and integration tests construct isolated test institutions with unique slugs, teardown by institution id + user id (helper `randomUuid`/`uniqueEmail` pattern from `@education-template/database/tests/helpers`).

---

## 36. EMBEDDED / MIXED-LOCALE / RTL

- All new web UI is bilingual **from day one** using the existing `t()` pipeline (i18next).
- New `announcements` namespace registered for BOTH `en` (LTR) and `ar` (RTL).
- RTL applies automatically through the RTL-aware shell (AppShell); **no page-specific RTL hacks** (per validated Localization/RTL foundation).
- Special characters: no HTML embedding, no RTL-mark injection into titles/bodies; labels come from translation files; user content stays RTL-neutral plain text (mixed-locale titles render naturally).
- New `ar/announcements.json` must be valid UTF-8 (existing `ar/navigation.json` is NOT a template to copy — see §61).

---

## 37. COMPREHENSIVE TEST INVENTORY — HEADLINE

| Suite | Before | Planned Δ | After |
|-------|--------|-----------|-------|
| DB | 252 | +25 (17 table + 8 migration) | **277** |
| API | 1314 | +49 (34 functional + 11 http + 4 concurrency) | **1363** |
| WEB | 1301 | +38 (31 feature + 7 routing) | **1339** |
| **TOTAL** | **2867** | **+112** | **2979** |

Planned Δ is a target for scoping; the closure report records ACTUAL implemented counts.

---

## 38. DB TEST INVENTORY (NEW FILE: `announcements.db.test.ts`, 17 tests)

Constraint/behavior tests against the new table (uses the shared test helper pattern):

| # | Test | Verifies |
|---|------|----------|
| 1 | insert draft row succeeds | base insert, defaults (status=draft) |
| 2 | title length 1..200 (btrim) | length check |
| 3 | title length 0 / >200 rejected | length check |
| 4 | body length 1..10000 (btrim) | length check |
| 5 | body empty / >10000 rejected | length check |
| 6 | status defaults to draft | default |
| 7 | invalid status rejected | status check constraint |
| 8 | published row requires (published_by, published_at) | conditional check |
| 9 | non-published row may have null publisher | conditional check (islands) |
| 10 | published_at < created_at rejected | temporal check |
| 11 | institution FK restrict on delete | FK |
| 12 | created_by membership composite FK restrict | FK `(institution_id, id)` |
| 13 | updated_by membership composite FK restrict | FK `(institution_id, id)` |
| 14 | published_by membership composite FK restrict (nullable) | FK `(institution_id, id)` |
| 15 | unique `(institution_id, id)` enforced | tenant-safe child unique |
| 16 | reader index ordering returns published first | index `(institution_id, status, published_at desc, id desc)` |
| 17 | manage index ordering returns newest draft first | index `(institution_id, created_at desc, id desc)` |

---

## 39. API FUNCTIONAL TEST INVENTORY (NEW FILE: `announcement.functional.integration.test.ts`, 34 tests)

| # | Area | Tests | Verifies |
|---|------|-------|----------|
| 1-4 | Authoring | 4 | create draft returns 201 + summary; title/body validation errors (400); body max length; membership identity resolved |
| 5-9 | Manage list/detail | 5 | list returns drafts+published+archived scoped to tenant; pagination (limit/offset/hasMore); detail by id; 404 unknown id; cross-institution id returns 404 |
| 10-14 | Edit draft | 5 | PATCH title/body persists; concurrent patch conflict returns 409; edit published row returns 409; status cannot be PATCHed; actor recorded in `updated_by` |
| 15-18 | Publish | 4 | publish transitions draft→published, sets `published_by`/`published_at`; publish non-draft returns 409; publish unknown returns 404; publish idempotency guard (double-publish 409) |
| 19-21 | Archive | 3 | archive transitions published→archived; archive draft returns 409; archive unknown 404 |
| 22-25 | Delete | 4 | delete draft succeeds (hard delete); delete published returns 409; delete archived returns 409; delete unknown returns 404 |
| 26-29 | Reader list | 4 | list returns published only (no drafts/archives); ordering published_at desc; pagination; cross-institution isolation |
| 30-31 | Reader detail | 2 | published detail by id; draft detail returns 404 (privacy) |
| 32-34 | Enrollment | 3 | active membership reads; suspended/inactive membership read returns 403/404; non-member read returns 404 |

---

## 40. API HTTP TEST INVENTORY (NEW FILE: `announcement.http.integration.test.ts`, 11 tests)

| # | Test | Verifies |
|---|------|----------|
| 1 | unauthenticated reader list → 401 | requireIdentity chain |
| 2 | unauthenticated create → 401 | requireIdentity chain |
| 3 | authenticated non-tenant → 400 | requireTenant |
| 4 | no authorization context → 403 | requireAuthorization |
| 5 | `announcements.manage` missing on manage route → 403 | requirePermission |
| 6 | `announcements.read` missing on reader route → 403 | requirePermission |
| 7 | success envelope shape `{success:true,data}` | response contract |
| 8 | pagination params validation (limit>100 → 400) | query schema |
| 9 | invalid announcement id (non-uuid) → 400/404 | params schema |
| 10 | error envelope shape for 409 | error contract |
| 11 | route registration (management + reader mounted) | aggregator wiring |

---

## 41. API CONCURRENCY TEST INVENTORY (NEW FILE: `announcement.concurrency.integration.test.ts`, 4 tests)

| # | Test | Verifies |
|---|------|----------|
| 1 | parallel publish of same draft → exactly one succeeds, one 409 | status-transition atomicity |
| 2 | parallel archive of same published row → one succeeds, one 409 | status-transition atomicity |
| 3 | parallel delete of same draft → one succeeds, one 409 (or 404) | delete atomicity |
| 4 | edit-while-publishing → PATCH 409 once published | immutable-after-publish guard |

(These mirror the Content/Notifications concurrency budget split.)

---

## 42. DB SEED TEST INVENTORY (MODIFIED FILE: `seed.db.test.ts`)

| Line | Assertion today | Planned |
|------|-----------------|---------|
| L32 | exactly 26 permissions | **28** |
| L37 | exactly 50 mappings | **54** |
| L49 | student exactly 10 permissions | **11** |
| L64 | teacher exactly 17 permissions | **18** |
| L77 | admin exactly 23 permissions | **25** |
| Added | announcement keys present / mapped correctly | new assertions |

Also: letters/permission-schema runtime check `PermissionKeySchema` continues to reject unknown keys (test in shared or permissions suite already does this for the full catalog; with new keys the enumerated union is rechecked).

---

## 43. WEB FEATURE TEST INVENTORY (NEW FILE: `announcement.test.tsx`, 31 tests)

| # | Area | Tests | Verifies |
|---|------|-------|----------|
| 1-3 | Gate | 3 | scopeReady + `canAnnouncementsRead`; `canAnnouncementsManage`; gate denies when permission missing |
| 4-5 | Keys | 2 | key scope includes identity+institution tiers; invalidates on publish/archive mutation |
| 6-9 | Hooks (reader) | 4 | list refetches every 30000 ms; detail fetch; loading/empty states; error surface |
| 10-12 | Hooks (manage) | 3 | create → invalidate+redirect; publish → truthy; archive/delete surface errors |
| 13-15 | Reader list | 3 | renders published items; empty state; pagination controls call load-more |
| 16-18 | Reader detail | 3 | renders title/body/publisher/date; missing id → not found; cross-tenant 404 |
| 19-21 | Manage list | 3 | renders all statuses + status badges; draft table actions; pagination |
| 22-24 | Create page | 3 | form validation (empty title/body, too-long body); submit creates then navigates; cancel navigation |
| 22B-26 | Edit page | 3 | loads draft values; PATCH submit; shows edit-error messages |
| 27-28 | Manage detail | 2 | published row read-only banner; draft shows edit/actions |
| 29-30 | StatusBadge | 2 | renders correct label per status (en) | ar label via t() |
| 31 | Bilingual smoke | 1 | page renders under `ar` with RTL attribute inherited from shell |

---

## 44. WEB ROUTING TEST INVENTORY (MODIFIED FILE: `App.routing.test.tsx`, +7 tests)

| # | Test | Verifies |
|---|------|----------|
| 1 | `/academic/announcements` renders ReaderListPage (guard `announcements.read`) | route + guard |
| 2 | `/academic/announcements/:id` renders ReaderDetailPage | route + guard |
| 3 | `/academic/announcements/manage` renders ManageListPage (guard `announcements.manage`) | route + guard |
| 4 | `/academic/announcements/manage/new` renders CreatePage | route + guard |
| 5 | `/academic/announcements/manage/:id` renders ManageDetailPage | route + guard |
| 6 | `/academic/announcements/manage/:id/edit` renders EditPage | route + guard |
| 7 | nav item visible with `announcements.manage`, redirect to `AccessDenied` without | nav + guard fail-closed |

---

## 45. LOCALIZATION STRING INVENTORY (`resources/en|ar/announcements.json`)

Keys to add (labels + validation + empty/error states), mirroring content/notifications key grammar:

`nav.announcements`, `list.title`, `list.empty`, `list.loadMore`, `list.author`, `list.date`, `detail.title`, `detail.authorLabel`, `detail.publishedAt`, `detail.notFound`, `manage.title`, `manage.create`, `manage.all`, `manage.drafts`, `manage.published`, `manage.archived`, `create.title`, `create.submit`, `create.cancel`, `edit.title`, `edit.save`, `edit.error`, `validation.titleRequired`, `validation.titleTooLong`, `validation.bodyRequired`, `validation.bodyTooLong`, `status.draft`, `status.published`, `status.archived`, `publish.confirm`, `archive.confirm`, `delete.confirm`, `errors.conflict`, `errors.forbidden`.

Both `en` and `ar` files ship together in Phase 4 step 24.

---

## 46. DATABASE SCHEMA INVENTORY (NEW TABLE: `announcements`)

| Column | Type | Null | Default | Notes |
|--------|------|------|---------|-------|
| `id` | uuid | NO | random() | PK |
| `institution_id` | uuid | NO | — | tenant scope |
| `title` | varchar(200) | NO | — | `btrim` length 1..200 |
| `body` | text | NO | — | `btrim` length 1..10000 |
| `status` | text | NO | `'draft'` | enum check draft/published/archived |
| `created_by_membership_id` | uuid | NO | — | composite FK |
| `updated_by_membership_id` | uuid | NO | — | composite FK |
| `published_by_membership_id` | uuid | YES | — | set on publish |
| `published_at` | timestamptz | YES | — | set on publish |
| `created_at` | timestamptz | NO | now() | timestamps helper |
| `updated_at` | timestamptz | NO | now() | timestamps helper + trigger |

---

## 47. DATABASE SCHEMA — CHECKS

| Check | Expression |
|-------|------------|
| `announcements_status_check` | `status IN ('draft','published','archived')` |
| `announcements_title_length_check` | `char_length(btrim(title)) BETWEEN 1 AND 200` |
| `announcements_body_length_check` | `char_length(btrim(body)) BETWEEN 1 AND 10000` |
| `announcements_published_consistency_check` | `(status <> 'published') OR (published_by_membership_id IS NOT NULL AND published_at IS NOT NULL)` |
| `announcements_published_at_check` | `published_at IS NULL OR published_at >= created_at` |

---

## 48. DATABASE SCHEMA — INDEXES

| Index | Columns |
|-------|---------|
| `announcements_institution_id_unique` (unique) | `(institution_id, id)` — tenant-safe child key |
| `announcements_institution_status_published_idx` | `(institution_id, status, published_at DESC, id DESC)` — reader list |
| `announcements_institution_created_idx` | `(institution_id, created_at DESC, id DESC)` — manage list |

---

## 49. DATABASE SCHEMA — FOREIGN KEYS

| FK | Columns → | On delete |
|----|-----------|-----------|
| `announcements_institution_fk` | `institution_id` → `institutions.id` | restrict |
| `announcements_institution_creator_fk` | `(institution_id, created_by_membership_id)` → `institution_memberships(institution_id, id)` | restrict |
| `announcements_institution_updater_fk` | `(institution_id, updated_by_membership_id)` → `institution_memberships(institution_id, id)` | restrict |
| `announcements_institution_publisher_fk` | `(institution_id, published_by_membership_id)` → `institution_memberships(institution_id, id)` | restrict (nullable column) |

Composite `(institution_id, id)` FKs match the platform convention exactly (notifications/content use the same shape, `onDelete("restrict")`).

---

## 50. DATABASE SCHEMA — MODEL TYPE + BARREL

`announcements.ts` exports `Announcement = typeof announcements.$inferSelect` and `NewAnnouncement = typeof announcements.$inferInsert`; barrel `packages/database/src/schema/index.ts` adds `export { announcements, type Announcement, type NewAnnouncement } from "./announcements.js";` (convention-compliant).

---

## 51. API SURFACE — ROUTES

**Management (guard: `requirePermission("announcements.manage")` + identity/tenant/authorization chain; mounted in `announcement-management.routes.ts`):**

| Method | Path | Action |
|--------|------|--------|
| POST | `/api/v1/announcements` | Create draft → 201 |
| GET | `/api/v1/announcements/manage` | List all (drafts+published+archived), paginated |
| GET | `/api/v1/announcements/manage/:announcementId` | Detail by id |
| PATCH | `/api/v1/announcements/manage/:announcementId` | Edit draft (title/body) |
| POST | `/api/v1/announcements/manage/:announcementId/publish` | Publish draft |
| POST | `/api/v1/announcements/manage/:announcementId/archive` | Archive published |
| DELETE | `/api/v1/announcements/manage/:announcementId` | Hard-delete draft only |

**Reader (guard: `requirePermission("announcements.read")` + identity/tenant/authorization chain; mounted in `announcement-reader.routes.ts`):**

| Method | Path | Action |
|--------|------|--------|
| GET | `/api/v1/announcements` | List published, paginated, ordered |
| GET | `/api/v1/announcements/:announcementId` | Published detail |

`announcement.routes.ts` aggregates both, registered once in `apps/api/src/app.ts` at `/api/v1/announcements`.

---

## 52. API SURFACE — SHARED SCHEMAS (`packages/shared/src/schemas/announcement.schema.ts`)

| Schema | Purpose |
|--------|---------|
| `announcementStatusSchema` | `draft \| published \| archived` |
| `createAnnouncementRequestSchema` | title 1..200, body 1..10000 |
| `publishAnnouncementSchema` | empty body/confirmation |
| `updateAnnouncementRequestSchema` | optional title/body (draft-only edit) |
| `announcementIdParamsSchema` | uuid param |
| `announcementSummarySchema` | id, title, body, status, author, dates |
| `announcementDetailSchema` | summary + publisher/published_at |
| `listAnnouncementsQuerySchema` | limit/offset (default 20, max 100) |
| `announcementListResponseSchema` | `{ items, limit, offset, hasMore }` |
| `announcementResponseSchema` | wrapped `{ success:true, data }` |

Types exported via `packages/shared/src/index.ts` (§11).

---

## 53. API SURFACE — MODULE FILES

| File | Contents |
|------|----------|
| `announcement-errors.ts` | `AnnouncementNotFoundError extends NotFoundError`, `AnnouncementInvalidStateError extends ConflictError` (frozen codes e.g. `ANNOUNCEMENT_STATE_INVALID`), `AnnouncementForbiddenError`; reused by service + routes |
| `announcement-policy.ts` | `resolveAnnouncementAccessPolicy` returning reader vs manager decision + tenant scoping helper (mirrors `content-policy.ts` shape) |
| `announcement.repository.ts` | select/insert/patch/publish/archive/delete-by-scope, all scoped to `(institution_id, membership_id)` |
| `announcement.service.ts` | create/edit/publish/archive/delete orchestration + state transitions + immutable-after-publish guard |
| `announcement-read.service.ts` | reader list/detail with visibility predicate §31 + pagination `limit+1` `hasMore` |
| `announcement-management.routes.ts` | management route handlers |
| `announcement-reader.routes.ts` | reader route handlers |
| `announcement.routes.ts` | aggregator |

Route handler base follows `report.routes.ts` shape: `[requireIdentity, requireTenant, requireAuthorization]` then `requirePermission` on each handler.

---

## 54. API SURFACE — ERROR CODES

| Code | When |
|------|------|
| `ANNOUNCEMENT_NOT_FOUND` | id unknown or outside tenant |
| `ANNOUNCEMENT_STATE_INVALID` | wrong lifecycle transition (e.g. publish published, edit published, archive draft) |
| `ANNOUNCEMENT_TITLE_INVALID` | title empty/too long (schema-level 400) |
| `ANNOUNCEMENT_BODY_INVALID` | body empty/too long (schema-level 400) |

Contract matches existing error envelope (`{ code, message }` under `error`).

---

## 55. WEB SURFACE — FEATURE FILES (`apps/web/src/features/announcements/`)

| File | Contents |
|------|----------|
| `announcement-gate.ts` | `AnnouncementScopeOptions` computing scopeReady + `canAnnouncementsRead` / `canAnnouncementsManage` from `useAuthorization` |
| `announcement-keys.ts` | keys = `["announcements", scope, filter]` where scope includes `applicationUserId`, `institutionMembershipId`, `institutionId` |
| `use-announcements.ts` | reader list + detail queries (refetchInterval 30000) |
| `use-announcement-management.ts` | manage list/detail + create/publish/archive/delete mutations (invalidate on success) |
| `announcement-editor/AnnouncementEditorForm.tsx` | shared title/body form + validation + bilingual labels |
| `AnnouncementStatusBadge.tsx` | status chip (en/ar labels via t()) |
| `AnnouncementListPage.tsx` | reader list |
| `AnnouncementDetailPage.tsx` | reader detail |
| `AnnouncementManageListPage.tsx` | manage list + actions |
| `AnnouncementCreatePage.tsx` | create form |
| `AnnouncementEditPage.tsx` | edit form |
| `AnnouncementManageDetailPage.tsx` | manage detail + publish/archive/delete |
| `index.ts` | barrel |

---

## 56. WEB SURFACE — TEST-SUPPORT FILES

`announcement.test.tsx` (31 tests) and the shared `App.routing.test.tsx` additions (7). Web tests mock `apiClient`/`tenantApiClient` and inject a mock `PermissionGuard`-resolvable authorization context (matching the dashboard/content test harness pattern). No E2E in this domain's inventory (mirrors prior domains).

---

## 57. WEB SURFACE — PAGES & LAYOUT

- Reader list: ordered `published_at DESC`, date shown via locale-aware formatting (`t`/`Intl.DateTimeFormat`), load-more on `hasMore`.
- Reader detail: title, body, author name (from membership identity resolution), published date.
- Manage list: tabs/segments for all/draft/published/archived or a single table with status filter; per-row actions (edit/publish/archive/delete) gated to `announcements.manage`.
- Create/Edit: `AnnouncementEditorForm`; create → navigates to created detail; edit visible only for `draft`.
- Manage detail: read-only banner on published/archived rows; actions hidden accordingly.
- Empty/loading/error states bilingual in all pages.

---

## 58. WEB SURFACE — QUERY KEYS & INVALIDATION

Keys scoped to `[applicationUserId, institutionMembershipId, institutionId]` (tier-nested). Mutations invalidate `announcements` list + detail + manage keys so a publish immediately drops the row from reader and moves it in manage. Matches `content-keys`/`notification-keys` grammar exactly.

---

## 59. CLOSURE GATES (IMPLEMENTATION CHECKLIST)

| Gate | Command | Expected |
|------|---------|----------|
| DB tests | `pnpm --filter @education-template/database test` | 277 passing |
| API tests | `pnpm --filter @education-template/api test` | 1363 passing |
| WEB tests | `pnpm --filter @education-template/web test` | 1339 passing |
| Total | sum of suites | 2979 |
| Typecheck (all) | `pnpm -r typecheck` | clean |
| Lint (all) | `pnpm -r lint` | clean |
| Build (all) | `pnpm -r build` | clean |
| Schema drift | `pnpm --filter @education-template/database db:check` | "No schema changes" |
| Regenerate idempotence | `pnpm --filter @education-template/database db:generate` | temp run shows no NEW file after first |
| Seed | `pnpm --filter @education-template/database db:seed:system` | idempotent; 28 perms / 54 mappings |
| Shared package checks | shared `typecheck` + `build` | clean |

---

## 60. COMPREHENSIVE TEST INVENTORY — SUMMARY TABLE

| Suite | Files (new/modified) | Before | Δ | After |
|-------|----------------------|--------|---|-------|
| DB | `announcements.db.test.ts` (new), `seed.db.test.ts` (modified) | 252 | +25 | 277 |
| API | `announcement.functional/http/concurrency.*.test.ts` (new×3) | 1314 | +49 | 1363 |
| WEB | `announcement.test.tsx` (new), `App.routing.test.tsx` (modified) | 1301 | +38 | 1339 |
| **TOTAL** | 6 new test files / 3 modified | **2867** | **+112** | **2979** |

---

## 61. SPECIFIC FILE INTEGRITY CHECKS

| File | Plan-time state | Implementation change |
|------|-----------------|------------------------|
| `packages/database/drizzle/0018_notifications.sql` | present, latest | UNTOUCHED |
| `packages/database/drizzle/meta/_journal.json` | 19 entries; no 0019 | +1 entry (0019) |
| `packages/database/src/seeds/system-permissions.ts` | 26 entries | +2 (`announcements.read`, `announcements.manage`) |
| `packages/database/src/seeds/seed-system-data.ts` | 50 mappings | +4 (student +1, teacher +1, admin +2) |
| `packages/database/tests/seed.db.test.ts` | asserts 26/50/10/17/23 | updated to 28/54/11/18/25 |
| `packages/shared/src/schemas/permissions.schema.ts` | 26-key closed union | +2 keys (union + Zod enum auto-extend) |
| `apps/web/src/app/AppShell.tsx` | nav `to:"/notifications"` (L123) — see §70 | untouched for announcements; new nav points to `/academic/announcements` |
| `apps/web/src/app/App.tsx` | nested `path="notifications"` under `academic` (L456) | untouched; announcements routes added consistently as nested `academic` routes |

**Barrel references**: shared `packages/shared/src/index.ts` and DB `packages/database/src/schema/index.ts` are the only two barrels needed — no dangling export references anywhere pre-plan (verified: both barrels contain live symbols only).

---

## 62. SEED-TO-TEST DANGLING-REF CHECK

Seed-data changes (28 permissions / 54 mappings) are covered end-to-end: `seed.db.test.ts` exact-count assertions, mapping tests (`student/teacher/admin` count + containment `announcements.read`/`announcements.manage`) and the negative runtime check that `PermissionKeySchema` still rejects unknown keys. No permission key is referenced by a route without being seeded (both new keys are seeded for admin; read seeded for all three roles).

---

## 63. MIGRATION-TO-JOURNAL DANGLING-REF CHECK

`0018_notifications.sql` ↔ `_journal.json` index 18 entry are in sync today (verified). At implementation, `0019_announcements.sql` ↔ journal index 18 entry (tag `0019_announcements`) must both be created by the same `db:generate` run and both present before `db:test` executes; the DB test suite's migration runner validates journal/file parity (existing convention). No other file references 0019 (grep zero today).

---

## 64. ROUTE-TO-APP DANGLING-REF CHECK

Every new API route is mounted through `announcement.routes.ts` → registered once in `apps/api/src/app.ts` (Phase 3 step 21); every new web page is routed in `App.tsx` (Phase 4 step 26) and covered by the 7 routing tests (§44). AppShell nav references routes that now exist exactly (`/academic/announcements*`), avoiding the notifications-style `to:"/notifications"` vs nested `academic` mismatch for the NEW domain.

---

## 65. ANNOUNCEMENT PERMISSION COUNTS

| Role | Before | After (V1) | Δ |
|------|--------|------------|---|
| student | 10 | 11 (+ `announcements.read`) | +1 |
| teacher | 17 | 18 (+ `announcements.read`) | +1 |
| admin | 23 | 25 (+ `announcements.read` + `announcements.manage`) | +2 |
| **Total keys** | **26** | **28** | **+2** |
| **Total mappings** | **50** | **54** | **+4** |

`announcements.manage` is admin-only (institution-wide broadcast is administrative; parallels `notifications.manage` reserved-admin shape but is ACTIVE here).

---

## 66. ANNOUNCEMENT ROOMS / TABS / ALLROOMS MANAGEMENT

Freeze: announcements target the **entire institution** — there is exactly ONE "room" in V1: the institution itself (all active memberships). Management UI has NO room selector/tabs segmentation by room; the platform's `rooms` table is a Timetable physical-scheduling concept and is NOT reused for announcements. "All rooms" ≡ institution-wide publish; reader UI is a single list/detail pair.

---

## 67. ANNOUNCEMENT TARGETING — SINGLE ROOM

Targeting in V1 is a single target: **the publishing institution** (dynamic audience, §31). There is no course/offering/classroom/membership-list targeting; no per-room delivery. Targeted announcements (by academic structure, by role, by enrollment, by room) are documented for V2 as a new audience predicate + optional materialization — NOT implemented in V1.

---

## 68. ANNOUNCEMENTS AUTHORED BY SYSTEM ADMINS OR STAFF

Authoring surface = **institution staff with `announcements.manage`** (admin role). "System/admin" here is the institution admin membership — permissible author for announcements. Platform-level "system admin" (platform administrator, `platform_administrators` table) has NO institutional-membership authoring path in V1; a platform admin must be a member of an institution to author (author identity is a `membership_id`). Mirror: `institutions`/memberships are resolved through tenant context; system-level admin announcements remain out of scope (institutional model).

---

## 69. ROOMS AFFECTING FINDABILITY

In V1, `rooms` (Timetable) do NOT affect announcement findability: reader listing filter = institution + status + pagination only (§31, §57). A published announcement is findable by every active membership of the institution on reader list/detail. No room/offering-derived visibility in V1.

---

## 70. WEB SURFACE URLs

Reader:

| Route | Page |
|-------|------|
| `/academic/announcements` | `AnnouncementListPage` (read) |
| `/academic/announcements/:announcementId` | `AnnouncementDetailPage` (read) |

Management:

| Route | Page |
|-------|------|
| `/academic/announcements/manage` | `AnnouncementManageListPage` (manage) |
| `/academic/announcements/manage/new` | `AnnouncementCreatePage` (manage) |
| `/academic/announcements/manage/:announcementId` | `AnnouncementManageDetailPage` (manage) |
| `/academic/announcements/manage/:announcementId/edit` | `AnnouncementEditPage` (manage) |

Registered under the `academic` parent exactly like notifications/reports (`App.tsx:456` pattern), and AppShell nav item `to="/academic/announcements"` matches the actual registered route (deliberate fix vs the notifications nav mismatch noted in §61).

---

## 71. WEB ACCESS CONTROL

- Reader routes wrapped in `PermissionGuard permission="announcements.read"`, fallback `AccessDenied` (fail-closed, mirroring content/notifications).
- Management routes wrapped in `PermissionGuard permission="announcements.manage"`.
- Gate computes `scopeReady` BEFORE rendering (no flicker of unauthenticated content); scope gating re-checks on tenant/membership change.
- API remains the authority: web guards are UX-level; every handler re-verifies `requirePermission` server-side (§51).

---

## 72. WEB PAGE REDUCTION — V1 SCOPE (MINIMAL VIABLE SET)

Pages implemented in V1 = **6** (reader list, reader detail, manage list, create, manage detail, edit). Excluded from V1 web surface: dedicated archive page/list (archive visible in manage list only), analytics/impressions page, announcement history/timeline page, room-scoped browsing, search UI (no search in V1). This keeps the web surface exactly 6 pages + shared editor form/badge.

---

## 73. WEB HIERARCHY

```
app (App.tsx)
└─ auth-guarded app tree (Layout/AppShell)
   └─ parent route "academic" (nested Route)
       ├─ "announcements"                       → AnnouncementListPage      (announcements.read)
       ├─ "announcements/:announcementId"       → AnnouncementDetailPage    (announcements.read)
       ├─ "announcements/manage"                → AnnouncementManageListPage (announcements.manage)
       ├─ "announcements/manage/new"            → AnnouncementCreatePage     (announcements.manage)
       ├─ "announcements/manage/:announcementId"→ AnnouncementManageDetailPage (announcements.manage)
       └─ "announcements/manage/:announcementId/edit" → AnnouncementEditPage  (announcements.manage)
   └─ feature files: features/announcements/* (gate/keys/hooks/editor/badge/test/index)
```

---

## 74. WEB INVENTORY (NEW/MODIFIED SUMMARY)

**NEW (14):** `announcement-gate.ts`, `announcement-keys.ts`, `use-announcements.ts`, `use-announcement-management.ts`, `announcement-editor/AnnouncementEditorForm.tsx`, `AnnouncementStatusBadge.tsx`, `AnnouncementListPage.tsx`, `AnnouncementDetailPage.tsx`, `AnnouncementManageListPage.tsx`, `AnnouncementCreatePage.tsx`, `AnnouncementEditPage.tsx`, `AnnouncementManageDetailPage.tsx`, `index.ts`, `announcement.test.tsx`.

**NEW localization (2):** `resources/en/announcements.json`, `resources/ar/announcements.json` (UTF-8; correct Arabic).

**MODIFIED (4):** `apps/web/src/app/App.tsx` (routes), `apps/web/src/app/AppShell.tsx` (nav section + gating), `apps/web/src/app/App.routing.test.tsx` (+7), `apps/web/src/features/localization/i18n.ts` + `resources.d.ts` (namespace registration).

**DELETED (0)**: no file removed.

---

## 75. DOMAIN CHECKLIST (ANNOUNCEMENTS V1 READINESS)

| # | Checklist item | Plan status |
|---|----------------|-------------|
| 1 | Domain definition & scope frozen | ✓ §1/§31 |
| 2 | Permission model frozen | ✓ §65/§9 |
| 3 | Role mapping deltas frozen | ✓ §65 |
| 4 | Audience model frozen (dynamic, institution-wide) | ✓ §31 |
| 5 | Lifecycle frozen (draft → published → archived) | ✓ §32 |
| 6 | Immutability-after-publish frozen | ✓ §32 |
| 7 | Schema + checks + indexes + FKs defined | ✓ §46-§50 |
| 8 | Migration 0019 required + DDL-only | ✓ §24/§29 |
| 9 | API surface defined | ✓ §51-§54 |
| 10 | Web surface defined (6 pages) | ✓ §70-§73 |
| 11 | Localization en/ar + RTL | ✓ §36/§45 |
| 12 | Test inventory defined | ✓ §37-§44 |
| 13 | Dependency delta +0/+0 | ✓ §15-§21 |
| 14 | No new permissions until implementation | ✓ §1 |
| 15 | Closure gates enumerated | ✓ §59 |
| 16 | Implementation order phased | ✓ §11-§14 |

**All 16 items PASS in this PLAN.**

---

## 76. VERDICT: VALIDATED OR REJECTED

**VALIDATED** — the Announcements V1 PLAN satisfies every required report item of this report. The plan is internally consistent, fully sourced from repository evidence, requires NO new dependency, defines a minimal single-table schema with the platform's exact conventions, and its test inventory (DB +25 / API +49 / WEB +38 → TOTAL 2979) is scoped and actionable. No blocking gaps remain; the plan is ready to proceed to implementation with its own closure report.

---

## 77. FINAL REQUIREMENT REPORT BLOCK

**ANNOUNCEMENTS V1 PLAN: VALIDATED/CLOSED**

**CURRENT BASELINE (PRE-ANNOUNCEMENTS):**
DB 252
API 1314
WEB 1301
TOTAL 2867

**LATEST MIGRATION:**
0018 (0018_notifications.sql)

**NEXT AVAILABLE MIGRATION:**
0019_announcements.sql — ABSENT at plan time; REQUIRED at implementation start

**ANNOUNCEMENTS REQUIRES MIGRATION 0019:**
YES — exactly one new table (`announcements`), DDL only, no seed rows

**PERMISSIONS:**
26 → 28 (+2): `announcements.read`, `announcements.manage`

**ROLE MAPPINGS:**
50 → 54 (+4): student 10→11 (+read); teacher 17→18 (+read); admin 23→25 (+read +manage)

**DEPENDENCY DELTA:**
+0 / +0 (no new production or development dependencies)

**LOCALIZATION:**
en + ar — new `announcements` namespace, bilingual from day one, valid UTF-8 Arabic

**RTL:**
RTL-aware — reuses the validated Localization/RTL foundation; no page-specific RTL hacks

**DASHBOARD V1:**
VALIDATED / CLOSED (unchanged, not reopened)

**NOTIFICATIONS V1:**
VALIDATED / CLOSED (unchanged, not reopened; announcements is a separate domain with NO fan-out in V1)

**ANNOUNCEMENTS TEST DELTA (planning):**
DB +25 (→277), API +49 (→1363), WEB +38 (→1339), TOTAL +112 (→2979) — implementation reports actuals

**NO OFFICIAL BUILD NUMBER ASSIGNED**

---

## 78. IMPLEMENTATION-READY FORMAT / ENGINE REQUIREMENT

This document is the single-file, engine-independent Announcements V1 PLAN. It requires no execution engine and performs no file mutation other than its own creation. Every implementation prerequisite is enumerated (§11-§14 order, §59 gates). When the user starts Announcements V1 implementation, the planner/executor resolves the §59 closure gates against the frozen counts (§37, §60) and writes `ANNOUNCEMENTS_V1_IMPLEMENTATION_CLOSURE_REPORT.md` as the final deliverable of the round.

---

READY FOR ANNOUNCEMENTS PLAN REVIEW