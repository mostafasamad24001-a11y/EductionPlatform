# POST-DASHBOARD ROADMAP AUDIT

> **Type**: AUDIT ONLY
> **Status**: VALIDATED / CLOSED
> **Date**: 2026-09-17
> **Authority**: Repository inspection — all findings sourced from the actual codebase, cross-checked against the frozen baseline and previously validated roadmap audits

---

## 1. CURRENT BASELINE

| Suite | Frozen baseline | Measured | Status |
|-------|-----------------|----------|--------|
| DB | 252 | 252 (18 files) | PASS |
| API | 1314 | 1314 (99 files) | PASS |
| WEB | 1301 | 1301 (102 files) | PASS |
| **TOTAL** | **2867** | **2867** | **ALL PASS** |
| Dashboard focused | 89/89 | 89/89 (76 component + 13 hook tests) | PASS |

**Latest migration**: `0018_notifications.sql` (journal count 19 entries: `0000_omniscient_morlun` → `0018_notifications`)
**Next available migration position**: `0019` — ABSENT (confirmed: `packages/database/drizzle/meta/_journal.json`)
**Permissions**: 26 (`PERMISSION_KEYS` — `packages/shared/src/schemas/permissions.schema.ts`)
**Role-permission mappings**: 50 (student 10 + teacher 17 + admin 23 — `packages/database/src/seeds/seed-system-data.ts`)
**Dashboard API module**: NONE
**Dashboard permission**: NONE
**Dashboard dependency delta**: +0 / +0 (dashboard-scope)
**Build number**: NO official build number assigned

---

## 2. CLOSED DOMAIN INVENTORY

| # | Domain | Permission(s) | API Module | Web Feature | Status |
|---|--------|---------------|------------|-------------|--------|
| 1 | Identity / Authorization foundation | `users.read`, `users.manage` | `account`, `me`, `authorization` | `auth`, `account-activation` | CLOSED |
| 2 | Institutions | `institutions.read`, `institutions.manage` | `me-institutions` | `institutions` | CLOSED |
| 3 | Academic Structure | `academics.read`, `academics.manage` | `academic-*`, `subject-*`, `offering-enrollments`, `teaching-assignments` | `academics`, `participation` | CLOSED |
| 4 | Memberships / Invitations | `memberships.read`, `memberships.manage` | `memberships`, `invitations` | `admin-invitations`, `participation` | CLOSED |
| 5 | Timetable | `timetable.read`, `timetable.manage` | `scheduled-sessions`, `rooms`, `session-types` | `timetable` | CLOSED |
| 6 | Attendance | `attendance.read`, `attendance.record` | `attendance` | `attendance` | CLOSED |
| 7 | Assignments | `assignments.read`, `assignments.manage`, `assignments.submit` | `assignments` | `assignments` | CLOSED |
| 8 | Assessments | `assessments.read`, `assessments.manage`, `assessments.take` | `assessments` | `assessments` | CLOSED |
| 9 | Grades | `grades.read_own`, `grades.read_authorized`, `grades.manage` | `grades` | `grades` | CLOSED |
| 10 | Content | `content.read`, `content.manage` | `content` | `content` | CLOSED |
| 11 | Notifications V1 | `notifications.read` | `notification` | `notifications` | CLOSED |
| 12 | Reports V1 | `reports.read` | `reports` | `reports` | CLOSED |
| 13 | Platform Localization / RTL Foundation | (none) | (none) | `localization` | CLOSED |
| 14 | **Dashboard V1** | (none) | (none — read-only aggregation) | `dashboard` | **CLOSED** |

**Total**: 14 closed domains (incl. Dashboard V1 and Localization foundation).

---

## 3. PERMISSION-TO-DOMAIN RECONCILIATION

### 26 Permission Keys — Re-audited Classification

| # | Permission | Domain | Classification | Evidence |
|---|-----------|--------|---------------|----------|
| 1 | `users.read` | Identity | SEEDED — no direct route `requirePermission` gate | Seeded all 3 roles; no `requirePermission("users.read")` in any module route (account/me routes use `requireIdentity`/`requireSupabaseIdentity` only) |
| 2 | `users.manage` | Identity | ACTIVE SURFACE | `invitation.routes.ts:35,79,120,149`; web `App.tsx:157` (`admin/users`) |
| 3 | `institutions.read` | Institutions | SEEDED — no direct route gate | Seeded; `me-institutions.routes.ts` uses `requireIdentity` only (`me-institutions.routes.ts:18`) |
| 4 | `institutions.manage` | Institutions | RESERVED CAPABILITY | Seeded admin role only; zero route consumers; no formal deferral doc |
| 5 | `memberships.read` | Memberships | SEEDED — no direct route gate | Seeded; `membership.routes.ts` gates on `academics.read`/`academics.manage` (L42, L70) |
| 6 | `memberships.manage` | Memberships | ACTIVE SURFACE | `invitation.routes.ts:36,121,150` |
| 7 | `attendance.read` | Attendance | ACTIVE SURFACE | `attendance.routes.ts:40`; web `App.tsx:166` |
| 8 | `attendance.record` | Attendance | ACTIVE SURFACE | `attendance.routes.ts:18,29`; web `App.tsx:192` |
| 9 | `assignments.read` | Assignments | ACTIVE SURFACE | `assignment-student.routes.ts:12`; web `App.tsx:168-169` |
| 10 | `assignments.manage` | Assignments | ACTIVE SURFACE | `assignment-management.routes.ts:14`, `assignment-discovery.routes.ts:12` |
| 11 | `assignments.submit` | Assignments | ACTIVE SURFACE | `assignment-student.routes.ts:25` |
| 12 | `assessments.read` | Assessments | ACTIVE SURFACE | `assessment-student.routes.ts:17`; web `App.tsx:175,183-185` |
| 13 | `assessments.manage` | Assessments | ACTIVE SURFACE | `assessment-management.routes.ts:28` |
| 14 | `assessments.take` | Assessments | ACTIVE SURFACE | `assessment-student.routes.ts:18` |
| 15 | `grades.read_own` | Grades | ACTIVE SURFACE | `grade-student.routes.ts:9`; web `App.tsx:186` |
| 16 | `grades.read_authorized` | Grades | ACTIVE SURFACE | `grade-management.routes.ts:31`; web `App.tsx:187-188` |
| 17 | `grades.manage` | Grades | ACTIVE SURFACE | `grade-management.routes.ts:32` |
| 18 | `content.read` | Content | ACTIVE SURFACE | `content-student.routes.ts:18`; web `App.tsx:433` |
| 19 | `content.manage` | Content | ACTIVE SURFACE | `content-management.routes.ts:27` |
| 20 | `timetable.read` | Timetable | ACTIVE SURFACE | `scheduled-session.routes.ts:51,88`; web `App.tsx:214` |
| 21 | `timetable.manage` | Timetable | ACTIVE SURFACE | `scheduled-session.routes.ts:119,155,193`, `discovery.routes.ts:48,79`, `recurrence.routes.ts:15`, `room.routes.ts:13`, `session-type.routes.ts:32` |
| 22 | `notifications.read` | Notifications | ACTIVE SURFACE | `notification.routes.ts:9` (all 4 routes: list, unread-count, mark-read, read-all) |
| 23 | `notifications.manage` | Notifications | RESERVED CAPABILITY | Seeded admin role; zero route consumers; formally deferred (NOTIFICATIONS-PLAN.md §27), negative test proves absence intentional (`notification.http.integration.test.ts:291-303`) |
| 24 | `reports.read` | Reports | ACTIVE SURFACE | `report.routes.ts:18`; web `App.tsx:468` |
| 25 | `academics.read` | Academic Structure | ACTIVE SURFACE | academic-* modules + `membership.routes.ts:42`; web `App.tsx:225` |
| 26 | `academics.manage` | Academic Structure | ACTIVE SURFACE | academic-* modules mutations; web `App.tsx:238-433` |

### Classification Summary

| Category | Count | Permissions |
|----------|-------|-------------|
| ACTIVE SURFACE (direct route/UI consumer) | 21 | `users.manage`, `memberships.manage`, `attendance.*`, `assignments.*`, `assessments.*`, `grades.*`, `content.*`, `timetable.*`, `notifications.read`, `reports.read`, `academics.*` |
| SEEDED / DORMANT (no direct route gate) | 3 | `users.read`, `institutions.read`, `memberships.read` |
| RESERVED CAPABILITY | 2 | `institutions.manage`, `notifications.manage` |
| **Total** | **26** | ✓ |

**Audit note**: The prior POST-REPORTS audit classified `users.read` / `institutions.read` / `memberships.read` as ACTIVE SURFACE citing "me routes". This re-audit measured 21 direct `requirePermission` route consumers (narrower than the prior 24). The 3 seeded-dormant keys and 2 reserved keys carry NO roadmap-candidate permission, so the classification delta has zero impact on target selection.

---

## 4. PERMISSION SURFACE RE-AUDIT — FULL MEASUREMENT

Machine-reproducible route-level scan of production `requirePermission(...)` consumers across `apps/api/src/modules`:

- 85 `requirePermission("...")` call sites inventoried across modules.
- 21 distinct keys are directly gate-consumed by production API routes (distinct set listed in §3).
- `institutions.manage` and `notifications.manage`: ZERO production consumers (grep across all module `.routes.ts` — only test files reference them).
- `users.read`, `institutions.read`, `memberships.read`: ZERO `requirePermission` consumers in module `.routes.ts`; kept in catalog and seeded for context resolution.
- Web `PermissionGuard` consumers match the API active set (App.tsx grep: 96 matches across routing + feature files).

**Reconciliation with prior audit**: POST-REPORTS said 24 active / 2 reserved. Measured reality is 21 direct route consumers + 3 seeded-dormant + 2 reserved = 26. The 3-key delta is a measurement of *direct enforcement*, not a functional regression — those 3 keys remain seeded and resolvable. No impact on roadmap correctness.

---

## 5. REPOSITORY-WIDE DOCUMENT SEARCH

| Search | Method | Result |
|--------|--------|--------|
| MASTER_PRODUCT_SPEC / MASTER IMPLEMENTATION ROADMAP / RELEASE_GATES / DEFINITION_OF_DONE / PROJECT_DECISIONS / BUILD_PROGRESS | Filename + content | NOT FOUND (consistent with both prior audits) |
| `docs/` directory | Directory listing | DOES NOT EXIST |
| Root `.md` files | Get-ChildItem | Domain plans, closure reports, and prior roadmap audits only |
| `.opencode/` | Directory listing | Skills/config only — no planning docs |
| `Announcements` code | Grep `announcement` across `apps/` + `packages/database/src` | ZERO matches |
| `Audit Log` code | Grep `audit` across `apps/api/src` | Only domain-specific `grade_entry_history` (Grades) + invitation "audit fields" comment |
| `Audit Log` schema | Grep `audit_log` in `packages/database/src/schema` | ZERO matches |

**Conclusion**: No master roadmap exists. The strongest planning evidence is the chain of validated roadmap audits: `POST-NOTIFICATIONS-ROADMAP-AUDIT.md` → `POST-REPORTS-ROADMAP-AUDIT.md`. Target selection must rely on this chain plus domain plan documents.

---

## 6. PREVIOUS VALIDATED POST-NOTIFICATIONS RANKING

**Source**: `POST-NOTIFICATIONS-ROADMAP-AUDIT.md` §9 (lines 223-231)

| RANK | DOMAIN | RECOMMENDATION |
|------|--------|----------------|
| 1 | Reports | NEXT TARGET (now CLOSED) |
| 2 | Dashboard / Analytics | Post-Reports evaluation |
| 3 | Announcements | Post-Reports |
| 4 | Audit Log | Post-release |
| 5 | Platform Admin | Post-release |

---

## 7. PREVIOUS VALIDATED POST-REPORTS RANKING

**Source**: `POST-REPORTS-ROADMAP-AUDIT.md` §22 (lines 419-424) and §23 (lines 436-449)

| RANK | CANDIDATE | CURRENT STATE (then) | NEXT WORKFLOW |
|------|-----------|----------------------|---------------|
| **1** | **Dashboard / Analytics** | Welcome stub (`HomePage.tsx`) | PLAN (selected — now CLOSED) |
| 2 | Announcements | NOT IMPLEMENTED | — |
| 3 | Audit Log | NOT IMPLEMENTED (`grade_entry_history` only) | — |
| 4 | Platform Admin (operational) | Authorization plumbing complete | — |

**Post-Reports approved target**: Dashboard. **Verified**: Dashboard is now closed (§9). The remaining post-Dashboard order is Announcements → Audit Log → Platform Admin.

---

## 8. POST-DASHBOARD ROADMAP RECONCILIATION

Does Dashboard closure invalidate the remaining order? No.

| Check | Result |
|-------|--------|
| Dashboard was the only rank-1 remaining candidate | TRUE — it is now CLOSED |
| Announcements remains documented as a separate domain | TRUE — NOTIFICATIONS-PLAN.md lines 1002, 2187, 2204 |
| Announcements was explicitly deferred "Post-Reports" | TRUE — both prior audits |
| Audit Log / Platform Admin ranked after Announcements | TRUE — both prior audits |
| Any master document overrides this chain | FALSE — none exists |
| Any permission/schema hint overrides this chain | FALSE — no announcements/audit permission or table exists anywhere |

**Conclusion**: The previously validated order stands: **Announcements → Audit Log → Platform Admin**.

---

## 9. DASHBOARD CLOSURE RECORD

**Source**: `DASHBOARD_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (70 sections)

| Gate | Frozen target | Final measured | Status |
|------|---------------|----------------|--------|
| DB test count | 252 passing | 252 passing (18 files) | PASS |
| API test count | 1314 passing | 1314 passing (99 files) | PASS |
| Web test count | 1301 passing | 1301 passing (102 files) | PASS |
| Focused dashboard suite | 89/89 | 89/89 (76 component + 13 hook) | PASS |
| Permissions | 26 | 26 (no dashboard key) | PASS |
| Role-mappings | 50 | 50 (10 + 17 + 23) | PASS |
| Latest migration | 0018 | 0018_notifications.sql | PASS |
| Migration 0019 | ABSENT | ABSENT | PASS |
| Dashboard API module | NONE | NONE | PASS |
| Dashboard permission | NONE | NONE | PASS |
| Dependency delta | +0 / +0 | +0 / +0 | PASS |
| db:check / db:generate / typecheck / lint / build | clean | clean / "No schema changes" | PASS |

**Dashboard verdict**: `DASHBOARD V1 IMPLEMENTATION: VALIDATED / CLOSED` — closing line `READY FOR DASHBOARD IMPLEMENTATION REVIEW` (closure report final line).

---

## 10. PLATFORM LOCALIZATION / RTL FOUNDATION CLOSURE RECORD

**Source**: `PLATFORM-LOCALIZATION-PLAN.md`

| Attribute | Value |
|-----------|-------|
| Status | VALIDATED / CLOSED |
| Locales | `en` (LTR) + `ar` (RTL) |
| Implementation | `apps/web/src/features/localization/` (localization-provider, use-localization, language-switcher, authenticated-locale-boundary, i18n) |
| Web feature | `localization` feature directory |
| Closing line | `READY FOR PLATFORM LOCALIZATION PLAN REVIEW` |

**Reusability for next domain**: New UI must be bilingual from day one using the existing `t()` pipeline; RTL layout applies automatically through the RTL-aware shell (AppShell) — no page-specific RTL hacks should be introduced.

---

## 11. ANNOUNCEMENTS — CLASSIFICATION

**Classification: DOCUMENTED FUTURE DOMAIN — NEXT ROADMAP-BACKED TARGET**

| Attribute | Value |
|-----------|-------|
| Permission | NONE — no `announcements.*` key exists in the 26-key catalog |
| Table | NONE — no announcements table in schema |
| API module | NONE — no `announcements` module |
| Web feature | NONE — no announcements UI |
| Distinction from Notifications | Announcements ≠ Notifications: `notification` module has FOUR read-only routes (`notification.routes.ts`) and explicitly returns 404 for creation (`notification.http.integration.test.ts:276-288`) and management (`:291-303`); NOTIFICATIONS-PLAN.md line 1002 "Admin broadcast is a separate domain (Announcements)" |
| Prior rankings | POST-NOTIFICATIONS #3, POST-REPORTS #2 (both "post-Reports") |
| Migration need | YES — 0019 would create announcements table |
| Permission need | NEW LIKELY — `announcements.read` / `announcements.manage` (requires catalog amendment decision in PLAN) |
| Dependency delta | +0 / +0 expected (no new runtime deps identified) |

---

## 12. ANNOUNCEMENTS — EXACT EVIDENCE

**Documentation evidence** (strongest available):
- `NOTIFICATIONS-PLAN.md:1002` — "Auth perspective: Admin broadcast is a separate domain (Announcements)."
- `NOTIFICATIONS-PLAN.md:2187` — in "20 features excluded": **Announcements**, Admin broadcast, Cross-institution broadcasts, Marketing, Template editor.
- `NOTIFICATIONS-PLAN.md:2204` — deferral table row: `Announcements | Separate domain`.
- `POST-NOTIFICATIONS-ROADMAP-AUDIT.md:229` — "Teacher-to-student communication channel … Notifications domain could support delivery … Post-Reports".
- `POST-REPORTS-ROADMAP-AUDIT.md:422` — "NOT IMPLEMENTED … Notifications CLOSED (dependency satisfied)".

**Code evidence** — zero production code exists:
- `grep announcement|announcements` across `apps/api/src`, `apps/web/src`, `packages/shared/src`, `packages/database/src` → **No files found**.
- No announcements permission key, table, route, hook, page, or test exists.

**Creation-path gap**: The Notifications module is delivery-only (system-generated). There is NO API to author or broadcast a targeted message. Announcements therefore requires its own authoring surface (create/edit/publish/dismiss + optional recipient targeting), which is the productive core of the domain.

---

## 13. AUDIT LOG — CLASSIFICATION

**Classification: NOT IMPLEMENTED — roadmap-backed (rank 3 of remaining)**

| Attribute | Value |
|-----------|-------|
| Permission | NONE — no `audit.*` key exists in the 26-key catalog |
| Table | NONE — no `audit_logs` table (grep across `packages/database/src/schema` = zero matches) |
| API module | NONE |
| Web feature | NONE |
| Domain-specific ancestors | `grade_entry_history` (docs schema) — Grades-domain audit trail only (`grade-history.repository.ts:46` "Append exactly one immutable audit row per material grade-entry change"); `invitation.repository.ts:351` "audit fields" comment — neither is a general-purpose audit log |
| Prior rankings | POST-NOTIFICATIONS #4, POST-REPORTS #3 (Post-release) |
| Migration need | YES — 0019 would create a general audit log table |
| Permission need | NEW LIKELY — `audit.read` / `audit.manage` |
| Dependency delta | +0 / +0 expected |

---

## 14. AUDIT LOG — EXACT EVIDENCE

- `grep "audit_log|auditLog|audit_trail" apps/api/src` → only domain-specific matches (grade history + invitations).
- `grep "audit_log|auditLog|audit_trail" packages/database/src/schema` → **No files found**.
- `POST-REPORTS-ROADMAP-AUDIT.md:423` — "NOT IMPLEMENTED (grade_entry_history exists) … All write domains CLOSED".
- The platform writes today across all 14 closed domains with NO general-purpose retention trail. A general audit log would sit as a cross-cutting sink; this is why it is ranked behind Announcements (product-visible) in both prior audits.

---

## 15. PLATFORM ADMIN — CLASSIFICATION

**Classification: PARTIALLY IMPLEMENTED INFRASTRUCTURE — ranked last (4 of remaining)**

| Attribute | Value |
|-----------|-------|
| Table | `platform_administrators` EXISTS (migration 0000 + 0003, `packages/database/src/schema/platform-administrators.ts`) |
| Middleware | `requirePlatformAdmin` EXISTS (`authorization/require-platform-admin.ts`) — but used on ZERO production routes (grep across `apps/api/src/modules` → only tests + discovery comment) |
| Context service | `findPlatformAdministratorByUserId` EXISTS (`authorization/platform-admin-context.ts`) |
| Discovery endpoint | `GET /api/v1/me/platform-authorization` EXISTS (`me/modules/me-platform-authorization.routes.ts`) — requireIdentity ONLY, discovery only, returns `{ isPlatformAdmin }`, exposes no IDs/timestamps |
| Web | `usePlatformAuthorization` hook + `PlatformAdminGuard` + query keys EXIST (`apps/web/src/features/platform-authorization/`) — UX-level guard, backend is authority |
| Operational routes | NONE — no grant/revoke, no tenant provisioning, no platform management UI |
| Navigation | NONE — no platform-admin nav items in AppShell |
| Permission keys | NONE — resolved via `platform_administrators` table, not the catalog |
| Migration need | NO — table already exists |
| Prior rankings | POST-NOTIFICATIONS #5, POST-REPORTS #4 (Post-release) |

---

## 16. PLATFORM ADMIN — EXACT EVIDENCE

- `platform_administrators` table: `packages/database/drizzle/0000_omniscient_morlun.sql` + `0003_add_check_constraints.sql`; columns `id, user_id (FK restrict), status ('active'|'revoked'), granted_at, revoked_at, created_at, updated_at`, unique active index.
- `apps/api/src/authorization/require-platform-admin.ts` — defined, exported from `authorization/index.ts:20`, but invoked ONLY in `platform-admin.http.integration.test.ts` and `platform-admin.live-db.integration.test.ts`.
- `apps/api/src/modules/me/me-platform-authorization.routes.ts:24-26` — route registered with `preHandler: [requireIdentity]`, explicitly NOT `requirePlatformAdmin`.
- Web guard is fail-closed on `isPlatformAdmin` from `usePlatformAuthorization` (`GET /api/v1/me/platform-authorization` via apiClient).
- **Key finding**: infrastructure (table + middleware + discovery + guard) is 100% present, but the operational layer (grant/revoke lifecycle, platform admin management UI, tenant/institution provisioning tools) is completely absent. This is the natural third candidate.

---

## 17. OTHER CANDIDATES

| Candidate | Classification | Evidence |
|-----------|----------------|----------|
| Institution Configuration (settings/edit UI) | RESERVED PERMISSION ONLY — NOT ROADMAP-BACKED | `institutions.manage` exists (reserved, zero consumers); `tenant` module dir is EMPTY; no plan doc ranks it; me-institutions is identity-scoped discovery only |
| Communications / Messaging | NOT ROADMAP-BACKED | Zero planning evidence; zero code |
| Imports / Bulk Operations | NOT ROADMAP-BACKED | Zero planning evidence |
| Fee billing / payments | NOT ROADMAP-BACKED | Zero planning evidence |
| Custom report builder / transcripts | NOT ROADMAP-BACKED | Zero planning evidence |

---

## 18. RELEASE-HARDENING STATE

| Observable Gap | Evidence | Priority |
|----------------|----------|----------|
| README.md stale ("Foundation only" language) | Still present | Documentation cleanup |
| `docs/` directory missing | README references `docs/ARCHITECTURE.md` which does not exist | Documentation cleanup |
| No build number since 3.4 | No official release tracking | Release-process decision pending |

**Classification**: RELEASE / MAINTENANCE work — NOT a product domain. Does not compete with Announcements / Audit Log / Platform Admin for roadmap position.

---

## 19. MUST-HAVE BEFORE NEXT DOMAIN

| # | Item | MUST HAVEN'T | Evidence |
|---|------|--------------|----------|
| 1 | None | — | Post-Reports audit listed only Dashboard as remaining planned domain; it is CLOSED. No new MUST-HAVE emerged during this audit. |

**Statement**: With Dashboard closed, there is no blocking gap before the next domain PLAN phase may begin.

---

## 20. DOCUMENTATION / BUILD-NUMBER CLASSIFICATION

| Item | Classification | Evidence |
|------|----------------|----------|
| Build number assignment | NO — not assigned in this audit | No authoritative release process document exists; prior audits also withheld numbering |
| README / docs cleanup | Out of scope for roadmap audit | Documentation cleanup item only |
| No permission additions/removals | CONFIRMED during this audit | PERMISSION_KEYS unchanged — 26 keys, 50 role-mappings verified |

---

## 21. ROADMAP-BACKED REMAINING TARGETS

| # | Candidate | Evidence Level | Prior Rank (remaining) |
|---|-----------|---------------|------------------------|
| 1 | **Announcements** | Level 2 (validated audit ranking) + Level 3 (NOTIFICATIONS-PLAN documentation) | **#2 → now #1 remaining** |
| 2 | Audit Log | Level 2 (validated audit ranking) | #3 |
| 3 | Platform Admin (operational) | Level 2 (validated audit ranking) + Level 4 (partial infrastructure) | #4 |

---

## 22. DEFERRED / DOCUMENTED LATER

| Candidate | Evidence | Status |
|-----------|----------|--------|
| Announcements | NOTIFICATIONS-PLAN.md explicitly scopes as separate domain; deferred "Post-Reports" | NOW NEXT — no longer deferred |
| `notifications.manage` | NOTIFICATIONS-PLAN.md §27 formal deferral; review-approved; negative test proves intentional absence | RESERVED for Notifications V2 |
| `institutions.manage` | Seeded admin role; zero consumers; no formal deferral doc | RESERVED with no current product requirement |

---

## 23. NOT ROADMAP-BACKED IDEAS

Communications / Messaging, Imports / Bulk Operations, fee billing / payments, library, transport, hostel, exam scheduling, transcripts / custom report builder, student parent portal — all zero planning evidence.

---

## 24. ROUTE COVERAGE TABLE

| Candidate | API Routes Today | Web Routes Today | Gap |
|-----------|------------------|------------------|-----|
| **Announcements** | NONE | NONE | Full domain (authoring list/create/edit/publish + recipient targeting + read/dismiss), all new |
| Audit Log | NONE | NONE | Full domain (write sink + retention + review UI), all new |
| Platform Admin | `GET /api/v1/me/platform-authorization` (discovery) | guard + hook only | Operational lifecycle: grant/revoke, platform admin management UI, institution provisioning tools |

Coverage of existing 14 domains: all production route surfaces verified present (module route tables in §3). No regression in existing coverage during Dashboard closure.

---

## 25. DEPENDENCY GRAPH

```
Announcements ── relies on ──▶ Notifications.read infrastructure? NO (separation by design)
                             └▶ Localization/RTL foundation (bilingual UI, reuse t() + RTL shell)
                             └▶ Multi-tenant/RBAC foundation (institution-scoped authoring) ✓ sufficient
                             └▶ Memberships/Invitations (recipient resolution) ✓ sufficient

Audit Log ── relies on ──▶ All write domains (event sink points) — all CLOSED ✓
                           └▶ Localization/RTL foundation (review UI, bilingual) ✓ sufficient

Platform Admin ── relies on ──▶ platform_administrators table (EXISTS)
                                └▶ requirePlatformAdmin middleware (EXISTS)
                                └▶ me-platform-authorization discovery (EXISTS) ✓ sufficient
```

**Dependency delta expectation**: +0 / +0 for all three candidates (no new runtime dependencies identified; all reuse existing packages, DB, and i18n).

---

## 26. MIGRATION IMPACT MATRIX

| Candidate | Migration Need | Position | Evidence |
|-----------|----------------|----------|----------|
| Announcements | YES | 0019 (when implementation begins) | announcements table + optional announcement_recipients |
| Audit Log | YES | 0019 (when implementation begins) | audit_logs table |
| Platform Admin (operational) | NO | — | platform_administrators table already exists |

**0019 remains ABSENT.** Do NOT create migration 0019 during this audit (no implementation in this run).

---

## 27. PERMISSION IMPACT MATRIX

| Candidate | Permission Need | Evidence |
|-----------|-----------------|----------|
| Announcements | NEW LIKELY (`announcements.read`, `announcements.manage`) | No announcements.* key in the 26-key catalog; adding keys requires a catalog amendment decision (permissions.schema.ts is a closed, validated list) |
| Audit Log | NEW LIKELY (`audit.read` — or reuse `reports.read`-style pattern at PLAN time) | No audit key exists |
| Platform Admin (operational) | NONE | Resolved via `platform_administrators` table, NOT the permission catalog (consistent with discovery endpoint design) |

**During this audit**: no permission keys added, removed, or renamed. Catalog remains 26.

---

## 28. FINAL RANKING, NEXT APPROVED TARGET, NEXT WORKFLOW, BLOCKERS, AND FINAL AUDIT VERDICT

### Final Ranking

| RANK | CANDIDATE | CURRENT STATE | DEPENDENCIES | PERMISSION | MIGRATION | WHY THIS ORDER |
|------|-----------|---------------|--------------|------------|-----------|----------------|
| **1** | **Announcements** | NOT IMPLEMENTED (documented separate domain) | Notifications separation honored; RBAC + i18n sufficient | NEW LIKELY | YES (0019) | Preserved from both validated audits; strongest documentation; highest product visibility; zero code conflicts |
| 2 | Audit Log | NOT IMPLEMENTED (domain-specific ancestors only) | All write domains CLOSED | NEW LIKELY | YES (0019) | Preserved from validated audits; cross-cutting sink, ranked behind product-facing Announcements |
| 3 | Platform Admin (operational) | PARTIAL INFRASTRUCTURE (table + middleware + discovery + guard; NO operational routes) | platform admin plumbing EXISTS | NONE | NO | Preserved from validated audits; ranked last ("Post-release") despite existing infra |

### NEXT APPROVED TARGET

**NEXT SELECTED DOMAIN: Announcements**

### NEXT WORKFLOW

**PLAN ONLY for Announcements** — this audit performs NO implementation. No migration 0019, no permissions, no deps, no UI, no build number in this run.

### Blockers

**NONE** — Announcements may proceed to PLAN phase.

### Uncertainties (deferred to PLAN phase)

| Uncertainty | Impact | Mitigation |
|-------------|--------|------------|
| Scope (institution-level broadcast vs role-targeted vs course-targeted) | Determines schema shape | PLAN freezes scope |
| Permission model (`announcements.read` / `announcements.manage`) | Requires catalog amendment decision | PLAN authorizes the amendment explicitly |
| Recipient targeting via `notification_recipients` reuse vs dedicated table | Determines migration 0019 shape | PLAN decides |
| Dismiss/read-state modeling | Part of V1 vs V2 | PLAN freezes |

### FINAL AUDIT VERDICT

**POST-DASHBOARD ROADMAP AUDIT: VALIDATED / CLOSED**

**CURRENT BASELINE:**
DB 252
API 1314
WEB 1301
TOTAL 2867

**DASHBOARD FOCUSED:**
89/89 (76 component + 13 hook)

**LATEST MIGRATION:**
0018

**NEXT AVAILABLE MIGRATION:**
0019 (ABSENT)

**PERMISSIONS:**
26 (no additions, removals, or renames during this audit)

**ROLE MAPPINGS:**
50

**DASHBOARD:**
VALIDATED / CLOSED

**LOCALIZATION/RTL FOUNDATION:**
VALIDATED / CLOSED

**NEXT SELECTED DOMAIN:**
Announcements

**NEXT STEP:**
PLAN ONLY for Announcements

**MIGRATION 0019:**
DO NOT CREATE during this audit

**DEPENDENCY DELTA:**
+0 / +0

**NO OFFICIAL BUILD NUMBER ASSIGNED**

---

READY FOR POST-DASHBOARD ROADMAP AUDIT REVIEW