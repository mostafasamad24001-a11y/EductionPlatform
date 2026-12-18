# DASHBOARD / ANALYTICS V1 — IMPLEMENTATION PLAN

> **Status**: NOT YET VALIDATED — PENDING REVIEW
> **Type**: PLAN ONLY — DO NOT IMPLEMENT
> **Date**: 2026-09-15
> **Authority**: Repository inspection — all decisions sourced from actual codebase

---

## 1. CURRENT DASHBOARD STATE

| Aspect | Current State |
|--------|---------------|
| Route | `/` (index route in `App.tsx` line 152) |
| Component | `HomePage` (`apps/web/src/features/home/HomePage.tsx`, 50 lines) |
| Content | Static welcome: user name, selected institution name, navigation hint |
| Permission | NONE — no permission guard, accessible to all authenticated users |
| Data | Uses `useMeBootstrap` (cached `/me` query) and `useInstitution` — zero extra network requests |
| Tests | NONE |
| Navigation | `AppShell.tsx` line 19: `{ label: "Home", to: "/" }` |

**Dashboard V1 replaces/enhances `HomePage` at the existing `/` route.** No new route is needed.

---

## 2. REPOSITORY EVIDENCE INSPECTED

| Area | Files Inspected |
|------|-----------------|
| Current route/component | `App.tsx`, `AppShell.tsx`, `HomePage.tsx` |
| Authorization model | `use-authorization.ts`, `permission-guard.tsx`, `authorization-context.ts`, `require-permission.ts` |
| Role-permission mappings | `seed-system-data.ts` (50 rows), `permissions.schema.ts` (26 keys) |
| Self endpoint permissions | `assignment-student.routes.ts`, `assessment-student.routes.ts`, `grade-student.routes.ts` |
| Scheduled Sessions API | `scheduled-session.routes.ts`, `scheduled-session.repository.ts` |
| Assignments API | `assignment-student.routes.ts`, `assignment-list.repository.ts`, `assignment-time.ts` |
| Assessments API | `assessment-student.routes.ts`, `assessment-management.service.student.ts` |
| Grades API | `grade-student.routes.ts`, `grade-gradebook.service.ts`, `grade-roster.repository.ts` |
| Notifications API | `notification.routes.ts`, `notification.repository.ts` |
| Reports API | `report.routes.ts`, `report.service.ts` |
| Existing web hooks | `timetable-keys.ts`, `assignment-keys.ts`, `assessment-keys.ts`, `grade-keys.ts`, `notification-keys.ts` |
| Existing gates | `timetable-gate.ts`, `assignment-gate.ts`, `assessment-gate.ts`, `grade-gate.ts`, `notification-gate.ts` |
| Date helpers | `apps/web/src/features/timetable/dates.ts` |
| Localization | NONE — no i18n libraries, no translation files, no locale context, no dir switching |

---

## 3. DASHBOARD V1 PURPOSE

Dashboard V1 is a **read-only landing page** that provides:

1. **Personalized greeting** (existing behavior, preserved)
2. **One automatic data card** (My Assignments) for learners
3. **Session summary** (Today's Sessions) for timetable-aware users
4. **Notification badge** for all users
5. **Quick navigation links** to domain pages

Dashboard V1 is NOT:
- A configurable widget system
- An analytics platform
- A replacement for domain pages
- Mutually-exclusive persona dashboards

---

## 4. SELF-ENDPOINT AUTHORIZATION MATRIX

| Endpoint | Required Permission | Server Self-Scope | Enrollment-Scoped? |
|----------|-------------------|-------------------|-------------------|
| `GET /me/assignments` | `assignments.read` | `WHERE oe.institution_membership_id = ${membershipId}` via `offering_enrollments` JOIN | YES |
| `GET /me/assessments` | `assessments.read` | **No membership filter** — `_callerMembershipId` accepted but unused | NO — all published assessments visible |
| `GET /me/grades` | `grades.read_own` | `WHERE oe.institution_membership_id = ${membershipId}` via `offering_enrollments` JOIN | YES |

All three use: `requireIdentity → requireTenant → requireAuthorization → requirePermission(...)`.

---

## 5. FINAL CAPABILITY MODEL

### 5.1 Student-Exclusive Capabilities

| Permission | Exclusive To | Dashboard Use |
|-----------|-------------|--------------|
| `assignments.submit` | student | Learner assignment card gating |
| `assessments.take` | student | Learner assessment Quick Link gating |
| `grades.read_own` | student | Learner grades Quick Link gating |

### 5.2 Final Learner Profile

A learner membership may have: `assignments.submit`, `assessments.take`, `grades.read_own`.

Only My Assignments is auto-loaded in Dashboard V1. Assessments and Grades remain valid learner capabilities used for Quick Links.

### 5.3 Non-Exclusive Profiles

A membership may have multiple capability profiles. Cards render based on positive capability checks. No mutually-exclusive role assumptions.

---

## 6. FINAL AUTOMATIC CARD SET

| # | Card | Visibility Expression | Endpoint | DB Statements |
|---|------|----------------------|----------|---------------|
| A | Welcome | Always (authenticated) | `useMeBootstrap` + `useInstitution` (cached) | 0 |
| B | My Assignments | `can("assignments.submit") AND can("assignments.read")` | `GET /me/assignments?status=published&limit=5` | 1 |
| C | Today's Sessions | `can("timetable.read")` | `GET /scheduled-sessions?date={todayCivil()}` | 5 (fixed enrichment) |
| D | Notifications | `can("notifications.read")` | `GET /notifications/unread-count` | 1 |
| E | Quick Links | Per-link capability checks | Navigation only | 0 |

**No Assessments automatic request.** `/me/assessments` is not enrollment-scoped — cannot back a "My" card.

**No Grades automatic request.** N+1 pattern (1 + 2×N) unnecessary for landing page.

**No Reports/Offerings automatic request.** N+1 for TA-scoped, label inaccurate for broad admins.

---

## 7. FINAL QUICK-LINK SET

| Link | Visibility Expression | Exact Route |
|------|----------------------|-------------|
| Timetable | `can("timetable.read")` | `/timetable` |
| My Attendance | `can("attendance.read")` | `/attendance` |
| My Assignments | `can("assignments.submit") AND can("assignments.read")` | `/assignments` |
| Manage Assignments | `can("assignments.manage")` | `/assignments/manage` |
| My Assessments | `can("assessments.take") AND can("assessments.read")` | `/assessments` |
| Manage Assessments | `can("assessments.manage")` | `/assessments/manage` |
| My Grades | `can("grades.read_own")` | `/grades` |
| Manage Grades | `can("grades.read_authorized")` | `/grades/manage` |
| Content | `can("content.read")` | `/academic/content` |
| Reports | `can("reports.read")` | `/academic/reports` |
| Notifications | `can("notifications.read")` | `/academic/notifications` |
| Users | `can("users.manage")` | `/admin/users` |
| Academic | `can("academics.read")` | `/academic` |

---

## 8. QUICK-LINK OVERLAP/PRECEDENCE RULE

When a membership has both learner and manager capabilities for the same domain:

| Domain | Learner Link | Manager Link | Behavior |
|--------|-------------|-------------|----------|
| Assignments | `assignments.submit AND assignments.read` → `/assignments` | `assignments.manage` → `/assignments/manage` | **Show both** — different surfaces (student submission vs management) |
| Assessments | `assessments.take AND assessments.read` → `/assessments` | `assessments.manage` → `/assessments/manage` | **Show both** — different surfaces |
| Grades | `grades.read_own` → `/grades` | `grades.read_authorized` → `/grades/manage` | **Show both** — different data scopes |

Both links render when both capability sets are present. They represent meaningfully different navigation targets.

---

## 9. TODAY SESSION SCOPE

### Server-Side Scope Contract

| Caller Capability | `hasManagePermission` | Scope Predicate | Visible Sessions |
|-------------------|----------------------|-----------------|-----------------|
| `timetable.read` only | `false` | `EXISTS` on `offering_enrollments` OR `scheduled_session_teachers` | Only enrolled/assigned sessions |
| `timetable.manage` (admin) | `true` | None | ALL institution sessions |

**DO NOT pass `teacherMembershipId`.** The existing scope filter handles scoping automatically.

### Card Naming

**"Today's Sessions"** for all callers. The data is truthful for each caller's scope.

---

## 10. TODAY LOCAL-DATE CONTRACT

### Correct Solution

Reuse existing `todayCivil()` from `apps/web/src/features/timetable/dates.ts`:

```typescript
export function todayCivil(): string {
  const now = new Date();
  return formatCivilDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}
```

Uses `getFullYear()`, `getMonth()`, `getDate()` — browser-local time. Never `toISOString()`.

### Frozen Contract

| Aspect | Value |
|--------|-------|
| **DASHBOARD TODAY TIMEZONE SOURCE** | Browser-local `Date` methods via `todayCivil()` |
| **DASHBOARD TODAY FORMAT** | `YYYY-MM-DD` |
| **UTC/LOCAL MIXING** | None |

---

## 11. ASSIGNMENT CONTRACT

| Aspect | Value |
|--------|-------|
| Endpoint | `GET /me/assignments` |
| Required permission | `assignments.read` |
| Card gating | `assignments.submit AND assignments.read` |
| Query params | `status=published`, `limit=5` |
| Server ordering | `due_at ASC NULLS LAST, created_at DESC, id DESC` |
| DB statements | **1** (single CTE) |
| Primary index | `assignments_student_list_idx` (partial) |
| Server scope | Enrollment-scoped via `offering_enrollments` JOIN |

### Response Fields

`id`, `subjectOffering` (nested: subject, cohort, term, academicYear), `title`, `status`, `opensAt`, `dueAt`, `closesAt`, `availability` (`"not_open"|"open"|"late"|"closed"|"archived"`), `canSubmit`, `ownSubmission`, `createdAt`, `updatedAt`

### Card Design

**Name**: "My Assignments"
**Display**: Title, subject name, due date. Availability badge.
**Empty state**: "No assignments"

---

## 12. SESSION CONTRACT

| Aspect | Value |
|--------|-------|
| Endpoint | `GET /scheduled-sessions` |
| Required permission | `timetable.read` |
| Query params | `date={todayCivil()}` |
| Server ordering | `date ASC, start_time ASC, id ASC` |
| DB statements | **5** (main + teachers + rooms + types + recurrence — fixed enrichment) |
| Primary index | `scheduled_sessions_institution_date_idx` |

### Response Fields

Session objects with `date`, `startTime`, `endTime`, `status` (`"scheduled"|"cancelled"`), subject, cohort, term, room, session type, teachers.

### Card Design

**Name**: "Today's Sessions"
**Display**: Session count, list with time, subject, room. Cancelled sessions marked.
**Empty state**: "No sessions today"

---

## 13. NOTIFICATION CONTRACT

| Aspect | Value |
|--------|-------|
| Endpoint | `GET /notifications/unread-count` |
| Required permission | `notifications.read` |
| Query params | None |
| DB statements | **1** (single indexed COUNT) |
| Query shape | `SELECT COUNT(*)::text AS count FROM notification_recipients WHERE institution_id = :institutionId AND membership_id = :membershipId AND read_at IS NULL` |

### Response Fields

`{ count: number }` (integer ≥ 0)

### Card Design

**Name**: "Notifications"
**Display**: Count badge. If `count > 0` → show count. If `count === 0` → badge hidden.
**Refetch**: 30-second polling (inherited from existing `useUnreadCount()` hook).
**Empty state**: Badge hidden (count === 0)

---

## 14. FINAL PERFORMANCE ARCHITECTURE

### Revised Card Set Performance

| Card | HTTP Requests | DB Statements | N+1? |
|------|--------------|---------------|------|
| Welcome | 0 (cached) | 0 | NO |
| My Assignments | 1 | 1 | NO |
| Today's Sessions | 1 | 5 (fixed enrichment) | NO |
| Notifications | 1 | 1 | NO |
| **TOTAL** | **3** | **7** | **NONE** |

### N+1 Status

**N+1 PATHS TRIGGERED BY DASHBOARD: NONE**

My Assignments: 1 statement (single CTE).
Today's Sessions: 5 statements — **fixed multi-query enrichment** (main + 4 parallel enrichment queries), NOT N+1. The enrichment queries are bounded bulk queries that execute once regardless of row count.
Notifications: 1 statement (indexed COUNT).

---

## 15. HTTP REQUEST BUDGET

| Capability Profile | Data HTTP Requests | Cached Bootstrap | Total |
|-------------------|-------------------|-----------------|-------|
| Learner (has assignments.submit) | 3 (assignments, sessions, notifications) | 1 | 4 |
| Staff (no assignments.submit, has timetable.read) | 2 (sessions, notifications) | 1 | 3 |
| Broad admin (no assignments.submit, has timetable.read) | 2 (sessions, notifications) | 1 | 3 |

---

## 16. DB STATEMENT BUDGET

| Capability Profile | Worst-Case DB Statements | N+1 Paths |
|-------------------|------------------------|-----------|
| Learner | 1 + 5 + 1 = **7** | NONE |
| Staff | 5 + 1 = **6** | NONE |
| Broad admin | 5 + 1 = **6** | NONE |

---

## 17. FINAL DATA-SOURCE MATRIX (AUTOMATIC CARDS ONLY)

| Card | Visibility Capability | Endpoint | Exact Query | Canonical Hook | Canonical Key | Server Scope | Server Order | Hard Limit | Empty State |
|------|----------------------|----------|-------------|---------------|--------------|-------------|-------------|-----------|-------------|
| Welcome | Always | `useMeBootstrap` | cached | `useMeBootstrap()` | Me key | N/A | N/A | N/A | N/A |
| My Assignments | `assignments.submit AND assignments.read` | `GET /me/assignments` | `status=published&limit=5` | `useStudentAssignments(q)` | `assignmentKeys.studentList(gate,q)` | Enrollment-scoped | `due_at ASC NULLS LAST` | 5 | "No assignments" |
| Today's Sessions | `timetable.read` | `GET /scheduled-sessions` | `date={todayCivil()}` | `useScheduledSessionsInfinite(f)` | `timetableKeys.list(...)` | Auto-scope | `date ASC, start_time ASC` | default | "No sessions today" |
| Notifications | `notifications.read` | `GET /notifications/unread-count` | — | `useUnreadCount()` | `notificationKeys.unreadCount(gate)` | `(inst_id, membership_id)` | N/A (COUNT) | N/A | Badge hidden |

---

## 18. CACHE OWNERSHIP

All automatic cards reuse existing domain hooks and query keys:

| Card | Existing Hook | Existing Query Key |
|------|--------------|-------------------|
| My Assignments | `useStudentAssignments(query)` | `assignmentKeys.studentList(gate, query)` |
| Today's Sessions | `useScheduledSessionsInfinite(filters)` | `timetableKeys.list(...)` |
| Notifications | `useUnreadCount()` | `notificationKeys.unreadCount(gate)` |

Mutations in closed domains invalidate their canonical query keys. Dashboard, reusing those keys, automatically reflects mutations.

**No Dashboard-owned query key.** `dashboard-keys.ts` and `use-dashboard.ts` are NOT in the file inventory.

---

## 19. CACHE IDENTITY

All three canonical automatic-resource key families include identity scope:

| Domain Key | Identity Dimensions | Evidence |
|-----------|-------------------|---------|
| `assignmentKeys.studentList(gate, q)` | `[appUserId, membershipId, institutionId, query]` | `assignment-keys.ts` — `scope` tuple is `[applicationUserId, institutionMembershipId, institutionId]` |
| `timetableKeys.list(...)` | `[appUserId, membershipId, institutionId, manageScope, filters]` | `timetable-keys.ts` — key includes all four dimensions plus filters |
| `notificationKeys.unreadCount(gate)` | `[appUserId, membershipId, institutionId]` | `notification-keys.ts` — key includes all three dimensions |

All keys include `institutionId`. Cache isolation across institutions is verified by the key factory structure.

The existing domain key factories already prove `institutionId` isolation. Dashboard-level representative tests for `institutionId` isolation are retained as a safety net.

---

## 20. LOCALIZATION FINDING

### Comprehensive Search Result

| Search Target | Result |
|--------------|--------|
| i18n libraries in `package.json` | NONE |
| `useTranslation`, `useLocale`, `i18n`, `t(`, `formatMessage` | NONE |
| Translation JSON files | NONE |
| Locale context/provider | NONE |
| `document.documentElement.dir` / `lang` | Hardcoded in `index.html`: `lang="en" dir="ltr"` — never changed |
| `localStorage` language persistence | NONE |
| `navigator.language` usage | NONE |
| Arabic strings in source | NONE |
| CSS `direction: rtl` | NONE |

### Database Hints (Unused at Runtime)

| Field | Location | Value | Runtime Use |
|-------|----------|-------|-------------|
| `preferred_language` | `application_users` | `"en"` default, CHECK `IN ('ar', 'en')` | **Never used** |
| `default_language` | `institutions` | `"en"` default, CHECK `IN ('ar', 'en')` | **Never used** |

---

## 21. LOCALIZATION BLOCKER

**CURRENT PLATFORM LOCALIZATION:**
ENGLISH ONLY

**CURRENT RTL SWITCHING:**
NOT IMPLEMENTED

**PRODUCT CONTRACT:**
English + Arabic, LTR + RTL

**DASHBOARD ARABIC/RTL:**
BLOCKED BY PLATFORM-WIDE LOCALIZATION FOUNDATION

Dashboard cannot independently claim bilingual/RTL completion. No Dashboard-only translation system will be built.

Dashboard labels, nav label, empty states, and errors are provisional English strings that cannot be finalized for bilingual release until the platform localization foundation exists.

---

## 22. WEB ROUTE/NAVIGATION CONTRACT

| Aspect | Decision |
|--------|----------|
| Route path | `/` (unchanged) |
| Component | Replace `HomePage` with `DashboardPage` |
| Nav label | Change "Home" to "Dashboard" (provisional English) |
| Permission access | ALL authenticated users |
| Default post-login destination | `/` (unchanged) |

---

## 23. WEB COMPONENT ARCHITECTURE

```
apps/web/src/features/dashboard/
├── index.ts                              # Barrel export
├── DashboardPage.tsx                     # Main page (replaces HomePage)
├── dashboard-gate.ts                     # Authorization gate
├── cards/
│   ├── WelcomeCard.tsx                   # Greeting (all)
│   ├── MyAssignmentsCard.tsx             # assignments.submit AND assignments.read
│   ├── TodaySessionsCard.tsx             # timetable.read
│   ├── UnreadNotificationsCard.tsx       # notifications.read
│   └── QuickLinksCard.tsx               # Per-link capability checks
└── dashboard.test.tsx                    # Tests
```

**REMOVED from previous iterations**: `dashboard-keys.ts`, `use-dashboard.ts`, `MyAssessmentsCard.tsx`, `MyGradesCard.tsx`, `AssignedOfferingsCard.tsx`.

---

## 24. DEPENDENCY DELTA

**+0 production**
**+0 development**

---

## 25. PERMISSION DELTA

**+0**

---

## 26. ROLE-MAPPING DELTA

**+0**

---

## 27. EXACT NEW FILE INVENTORY

| # | File | Purpose | Est. Lines |
|---|------|---------|------------|
| 1 | `apps/web/src/features/dashboard/index.ts` | Barrel export | 3 |
| 2 | `apps/web/src/features/dashboard/DashboardPage.tsx` | Main page | ~80 |
| 3 | `apps/web/src/features/dashboard/dashboard-gate.ts` | Authorization gate | ~25 |
| 4 | `apps/web/src/features/dashboard/cards/WelcomeCard.tsx` | Greeting | ~30 |
| 5 | `apps/web/src/features/dashboard/cards/MyAssignmentsCard.tsx` | Assignments | ~50 |
| 6 | `apps/web/src/features/dashboard/cards/TodaySessionsCard.tsx` | Sessions | ~45 |
| 7 | `apps/web/src/features/dashboard/cards/UnreadNotificationsCard.tsx` | Notifications | ~35 |
| 8 | `apps/web/src/features/dashboard/cards/QuickLinksCard.tsx` | Quick links | ~50 |
| 9 | `apps/web/src/features/dashboard/dashboard.test.tsx` | Tests | ~250 |

**Total new files: 9** (8 production + 1 test)

---

## 28. EXACT MODIFIED FILE INVENTORY

| # | File | Change |
|---|------|--------|
| 1 | `apps/web/src/app/App.tsx` | Replace `HomePage` with `DashboardPage` |
| 2 | `apps/web/src/app/AppShell.tsx` | Change "Home" label to "Dashboard" (provisional English) |

**Total modified files: 2**

---

## 29. EXACT DELETED FILE INVENTORY

| # | File | Reason |
|---|------|--------|
| 1 | `apps/web/src/features/home/HomePage.tsx` | Replaced by `DashboardPage.tsx` |

**Total deleted files: 1**

`apps/web/src/features/home/` contains ONLY `HomePage.tsx`.

---

## 30. EXACT WEB TEST INVENTORY + COUNT

### A. ROOT / BASIC
| # | Test |
|---|------|
| 1 | root route renders DashboardPage (not HomePage) |
| 2 | renders greeting with user display name |
| 3 | renders selected institution name |
| 4 | shows loading state while authorization/data loads |

### B. CAPABILITY GATING — MY ASSIGNMENTS
| # | Test |
|---|------|
| 5 | assignments.submit AND assignments.read → My Assignments card renders |
| 6 | assignments.submit WITHOUT assignments.read → card does NOT query/render |
| 7 | teacher/admin without assignments.submit → no My Assignments card |
| 8 | assignments card shows canonical server result |
| 9 | assignments card empty state "No assignments" |

### C. TODAY'S SESSIONS
| # | Test |
|---|------|
| 10 | timetable.read renders Today's Sessions card |
| 11 | timetable.read absent → card does NOT render |
| 12 | sessions card uses todayCivil() for date parameter |
| 13 | cancelled session displays with cancelled indicator |
| 14 | sessions card empty state "No sessions today" |

### D. DATE BOUNDARY
| # | Test |
|---|------|
| 15 | todayCivil() returns local date, not UTC (mock Date to 00:30 local where UTC is previous date) |

### E. NOTIFICATIONS
| # | Test |
|---|------|
| 16 | unread > 0 shows count badge |
| 17 | unread = 0 hides badge |
| 18 | query failure shows error state (NOT zero) |

### F. PARTIAL FAILURE
| # | Test |
|---|------|
| 19 | one failed card does not break other cards |

### G. CACHE IDENTITY
| # | Test |
|---|------|
| 20 | cards use domain query keys (not Dashboard-specific keys) |
| 21 | changing institutionId produces distinct domain query key |

### H. QUICK LINKS
| # | Test |
|---|------|
| 22 | assignments learner link: assignments.submit AND assignments.read → /assignments |
| 23 | assignments manager link: assignments.manage → /assignments/manage |
| 24 | assessments learner link: assessments.take AND assessments.read → /assessments |
| 25 | assessments manager link: assessments.manage → /assessments/manage |
| 26 | grades learner link: grades.read_own → /grades |
| 27 | grades manager link: grades.read_authorized → /grades/manage |
| 28 | overlapping learner+manager capabilities show both links |
| 29 | timetable link: timetable.read → /timetable |
| 30 | attendance link: attendance.read → /attendance |
| 31 | content link: content.read → /academic/content |
| 32 | reports link: reports.read → /academic/reports |
| 33 | notifications link: notifications.read → /academic/notifications |
| 34 | users link: users.manage → /admin/users |
| 35 | academic link: academics.read → /academic |
| 36 | no dead routes |

### I. NEGATIVE BEHAVIOR
| # | Test |
|---|------|
| 37 | no automatic Grades API request on Dashboard load |
| 38 | no automatic Assessments API request on Dashboard load |
| 39 | no automatic Reports offerings API request on Dashboard load |

### J. LAYOUT
| # | Test |
|---|------|
| 40 | responsive layout renders without breaking |
| 41 | English rendering correct |

**WEB TESTS: 41 planned**

---

## 31. API TEST DECISION

**NEW DASHBOARD API TESTS: 0**

No backend source is modified. No new endpoint exists. Dashboard uses existing APIs exactly as closed.

---

## 32. FULL CLOSURE GATES

Future Dashboard implementation closure MUST include:

- FULL DB (`pnpm db:test`)
- FULL API (`pnpm test --workspace apps/api`)
- FULL WEB (`pnpm test --workspace apps/web`)
- `pnpm typecheck`
- `pnpm lint`
- `pnpm build --filter api --filter web`
- `pnpm db:check`
- `pnpm db:generate`

Focused closed-domain regressions only if their production source changes. 0019 must remain absent.

---

## 33. IN SCOPE

| # | Item | Capability | Data Source |
|---|------|-----------|-------------|
| 1 | Personalized greeting | Always | `useMeBootstrap` + `useInstitution` |
| 2 | My Assignments | `assignments.submit AND assignments.read` | `GET /me/assignments` |
| 3 | Today's Sessions | `timetable.read` | `GET /scheduled-sessions?date=today` |
| 4 | Notifications | `notifications.read` | `GET /notifications/unread-count` |
| 5 | Quick navigation links | Per-link capability checks | Navigation only |
| 6 | Empty states | — | — |
| 7 | Error isolation per card | — | — |
| 8 | Responsive layout | — | — |

---

## 34. OUT OF SCOPE

| # | Item | Reason |
|---|------|--------|
| 1 | Configurable widgets | No repository evidence |
| 2 | Dashboard layout persistence | No repository evidence |
| 3 | Drag-and-drop | No repository evidence |
| 4 | Charts library | Cards/lists convey V1 information |
| 5 | AI insights | No repository evidence |
| 6 | Predictive analytics | No repository evidence |
| 7 | Engagement scores | No canonical metric |
| 8 | Risk scoring | No canonical metric |
| 9 | Cross-institution analytics | Out of V1 scope |
| 10 | Platform-admin analytics | Out of V1 scope |
| 11 | CSV/PDF export | Reports V2 scope |
| 12 | Saved dashboards | No repository evidence |
| 13 | Custom dashboard builder | No repository evidence |
| 14 | Real-time sockets | No repository evidence |
| 15 | Attendance percentage | No canonical metric |
| 16 | GPA / letter grade | No canonical metric |
| 17 | Overdue / late detection | No canonical concept |
| 18 | Automatic Assessments card | `/me/assessments` not enrollment-scoped |
| 19 | Automatic Grades card | N+1 pattern unnecessary for landing page |
| 20 | Automatic Offerings card | N+1 for TA, label inaccurate for broad |

---

## 35. DEFERRED

| # | Extension | Depends On |
|---|-----------|------------|
| 1 | Dashboard widget configuration | Product decision on personalization |
| 2 | Charts / visual analytics | Canonical metric definitions |
| 3 | Cross-persona analytics | Reports V2 |
| 4 | Real-time data updates | WebSocket infrastructure |
| 5 | Dashboard PDF export | Reports V2 export |
| 6 | Student attendance summary card | Attendance aggregate endpoint |
| 7 | Assessment score history card | Grades V2 |
| 8 | Arabic/RTL support | Platform-wide localization foundation |

---

## 36. UNRESOLVED CONTRACT QUESTIONS

**NONE for Dashboard-specific V1 feature contracts.**

All automatic card behaviors, quick-link routes, capability gating, performance budgets, and cache ownership are frozen.

---

## 37. BLOCKERS

**Platform-wide localization/RTL foundation required.**

The repository has database columns for language preference (`preferred_language`, `default_language`) but no runtime localization infrastructure (no i18n library, no translation files, no locale context, no direction switching). Dashboard cannot independently claim bilingual/RTL completion.

---

## 38. FINAL VERDICT

**DASHBOARD FEATURE CONTRACT:**
**FROZEN**

**DASHBOARD PLAN:**
**NOT YET VALIDATED**

**CURRENT BASELINE:**
DB 252
API 1307
WEB 1157
TOTAL 2716

**LATEST MIGRATION:**
0018

**0019:**
ABSENT

**DASHBOARD REQUIRES MIGRATION 0019:**
NO

**DASHBOARD PERMISSION:**
NONE

**PERMISSION DELTA:**
+0

**ROLE-MAPPING DELTA:**
+0

**DEPENDENCY DELTA:**
+0 production
+0 development

**NEW DASHBOARD API ENDPOINTS:**
0

**UNRESOLVED CONTRACT QUESTIONS:**
NONE

**BLOCKER:**
Platform-wide localization/RTL foundation required before Dashboard can satisfy the frozen bilingual product contract.

**NO OFFICIAL BUILD NUMBER ASSIGNED**

**READY FOR DASHBOARD IMPLEMENTATION:**
NO

---

READY FOR DASHBOARD PLAN REVIEW
