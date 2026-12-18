# POST-REPORTS ROADMAP AUDIT

> **Type**: AUDIT / PLANNING ONLY
> **Status**: VALIDATED / CLOSED
> **Date**: 2026-09-15
> **Authority**: Repository inspection — all findings sourced from actual codebase

---

## 1. CURRENT BASELINE

| Suite | Count | Status |
|-------|-------|--------|
| DB | 252 | PASS |
| API | 1307 | PASS |
| Web | 1157 | PASS |
| **TOTAL** | **2716** | **ALL PASS** |

**Pre-Reports baseline**: 2597
**Reports delta**: +119 (API +89, Web +30)

**Latest migration**: `0018_notifications.sql`
**Next available migration position**: `0019` (ABSENT)
**Build number**: No official build number assigned after Build 3.4

---

## 2. CLOSED DOMAIN INVENTORY

| # | Domain | Permission(s) | Tables | API Module | Web Feature | Status |
|---|--------|---------------|--------|------------|-------------|--------|
| 1 | Identity / Auth | `users.read`, `users.manage` | `application_users` | `account`, `me` | `auth`, `account-activation` | CLOSED |
| 2 | Institutions | `institutions.read`, `institutions.manage` | `institutions` | `tenant` | `institutions` | CLOSED |
| 3 | Memberships | `memberships.read`, `memberships.manage` | `institution_memberships`, `membership_roles`, `roles`, `role_permissions`, `permissions` | `memberships` | `admin-invitations`, `participation` | CLOSED |
| 4 | Academic Structure | `academics.read`, `academics.manage` | `academic_years`, `academic_terms`, `academic_programs`, `academic_levels`, `academic_cohorts`, `subjects`, `subject_offerings`, `rooms`, `session_types` | `academic-*`, `subject-offerings`, `rooms`, `session-types` | `academics` | CLOSED |
| 5 | Timetable | `timetable.read`, `timetable.manage` | `scheduled_sessions`, `scheduled_session_teachers`, `scheduled_session_recurrence_rules`, `scheduled_session_recurrence_rule_weekdays`, `scheduled_session_recurrence_rule_teachers`, `scheduled_session_recurrence_exceptions` | `scheduled-sessions` | `timetable` | CLOSED |
| 6 | Attendance | `attendance.read`, `attendance.record` | `attendance_records` | `attendance` | `attendance` | CLOSED |
| 7 | Assignments | `assignments.read`, `assignments.manage`, `assignments.submit` | `assignments`, `assignment_submissions` | `assignments` | `assignments` | CLOSED |
| 8 | Assessments | `assessments.read`, `assessments.manage`, `assessments.take` | `assessments`, `assessment_questions`, `assessment_question_choices`, `assessment_attempts`, `assessment_attempt_answers`, `assessment_attempt_answer_choices` | `assessments` | `assessments` | CLOSED |
| 9 | Grades | `grades.read_own`, `grades.read_authorized`, `grades.manage` | `grade_items`, `grade_entries`, `grade_entry_history` | `grades` | `grades` | CLOSED |
| 10 | Content | `content.read`, `content.manage` | `content_items`, `content_attachments` | `content` | `content` | CLOSED |
| 11 | Notifications | `notifications.read`, `notifications.manage` | `notifications`, `notification_recipients` | `notification` | `notifications` | CLOSED |
| 12 | Reports | `reports.read` | (read-only over existing tables) | `reports` | `reports` | CLOSED |

**Total**: 12 closed domains

---

## 3. PERMISSION-TO-DOMAIN RECONCILIATION

### 26 Permission Keys — Final Classification

| # | Permission | Domain | Classification | Evidence |
|---|-----------|--------|---------------|----------|
| 1 | `users.read` | Identity / Auth | ACTIVE SURFACE | Consumed by account, me routes |
| 2 | `users.manage` | Identity / Auth | ACTIVE SURFACE | Consumed by admin user-management routes |
| 3 | `institutions.read` | Institutions | ACTIVE SURFACE | Consumed by tenant, me-institutions routes |
| 4 | `institutions.manage` | Institutions | RESERVED CAPABILITY | Seeded in admin role; zero routes consume it; no formal deferral document (unlike notifications.manage) |
| 5 | `memberships.read` | Memberships | ACTIVE SURFACE | Consumed by memberships routes |
| 6 | `memberships.manage` | Memberships | ACTIVE SURFACE | Consumed by admin invitation routes |
| 7 | `attendance.read` | Attendance | ACTIVE SURFACE | Consumed by attendance routes |
| 8 | `attendance.record` | Attendance | ACTIVE SURFACE | Consumed by attendance record routes |
| 9 | `assignments.read` | Assignments | ACTIVE SURFACE | Consumed by assignments routes |
| 10 | `assignments.manage` | Assignments | ACTIVE SURFACE | Consumed by assignment management routes |
| 11 | `assignments.submit` | Assignments | ACTIVE SURFACE | Consumed by assignment submission routes |
| 12 | `assessments.read` | Assessments | ACTIVE SURFACE | Consumed by assessments routes |
| 13 | `assessments.manage` | Assessments | ACTIVE SURFACE | Consumed by assessment management routes |
| 14 | `assessments.take` | Assessments | ACTIVE SURFACE | Consumed by assessment attempt routes |
| 15 | `grades.read_own` | Grades | ACTIVE SURFACE | Consumed by student grade routes |
| 16 | `grades.read_authorized` | Grades | ACTIVE SURFACE | Consumed by teacher/admin grade routes |
| 17 | `grades.manage` | Grades | ACTIVE SURFACE | Consumed by grade management routes |
| 18 | `content.read` | Content | ACTIVE SURFACE | Consumed by content routes |
| 19 | `content.manage` | Content | ACTIVE SURFACE | Consumed by content management routes |
| 20 | `timetable.read` | Timetable | ACTIVE SURFACE | Consumed by timetable routes |
| 21 | `timetable.manage` | Timetable | ACTIVE SURFACE | Consumed by session management routes |
| 22 | `notifications.read` | Notifications | ACTIVE SURFACE | Consumed by all 4 notification routes |
| 23 | `notifications.manage` | Notifications | RESERVED CAPABILITY | Seeded in admin role; zero routes consume it; formally deferred per NOTIFICATIONS-PLAN.md §27 (lines 976-992); review-approved per NOTIFICATIONS-PLAN-REVIEW.md §4.2 (lines 229-240); negative test proves absence is intentional |
| 24 | `reports.read` | Reports | ACTIVE SURFACE | Consumed by 3 report routes |
| 25 | `academics.read` | Academic Structure | ACTIVE SURFACE | Consumed by academic routes |
| 26 | `academics.manage` | Academic Structure | ACTIVE SURFACE | Consumed by academic management routes |

### Classification Summary

| Category | Count | Permissions |
|----------|-------|-------------|
| ACTIVE SURFACE | 24 | All except `institutions.manage` and `notifications.manage` |
| RESERVED CAPABILITY | 2 | `institutions.manage`, `notifications.manage` |
| UNIMPLEMENTED DOMAIN PERMISSION | 0 | — |
| **Total** | **26** | ✓ |

### Reserved Permission Comparison

| Attribute | `institutions.manage` | `notifications.manage` |
|-----------|----------------------|----------------------|
| Seeded to | admin role | admin role |
| Production routes consuming | 0 | 0 |
| Formal deferral in plan document | NO | YES — NOTIFICATIONS-PLAN.md §27 |
| Formal review approval | NO | YES — NOTIFICATIONS-PLAN-REVIEW.md §4.2 |
| Negative/intentional-absence test | NO | YES — notification.http.integration.test.ts:291-303 |
| Reason for deferral | Unknown (no plan exists) | "Reserved for V2"; seed migration avoidance |
| Previous audit classification | RESERVED CAPABILITY (POST-NOTIFICATIONS-ROADMAP-AUDIT.md:96) | RESERVED CAPABILITY (POST-NOTIFICATIONS-ROADMAP-AUDIT.md:96) |
| **Classification** | **RESERVED — no formal deferral documentation, no current product requirement** | **RESERVED — formally deferred, review-approved, intentional** |

---

## 4. REPOSITORY-WIDE DOCUMENT SEARCH

### Searches Performed

| Search | Method | Result |
|--------|--------|--------|
| MASTER_PRODUCT_SPEC | Filename + content search | NOT FOUND |
| MASTER IMPLEMENTATION ROADMAP | Filename + content search | NOT FOUND |
| RELEASE_GATES | Filename + content search | NOT FOUND |
| DEFINITION_OF_DONE | Filename + content search | NOT FOUND |
| PROJECT_DECISIONS | Filename + content search | NOT FOUND |
| BUILD_PROGRESS | Filename + content search | NOT FOUND |
| AI_ENGINEERING_RULES | Filename + content search | NOT FOUND |
| DEPENDENCY_MAP | Filename + content search | NOT FOUND |
| ARCHITECTURE | Filename search | NOT FOUND (README.md references `docs/ARCHITECTURE.md` but `docs/` directory does not exist) |
| All .md files in root | Get-ChildItem | 20 files found (see below) |
| .opencode/ directory | Directory listing | EXISTS — contains skills/config, no planning docs |
| docs/ directory | Directory listing | DOES NOT EXIST |

**REPOSITORY-WIDE SEARCH COMPLETED: YES**

### Documents Found

| Category | Files |
|----------|-------|
| Domain plans | `REPORTS-PLAN.md`, `NOTIFICATIONS-PLAN.md`, `CONTENT-PLAN-REQUEST.md`, `BUILD_3.0A_TIMETABLE_PLAN.md` |
| Implementation reports | `REPORTS-IMPLEMENTATION-REPORT.md`, `NOTIFICATIONS-IMPLEMENTATION-REPORT.md`, `NOTIFICATIONS-IMPLEMENTATION-CORRECTION-REPORT.md` |
| Closure reports | `BUILD_3.0A_CLOSURE_REPORT.md`, `BUILD_3.0B_CLOSURE_REPORT.md`, `BUILD_3.0C_CLOSURE.md`, `BUILD-2.2C-CLOSURE-REPORT.md`, `CLOSURE-REPORT-CONTENT.md`, `CLOSURE-REPORT-ASSESSMENTS.md`, `CLOSURE-REPORT-GRADES.md` |
| Correction/review | `REPORTS-PLAN-CORRECTION-REPORT.md`, `NOTIFICATIONS-PLAN-REVIEW.md` |
| Roadmap audits | `POST-NOTIFICATIONS-ROADMAP-AUDIT.md`, `POST-REPORTS-ROADMAP-AUDIT.md` |
| Other | `README.md`, `CONTENT-PLAN-REQUEST.txt` |

### Conclusion

No master product spec, release gates, definition of done, or implementation roadmap exists. The strongest planning evidence is the **POST-NOTIFICATIONS-ROADMAP-AUDIT.md** (the previous validated audit) and domain-specific plans. Target selection must rely on these documents, not on permission/schema hints alone.

---

## 5. PREVIOUS VALIDATED POST-NOTIFICATIONS RANKING

**Source**: `POST-NOTIFICATIONS-ROADMAP-AUDIT.md` §9 (lines 223-231)

| RANK | DOMAIN | RECOMMENDATION |
|------|--------|----------------|
| **1** | **Reports** | **NEXT TARGET** (now CLOSED) |
| 2 | Dashboard / Analytics | Post-Reports evaluation |
| 3 | Announcements | Post-Reports |
| 4 | Audit Log | Post-release |
| 5 | Platform Admin | Post-release |

**Exact text from the validated audit**:
- Rank 2: "Dashboard / Analytics — NOT IMPLEMENTED — no permission, no code — Could subsume Reports scope; but no permission or roadmap evidence — Reports domain (or independent) — YES — Post-Reports evaluation"
- Rank 3: "Announcements — NOT IMPLEMENTED — no permission, no code — Teacher-to-student communication channel — Notifications domain could support delivery — YES — Post-Reports"

---

## 6. PREVIOUS VS CURRENT ROADMAP RECONCILIATION

The previous validated audit placed **Dashboard #2** immediately after Reports. Reports is now CLOSED. The previous audit's recommendation for Dashboard was "Post-Reports evaluation" — meaning it was explicitly intended to be evaluated after Reports completion.

**Does Reports completion invalidate the Dashboard ranking?**

No. The rationale was "Could subsume Reports scope" — now that Reports exists, Dashboard would aggregate/consume Reports data rather than replace it. The dependency relationship is satisfied.

**Can Institution Configuration replace Dashboard as #2?**

Only if stronger evidence exists. The evidence hierarchy is:
1. Master product/roadmap documents → NOT FOUND
2. Previously validated roadmap audits → Dashboard is #2
3. Explicit domain planning documents → None for Dashboard or Institution Configuration
4. Concrete incomplete core implementation contract → None for either
5. Permission/schema hints → `institutions.manage` exists but is RESERVED (same classification as `notifications.manage`)

Permission existence alone (level 5 evidence) should NOT override the previous validated roadmap decision (level 2 evidence). `institutions.manage` has weaker deferral documentation than `notifications.manage` (no formal plan section, no review approval, no negative test), but this does NOT elevate it to a roadmap-backed target.

---

## 7. INSTITUTIONS.MANAGE — EXACT EVIDENCE

| Evidence Type | Finding |
|---------------|---------|
| Declaration | `permissions.schema.ts` line 14 — in canonical catalog |
| Seed metadata | `system-permissions.ts` line 16 — description: "Manage institution settings" |
| Seeded to | admin role only (`seed-system-data.ts` line 48) |
| Production routes | ZERO — no route consumes `institutions.manage` |
| Institution edit API | NONE — no PUT/PATCH/POST/DELETE for institutions |
| Institution settings UI | NONE — no settings page exists |
| Formal deferral document | NONE — unlike `notifications.manage`, no plan section declares deferral |
| Formal review approval | NONE |
| Negative/intentional-absence test | NONE |
| Planning document references | POST-NOTIFICATIONS-ROADMAP-AUDIT.md line 96: classified as "USED" in closed-domain context; POST-REPORTS-ROADMAP-AUDIT.md: classified as "RESERVED CAPABILITY" |
| **Classification** | **RESERVED CAPABILITY — seeded, no routes, no formal deferral documentation, no current product requirement** |

---

## 8. NOTIFICATIONS.MANAGE — EXACT EVIDENCE

| Evidence Type | Finding |
|---------------|---------|
| Declaration | `permissions.schema.ts` line 33 — in canonical catalog |
| Seed metadata | `system-permissions.ts` line 35 — description: "Manage notifications" |
| Seeded to | admin role only (`seed-system-data.ts` line 64) |
| Production routes | ZERO — all 4 notification routes use `notifications.read` |
| Formal deferral document | YES — NOTIFICATIONS-PLAN.md §27 (lines 976-992): "Reserved for V2"; "NO V1 HTTP surface" |
| Formal review approval | YES — NOTIFICATIONS-PLAN-REVIEW.md §4.2 (lines 229-240): "Correct decision. Removing the permission would require a seed migration. Keeping it reserved is simpler and future-proof." Verdict: APPROVED |
| Negative/intentional-absence test | YES — notification.http.integration.test.ts lines 291-303: "GET /api/v1/notifications/manage returns 404 (no management route)" |
| Decision record | NOTIFICATIONS-PLAN.md line 2292 (D32): "Admin broadcast — OUT OF SCOPE"; line 2351: "No admin broadcast — Separate domain" |
| **Classification** | **RESERVED CAPABILITY — formally deferred, review-approved, intentional V2 deferral** |

---

## 9. INSTITUTION CONFIGURATION — CLASSIFICATION

**Classification: RESERVED PERMISSION WITH NO CURRENT PRODUCT REQUIREMENT**

Evidence:
- `institutions.manage` permission exists (RESERVED, same as `notifications.manage`)
- `institutions` table exists with basic columns (name, slug, status)
- No institution settings/edit/configuration API or UI exists
- No planning document identifies Institution Configuration as a next target
- The previous validated audit did NOT rank Institution Configuration in its top 5
- No formal deferral document exists (unlike `notifications.manage`)
- No stronger evidence exists (no master spec, no roadmap, no domain plan)

**Institution Configuration is NOT a roadmap-backed remaining target.** It is a reserved permission with no current product requirement. The PLAN phase for this domain would require a new planning decision, not merely permission existence.

---

## 10. DASHBOARD — CLASSIFICATION

**Classification: ROADMAP-BACKED REMAINING TARGET (ranked #2 in previous validated audit)**

Evidence:
- Ranked #2 in POST-NOTIFICATIONS-ROADMAP-AUDIT.md §9
- Previous audit recommended "Post-Reports evaluation" — Reports is now closed
- `HomePage.tsx` exists as a welcome stub (current implementation state)
- No Dashboard-specific permission exists (but a read-only dashboard may not need one)
- No Dashboard-specific schema exists (but a read-only dashboard may aggregate existing data)
- No planning document explicitly requires Dashboard before release
- No planning document explicitly defers Dashboard

**Dashboard permission requirement**: UNKNOWN — may reuse existing permissions or use none for read-only aggregation
**Dashboard schema requirement**: UNKNOWN — depends on scope (read-only aggregation over existing data may need none)
**Dashboard migration requirement**: UNKNOWN — depends on scope

---

## 11. ANNOUNCEMENTS — CLASSIFICATION

**Classification: DOCUMENTED FUTURE DOMAIN**

Evidence:
- Ranked #3 in POST-NOTIFICATIONS-ROADMAP-AUDIT.md §9
- NOTIFICATIONS-PLAN.md line 117: "Admin broadcast/announcements — OUT OF SCOPE"
- NOTIFICATIONS-PLAN.md line 1002: "Admin broadcast is a separate domain (Announcements)"
- NOTIFICATIONS-PLAN.md line 2204: "Announcements — Separate domain"
- NOTIFICATIONS-PLAN-REVIEW.md line 235: "Reserved for future admin broadcast/announcements"
- Previous audit ranked it #3 with recommendation "Post-Reports"
- Zero production code exists

**Announcements is DOCUMENTED as a separate future domain by the Notifications plan.** It has explicit planning evidence (level 3) — stronger than permission hints (level 5) but weaker than the previous validated audit's ranking (level 2).

---

## 12. PLATFORM ADMIN — CLASSIFICATION

**Classification: PARTIALLY IMPLEMENTED INFRASTRUCTURE WITHOUT CURRENT PRODUCT PRIORITY**

Evidence:
- `platform_administrators` table exists (migration 0000)
- `require-platform-admin.ts` middleware exists
- `PlatformAdminGuard.tsx` React component exists
- `GET /me/platform-authorization` discovery endpoint exists
- Comprehensive tests exist (unit, mock-db integration, live-db integration)
- NO operational routes (grant/revoke, tenant provisioning, management UI)
- NO navigation items
- Ranked #5 in previous validated audit with recommendation "Post-release"
- No planning document identifies operational Platform Admin as required for current release

---

## 13. OTHER CANDIDATES

### Audit Log / Compliance

**Classification**: NOT IMPLEMENTED — no planning evidence beyond previous audit rank #4

- `grade_entry_history` table exists (domain-specific, Grades domain only)
- No general audit log exists
- Previous audit rank #4, recommendation "Post-release"

### Communications / Messaging

**Classification**: NOT ROADMAP-BACKED

- Zero planning evidence
- Not ranked in previous validated audit
- No permission, no schema, no code

### Imports / Bulk Operations

**Classification**: NOT ROADMAP-BACKED

- Zero planning evidence
- Not ranked in previous validated audit
- No permission, no schema, no code

---

## 14. RELEASE-HARDENING STATE

**Classification**: RELEASE / MAINTENANCE WORK (not a product domain)

| Observable Gap | Evidence | Priority |
|----------------|----------|----------|
| README.md is stale | Says "Foundation only. Business modules have not been implemented yet" — inaccurate | Documentation cleanup |
| No build number since 3.4 | No official release tracking | Release-process decision pending |
| `docs/` directory missing | README references `docs/ARCHITECTURE.md` which does not exist | Documentation cleanup |

**No formal release-hardening document exists.** These are observable maintenance gaps, not a structured hardening phase.

---

## 15. MUST-HAVE BEFORE RELEASE

| # | Item | MUST HAVE? | Evidence |
|---|------|-----------|----------|
| 1 | Dashboard | UNKNOWN | Previous audit ranked it #2; no explicit release-criticality statement exists |
| 2 | README update | NO | Documentation cleanup, not a release blocker |
| 3 | Build number | NO | Release-process decision pending; no authoritative release process defines when |

**Re-evaluation**: The previous audit's §8 (RELEASE-CRITICAL GAP ANALYSIS) listed only Reports as MUST HAVE. It listed Dashboard as "Post-release". No other candidate was labeled MUST HAVE. Without master release-gate documents, this classification stands.

---

## 16. DOCUMENTATION / BUILD-NUMBER CLASSIFICATION

| Item | Classification | Evidence |
|------|---------------|----------|
| README.md update | Documentation cleanup | No release gate or definition of done requires it |
| Build number assignment | Release-process decision pending | No authoritative release process document exists |
| docs/ directory creation | Documentation cleanup | README references non-existent `docs/ARCHITECTURE.md` |

---

## 17. ROADMAP-BACKED REMAINING TARGETS

Only candidates from the previous validated audit with explicit ranking:

| # | Candidate | Evidence Level | Previous Rank |
|---|-----------|---------------|---------------|
| 1 | Dashboard / Analytics | Level 2 (validated audit ranking) | #2 |
| 2 | Announcements | Level 2 (validated audit ranking) + Level 3 (Notifications plan documentation) | #3 |
| 3 | Audit Log / Compliance | Level 2 (validated audit ranking) | #4 |
| 4 | Platform Admin (operational) | Level 2 (validated audit ranking) + Level 4 (partial implementation) | #5 |

---

## 18. DEFERRED / DOCUMENTED LATER

| Candidate | Evidence | Status |
|-----------|----------|--------|
| Announcements | NOTIFICATIONS-PLAN.md explicitly scopes it as "separate domain" | DOCUMENTED FUTURE DOMAIN — ranked #3 |
| notifications.manage | NOTIFICATIONS-PLAN.md §27 formally defers it | RESERVED CAPABILITY — review-approved |
| institutions.manage | No formal deferral document | RESERVED CAPABILITY — no current product requirement |

---

## 19. NOT ROADMAP-BACKED IDEAS

| Candidate | Evidence |
|-----------|----------|
| Communications / Messaging | Zero planning evidence |
| Imports / Bulk Operations | Zero planning evidence |
| Student parent/guardian portal | Zero planning evidence |
| Fee billing / payments | Zero planning evidence |
| Library management | Zero planning evidence |
| Transport / bus tracking | Zero planning evidence |
| Hostel / dormitory management | Zero planning evidence |
| Exam scheduling | Zero planning evidence |
| Report cards / transcripts | Zero planning evidence |
| Custom report builder | Zero planning evidence |

---

## 20. MIGRATION IMPACT MATRIX

| Candidate | Migration Need | Evidence |
|-----------|---------------|----------|
| Dashboard | UNKNOWN | Depends on scope — read-only aggregation over existing data may need none |
| Announcements | YES | Would need announcements table (POST-NOTIFICATIONS-ROADMAP-AUDIT.md:192) |
| Audit Log | YES | Would need audit_logs table |
| Platform Admin (operational) | NO | `platform_administrators` table already exists |

**0019 remains ABSENT.** No candidate has a confirmed migration need during this audit.

---

## 21. PERMISSION IMPACT MATRIX

| Candidate | Permission Need | Evidence |
|-----------|----------------|----------|
| Dashboard | UNKNOWN | May reuse existing permissions or use none for read-only aggregation |
| Announcements | NEW LIKELY | No existing permission covers announcement creation/broadcast |
| Audit Log | NEW LIKELY | No existing permission covers audit log access |
| Platform Admin (operational) | NONE | Resolved via `platform_administrators` table, not permission catalog |

---

## 22. FINAL RANKING

Only roadmap-backed candidates from the previous validated audit:

| RANK | CANDIDATE | EVIDENCE | CURRENT STATE | DEPENDENCIES | PERMISSION | MIGRATION | RELEASE CRITICALITY | WHY THIS ORDER |
|------|-----------|----------|---------------|--------------|------------|-----------|--------------------|--------------|
| **1** | **Dashboard / Analytics** | Previous validated audit rank #2; "Post-Reports evaluation" recommendation | Welcome stub (`HomePage.tsx`) | Reports CLOSED (dependency satisfied) | UNKNOWN | UNKNOWN | Previous audit: "Post-release" | Preserved from previous validated audit; no stronger evidence to override |
| 2 | Announcements | Previous validated audit rank #3 + NOTIFICATIONS-PLAN.md documentation | NOT IMPLEMENTED | Notifications CLOSED | NEW LIKELY | YES | Previous audit: "Post-release" | Preserved from previous validated audit; documented as separate domain |
| 3 | Audit Log | Previous validated audit rank #4 | NOT IMPLEMENTED (grade_entry_history exists) | All write domains CLOSED | NEW LIKELY | YES | Previous audit: "Post-release" | Preserved from previous validated audit |
| 4 | Platform Admin (operational) | Previous validated audit rank #5 + partial implementation | Authorization plumbing complete | Platform admin auth CLOSED | NONE | NO | Previous audit: "Post-release" | Preserved from previous validated audit |

### Not Ranked (insufficient evidence for roadmap commitment)

| Candidate | Classification |
|-----------|---------------|
| Institution Configuration | RESERVED PERMISSION — no planning evidence, not in previous audit ranking |
| Communications / Messaging | NOT ROADMAP-BACKED |
| Imports / Bulk Operations | NOT ROADMAP-BACKED |

---

## 23. NEXT APPROVED TARGET

Based on repository evidence:

**NEXT APPROVED TARGET:**
Dashboard

**Rationale:**
1. Ranked #2 in the previous validated audit (`POST-NOTIFICATIONS-ROADMAP-AUDIT.md` §9)
2. Previous audit explicitly recommended "Post-Reports evaluation" — Reports is now closed
3. No master documents exist to override this ranking (level 2 evidence is strongest available)
4. No stronger evidence from any other source invalidates this decision
5. `institutions.manage` permission existence (level 5 evidence) does NOT override level 2 evidence

**NEXT WORKFLOW:**
PLAN

---

## 24. BLOCKERS / UNCERTAINTIES

### Blockers
NONE — Dashboard can proceed to PLAN phase.

### Uncertainties

| Uncertainty | Impact | Mitigation |
|-------------|--------|------------|
| No master product spec exists | Cannot verify Dashboard scope or requirements | PLAN phase determines scope |
| Dashboard scope undefined | Could be simple (report aggregation) or complex (configurable widgets) | PLAN phase freezes scope |
| Dashboard permission/schema needs unknown | May need new permission or schema, or may not | PLAN phase determines requirements |
| No formal release gates exist | Cannot determine release-criticality of any candidate | Previous audit classification stands |
| README is stale | Documentation accuracy gap | Should be updated as separate maintenance task |

---

## 25. FINAL AUDIT VERDICT

**POST-REPORTS ROADMAP AUDIT:**
**VALIDATED / CLOSED**

**CURRENT BASELINE:**
DB 252
API 1307
WEB 1157
TOTAL 2716

**LATEST MIGRATION:**
0018

**0019:**
ABSENT

**PERMISSIONS:**
26

**ROLE MAPPINGS:**
50

**CLOSED DOMAINS:**
12

**ACTIVE-SURFACE PERMISSIONS:**
24

**RESERVED CAPABILITIES:**
2 (`institutions.manage`, `notifications.manage`)

**UNIMPLEMENTED-DOMAIN PERMISSIONS:**
0

**NO OFFICIAL BUILD NUMBER ASSIGNED**

**NEXT APPROVED TARGET:**
Dashboard

**NEXT WORKFLOW:**
PLAN

---

READY FOR POST-REPORTS ROADMAP REVIEW
