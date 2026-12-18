# DASHBOARD V1 — BASELINE REBASE REVIEW

## Review Date
Post-localization closure. Platform Localization / RTL Foundation: VALIDATED / CLOSED.

---

## 1. POST-LOCALIZATION BASELINE

| Suite | Count |
|-------|-------|
| DB | 252 / 252 PASS |
| API | 1314 / 1314 PASS |
| Web | 1213 / 1213 PASS |
| **Total** | **2779 / 2779 PASS** |

Latest migration: **0018**
0019: **ABSENT**
Permission delta from localization: **+0**
Role-mapping delta from localization: **+0**
Localization dependency delta: **+2 production** (i18next, react-i18next), **+0 development**
Official build number: **NOT ASSIGNED**

---

## 2. DASHBOARD FROZEN CONTRACT STATUS

**PRESERVED** — No contract-affecting drift detected.

### Frozen Card Set (Re-confirmed)

| Card | Visibility | Endpoint | Status |
|------|-----------|----------|--------|
| A. Welcome | authenticated | cached /me bootstrap only | PRESERVED |
| B. My Assignments | `assignments.submit` AND `assignments.read` | `GET /me/assignments?status=published&limit=5` | PRESERVED |
| C. Today's Sessions | `timetable.read` | `GET /scheduled-sessions?date={todayCivil()}` | PRESERVED |
| D. Notifications | `notifications.read` | `GET /notifications/unread-count` | PRESERVED |
| E. Quick Links | positive capability checks | navigation only | PRESERVED |

No automatic: Assessments, Grades, Reports/Offerings. These remain Quick-Link/domain-page concerns.

---

## 3. ROOT ROUTE / HOME STATUS

- **`/`** renders `<HomePage />` — CONFIRMED (`App.tsx:152`)
- **`DashboardPage` does NOT exist** — CONFIRMED (no file, no import, no route)
- **`HomePage.tsx`** still exists at `apps/web/src/features/home/HomePage.tsx` — CONFIRMED
- **Navigation** uses `useTranslation("navigation")` — labels are localized — CONFIRMED
- Nav home label: `t("home")` → English "Home", Arabic equivalent — CONFIRMED

---

## 4. LOCALIZATION FOUNDATION READINESS

**READY**

Available infrastructure:
- `i18next` / `react-i18next` runtime
- `LocalizationProvider` wrapping app
- `useLocalization()` hook
- `useTranslation()` hook
- `LanguageSwitcher` component
- `AuthenticatedLocaleBoundary`
- `documentElement` lang/dir runtime switching
- `localStorage` bootstrap mirror
- `PATCH /api/v1/me/preferences` endpoint
- `preferredLanguage` canonical behavior

Dashboard implementation may consume all of the above. No new locale infrastructure needed.

---

## 5. DASHBOARD NAMESPACE READINESS

**READY AS-IS for initial implementation** — additional keys needed at implementation time.

### Current dashboard.json keys

| Key | English | Arabic |
|-----|---------|--------|
| `title` | Dashboard | لوحة التحكم |
| `welcomeBack` | Welcome, {{name}} | مرحباً، {{name}} |
| `institutionHint` | Use the institution selector... | استخدم محدد المؤسسة... |
| `navigationHint` | Use the navigation menu... | استخدم قائمة التنقل... |

### Keys needed at implementation time (NOT a blocker)

- `assignments.title` — "My Assignments"
- `assignments.empty` — empty state
- `sessions.title` — "Today's Sessions"
- `sessions.empty` — empty state
- `notifications.title` — "Notifications"
- `notifications.empty` — empty state
- `quickLinks.title` — "Quick Links"
- `loading` — loading state
- `error` / `retry` — error state
- `cancelled` — cancelled session label

Namespace architecture (`dashboard`) is valid. Additions are pure content, not structural.

---

## 6. RTL READINESS

**YES**

- Tailwind logical properties (`start-0`, `end-0`, `md:ms-64`) already used in AppShell
- `documentElement.dir` set by `AuthenticatedLocaleBoundary`
- No Dashboard-specific dir state needed
- No duplicated RTL component tree needed
- Dashboard cards can use standard Tailwind logical utilities

---

## 7. TODAYCIVIL STATUS

**PRESERVED**

- **File:** `apps/web/src/features/timetable/dates.ts:130`
- **Export:** `export function todayCivil(): string`
- **Returns:** browser-local `YYYY-MM-DD` via `getFullYear()`, `getMonth()+1`, `getDate()`
- **Not UTC** — confirmed by implementation and comment
- Dashboard must use `todayCivil()`, NOT `new Date().toISOString().slice(0, 10)`

---

## 8. ASSIGNMENT CONTRACT STATUS

**PRESERVED**

### GET /me/assignments

| Requirement | Status |
|-------------|--------|
| Requires `assignments.read` | CONFIRMED — `requirePermission("assignments.read")` in preHandler |
| Accepts `status=published` | CONFIRMED — defaults to `"published"` in schema |
| Accepts `limit=5` | CONFIRMED — min 1, max 100, default 50 |
| Membership/enrollment scoped | CONFIRMED — server-side via tenant context |
| Canonical server ordering | CONFIRMED |
| Suitable for My Assignments | CONFIRMED |

### Dashboard visibility

`assignments.submit` AND `assignments.read` — PRESERVED

### Frontend hook

- `useStudentAssignments(query)` — fetches `/me/assignments?{params}`
- Query key: `assignmentKeys.studentList(gate, query)`
- Scope: `[applicationUserId, institutionMembershipId, institutionId]`

---

## 9. SESSION CONTRACT STATUS

**PRESERVED**

### GET /scheduled-sessions

| Requirement | Status |
|-------------|--------|
| Requires `timetable.read` | CONFIRMED — `requirePermission("timetable.read")` in preHandler |
| Accepts `date=` param | CONFIRMED — YYYY-MM-DD string, validated |
| Server-side scope for non-manage | CONFIRMED — uses `request.tenant.membership.id` |
| Broad scope for manage callers | CONFIRMED — `policy.broad` path |
| Canonical ordering | CONFIRMED |
| Fixed enrichment, no N+1 | CONFIRMED |

### Frontend hook

- `useScheduledSessionsInfinite(filters)` — fetches `/scheduled-sessions?{qs}`
- Query key: `timetableKeys.list(userId, membershipId, institutionId, manageScope, filters)`
- Scope: `[applicationUserId, institutionMembershipId, institutionId]`

---

## 10. TODAY'S SESSIONS DATA-ACCESS STRATEGY — FROZEN

### Decision

Dashboard creates a NEW lightweight non-infinite hook: `useScheduledSessionsForDate`.

### Why not reuse `useScheduledSessionsInfinite`?

The existing hook uses `useInfiniteQuery` with page-based pagination (pageParam, getNextPageParam, `limit: 200`). Dashboard needs a single-page query for one date with a small limit. Using the infinite hook would add unnecessary pagination complexity and could trigger unwanted `getNextPageParam` behavior for a card that displays at most ~5 items.

### Frozen implementation

| Property | Value |
|----------|-------|
| **New file** | `apps/web/src/features/timetable/use-scheduled-sessions-for-date.ts` |
| **Function name** | `useScheduledSessionsForDate(date: string, limit?: number)` |
| **React Query primitive** | `useQuery` (NOT `useInfiniteQuery`) |
| **Query key factory** | `timetableKeys.list(userId, membershipId, institutionId, manageScope, filters)` — SAME canonical factory |
| **API client** | `tenantApiClient<ScheduledSessionListResponse>` — SAME as existing hook |
| **Gate** | `useTimetableReadGate()` — SAME as existing hook |
| **Filters** | `{ date, limit: limit ?? 5 }` — single-day, small limit |
| **Cache identity** | Key includes `{ date: "YYYY-MM-DD", limit: 5 }` — DISTINCT from timetable page key `{ dateFrom, dateTo, limit: 200 }` |
| **No duplicate cache** | Dashboard and Timetable page use different filter shapes in the same key factory, producing non-colliding cache entries |
| **staleTime** | 30_000 (matches existing hook) |

### Cache collision analysis

| Consumer | Key filter shape | Cache entry |
|----------|-----------------|-------------|
| Timetable page (Day view) | `{ date: "2026-09-17", limit: 200 }` | `["timetable","list",userId,membershipId,institutionId,manageScope,{"date":"2026-09-17","limit":200}]` |
| Timetable page (Agenda view) | `{ dateFrom, dateTo, limit: 200 }` | `["timetable","list",...,{"dateFrom":"...","dateTo":"...","limit":200}]` |
| Dashboard Today's Sessions | `{ date: "2026-09-17", limit: 5 }` | `["timetable","list",...,{"date":"2026-09-17","limit":5}]` |

All three are DISTINCT cache entries. No collision. No duplicate data fetch.

### Impact on file inventory

Adds 1 NEW file to the timetable feature. Net new file count for Dashboard: **9** (was 8 without this hook).

---

## 11. NOTIFICATION CONTRACT STATUS

**PRESERVED**

### GET /notifications/unread-count

| Requirement | Status |
|-------------|--------|
| Requires `notifications.read` | CONFIRMED — `requirePermission("notifications.read")` in preHandler |
| Scoped by institution/membership | CONFIRMED — via tenant context |
| Returns canonical unread count | CONFIRMED |
| Existing hook available | CONFIRMED — `useUnreadCount()` |

### Frontend hook

- `useUnreadCount()` — fetches `/notifications/unread-count`
- Query key: `notificationKeys.unreadCount(gate)`
- Scope: `[applicationUserId, institutionMembershipId, institutionId]`
- Refetch interval: 30000ms (inherited, NOT Dashboard-owned)

### Dashboard-owned polling

**NONE** — Dashboard does not own notification polling. Inherited `useUnreadCount` polling may remain.

---

## 12. HOOK / QUERY-KEY STATUS

All hooks remain scoped by the required identity tuple where applicable:

| Hook | Scope Keys | Status |
|------|-----------|--------|
| `useStudentAssignments` | `[applicationUserId, institutionMembershipId, institutionId]` | PRESERVED |
| `useScheduledSessionsForDate` | `[applicationUserId, institutionMembershipId, institutionId]` | NEW — reuses `timetableKeys.list(...)` |
| `useUnreadCount` | `[applicationUserId, institutionMembershipId, institutionId]` | PRESERVED |
| `useAuthorization` | `[applicationUserId, institutionId]` | PRESERVED |
| `useMeBootstrap` | cached `/me` | PRESERVED |

No Dashboard-specific business-data key required.

---

## 13. CACHE IDENTITY STATUS

**PRESERVED** — All query keys include identity-scoped tuples. No Dashboard-specific cache namespace needed.

---

## 14. AUTHORIZATION STATUS

**PRESERVED**

### `useAuthorization()`

- Returns: `{ authorization, roles, permissions, isLoading, isError, error, can, canAny, canAll, invalidateAuthorization }`
- `can()` returns `false` when loading/errored/disabled (fail-closed)
- Query: `GET /api/v1/me/authorization`
- Query key: `authorizationKeys.context(applicationUserId, selectedInstitutionId)`
- staleTime: 60,000ms

### Relevant capabilities (confirmed present in `PERMISSION_KEYS`)

| Capability | Present |
|-----------|---------|
| `assignments.read` | YES |
| `assignments.submit` | YES |
| `timetable.read` | YES |
| `notifications.read` | YES |
| `attendance.read` | YES |
| `assessments.read` | YES |
| `assessments.take` | YES |
| `assessments.manage` | YES |
| `grades.read_own` | YES |
| `grades.read_authorized` | YES |
| `content.read` | YES |
| `reports.read` | YES |
| `users.manage` | YES |
| `academics.read` | YES |

No role-string branching. Permission-only navigation.

---

## 15. PERMISSION COUNT

**26** — CONFIRMED

Exact canonical list: `users.read`, `users.manage`, `institutions.read`, `institutions.manage`, `memberships.read`, `memberships.manage`, `attendance.read`, `attendance.record`, `assignments.read`, `assignments.manage`, `assignments.submit`, `assessments.read`, `assessments.manage`, `assessments.take`, `grades.read_own`, `grades.read_authorized`, `grades.manage`, `content.read`, `content.manage`, `timetable.read`, `timetable.manage`, `notifications.read`, `notifications.manage`, `reports.read`, `academics.read`, `academics.manage`

---

## 16. ROLE-MAPPING COUNT

**50** — CONFIRMED

| Role | Permission Count |
|------|-----------------|
| student | 10 |
| teacher | 17 |
| admin | 23 |
| **Total** | **50** |

Localization changed: **+0 permissions, +0 role-mappings**

---

## 17. QUICK-LINK ROUTE STATUS

All routes confirmed present in `App.tsx`:

| Route | Permission Guard | Status |
|-------|-----------------|--------|
| `/timetable` | `timetable.read` | PRESERVED |
| `/attendance` | `attendance.read` | PRESERVED |
| `/assignments` | `assignments.read` | PRESERVED |
| `/assignments/manage` | `assignments.manage` | PRESERVED |
| `/assessments` | `assessments.read` | PRESERVED |
| `/assessments/manage` | `assessments.manage` | PRESERVED |
| `/grades` | `grades.read_own` | PRESERVED |
| `/grades/manage` | `grades.read_authorized` | PRESERVED |
| `/academic/content` | `content.read` | PRESERVED |
| `/academic/reports` | `reports.read` | PRESERVED |
| `/academic/notifications` | `notifications.read` | PRESERVED |
| `/admin/users` | `users.manage` | PRESERVED |
| `/academic` | `academics.read` | PRESERVED |

Positive capability contract: CONFIRMED
Negative pseudo-role inference: NONE

---

## 18. PERFORMANCE BUDGET STATUS

**PRESERVED** — No source changes affect the frozen budget.

| Metric | Value |
|--------|-------|
| Learner initial HTTP | 3 |
| Staff/Admin initial HTTP | 2 |
| Learner DB statements | 7 worst-case |
| Staff/Admin DB statements | 6 worst-case |
| Dashboard N+1 | NONE |

---

## 19. DASHBOARD API DECISION

**NONE** — Dashboard composes existing domain APIs. No new backend endpoint.

---

## 20. DASHBOARD PERMISSION DECISION

**NONE** — No new permission. No role-mapping changes.

---

## 21. MIGRATION 0019 DECISION

**NOT REQUIRED** — 0019 remains ABSENT. No schema change needed for Dashboard.

---

## 22. DASHBOARD DEPENDENCY DELTA

**+0 production, +0 development**

i18next and react-i18next already exist in baseline from localization. Dashboard adds zero new dependencies.

---

## 23. DASHBOARD-GATE.TSX DECISION

**NOT REQUIRED**

### Reasoning

The frozen Dashboard card visibility model is purely permission-driven:
- Welcome: authenticated (via `useAuth()`)
- My Assignments: `can("assignments.submit") && can("assignments.read")`
- Today's Sessions: `can("timetable.read")`
- Notifications: `can("notifications.read")`
- Quick Links: individual `can(...)` per link

Each card already calls `useAuthorization().can()` directly. A separate `dashboard-gate.tsx` would either:
- Duplicate `useAuthorization()` (forbidden — no Dashboard permission gate), or
- Become a role-name gate (forbidden — permission-only architecture), or
- Wrap cards in a way that adds no value over the existing per-card `can()` checks.

Therefore: **NOT REQUIRED.** Removed from file inventory.

---

## 24. ROOT "/" TRANSITION CONTRACT

| Item | Status |
|------|--------|
| Current `"/"` renders `<HomePage />` | CONFIRMED |
| After implementation: `"/"` renders `<DashboardPage />` | FROZEN |
| `<HomePage />` removed from router | FROZEN |
| No secondary `"/"` or `"/home"` route introduced | FROZEN |
| `"*"` catch-all remains `<NotFoundPage />` | FROZEN |

---

## 25. NAVIGATION LABEL CONTRACT — FROZEN

### Decision

**`t("dashboard")`** — no alias. No backward-compatible "Home" fallback.

### Implementation

1. Add `"dashboard": "Dashboard"` to `resources/en/navigation.json`
2. Add `"dashboard": "لوحة التحكم"` to `resources/ar/navigation.json`
3. `AppShell.tsx` line 32: change `t("home")` to `t("dashboard")` in the home nav group
4. No alias. No dual-label. Clean transition.

### No backward-compatibility reason found

Repository evidence: no external link, deep-link, or bookmark depends on a "Home" label string. The route path `"/"` is unchanged. Only the visible label changes.

---

## 26. DASHBOARD QUERY OWNERSHIP — FREEZE ALL THREE

| Card | Hook/Function | Source File | Query Key Factory | Identity Scope | Endpoint | New Cache Namespace? |
|------|--------------|-------------|-------------------|---------------|----------|---------------------|
| My Assignments | `useStudentAssignments({ status: "published", limit: 5 })` | `features/assignments/use-student-assignments.ts` | `assignmentKeys.studentList(gate, query)` | `[applicationUserId, institutionMembershipId, institutionId]` | `GET /me/assignments?status=published&limit=5` | NO |
| Today's Sessions | `useScheduledSessionsForDate(todayCivil(), 5)` | `features/timetable/use-scheduled-sessions-for-date.ts` (NEW) | `timetableKeys.list(userId, membershipId, institutionId, manageScope, { date, limit: 5 })` | `[applicationUserId, institutionMembershipId, institutionId]` | `GET /scheduled-sessions?date={todayCivil()}&limit=5` | NO |
| Unread Notifications | `useUnreadCount()` | `features/notifications/use-notifications.ts` | `notificationKeys.unreadCount(gate)` | `[applicationUserId, institutionMembershipId, institutionId]` | `GET /notifications/unread-count` | NO |

---

## 27. EXACT FILE INVENTORY

### NEW FILES (9)

| # | File | Purpose | Est. Lines |
|---|------|---------|-----------|
| 1 | `apps/web/src/features/dashboard/index.ts` | Barrel export | ~5 |
| 2 | `apps/web/src/features/dashboard/DashboardPage.tsx` | Root page composing 5 cards | ~60 |
| 3 | `apps/web/src/features/dashboard/cards/WelcomeCard.tsx` | Cached greeting card | ~40 |
| 4 | `apps/web/src/features/dashboard/cards/MyAssignmentsCard.tsx` | Assignments list card | ~70 |
| 5 | `apps/web/src/features/dashboard/cards/TodaySessionsCard.tsx` | Sessions list card | ~70 |
| 6 | `apps/web/src/features/dashboard/cards/UnreadNotificationsCard.tsx` | Notification count card | ~50 |
| 7 | `apps/web/src/features/dashboard/cards/QuickLinksCard.tsx` | Capability-gated nav links | ~80 |
| 8 | `apps/web/src/features/timetable/use-scheduled-sessions-for-date.ts` | Non-infinite single-date query hook | ~50 |
| 9 | `apps/web/src/features/dashboard/dashboard.test.tsx` | Full Dashboard test suite | ~400 |

All new maintained production files: **<300 physical lines** (test file excluded).

### MODIFIED FILES (6)

| # | File | Change |
|---|------|--------|
| 1 | `apps/web/src/app/App.tsx` | Replace `<HomePage />` with `<DashboardPage />` at `"/"` route |
| 2 | `apps/web/src/app/AppShell.tsx` | Change `t("home")` to `t("dashboard")` in home nav group (line 32) |
| 3 | `apps/web/src/features/localization/resources/en/navigation.json` | Add `"dashboard": "Dashboard"` |
| 4 | `apps/web/src/features/localization/resources/ar/navigation.json` | Add `"dashboard": "لوحة التحكم"` |
| 5 | `apps/web/src/features/localization/resources/en/dashboard.json` | Add card titles, empty states, error text |
| 6 | `apps/web/src/features/localization/resources/ar/dashboard.json` | Add card titles, empty states, error text |

### DELETED FILES (1)

| # | File | Reason |
|---|------|--------|
| 1 | `apps/web/src/features/home/HomePage.tsx` | Replaced by DashboardPage. No sibling files depend on it. No imports from other modules. |

**Total file delta: +9 new, ~6 modified, -1 deleted**

---

## 28. FULL DASHBOARD WEB TEST INVENTORY

### A. Routing / Root Replacement (2 tests)

| # | Test |
|---|------|
| 1 | `"/"` renders DashboardPage, not HomePage |
| 2 | No secondary `"/home"` route exists |

### B. Authorization / Card Visibility Gates (7 tests)

| # | Test |
|---|------|
| 3 | Welcome card visible for any authenticated user |
| 4 | My Assignments visible when `assignments.submit` AND `assignments.read` |
| 5 | My Assignments hidden when `assignments.read` without `assignments.submit` |
| 6 | My Assignments hidden when `assignments.submit` without `assignments.read` |
| 7 | Today's Sessions visible with `timetable.read` |
| 8 | Notifications visible with `notifications.read` |
| 9 | Cards hidden while authorization is loading (fail-closed) |

### C. Welcome (3 tests)

| # | Test |
|---|------|
| 10 | Displays cached user name from `/me` bootstrap |
| 11 | No extra Dashboard-owned `/me` request (zero extra HTTP) |
| 12 | Localized greeting in Arabic |

### D. My Assignments (7 tests)

| # | Test |
|---|------|
| 13 | Requests `status=published&limit=5` |
| 14 | Reuses `assignmentKeys.studentList` cache identity |
| 15 | Renders assignment list |
| 16 | Empty state when no published assignments |
| 17 | Loading state while fetching |
| 18 | Error state on API failure |
| 19 | Assignments card failure does NOT break entire Dashboard |

### E. Today's Sessions (8 tests)

| # | Test |
|---|------|
| 20 | Uses `todayCivil()` for date param |
| 21 | Does NOT use UTC ISO slicing |
| 22 | Local/UTC boundary regression test (mock Date to跨 timezone) |
| 23 | Sends exact `date=` filter to API |
| 24 | Reuses `timetableKeys.list` cache identity (no duplicate namespace) |
| 25 | Renders session list |
| 26 | Empty state when no sessions today |
| 27 | Loading state while fetching |
| 28 | Error state on API failure |
| 29 | Cancelled session presentation |
| 30 | Sessions card failure does NOT break unrelated cards |

### F. Notifications (6 tests)

| # | Test |
|---|------|
| 31 | Reuses `useUnreadCount` / `notificationKeys.unreadCount` cache |
| 32 | Renders unread count |
| 33 | Zero unread renders as zero/empty semantics |
| 34 | API error is NOT rendered as zero (error distinguishable from true zero) |
| 35 | Inherits 30-second polling (no second Dashboard-owned interval) |
| 36 | Loading state while fetching |

### G. Quick Links (5 tests)

| # | Test |
|---|------|
| 37 | Renders correct link per capability (parameterized: 13 capability→route pairs) |
| 38 | Overlapping learner + manager capabilities show both distinct links |
| 39 | No negative pseudo-role inference |
| 40 | Missing capability = no link rendered |

### H. Partial Failure (1 test)

| # | Test |
|---|------|
| 41 | Assignments failure + Sessions/Notifications still render (partial card failure isolation) |

### I. Cache Identity / Isolation (2 tests)

| # | Test |
|---|------|
| 42 | Switching institution does not expose previous institution Dashboard data |
| 43 | No Dashboard-specific business-data query-key namespace is created |

### J. No Auto-Fetch Contracts (1 test)

| # | Test |
|---|------|
| 44 | Dashboard does NOT automatically request assessments, grades, or reports/offerings |

### K. Localization (3 tests)

| # | Test |
|---|------|
| 45 | English Dashboard renders translated card titles |
| 46 | Arabic Dashboard renders translated card titles |
| 47 | Localized nav label shows "Dashboard" / Arabic equivalent |

### L. RTL (1 test)

| # | Test |
|---|------|
| 48 | RTL layout renders correctly (dir=rtl, logical properties) |

### M. Responsive / Structure (1 test)

| # | Test |
|---|------|
| 49 | Dashboard uses responsive card grid (grid/stack layout classes) |

---

## 29. EXACT DASHBOARD TEST COUNT

```
DASHBOARD WEB TESTS PLANNED: 49
```

---

## 30. POST-IMPLEMENTATION EXPECTED COUNT

From the frozen baseline:

```
DB:   252
API:  1314
Web:  1213
Total: 2779
```

Dashboard planned Web tests = **49**

Expected post-Dashboard test totals (no test removals):

```
DB:    252
API:   1314
Web:   1213 + 49 = 1262
Total: 2779 + 49 = 2828
```

---

## 31. PERFORMANCE CONTRACT AFTER DATA-ACCESS FREEZE

| Metric | Value | Notes |
|--------|-------|-------|
| Learner initial Dashboard data requests | 3 | assignments + sessions + notifications |
| Staff/Admin initial Dashboard data requests | 2 | sessions + notifications (no assignments card for staff) |
| Learner worst-case DB statements | 7 | unchanged |
| Staff/Admin worst-case DB statements | 6 | unchanged |
| Dashboard-triggered N+1 | NONE | all endpoints use fixed enrichment |

The `useScheduledSessionsForDate` hook issues a single `useQuery` call with `limit: 5`. No pagination. No infinite scroll. No extra page requests. Performance budget preserved.

---

## 32. KEEP ALL VERIFIED CONTRACTS FROZEN

Do NOT reopen:

- Dashboard cards: Welcome, My Assignments, Today's Sessions, Notifications, Quick Links
- No automatic: Assessments, Grades, Reports/Offerings
- Dashboard API: NONE
- Dashboard permission: NONE
- Migration 0019: NO
- Dependency delta: +0 production, +0 development
- Permissions: 26
- Role mappings: 50
- todayCivil: canonical local civil date helper
- Localization foundation: READY
- RTL foundation: READY
- No official build number

---

## 33. CONTRACT DRIFT FOUND

**NONE**

Every frozen contract item was verified against the actual current repository. All are preserved. Localization changes were purely additive (new files, new dependencies, new translation resources) and did not modify any domain endpoint, hook, query key, permission, role-mapping, or authorization behavior.

---

## 34. UNRESOLVED QUESTIONS

**NONE**

---

## 35. BLOCKERS

**NONE**

---

## 36. FINAL REBASE VERDICT

```
DASHBOARD BASELINE REBASE REVIEW:
  VALIDATED / CLOSED

PRE-DASHBOARD BASELINE:
  DB    252
  API   1314
  Web   1213
  Total 2779

LATEST MIGRATION:
  0018

0019:
  ABSENT

DASHBOARD REQUIRES MIGRATION 0019:
  NO

DASHBOARD API:
  NONE

DASHBOARD PERMISSION:
  NONE

DASHBOARD DEPENDENCY DELTA:
  +0 production
  +0 development

LOCALIZATION FOUNDATION:
  READY

RTL FOUNDATION:
  READY

DASHBOARD FEATURE CONTRACT:
  PRESERVED

TODAY'S SESSIONS DATA ACCESS:
  FROZEN — useScheduledSessionsForDate (new, non-infinite, same key factory)

DASHBOARD-GATE.TSX:
  NOT REQUIRED — removed from inventory

DASHBOARD NAV LABEL:
  FROZEN — t("dashboard"), no alias

DASHBOARD FILE INVENTORY:
  EXACT — 9 new, 6 modified, 1 deleted, 0 optional

DASHBOARD TEST PLAN:
  EXACT — 49 tests, full frozen coverage preserved

CONTRACT DRIFT:
  NONE

UNRESOLVED QUESTIONS:
  NONE

BLOCKERS:
  NONE

NO OFFICIAL BUILD NUMBER ASSIGNED

READY FOR DASHBOARD IMPLEMENTATION:
  YES
```

READY FOR DASHBOARD REBASE REVIEW
