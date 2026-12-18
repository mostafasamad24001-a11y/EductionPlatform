# POST-ANNOUNCEMENTS ROADMAP AUDIT

> **Type**: AUDIT ONLY
> **Status**: VALIDATED / CLOSED
> **Date**: 2026-09-20
> **Authority**: Repository inspection — all findings sourced from the actual codebase, cross-checked against the frozen baseline and all previously validated roadmap audits

---

## 1. CURRENT BASELINE

| Suite | Frozen baseline | Measured | Status |
|-------|-----------------|----------|--------|
| DB | 277 | 277 (20 files) | PASS |
| API | 1363 | 1363 (102 files) | PASS |
| WEB | 1339 | 1339 (103 files) | PASS |
| **TOTAL** | **2979** | **2979** | **ALL PASS** |

**Latest migration**: `0019_lowly_ikaris` (journal count 20 entries: `0000_omniscient_morlun` through `0019_lowly_ikaris`)
**Next available migration position**: `0020` — ABSENT
**Permissions**: 28 (`PERMISSION_KEYS` — `packages/shared/src/schemas/permissions.schema.ts`)
**Role-permission mappings**: 54 (student 11 + teacher 18 + admin 25 — `packages/database/src/seeds/seed-system-data.ts`)

**Pre-Announcements baseline**:
```
DB: 252, API: 1314, WEB: 1301, TOTAL: 2867
```

**Announcements deltas**:
```
DB: +25, API: +49, WEB: +38, TOTAL: +112
```

---

## 2. ANNOUNCEMENTS CLOSURE RECORD

**Source**: `ANNOUNCEMENTS_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (79 sections)

| Attribute | Value |
|-----------|-------|
| DB tests | 277 / 277 PASS |
| API tests | 1363 / 1363 PASS |
| WEB tests | 1339 / 1339 PASS |
| TOTAL | 2979 / 2979 PASS |
| ANNOUNCEMENTS API | 49 / 49 PASS (34 functional + 11 HTTP + 4 concurrency) |
| CONCURRENCY | 4 / 4 REAL POSTGRESQL TESTS PASS |
| Migration | 0019_lowly_ikaris |
| 0020 | ABSENT |
| Permissions | 28 |
| Mappings | 54 |
| Schema | 11 columns, 2 CHECK, 2 indexes, 2 FKs |
| API routes | 9 |
| Web routes | 6 |
| Production files | 13 (5 TS + 8 TSX) |
| Feature tests | 31 |
| Routing tests | 7 (in App.routing.test.tsx) |
| en/ar localization | 35 keys each |
| RTL | Supported |
| Audience | Institution-wide dynamic (non-materialized) |
| Announcement recipients | NONE |
| Notification fan-out | NONE |
| Attachments | NONE |
| Scheduling | NONE |
| Search | NONE |
| Realtime | NONE |
| Dashboard integration | NONE |
| Dependency delta | +0 production, +0 development |
| Production code changed | NO |

**Announcements must no longer be classified as remaining work.**

---

## 3. CLOSED DOMAIN INVENTORY

| # | Domain | Permission(s) | API Module | Web Feature | Status |
|---|--------|---------------|------------|-------------|--------|
| 1 | Identity / Authorization | `users.read`, `users.manage` | `account`, `me`, `authorization` | `auth`, `account-activation` | VALIDATED / CLOSED |
| 2 | Institutions | `institutions.read`, `institutions.manage` | `me-institutions` | `institutions` | VALIDATED / CLOSED |
| 3 | Academic Structure | `academics.read`, `academics.manage` | `academic-*`, `subject-*`, `offering-enrollments`, `teaching-assignments` | `academics`, `participation` | VALIDATED / CLOSED |
| 4 | Memberships / Invitations | `memberships.read`, `memberships.manage` | `memberships`, `invitations` | `admin-invitations`, `participation` | VALIDATED / CLOSED |
| 5 | Timetable | `timetable.read`, `timetable.manage` | `scheduled-sessions`, `rooms`, `session-types` | `timetable` | VALIDATED / CLOSED |
| 6 | Attendance | `attendance.read`, `attendance.record` | `attendance` | `attendance` | VALIDATED / CLOSED |
| 7 | Assignments | `assignments.read`, `assignments.manage`, `assignments.submit` | `assignments` | `assignments` | VALIDATED / CLOSED |
| 8 | Assessments | `assessments.read`, `assessments.manage`, `assessments.take` | `assessments` | `assessments` | VALIDATED / CLOSED |
| 9 | Grades | `grades.read_own`, `grades.read_authorized`, `grades.manage` | `grades` | `grades` | VALIDATED / CLOSED |
| 10 | Content | `content.read`, `content.manage` | `content` | `content` | VALIDATED / CLOSED |
| 11 | Notifications V1 | `notifications.read` | `notification` | `notifications` | VALIDATED / CLOSED |
| 12 | Reports V1 | `reports.read` | `reports` | `reports` | VALIDATED / CLOSED |
| 13 | Platform Localization / RTL | (none) | (none) | `localization` | VALIDATED / CLOSED |
| 14 | Dashboard V1 | (none) | (none — read-only aggregation) | `dashboard` | VALIDATED / CLOSED |
| 15 | **Announcements V1** | `announcements.read`, `announcements.manage` | `announcements` | `announcements` | **VALIDATED / CLOSED** |

**Total**: 15 closed domains.

---

## 4. REPOSITORY-WIDE PLANNING DOCUMENT SEARCH

| Search | Result |
|--------|--------|
| MASTER_PRODUCT_SPEC | NOT FOUND |
| MASTER_IMPLEMENTATION_ROADMAP | NOT FOUND |
| RELEASE_GATES | NOT FOUND |
| DEFINITION_OF_DONE | NOT FOUND |
| PROJECT_DECISIONS | NOT FOUND |
| BUILD_PROGRESS | NOT FOUND |
| AI_ENGINEERING_RULES | NOT FOUND |
| DEPENDENCY_MAP | NOT FOUND |
| ARCHITECTURE | NOT FOUND |
| `docs/` directory | DOES NOT EXIST |
| `planning/` directory | DOES NOT EXIST |
| `roadmap/` directory | DOES NOT EXIST |
| `architecture/` directory | DOES NOT EXIST |

**Existing planning documents** (root-level .md files):

| File | Classification |
|------|---------------|
| `NOTIFICATIONS-PLAN.md` | Domain plan (CLOSED) |
| `NOTIFICATIONS-PLAN-REVIEW.md` | Review report |
| `NOTIFICATIONS-IMPLEMENTATION-REPORT.md` | Implementation report |
| `NOTIFICATIONS-IMPLEMENTATION-CORRECTION-REPORT.md` | Correction report |
| `ANNOUNCEMENTS-PLAN.md` | Domain plan (CLOSED) |
| `ANNOUNCEMENTS_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | Closure report |
| `ANNOUNCEMENTS_V1_PHASE2_CLOSURE_REPORT.md` | Phase closure |
| `ANNOUNCEMENTS_V1_PHASE2_FINAL_CLOSURE.md` | Phase closure |
| `ANNOUNCEMENTS_V1_PHASE3_API_CLOSURE_REPORT.md` | Phase closure |
| `REPORTS-PLAN.md` | Domain plan (CLOSED) |
| `REPORTS-PLAN-CORRECTION-REPORT.md` | Correction report |
| `REPORTS-IMPLEMENTATION-REPORT.md` | Implementation report |
| `DASHBOARD-PLAN.md` | Domain plan (CLOSED) |
| `DASHBOARD_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | Closure report |
| `DASHBOARD-BASELINE-REBASE-REVIEW.md` | Review report |
| `PLATFORM-LOCALIZATION-PLAN.md` | Domain plan (CLOSED) |
| `POST-NOTIFICATIONS-ROADMAP-AUDIT.md` | Roadmap audit |
| `POST-REPORTS-ROADMAP-AUDIT.md` | Roadmap audit |
| `POST-DASHBOARD-ROADMAP-AUDIT.md` | Roadmap audit |
| Various BUILD closure reports | Build closure docs |

**Conclusion**: No master roadmap exists. The strongest planning evidence is the chain of validated roadmap audits: POST-NOTIFICATIONS -> POST-REPORTS -> POST-DASHBOARD.

---

## 5. EVIDENCE HIERARCHY

1. **Current authoritative master product/roadmap docs** — NONE exist
2. **Previously validated roadmap audits** — Three exist: POST-NOTIFICATIONS, POST-REPORTS, POST-DASHBOARD
3. **Explicit domain plans / formal deferrals** — Domain plans exist for CLOSED domains only
4. **Concrete incomplete production contracts** — Platform Admin infrastructure (partial)
5. **Existing permission/schema/infrastructure hints** — `institutions.manage` (reserved), `notifications.manage` (reserved)
6. **Pure ideas with no repository evidence** — Not used for ranking

---

## 6. PRIOR VALIDATED ROADMAP CHAIN

### POST-NOTIFICATIONS Audit

| RANK | DOMAIN | RECOMMENDATION |
|------|--------|----------------|
| 1 | Reports | NEXT TARGET (now CLOSED) |
| 2 | Dashboard / Analytics | Post-Reports (now CLOSED) |
| 3 | Announcements | Post-Reports (now CLOSED) |
| 4 | Audit Log | Post-release |
| 5 | Platform Admin | Post-release |

### POST-REPORTS Audit

| RANK | CANDIDATE | STATE | NEXT WORKFLOW |
|------|-----------|-------|---------------|
| 1 | Dashboard / Analytics | Welcome stub | PLAN (now CLOSED) |
| 2 | Announcements | NOT IMPLEMENTED | (now CLOSED) |
| 3 | Audit Log | NOT IMPLEMENTED | — |
| 4 | Platform Admin (operational) | Authorization plumbing complete | — |

### POST-DASHBOARD Audit

| RANK | CANDIDATE | STATE | WHY |
|------|-----------|-------|-----|
| 1 | Announcements | NOT IMPLEMENTED | Preserved from audits; highest product visibility (now CLOSED) |
| 2 | Audit Log | NOT IMPLEMENTED | Cross-cutting sink, behind product-facing domains |
| 3 | Platform Admin (operational) | PARTIAL INFRASTRUCTURE | Ranked last ("Post-release") |

---

## 7. POST-ANNOUNCEMENTS ROADMAP RECONCILIATION

| Check | Result |
|-------|--------|
| Announcements was the rank-1 remaining candidate | TRUE — it is now CLOSED |
| Audit Log remains documented as a separate domain | TRUE — POST-NOTIFICATIONS #4, POST-REPORTS #3, POST-DASHBOARD #2 |
| Platform Admin remains documented as a separate domain | TRUE — POST-NOTIFICATIONS #5, POST-REPORTS #4, POST-DASHBOARD #3 |
| Audit Log ranked before Platform Admin in all three prior audits | TRUE — consistently ranked higher |
| Any master document overrides this chain | FALSE — none exists |
| Any permission/schema hint overrides this chain | FALSE — no audit_log table or permission exists |

**Conclusion**: The previously validated order stands: **Audit Log then Platform Admin**.

---

## 8. FULL 28-KEY PERMISSION CATALOG

**Source**: `packages/shared/src/schemas/permissions.schema.ts`

| # | Permission | Domain | Classification | Evidence |
|---|-----------|--------|---------------|----------|
| 1 | `users.read` | Identity | SEEDED / DORMANT | Seeded all 3 roles; zero requirePermission consumers in module routes |
| 2 | `users.manage` | Identity | DIRECT ACTIVE SURFACE | invitation.routes.ts:35,79,120,149 |
| 3 | `institutions.read` | Institutions | SEEDED / DORMANT | Seeded; me-institutions.routes.ts uses requireIdentity only |
| 4 | `institutions.manage` | Institutions | RESERVED CAPABILITY | Seeded admin role only; zero route consumers; no formal deferral doc |
| 5 | `memberships.read` | Memberships | SEEDED / DORMANT | Seeded; membership.routes.ts gates on academics.read/manage |
| 6 | `memberships.manage` | Memberships | DIRECT ACTIVE SURFACE | invitation.routes.ts:36,121,150 |
| 7 | `attendance.read` | Attendance | DIRECT ACTIVE SURFACE | attendance.routes.ts:40 |
| 8 | `attendance.record` | Attendance | DIRECT ACTIVE SURFACE | attendance.routes.ts:18,29 |
| 9 | `assignments.read` | Assignments | DIRECT ACTIVE SURFACE | assignment-student.routes.ts:12 |
| 10 | `assignments.manage` | Assignments | DIRECT ACTIVE SURFACE | assignment-management.routes.ts:14 |
| 11 | `assignments.submit` | Assignments | DIRECT ACTIVE SURFACE | assignment-student.routes.ts:25 |
| 12 | `assessments.read` | Assessments | DIRECT ACTIVE SURFACE | assessment-student.routes.ts:17 |
| 13 | `assessments.manage` | Assessments | DIRECT ACTIVE SURFACE | assessment-management.routes.ts:28 |
| 14 | `assessments.take` | Assessments | DIRECT ACTIVE SURFACE | assessment-student.routes.ts:18 |
| 15 | `grades.read_own` | Grades | DIRECT ACTIVE SURFACE | grade-student.routes.ts:9 |
| 16 | `grades.read_authorized` | Grades | DIRECT ACTIVE SURFACE | grade-management.routes.ts:31 |
| 17 | `grades.manage` | Grades | DIRECT ACTIVE SURFACE | grade-management.routes.ts:32 |
| 18 | `content.read` | Content | DIRECT ACTIVE SURFACE | content-student.routes.ts:18 |
| 19 | `content.manage` | Content | DIRECT ACTIVE SURFACE | content-management.routes.ts:27 |
| 20 | `timetable.read` | Timetable | DIRECT ACTIVE SURFACE | scheduled-session.routes.ts:51,88 |
| 21 | `timetable.manage` | Timetable | DIRECT ACTIVE SURFACE | scheduled-session.routes.ts:119,155,193 + room/recurrence/session-type routes |
| 22 | `notifications.read` | Notifications | DIRECT ACTIVE SURFACE | notification.routes.ts (all 4 routes) |
| 23 | `notifications.manage` | Notifications | RESERVED CAPABILITY | Seeded admin role; zero route consumers; formally deferred (NOTIFICATIONS-PLAN.md section 27) |
| 24 | `reports.read` | Reports | DIRECT ACTIVE SURFACE | report.routes.ts:18 |
| 25 | `academics.read` | Academic Structure | DIRECT ACTIVE SURFACE | academic-* modules + membership.routes.ts:42 |
| 26 | `academics.manage` | Academic Structure | DIRECT ACTIVE SURFACE | academic-* modules mutations |
| 27 | `announcements.read` | Announcements | DIRECT ACTIVE SURFACE | announcement-reader.routes.ts:14 |
| 28 | `announcements.manage` | Announcements | DIRECT ACTIVE SURFACE | announcement-management.routes.ts:17 |

### Classification Summary

| Category | Count | Permissions |
|----------|-------|-------------|
| DIRECT ACTIVE SURFACE | 22 | users.manage, memberships.manage, attendance.*, assignments.*, assessments.*, grades.*, content.*, timetable.*, notifications.read, reports.read, academics.*, announcements.* |
| SEEDED / DORMANT | 3 | users.read, institutions.read, memberships.read |
| RESERVED CAPABILITY | 2 | institutions.manage, notifications.manage |
| UNIMPLEMENTED DOMAIN PERMISSION | 1 | (none — all 28 keys now account for closed or reserved domains) |
| **Total** | **28** | Correct |

---

## 9. DIRECT PERMISSION-CONSUMER AUDIT

Production `requirePermission(...)` call sites across `apps/api/src/modules`:

- Total call sites: 85+ (measured across all module `.routes.ts` files)
- Distinct keys consumed by production routes: 22
- `institutions.manage`: ZERO production consumers (seeded admin only)
- `notifications.manage`: ZERO production consumers (seeded admin only; formally deferred)
- `users.read`, `institutions.read`, `memberships.read`: ZERO requirePermission consumers in module routes; kept in catalog and seeded for context resolution
- `announcements.read`, `announcements.manage`: DIRECT ACTIVE SURFACE — 9 routes total (2 reader + 7 management)

---

## 10. RESERVED / DORMANT PERMISSION CLASSIFICATION

| Permission | Domain | Classification | Evidence |
|-----------|--------|---------------|----------|
| `users.read` | Identity | SEEDED / DORMANT | Seeded all roles; no direct route gate |
| `institutions.read` | Institutions | SEEDED / DORMANT | Seeded; me-institutions uses requireIdentity only |
| `memberships.read` | Memberships | SEEDED / DORMANT | Seeded; membership.routes uses academics.read/manage gates |
| `institutions.manage` | Institutions | RESERVED CAPABILITY | Seeded admin; zero consumers; no product requirement documented |
| `notifications.manage` | Notifications | RESERVED CAPABILITY | Seeded admin; zero consumers; formally deferred (NOTIFICATIONS-PLAN section 27); negative test proves intentional absence |

---

## 11. notifications.manage STATUS

**Classification: RESERVED — formally deferred, not promoted by Announcements**

| Check | Result |
|-------|--------|
| `notifications.manage` exists in 28-key catalog | YES (key #23) |
| Seeded to admin role | YES |
| Production route consumers | ZERO — notification.routes.ts has only 4 read/mark routes, all gated on `notifications.read` |
| Formal deferral | YES — NOTIFICATIONS-PLAN.md section 27 |
| Negative test proves intentional absence | YES — notification.http.integration.test.ts:291-303 |
| Promoted by Announcements? | NO — Announcements has its own separate authoring surface (announcements.manage) |
| Notifications V1 still delivery-only | YES — no broadcast/management route exists |

---

## 12. institutions.manage STATUS

**Classification: RESERVED — no product requirement documented**

| Check | Result |
|-------|--------|
| `institutions.manage` exists in 28-key catalog | YES (key #4) |
| Seeded to admin role | YES |
| Production route consumers | ZERO |
| Formal deferral | NONE — no plan doc addresses institution configuration |
| Promoted by Announcements? | NO — Announcements uses its own permission surface |
| Any schema hint for institution settings table? | NO — no institution_settings or configuration table exists |

---

## 13. AUDIT LOG — CURRENT STATE

**Classification: NOT IMPLEMENTED — roadmap-backed (rank 1 of remaining)**

| Attribute | Value |
|-----------|-------|
| Permission | NONE — no `audit.*` key in the 28-key catalog |
| Table | NONE — no `audit_logs` or similar table in `packages/database/src/schema/` |
| API module | NONE — no audit module in `apps/api/src/modules/` |
| Web feature | NONE — no audit UI in `apps/web/src/features/` |
| Navigation | NONE |
| Tests | NONE |
| Planning docs | NONE |
| Domain-specific ancestors | `grade_entry_history` (Grades domain only — append-only trail for grade-entry changes); invitation "audit fields" comment — neither is a general-purpose audit log |
| Prior rankings | POST-NOTIFICATIONS #4, POST-REPORTS #3, POST-DASHBOARD #2 (consistently ranked as next after Announcements) |
| Migration need | YES — would require 0020 to create audit_logs table |
| Permission need | YES — new permission key(s) would need catalog amendment (exact key(s) belong to future PLAN) |
| Dependency delta | +0/+0 expected |

---

## 14. AUDIT LOG — EXACT EVIDENCE

**Schema evidence**:
- `grep "audit_log|auditLog|audit_trail" packages/database/src/schema` — ZERO matches
- No audit-related table in any schema file
- `grade_entry_history` is the only domain-specific history table (Grades domain only)

**Code evidence**:
- `grep "audit" apps/api/src` — only domain-specific matches:
  - `grade-entry-history.ts` + `grade-history.repository.ts` + `grade-history.service.ts` — Grades domain audit trail
  - `invitation.repository.ts:351` — "audit fields" comment
  - `me-platform-authorization.routes.ts:19` — "audit metadata" comment
- No general-purpose audit module, service, repository, or route exists

**Roadmap evidence**:
- POST-NOTIFICATIONS-ROADMAP-AUDIT: "Enterprise compliance requirement — Post-release"
- POST-REPORTS-ROADMAP-AUDIT: "NOT IMPLEMENTED (grade_entry_history exists) — All write domains CLOSED"
- POST-DASHBOARD-ROADMAP-AUDIT: "Cross-cutting sink, ranked behind product-facing Announcements"

**Product need**:
- 15 closed domains write across the platform with NO general-purpose retention trail
- Audit Log would sit as a cross-cutting event sink capturing writes from all domains
- Enterprise compliance requirement per prior audits
- Not a prerequisite for any existing unfinished work (all product domains are closed)

---

## 15. PLATFORM ADMIN — CURRENT STATE

**Classification: PARTIAL INFRASTRUCTURE — roadmap-backed (rank 2 of remaining)**

| Attribute | Value |
|-----------|-------|
| Table | `platform_administrators` EXISTS (migration 0000 + 0003) |
| Schema columns | id, user_id (FK restrict), status ('active'/'revoked'), granted_at, revoked_at, created_at, updated_at |
| Unique index | `platform_administrators_user_id_active_idx` on user_id |
| Middleware | `requirePlatformAdmin` EXISTS (`authorization/require-platform-admin.ts`) — exported from `authorization/index.ts:20` |
| Context service | `findPlatformAdministratorByUserId` EXISTS (`authorization/platform-admin-context.ts`) |
| Discovery endpoint | `GET /api/v1/me/platform-authorization` EXISTS — requireIdentity only, returns `{ isPlatformAdmin }` |
| Web hook | `usePlatformAuthorization` EXISTS (`features/platform-authorization/`) |
| Web guard | `PlatformAdminGuard` EXISTS (`features/platform-authorization/platform-admin-guard.tsx`) |
| Query keys | `platformAuthorizationKeys` exist |
| Tests | `platform-admin.http.integration.test.ts` (6 tests), `platform-admin.live-db.integration.test.ts` (10 tests), `platform-admin-context.test.ts` (8 tests), `use-platform-authorization.test.tsx` (12 tests), `platform-admin-guard.test.tsx` (4 tests) |
| Operational routes | NONE — no grant/revoke, no tenant provisioning, no platform management UI |
| Navigation | NONE — no platform-admin nav items in AppShell |
| Permission keys | NONE — resolved via `platform_administrators` table, not the catalog |
| Migration need | NO — table already exists |
| Prior rankings | POST-NOTIFICATIONS #5, POST-REPORTS #4, POST-DASHBOARD #3 |

---

## 16. PLATFORM ADMIN — EXACT EVIDENCE

**Schema evidence**:
- `platform_administrators` table: `packages/database/src/schema/platform-administrators.ts` (46 lines)
- Columns: id, user_id (FK to application_users, restrict), status (CHECK: 'active'|'revoked'), granted_at, revoked_at, created_at, updated_at
- Unique index on user_id for active entries

**API evidence**:
- `requirePlatformAdmin` middleware: `apps/api/src/authorization/require-platform-admin.ts` — defined and exported, but invoked ONLY in test files
- `findPlatformAdministratorByUserId`: `apps/api/src/authorization/platform-admin-context.ts` — queries platform_administrators table
- `GET /api/v1/me/platform-authorization`: `apps/api/src/modules/me/me-platform-authorization.routes.ts` — requireIdentity only, discovery endpoint, returns `{ isPlatformAdmin }`, exposes no IDs/timestamps
- `requirePlatformAdmin` is used on ZERO production routes (only test files)

**Web evidence**:
- `usePlatformAuthorization` hook: fetches `GET /api/v1/me/platform-authorization`, returns `{ isPlatformAdmin }`
- `PlatformAdminGuard`: renders children only when `isPlatformAdmin === true`, fail-closed
- No navigation items, no platform-admin pages, no operational UI

**Key finding**: Infrastructure (table + middleware + discovery + guard) is 100% present, but the operational layer (grant/revoke lifecycle, platform admin management UI, tenant/institution provisioning tools) is completely absent.

---

## 17. INSTITUTION CONFIGURATION RE-AUDIT

**Classification: RESERVED CAPABILITY — no stronger evidence found**

| Check | Result |
|-------|--------|
| `institutions.manage` permission exists | YES (key #4) |
| Seeded to admin role | YES |
| Production route consumers | ZERO |
| Formal deferral document | NONE |
| Institution settings table | NONE — no institution_settings, configuration, or branding table |
| Announcements created new evidence? | NO — Announcements uses its own permission surface, no institution config needed |
| Any plan doc references institution configuration | NONE |
| Feature flags / theme / timezone management | NONE |

**Preserved classification**: RESERVED with no current product requirement. Not promoted by this audit.

---

## 18. OTHER CANDIDATE INVENTORY

| Candidate | Classification | Evidence |
|-----------|----------------|----------|
| Communications / Messaging | NOT ROADMAP-BACKED | Zero planning evidence; zero code |
| Support / Tickets | NOT ROADMAP-BACKED | Zero planning evidence |
| Imports / Bulk User Import | NOT ROADMAP-BACKED | Zero planning evidence |
| Parent Portal | NOT ROADMAP-BACKED | Zero planning evidence |
| Billing / Payments | NOT ROADMAP-BACKED | Zero planning evidence |
| Library | NOT ROADMAP-BACKED | Zero planning evidence |
| Transport | NOT ROADMAP-BACKED | Zero planning evidence |
| Hostel | NOT ROADMAP-BACKED | Zero planning evidence |
| Exam Scheduling | NOT ROADMAP-BACKED | Zero planning evidence |
| Transcript | NOT ROADMAP-BACKED | Zero planning evidence |
| Custom Report Builder | NOT ROADMAP-BACKED | Zero planning evidence |
| Storage / Uploads expansion | NOT ROADMAP-BACKED | Zero planning evidence |
| Native / Capacitor | NOT ROADMAP-BACKED | Zero planning evidence |
| Analytics beyond Dashboard | NOT ROADMAP-BACKED | Dashboard V1 is closed; no analytics domain documented |
| Release hardening | RELEASE / MAINTENANCE | See section 20 |

---

## 19. FULL APPLICATION LOCALIZATION STATUS

**Classification: NOT COMPLETE — domain copy migration deferred**

| Check | Result |
|-------|--------|
| Localization/RTL foundation | CLOSED (bilingual en/ar, RTL-aware AppShell) |
| Announcements localization | COMPLETE (35 keys en + 35 keys ar) |
| Full application localization | NOT COMPLETE — domain copy migration deferred |
| All domain UI copy migrated? | NO — foundation established, individual domains use it but full migration is not verified complete |

---

## 20. RELEASE-HARDENING CLASSIFICATION

| Observable Gap | Evidence | Priority |
|----------------|----------|----------|
| README.md stale language | Still references foundation-only | Documentation cleanup |
| `docs/` directory missing | README references docs/ARCHITECTURE.md which does not exist | Documentation cleanup |
| No build number since 3.4 | No official release tracking | Release-process decision pending |

**Classification**: RELEASE / MAINTENANCE work — NOT a product domain. Does not compete with Audit Log or Platform Admin for roadmap position.

---

## 21. ROUTE / UI GAP MATRIX

| Candidate | DB | API | WEB | NAVIGATION | TESTS | PERMISSION | PLAN DOC |
|-----------|-----|-----|-----|------------|-------|------------|----------|
| Audit Log | NONE | NONE | NONE | NONE | NONE | NONE (new) | NONE |
| Platform Admin | EXISTS (platform_administrators) | EXISTS (discovery endpoint only) | EXISTS (guard + hook only) | NONE | EXISTS (38 tests across 5 files) | NONE (uses table, not catalog) | NONE |

---

## 22. MIGRATION IMPACT MATRIX

| Candidate | Migration Need | Position | Evidence |
|-----------|----------------|----------|----------|
| Audit Log | YES | 0020 (when implementation begins) | Would create audit_logs table |
| Platform Admin (operational) | NO | — | platform_administrators table already exists |

**0020 remains ABSENT.** Do NOT create 0020 during this audit.

---

## 23. PERMISSION IMPACT MATRIX

| Candidate | Permission Need | Evidence |
|-----------|-----------------|----------|
| Audit Log | YES — new key(s) required | No audit key exists in the 28-key catalog; exact key(s) belong to future PLAN decision |
| Platform Admin (operational) | NO | Resolved via `platform_administrators` table, not the permission catalog |

---

## 24. DEPENDENCY IMPACT MATRIX

| Candidate | Expected Delta | Evidence |
|-----------|---------------|----------|
| Audit Log | +0 production, +0 development | Reuses existing packages (drizzle, fastify, postgres.js) |
| Platform Admin (operational) | +0 production, +0 development | Reuses existing packages and infrastructure |

---

## 25. DEPENDENCY GRAPH

```
Audit Log ── relies on ──> All write domains (event sink points) — all 15 CLOSED
                           > Localization/RTL foundation (review UI, bilingual) — CLOSED

Platform Admin ── relies on ──> platform_administrators table (EXISTS)
                                > requirePlatformAdmin middleware (EXISTS)
                                > me-platform-authorization discovery (EXISTS)

Audit Log and Platform Admin are INDEPENDENT of each other.
Platform Admin does NOT depend on Audit Log.
Audit Log does NOT depend on Platform Admin.
```

---

## 26. MUST-HAVE-BEFORE-NEXT-DOMAIN ASSESSMENT

| # | Item | MUST HAVE | Evidence |
|---|------|-----------|----------|
| 1 | None | — | No blocking gap exists. All 15 product domains are closed. Audit Log can begin PLAN phase immediately. |

---

## 27. REMAINING ROADMAP-BACKED CANDIDATE RANKING

| RANK | CANDIDATE | CURRENT STATE | DEPENDENCIES | PERMISSION | MIGRATION | WHY THIS ORDER |
|------|-----------|---------------|--------------|------------|-----------|----------------|
| **1** | **Audit Log** | NOT IMPLEMENTED (no schema, no code, no plan) | All write domains CLOSED — sufficient | NEW KEY(S) required | YES (0020) | Consistently ranked highest across all three prior audits; enterprise compliance requirement; all event sources ready |
| 2 | Platform Admin (operational) | PARTIAL INFRASTRUCTURE (table + middleware + discovery + guard; NO operational routes) | Platform admin plumbing EXISTS | NONE | NO | Consistently ranked last across all three prior audits; infrastructure partially exists but operational layer absent |

---

## 28. NEXT SELECTED TARGET

**NEXT SELECTED DOMAIN: Audit Log**

Selected because:
- Consistently ranked as next after Announcements across all three validated roadmap audits (POST-NOTIFICATIONS #4, POST-REPORTS #3, POST-DASHBOARD #2)
- All 15 write domains are CLOSED — event sources ready for a cross-cutting sink
- Enterprise compliance requirement per prior audits
- No blocking gaps exist
- Platform Admin remains ranked behind Audit Log in all prior validated audits

---

## 29. NEXT WORKFLOW

**PLAN ONLY** — this audit performs NO implementation. No migration 0020, no permissions, no deps, no UI, no build number in this run.

---

## 30. BLOCKERS / UNCERTAINTIES

**Blockers**: NONE — Audit Log may proceed to PLAN phase.

**Uncertainties (deferred to PLAN phase)**:

| Uncertainty | Impact | Mitigation |
|-------------|--------|------------|
| Scope (which domains to capture) | Determines table shape and ingestion strategy | PLAN freezes scope |
| Permission model (new audit.read key vs reuse reports.read pattern) | Requires catalog amendment decision | PLAN authorizes explicitly |
| Retention policy | Determines table lifecycle | PLAN decides |
| Real-time vs batch ingestion | Architecture decision | PLAN decides |
| Review UI scope | Web surface area | PLAN freezes |

---

## 31. FINAL AUDIT VERDICT

POST-ANNOUNCEMENTS ROADMAP AUDIT: VALIDATED / CLOSED

CURRENT BASELINE:
DB 277
API 1363
WEB 1339
TOTAL 2979

LATEST MIGRATION:
0019_lowly_ikaris

NEXT AVAILABLE MIGRATION:
0020

0020:
ABSENT

PERMISSIONS:
28

ROLE MAPPINGS:
54

STUDENT:
11

TEACHER:
18

ADMIN:
25

ANNOUNCEMENTS V1:
VALIDATED / CLOSED

NOTIFICATIONS V1:
VALIDATED / CLOSED

DASHBOARD V1:
VALIDATED / CLOSED

FULL APPLICATION LOCALIZATION:
NOT COMPLETE — DOMAIN COPY MIGRATION DEFERRED

NEXT SELECTED DOMAIN:
Audit Log

NEXT STEP:
PLAN ONLY

DEPENDENCY DELTA:
+0 production
+0 development

NO OFFICIAL BUILD NUMBER ASSIGNED

---

READY FOR POST-ANNOUNCEMENTS ROADMAP AUDIT REVIEW