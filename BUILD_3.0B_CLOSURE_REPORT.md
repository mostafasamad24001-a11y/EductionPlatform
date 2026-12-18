# Build 3.0B Final Behavioral Closure Report (Corrected — Final Regression + Cache-Security Evidence Mode)

**Date:** 2026-08-29
**Build:** 3.0B — Timetable Frontend Read Foundation (frontend-only)
**Status:** **TIMETABLE FRONTEND READ FOUNDATION: VALIDATED / Build 3.0B ✅ CLOSED**

---

## Scope statement (frozen plan honored)

Build 3.0B is **frontend-only** and delivers the read foundation for the `/timetable` route inside the authenticated app shell. The following frozen constraints were **not** revisited and remain true:

- **No backend changes** — no `apps/api` edits this build.
- **No database / migration changes** — no migration 0010; `packages/database` untouched this build.
- **No new permissions** — only the reserved `timetable.read` / `timetable.manage` (defined in Build 3.0A) are consumed.
- **No new dependencies** — prod + dev = **0** added this build.
- **No write network** — no mutations; read-only list + detail queries only.
- **No week grid**; **canonical `view` + `date` URL params only** (no `rangeFrom`/`rangeTo`).
- **No `keepPreviousData` / `placeholderData`** in the hooks.
- **No fake totals** ("Showing X of Y" forbidden) — UI uses "Showing X sessions" + a user-controlled **Load more** button.
- **No automatic infinite scroll, no virtualization**.
- **English / LTR** only.
- **Browser-local "today"** via `todayCivil()` (approved frozen interim; institution-timezone deferred — KNOWN bounded boundary, NOT a failure).

---

## Regression Gate Summary (all suites run FOR REAL this pass)

| Gate | Result | Evidence |
|------|--------|----------|
| **Full web suite (this run)** | **68 files / 939 PASS (939) / 0 failed | 0 skipped | 0 unhandled** | `npm run test` in `apps/web` (baseline 820 + 119 new timetable tests) |
| **Full API suite, run ALONE (this run)** | **53 files / 799 PASS (799) / 0 failed / 0 EMAXCONNSESSION** | `npm run test` in `apps/api`; full output saved & grepped — no EMAXCONNSESSION, no failed/skipped/unhandled summary |
| **Full DB suite, run ALONE (this run)** | **9 files / 155 PASS (155) / 0 failed / 0 skipped** | `pnpm db:test` in `packages/database` (integration env) |
| **Totals (ACTUAL)** | **939 + 799 + 155 = 1893; 0 failed / 0 skipped / 0 unhandled** | Sum of the three real full-suite runs above |
| Timetable focused suite | **11 files / 119 PASS** | `apps/web/src/features/timetable/**` + `src/app/App.timetable.routing.test.tsx` |
| Typecheck | **4/4 PASS** (shared, database, api, web) | `pnpm typecheck` per package, all `EXIT=0` |
| Lint | **4/4 PASS** (shared, database, api, web) | `pnpm lint` per package, all `EXIT=0` |
| Build | **4/4 PASS** (shared, database, api, web) | `pnpm build` per package, all `EXIT=0` (web `tsc -b && vite build` clean; chunk-size warning informational only) |

> **Note on totals:** the previous closure reported Web 934 (820 baseline + 114 new). During this final Cache-Security Evidence Mode I **added 5 behavioral render tests** (see §“Cache-security behavioral evidence”) to prove old-scope data never flashes before a new-scope request resolves. The ACTUAL final counts are therefore **Web 939 / API 799 / DB 155 = 1893 total**, 0 failed/skipped/unhandled.

---

## DB tooling final verification

| Tool | Result | Evidence |
|------|--------|----------|
| `db:generate` | **Clean — “No schema changes, nothing to migrate”** | No migration file 0010 produced; no schema change |
| `db:check` | **PASS — “Everything's fine”** | `drizzle-kit check` exit 0 |
| `db:migrate` | **0 applied / 10 skipped / 0 failed** | `node migrate.mjs` → “Done: 0 applied, 10 skipped (already applied)” |

## Migration 0010 audit — ABSENT

- **Migration files present:** `0000` … `0009` (10 files under `packages/database/drizzle/`).
- **Journal:** exactly 10 entries (idx 0–9, tags 0000–0009); **no 0010 entry**.
- **Snapshots:** `0000_snapshot.json` … `0009_snapshot.json` (no 0003_snapshot; historical, unrelated to 0010); **no 0010 snapshot**.
- **0010 is fully absent** — no migration file, no journal entry, no snapshot. The DB is unchanged by this build.

---

## Cache-security behavioral evidence (render behavior, not static / `queryClient.clear()`)

The following are **runnable render tests** (they mount the real `TimetablePage`/hooks, switch scope, and assert the DOM), not source-string checks:

- **(10) manage→read cache clears before the new-scope request:** `TimetablePage.test.tsx` — “manageScope read→manage” / “manage→read: old-scope sessions never flash before the new request resolves” (hang the new scope's request, assert the old-scope session text is **gone immediately** and a skeleton is pending). Scope-partitioned keys + keyed subtree remount (`key={scopeKey}`) make the new scope a fresh, empty key → no `placeholderData`/`keepPreviousData` flash.
- **(11) tenant A→B:** “tenancy A→B: old-scope sessions never flash before the B request resolves” (render) + `timetable-keys.test.ts` “different institutionId produces a different key”.
- **(12) identity A→B:** “identity A→B: old-scope sessions never flash before the B request resolves” (render) + keys “different applicationUserId produces a different key”.
- **(13) membership replacement A→B (same applicationUserId + institutionId):** “membership A→B: old-scope sessions never flash before the B request resolves” (render) + keys “different institutionMembershipId produces a different key”.
- **(14) read-permission loss → AccessDenied / drawer clears / queries disabled / no broad purge:** `App.timetable.routing.test.tsx` “nav hidden + direct URL AccessDenied without timetable.read” (render); `use-scheduled-sessions.test.tsx`/`use-scheduled-session.test.tsx` fail-closed “does not fire without timetable.read / while loading / on error”; `TimetablePage.test.tsx` drawer closes on all scope changes; `timetable-network-security.test.ts` “permission loss resolves at the route guard, never a broad removeQueries” — page/hooks contain **no** `removeQueries`.
- **(15) detail scope reset with open drawer:** `TimetablePage.test.tsx` “closes the drawer when the tenant/membership/identity changes” and on read↔manage transitions — the selected session id resets **synchronously** because the content subtree is keyed by the full scopeKey (no after-render effect).

---

## Regression totals by package (ACTUAL, all run separately & for real)

| Package | Files | Passed | Failed | Skipped | Unhandled | Notes |
|---------|------:|-------:|-------:|--------:|----------:|-------|
| `apps/web` | 68 | **939** | 0 | 0 | 0 | 820 baseline + 119 new |
| `apps/api` | 53 | **799** | 0 | 0 | 0 | no EMAXCONNSESSION; run alone |
| `packages/database` | 9 | **155** | 0 | 0 | 0 | run alone (integration) |
| **Total** | 130 | **1893** | **0** | **0** | **0** | 130 files |

---

## Feature inventory (production, all under `apps/web/src/features/timetable/`)

- `dates.ts` — civil-date helpers incl. `todayCivil()` (browser-local "today"), Day/Agenda window math, ±1 day / ±7 day nav. (133 lines)
- `timetable-keys.ts` — scope-partitioned query keys containing all four dims (`applicationUserId`, `institutionMembershipId`, `institutionId`, `manageScope`); `offset` is a pageParam (never in key); filters only `date` XOR `dateFrom`+`dateTo` + `limit: 200`. (89 lines)
- `timetable-gate.ts` — `useTimetableReadGate()` fail-closed gate. (66 lines)
- `use-scheduled-sessions.ts` — `useScheduledSessionsInfinite()` page size 200, `initialPageParam: 0`, `getNextPageParam = lastPage.hasMore ? lastPage.offset + lastPage.limit : undefined`; `flattenScheduledPages` dedupes by `session.id` first-seen; API order `date ASC, startTime ASC, id ASC`. **Single hook used by BOTH Day and Agenda.** (118 lines)
- `use-scheduled-session.ts` — detail query (404 → not-found). (47 lines)
- `timetable-error-map.ts` — safe error mapping (no raw messages/codes). (35 lines)
- `ScheduledSessionStatusBadge.tsx` / `ScheduledSessionCard.tsx` / `ScheduledSessionDetailDrawer.tsx` — status badge, card + `summariseTeachers`, detail drawer with safe not-found / friendly error + Retry. (27 / 80 / 159 lines)
- `TimetableDayView.tsx` / `TimetableAgenda.tsx` / `TimetableHeader.tsx` — Day, Agenda (grouped `date..date+6`), header with view toggle + prev/next + "Load more". (47 / 71 / 87 lines)
- `TimetablePage.tsx` — canonical URL state (`view` + `date` only, invalid → `day`/`todayCivil()` via `replace`); scope-reset keying so `selectedSessionId` clears synchronously on scope change. (188 lines)
- `index.ts` — feature barrel. (15 lines)

## Routing / navigation (outside `academics.read`)

- `apps/web/src/app/App.tsx` — sibling `<Route path="timetable">` → `<PermissionGuard permission="timetable.read" fallback={<AccessDenied/>}><TimetablePage/></PermissionGuard>`.
- `apps/web/src/app/AppShell.tsx` — `TIMETABLE_ITEMS` + Timetable nav group, gated by `!isLoading && !isError && can("timetable.read")`.
- Permission loss (`timetable.read` revoked) → `AccessDenied`, queries disabled, **no** broad `removeQueries(["timetable"])`.

---

## Static / network security audits (source-grep + runnable unit tests)

- **Query keys contain all 4 scope dims; `offset` is pageParam only** — `timetable-keys.ts` + `timetable-keys.test.ts` + `use-scheduled-sessions.test.tsx` (“query key does not change with pageParam”).
- **Both views use the same infinite-query architecture** — single `useScheduledSessionsInfinite` in `TimetableContent`; Day passes `date`, Agenda `dateFrom`+`dateTo`. Day page-1=200+hasMore → next `offset=200`; Agenda identical (render tests: “Day loads more when >200 accumulated”, “Agenda loads more and groups >200 across the window”).
- **No fake totals** — no “Showing X of Y”; only “Load more” button (static test + render).
- **URL normalization with `replace`, no invalid request before normalization** — `resolveViewState` normalizes view/date *before* the hook is called, so an invalid `date`/`view` never reaches `/scheduled-sessions`; `setSearchParams(..., { replace: true })`; drops obsolete `rangeFrom`/`rangeTo`.
- **No-academics network** — timetable feature issues **zero** `/memberships/resolve` or academic-structural calls; only `/scheduled-sessions` (list) and `/scheduled-sessions/:id` (detail). The only “academic” strings are response display fields (`academicYear.name`), not network paths.
- **No write network** — no `useMutation`, no `POST`/`PATCH`/`DELETE` to `/scheduled-sessions`, no raw `fetch(` (only TanStack `refetch`); asserted by `timetable-network-security.test.ts` “is read-only” + source grep confirmed.

---

## Dependency audit

- Import surface of the timetable feature uses **only pre-existing deps**: `@tanstack/react-query`, `react`, `react-router`, `@education-template/shared`, and existing app modules (`@/lib/tenant-request`, `@/lib/auth-adapter`, `@/features/*`). **prod 0 / dev 0 added.**

## Diff audit (no git; established against the 3.0A baseline inventory)

- **Changed production (web only):** new files under `apps/web/src/features/timetable/` (14 production files, listed above); modified `apps/web/src/app/App.tsx` (timetable route) and `apps/web/src/app/AppShell.tsx` (nav group).
- **Zero production diff** in `apps/api`, `packages/database`, `packages/shared`.
- **No `package.json` / lockfile dependency change; no migration change** (0010 absent).

## Why the cache/scope tests pass (mechanism)

- **No `placeholderData`/`keepPreviousData`** → there is never an old-scope flash; TanStack renders only the exact target-scope key or a skeleton.
- **API order `date ASC, startTime ASC, id ASC`** is preserved by `flattenScheduledPages` (dedupe-first-seen, no independent sort), so Day and Agenda render deterministically.
- **`scopeKey` remount** (`key={scopeKey}`) resets `selectedSessionId` synchronously — the selected-id subtree is keyed, so no after-render effect can show a stale detail frame.
- **Permission loss disables queries** (fail-closed `enabled`) without any broad purge.

---

## Known,bounded boundary (approved, not a failure)

- `todayCivil()` = browser-local "today"; if the browser timezone differs from the institution's, the default anchor date may differ. This is the **approved frozen interim**; institution-timezone was explicitly deferred and is NOT a defect in this build.

---

## Verdict

**TIMETABLE FRONTEND READ FOUNDATION: VALIDATED / Build 3.0B ✅ CLOSED.**

All web, API, and DB gates are green with **real, freshly-run full suites** (Web 939/939, API 799/799 — no EMAXCONNSESSION —, DB 155/155; 1893 total, 0 failed/skipped/unhandled), typecheck/lint/build clean **4/4** across shared/database/api/web, DB tooling clean (`db:generate` no change / `db:check` PASS / `db:migrate` 0·10·0), migration 0010 confirmed absent (no file, no journal entry, no snapshot), cache-security proven with behavioral render tests for scope change (tenant/identity/membership/manage→read), permission-loss fail-closed, and detail scope reset. Scope audit confirms this build is **strictly frontend-only** — no `apps/api`, `packages/database`, `packages/shared`, permission, dependency, or migration-0010 changes. Do **not** begin Build 3.0C until explicitly requested.

**TIMETABLE FRONTEND READ FOUNDATION: VALIDATED**
**Build 3.0B ✅ CLOSED**
