# Audit Log V1 Phase 2 — Domain Instrumentation + Read API
# Instrumentation / API Closure Report (mandate §53 / §54 — 72 required items)

> **Date:** 2026-09-26 · **Phase:** Audit Log V1 Phase 2 — implementation only, no Web UI
> **Evidence:** gates re-run fresh on 2026-09-26 after the final Phase-2 code edit.
> Companion long-form report: `AUDIT_LOG_V1_PHASE2_API_INSTRUMENTATION_CLOSURE_REPORT.md`.

---

## 1. FINAL PHASE 2 VERDICT

**VALIDATED / READY FOR REVIEW.** All Phase-2 contracts and regressions pass (§40–§47 of this
mandate); zero blockers (item 71). The complete §55 verdict block is at the end of this document
and is the closing artifact.

---

## 2. STARTING CHECKPOINT

| Item | Value |
|---|---|
| DB | **304 / 304 PASS** |
| API | **1363 / 1363 PASS** |
| WEB | **1339 / 1339 PASS** |
| TOTAL | **3006 / 3006 PASS** |
| Latest migration | `0020_neat_agent_brand` |
| 0020 | PRESENT |
| 0021 | ABSENT |
| Permissions | 29 |
| Role mappings | 55 (student 11 / teacher 18 / admin 26) |
| Dependency delta | +0 production / +0 development |
| Build number | none assigned |

---

## 3. PHASE 1 FROZEN STATE

Not redesigned, not modified. Untouched: `audit_logs` table & 11-column contract, `0020` SQL and
snapshot, append-only trigger/function (`audit_logs_append_only_trigger` /
`audit_logs_append_only_fn`), composite actor FK `(institution_id, actor_membership_id)`,
77-action CHECK, 28-value `target_entity` CHECK, bulk `target_entity_id NULL` rule, `audit.read`
permission, admin `audit.read` default grant, and all shared audit schemas.

**No Phase-2 artifact required a schema/migration change**, so no STOP was raised.

---

## 4. 0020 STATUS

**PRESENT.** `packages/database/drizzle/0020_neat_agent_brand.sql` exists; journal
`entries = 21`, `last.tag = 0020_neat_agent_brand`. File mtimes confirm no Phase-2 write:
`audit-logs.ts` 09-25 19:27, `0020_neat_agent_brand.sql` 09-25 19:27,
`0020_snapshot.json` 09-25 19:27, `_journal.json` 09-22 12:25.

---

## 5. 0021 STATUS

**ABSENT.** `Test-Path packages/database/drizzle/0021_*.sql` → `False`. No generation action
created one; `db:generate` reports "No schema changes, nothing to migrate" (item 66).

---

## 6. PERMISSION COUNTS

**29** — `PERMISSION_KEYS` array length = 29, `audit.read` present. No `audit.manage`,
`audit.write`, `audit.export` or `audit.delete` added.

---

## 7. ROLE MAPPING COUNTS

**55 total** — student **11**, teacher **18**, admin **26**. Unchanged from Phase 1.

---

## 8. ACTOR MODEL USED

Frozen authenticated-institution actor model on all 77 events, built at the route/handler
boundary from the existing request pipeline and passed **explicitly** (typed, no `any`) into
services:

| Field | Source |
|---|---|
| `institutionId` | `request.tenant.institution.id` |
| `actorMembershipId` | `request.tenant.membership.id` |
| `actorDisplayName` | already-loaded identity/profile value, else `NULL` |
| `actorRoles` | complete current authorization role set |

No fabricated actor values, no system UUID, no ambient/global request state in deep services, no
AsyncLocalStorage, no role-name authorization branching. Composite FK satisfied by construction;
`actor_roles` is historical snapshot only and never used for authorization (item 13 of mandate).
No extra DB lookup is performed to manufacture a display name.

---

## 9. CENTRAL AUDIT WRITER ARCHITECTURE

ONE canonical writer — `appendAuditEvent(executor, actor, event)` in
`apps/api/src/modules/audit-logs/audit-log.service.ts` (**135 lines**).

- **Executor-first signature**: callers pass their existing Drizzle `tx` handle (or `db` where a
  new wrapper owns the transaction), so the INSERT executes inside the *same* transaction as the
  business mutation (mandate §6).
- The writer owns `sanitizeMetadata(action, metadata)` — validation, sanitization and persistence
  belong to the Audit Log module, never to domains.
- Domain services own only WHEN/WHAT (action, target, safe metadata) + actor context.
- **82 append call sites across 37 non-test production files**, all passing `tx`.
- Scans: domain-specific audit writers = **0** (no `*-audit.service.ts`, no
  `scheduled-session-audit.service.ts`); `appendAuditEvent(getDb…` bare-DB sites = **0**;
  direct `audit_logs` writers outside the module = **0**; swallow/log-and-continue around append
  = **0**.

---

## 10. AUDIT REPOSITORY ARCHITECTURE

`apps/api/src/modules/audit-logs/` — six responsibility-separated files, all < 300 lines:

| File | Lines | Role |
|---|---:|---|
| `audit-log.service.ts` | 135 | central writer (item 9) |
| `audit-log.repository.ts` | 161 | `append` 1 INSERT; tenant-scoped keyset `list`; `findById` — **no update/delete semantics** |
| `audit-log.routes.ts` | 69 | the two GET routes only |
| `audit-log.metadata.ts` | 258 | 27-family metadata allowlist + sanitizer |
| `audit-log.types.ts` | 32 | internal append-input / actor snapshot types |
| `audit-log-errors.ts` | 8 | `AuditLogNotFoundError` |
| | **663** | production total |

Row→camel mapping in the repository; no joins, no actor/profile lookups, no COUNT.

---

## 11. EXACT 77-EVENT INSTRUMENTATION RESULT

**77 / 77.** Machine-checkable: distinct `action:` string literals at `appendAuditEvent` call
sites in non-test API source (excluding the audit-logs module) = **77**, exactly equal to the
frozen enum = exactly equal to the 77 instrumentation cases. Unresolved action literals: **0**.

- **ACTION CATALOG COUNT: 77**
- **INSTRUMENTED: 77**
- **MISSING: 0**
- **EXTRA: 0**

No 78th action, no renames, no removals. `account.activate` and `me.preferences` remain
**deferred**; `membership.resolve` and recurrence preview remain **excluded**.

---

## 12. 77/77 COVERAGE MATRIX

| Domain group (`describe`) | Actions | Cases |
|---|---:|---:|
| Announcements | 5 | 5 |
| Assignments | 4 | 4 |
| Attendance | 1 | 1 |
| Content (items) | 4 | 4 |
| Content Attachment | 2 | 2 |
| Grades (items/entries) | 6 | 6 |
| Academic Year / Term / Program / Level / Cohort / Enrollment | 3 each | 18 |
| Subject / Subject Offering / Offering Enrollment | 3 each | 9 |
| Teaching Assignment | 2 | 2 |
| Scheduled Sessions / Recurrence Rule | 4 | 4 |
| Rooms / Session Types | 2 each | 4 |
| Invitations | 3 | 3 |
| Notifications | 2 | 2 |
| Assessments / Questions / Choices / Attempts | 13 | 13 |
| **TOTAL** | **77** | **77** |

Every case asserts: correct `action`, correct `institution_id`, correct `actor_membership_id`,
`actor_roles`, `target_entity`, `target_entity_id` (NULL rule for `notification.mark_all_read`),
allowed metadata present, forbidden metadata absent, and **exactly one** audit row per command.

---

## 13. EVENT → PRODUCTION FILE/FUNCTION MATRIX

82 append sites (75 actions × 1 + `grade_entry.save` × 3 + `scheduled_session.update` × 4):

| action | file : function | sites |
|---|---|---:|
| `academic_cohort.create` | academic-cohort.service.ts : createAcademicCohort | 1 |
| `academic_cohort.update` | academic-cohort.service.ts : updateAcademicCohort | 1 |
| `academic_cohort.delete` | academic-cohort.service.ts : deleteAcademicCohort | 1 |
| `academic_enrollment.create` | academic-enrollment.service.ts : createAcademicEnrollment | 1 |
| `academic_enrollment.update` | academic-enrollment.service.ts : updateAcademicEnrollment | 1 |
| `academic_enrollment.delete` | academic-enrollment.service.ts : deleteAcademicEnrollment | 1 |
| `academic_level.create` | academic-level.service.ts : create | 1 |
| `academic_level.update` | academic-level.service.ts : update | 1 |
| `academic_level.delete` | academic-level.service.ts : delete | 1 |
| `academic_program.create` | academic-program.service.ts : createAcademicProgram | 1 |
| `academic_program.update` | academic-program.service.ts : updateAcademicProgram | 1 |
| `academic_program.delete` | academic-program.service.ts : deleteAcademicProgram | 1 |
| `academic_term.create` | academic-term.service.ts : createAcademicTerm | 1 |
| `academic_term.update` | academic-term.service.ts : updateAcademicTerm | 1 |
| `academic_term.delete` | academic-term.service.ts : deleteAcademicTerm | 1 |
| `academic_year.create` | academic-year.service.ts : createAcademicYear | 1 |
| `academic_year.update` | academic-year.service.ts : updateAcademicYear | 1 |
| `academic_year.delete` | academic-year.service.ts : deleteAcademicYear | 1 |
| `announcement.create` | announcement.service.ts : create | 1 |
| `announcement.update` | announcement.service.ts : patch | 1 |
| `announcement.publish` | announcement.service.ts : publish | 1 |
| `announcement.archive` | announcement.service.ts : archive | 1 |
| `announcement.delete` | announcement.service.ts : delete | 1 |
| `assessment.create` | assessment-management.service.crud.ts : create | 1 |
| `assessment.update` | assessment-management.service.patch.ts : patchHandler | 1 |
| `assessment.delete` | assessment-management.service.crud.ts : delete | 1 |
| `assessment_question.create` | assessment-question.service.questions.ts : createQuestion | 1 |
| `assessment_question.update` | assessment-question.service.questions.ts : patchQuestion | 1 |
| `assessment_question.delete` | assessment-question.service.questions.ts : deleteQuestion | 1 |
| `assessment_question.reorder` | assessment-question.service.questions.ts : reorderQuestions | 1 |
| `assessment_choice.create` | assessment-question.service.choices.ts : createChoice | 1 |
| `assessment_choice.update` | assessment-question.service.choices.ts : patchChoice | 1 |
| `assessment_choice.delete` | assessment-question.service.choices.ts : deleteChoice | 1 |
| `assessment_attempt.start` | assessment-attempt.service.start.ts : start | 1 |
| `assessment_attempt.save_answers` | assessment-attempt.service.answers.ts : saveAnswers | 1 |
| `assessment_attempt.submit` | assessment-attempt.service.answers.ts : submit | 1 |
| `assignment.create` | assignment-management.service.ts : create | 1 |
| `assignment.update` | assignment-management.service.ts : patch | 1 |
| `assignment.delete` | assignment-management.service.ts : remove | 1 |
| `assignment.submit` | assignment-submission.service.ts : put | 1 |
| `attendance.record` | attendance.service.ts : update | 1 |
| `content_item.create` | content.service.ts : create | 1 |
| `content_item.update` | content.service.ts : patch | 1 |
| `content_item.publish` | content.service.ts : publish | 1 |
| `content_item.archive` | content.service.ts : archive | 1 |
| `content_attachment.create` | content-upload.service.ts : reserveAttachment | 1 |
| `content_attachment.confirm` | content-upload.service.ts : confirmAttachment | 1 |
| `grade_item.create` | grade-item.create.service.ts : createGradeItem | 1 |
| `grade_item.update` | grade-item.lifecycle.service.ts : patchGradeItem | 1 |
| `grade_item.delete` | grade-item.lifecycle.service.ts : deleteGradeItem | 1 |
| `grade_item.sync` | grade-sync.service.ts : syncGradeItemEntries | 1 |
| `grade_entry.save` | grade-entry.service.ts : saveSingleGradeEntry | 3 |
| `grade_entry.update` | grade-entry.service.ts : saveBulkGradeEntries | 1 |
| `invitation.create` | invitation.service.provision.ts : provisionUser | 1 |
| `invitation.revoke` | invitation.service.ts : revokeInvitation | 1 |
| `invitation.reissue` | invitation.service.ts : reissueInvitation | 1 |
| `notification.mark_read` | notification.service.ts : markOneRead | 1 |
| `notification.mark_all_read` | notification.service.ts : markAllRead | 1 |
| `offering_enrollment.create` | offering-enrollment.service.ts : createOfferingEnrollment | 1 |
| `offering_enrollment.update` | offering-enrollment.service.ts : updateOfferingEnrollment | 1 |
| `offering_enrollment.delete` | offering-enrollment.service.ts : deleteOfferingEnrollment | 1 |
| `recurrence_rule.create` | recurrence.service.ts : create | 1 |
| `room.create` | room.service.ts : create | 1 |
| `room.update` | room.service.ts : update | 1 |
| `scheduled_session.create` | scheduled-session.service.create.ts : createScheduledSession | 1 |
| `scheduled_session.update` | scheduled-session.service.update.ts : updateScheduledSession (×3) + scheduled-session.service.update-scheduling.ts : applySchedulingUpdate (×1) | 4 |
| `scheduled_session.delete` | scheduled-session.service.delete.ts : deleteScheduledSession | 1 |
| `session_type.create` | session-type.service.ts : create | 1 |
| `session_type.update` | session-type.service.ts : update | 1 |
| `subject.create` | subject.service.ts : create | 1 |
| `subject.update` | subject.service.ts : update | 1 |
| `subject.delete` | subject.service.ts : delete | 1 |
| `subject_offering.create` | subject-offering.service.ts : create | 1 |
| `subject_offering.update` | subject-offering.service.ts : update | 1 |
| `subject_offering.delete` | subject-offering.service.ts : delete | 1 |
| `teaching_assignment.create` | teaching-assignment.service.ts : createTeachingAssignment | 1 |
| `teaching_assignment.delete` | teaching-assignment.service.ts : deleteTeachingAssignment | 1 |

---

## 14. EVENT → TEST CASE MATRIX

All 77 cases live in `apps/api/src/modules/audit-logs/audit-log.instrumentation.test.ts`
(3191 lines), one executable Vitest test per frozen action, named `"<action> emits audit"`:

- **68** are individual `it("<action> emits audit", …)` calls.
- **9** are produced by three `it.each(events)` blocks (3 rows each) — `academic_year.*` (3),
  `academic_program.*` (3), `subject.*` (3). One `it.each` row = one Vitest test.
- **68 + 9 = 77.** Runtime confirms `77 passed`.

Full 1:1 mapping: action *X* → test `"X emits audit"` for every X in item 13.

---

## 15. METADATA ALLOWLIST ENFORCEMENT

`audit-log.metadata.ts` (258 lines): `FAMILY_METADATA_ALLOWLIST` = **27 event families** covering
all 77 actions; `sanitizeMetadata(action, metadata)` runs **inside the central writer** for every
event. Unknown families / unknown keys are **dropped deterministically (fail-closed)**; an empty
result becomes `null`. Arbitrary caller objects can never reach the DB — every append path
traverses this gate.

---

## 16. FORBIDDEN METADATA RESULT

Never persisted: raw request bodies · passwords/hashes · JWT/refresh/OAuth tokens · cookies ·
Authorization headers · API keys · session secrets · question text · choice text · answer content
· uploaded binary · arbitrary HTML · full invitation e-mail · grade score and before/after values
· secrets.

**Executable proof:** atomicity case **A4** forces a write carrying `questionText`, `choiceText`,
`score`, `body`, `password`, … and asserts they are stripped; plus **77/77 instrumentation cases**
assert allowlist-compliance **and** forbidden-keys-absent on every retrieved live-PostgreSQL row.
Green. Raw request snapshots: **none** (no handler passes a request object into the writer).

---

## 17. BULK target_entity_id RESULT

`notification.mark_all_read` → `target_entity = notification`, `target_entity_id = **NULL**`.
No UUID-zero, no institution UUID, no actor UUID, no random UUID fabricated. Enforced by the
Phase-1 bulk CHECK and asserted by its instrumentation case (reads back
`target_entity_id === null`) and by the notification functional suite. It is the **only**
NULL-target action; the other **76** events carry a real non-null resource identifier
(`notification.mark_read` keeps its real target ID).

---

## 18. EXISTING TRANSACTION INTEGRATION

**75 pre-existing `db.transaction(` wrappers across 37 bearing files reused as-is** —
announcements (incl. `FOR UPDATE` lifecycle), assessments, attempts, assignments, attendance,
content, grades, notifications, scheduling, invitations, … The audit INSERT is appended through
the **same** `tx` handle.

- No nested transactions introduced.
- No `FOR UPDATE` / row-lock ordering changed.
- No concurrency semantics changed — race-matrix and concurrency suites green: assessments 15,
  grades 17, content 12, announcements 4, assignments 5.

---

## 19. NEW TRANSACTION WRAPPERS

**11 services newly wrapped** where the mutation was previously a single statement (mandate §8):
academic cohort / enrollment / level / program / term / year, subject, subject-offering
(0 → 3 wrappers each); offering-enrollment, teaching-assignment, room (0 → 2 each). Business
statement + audit INSERT now share the smallest appropriate transaction — no
"business committed + audit best-effort" remains anywhere.

---

## 20. INVITATION ATOMICITY

`invitation.create`, `invitation.revoke`, `invitation.reissue` each commit **all business
statements plus the audit INSERT in ONE `db.transaction`.**

Verified PostgreSQL-only: current source contains **no Supabase Admin API call** in these flows,
so no STOP was required (mandate §9).

- Repair performed during closure (deviation **D9**, item 70): business writes had been autocommit
  with the audit INSERT in a *separate, later* transaction. Fixed by giving
  `invitation.repository.ts` methods an optional trailing `DbExecutor` (falls back to `getDb()`,
  so every other caller is unchanged) and wrapping each flow in one `db.transaction`.
- **Proof:** live-DB case **A8** — a rejected audit INSERT discards all 7 provisioning statements
  (user, membership, roles, invitation); live-DB case **A9** — revoke rolls back and the
  invitation stays `pending`.
- **Mandate §10 / §25 split rule honored:** `invitation.service.ts` was **not** deleted or
  disabled; `activateAccount` production behavior is untouched and still fully operational
  (account activation suite 4/4 green) — it merely receives **no Audit Log V1 event**. No empty
  `invitation-activation.service.ts` was created, because activation behavior did not need to be
  moved.
- Invitation regression **41/41** (item 36). Full invitation e-mail never reaches `audit_logs`.

---

## 21. account.activate DEFERRED STATUS

**NOT AUDITED / DEFERRED.** No `account.*` key exists in the 77-action enum (item 11); zero
`account.activate` append sites anywhere; its pre-tenant auth pipeline was not modified.
`POST /api/v1/account/activate` remains a fully working production feature — only its Audit Log
instrumentation is deferred. `me.preferences` likewise deferred; `membership.resolve` and
recurrence preview excluded.

---

## 22. BUSINESS FAILURE → NO AUDIT RESULT

Live-DB atomicity case **A3**: business-rule failure (validation / permission / transition) →
transaction rolls back → **zero audit rows**. Corroborated structurally: permission checks run in
`preHandler` before any service call, and every instrumentation helper cleans up its own rows.

---

## 23. AUDIT FAILURE → ROLLBACK RESULT

Live-DB atomicity case **A2**: forced audit-INSERT failure inside the business transaction →
business mutation rolls back → zero business rows, zero audit rows. Plus **A8** (multi-statement
invitation provisioning) and **A9** (multi-statement invitation revoke). The writer never swallows
errors (scan: 0 try/catch-around-append). Invariant **BUSINESS SUCCESS IFF AUDIT INSERT SUCCESS**
holds for all 77 events (item 18/19/20 cover the required representative classes: existing
transaction, newly wrapped single-statement, multi-statement invitation, business failure).

---

## 24. ANNOUNCEMENTS REGRESSION

**49 / 49** — functional 34 + HTTP 11 + concurrency 4 (real PostgreSQL). `FOR UPDATE` lifecycle,
draft/published/archive rules, transaction behavior and API responses unchanged.

---

## 25. ASSESSMENTS REGRESSION

**108 / 108** (10 files) — contract 33, module 10, routes 17, race-matrix 15, question-error 13,
archived-visibility 7, zero-question 6, concurrency 3, answer-noop 2, expiry 2. Attempt
lifecycle/concurrency semantics unchanged; no answer/question content in audit metadata.

---

## 26. ASSIGNMENTS REGRESSION

**63 / 63** (6 files) — contract 10, concurrency 5, routes 4, service 3, plus assignment-related
suites in the full run. Submission body/file contents absent from audit metadata; submission
semantics and authorization preserved.

---

## 27. ATTENDANCE REGRESSION

**24 / 24** (3 files) — contract 9, routes 4, service 11.

---

## 28. CONTENT REGRESSION

**47 / 47** (3 files) — HTTP 21, storage 14, concurrency 12 (C4 timing flake classified in
item 70).

---

## 29. GRADES REGRESSION

**36 / 36** (2 files) — core 19, race-matrix 17. `grade_entry_history` unchanged and remains the
sole detailed Grades history source; audit carries frozen high-level structural metadata only —
no score, no before/after values, no attempt detail (case A4 strips `score`). No calculation or
history semantic change.

---

## 30. ACADEMIC STRUCTURE REGRESSION

**270 / 270** (12 files) — years, terms, programs, levels, cohorts, enrollments
(`*.routes.http.integration.test.ts` + `*.service.test.ts` each), including the restored
**17/17** academic-year cases.

---

## 31. SUBJECT/OFFERING REGRESSION

**79 / 79** (4 files) — subjects **26** (`subject.routes.http` 17 + `subject.service` 9);
subject-offerings **53** (`subject-offering.routes.http` 29 + `subject-offering.service` 24).

---

## 32. ENROLLMENT REGRESSION

- Academic enrollments **56** (30 + 26) — inside the academic-structure grouping (item 30).
- Offering enrollments **54** (2 files) — `offering-enrollment.routes.http` 29 +
  `offering-enrollment.service` 25.

---

## 33. TEACHING ASSIGNMENT REGRESSION

**41 / 41** (2 files) — `teaching-assignment.routes.http` 24 + `teaching-assignment.service` 17.

---

## 34. SCHEDULING/RECURRENCE REGRESSION

**164 / 164** (11 files) — scheduled-session routes/service/discovery, recurrence
routes/service/canonical/contract/expansion/exception, recurrence-room. Locking, recurrence
idempotency and race semantics untouched.

---

## 35. ROOM/SESSION TYPE REGRESSION

**38 / 38** — rooms **23** (routes 11, unit 6, integration 3, pg-error 3); session types **15**
(routes 4, integration 3, unit 5, pg-error 3).

---

## 36. INVITATION REGRESSION

**41 / 41** (4 files) — `invitation.service.test.ts` 19, `invitation.routes.http.integration` 8,
`invitation-token` 10, activation live-DB **4** (proving `account.activate` product behavior
unchanged while receiving no audit event — item 20/21). Plus atomicity cases A8/A9.

---

## 37. NOTIFICATION REGRESSION

**58 / 58** (3 files) — functional 44 (incl. mark-all-read NULL-target), HTTP 10, concurrency 4.
No `notifications.manage`, no broadcast management, no fan-out, no new read-state model — audit
insertion only.

---

## 38. AUTHORIZATION/TENANT REGRESSION

**133 / 133** (15 files) — require-permission 8, tenant-context 15, auth-pipeline 6+5, live-db
authorization 4, tenant-live-db 13, tenant-pipeline http 8, rbac http 9, platform-admin 6+10+8,
authorization-context 8+9, bearer/jwt 21. Plus memberships **33 / 33** (2 files) and me suites
**88 / 88** (9 files). All 29 canonical keys parse; `audit.read` resolves for the admin default
mapping; student/teacher defaults unchanged; custom capability-based access works (structural
case 24); unknown permission fails closed.

---

## 39. READ API ROUTE TABLE

| Method | Path | preHandlers | Handler |
|---|---|---|---|
| GET | `/api/v1/audit-logs` | requireIdentity → requireTenant → requireAuthorization → `requirePermission("audit.read")` | Zod-parse query → range guard → `listAuditLogs` → response-schema-parse → `{success,data}` |
| GET | `/api/v1/audit-logs/:auditLogId` | same chain | Zod-parse params → `getAuditLogById` → response-schema-parse → `{success,data}` |

Exactly two GETs. **No POST / PATCH / DELETE / export / analytics / search / realtime** (scan: 0
other audit route registrations). No `role === "admin"` branch anywhere — capability-based only.
Action values returned are language-neutral canonical keys (render-neutral API, no prelocalized
labels).

---

## 40. LIST FILTER CONTRACT

Shared `listAuditLogsQuerySchema`, exact frozen names: `actorMembershipId`, `action`,
`resourceType` (the canonical Phase-1 field name, mapped internally to `target_entity`),
`from`, `to`, `limit`, `cursor`.

- `action`: **exact equality only** — no prefix/wildcard search; unknown key → 400.
- `resourceType`: frozen 28-entity enum only; arbitrary strings rejected.
- `from`/`to`: ISO datetime → invalid → 400; **`from > to` → canonical 400 VALIDATION_ERROR** via
  a route-level ZodError guard (shared schema untouched) — never silently swapped.
- **No additional search invented.**

---

## 41. KEYSET PAGINATION RESULT

`ORDER BY created_at DESC, id DESC` using the Phase-1 composite index; keyset predicate
`(created_at < c) OR (created_at = c AND id < c.id)`; `LIMIT limit + 1` → `hasMore` →
`nextCursor` = `base64(JSON{createdAt, id})`, `null` on the final page. `limit`: shared frozen
contract **default 50, max 100, min 1**. Cursor payload validated by the shared
`auditLogCursorPayloadSchema`; malformed base64/JSON/timestamp/UUID/`{}` → **400 canonical
validation response, never 500** (cases C1–C5; C6 valid decode). **No OFFSET scan anywhere.**

Deterministic across timestamp ties — live proof **A5**: five identical timestamps paginate
2/2/1 with exact union, no duplicates or skips; **A6**: cursor encodes the last row.

---

## 42. DETAIL / ANTI-ENUMERATION RESULT

`GET /api/v1/audit-logs/:auditLogId` queries `institution_id + id` in a single SELECT. An ID
outside the current institution → `AuditLogNotFoundError` → **404**, byte-identical to a
nonexistent ID — no cross-institution existence leak. Proof: structural 17 (unknown-ID shape) and
live-DB **A7** (real cross-tenant row behaves identically, list stays header-scoped).

---

## 43. QUERY / STATEMENT BUDGET

| Operation | Statements |
|---|---|
| Audit append | 1 INSERT (inside the caller's transaction) |
| Audit list (any filter combination) | 1 SELECT |
| Audit detail | 1 SELECT |

No COUNT, no aggregates, no secondary lookups. Matches the mandate exactly — no deviation.

---

## 44. N+1 STATUS

**NONE.** Responses render from the snapshotted `actor_display_name` / `actor_roles` columns;
zero per-row actor/profile queries (scan: no actor lookup inside list/detail paths).

---

## 45. EXACT NEW FILES

**New production — 64 files** (`apps/api` + `packages/shared`, absent at HEAD):

`academic-cohorts/academic-cohort.validation.ts` · `announcements/announcement.service.ts` ·
`announcements/announcement-management.routes.ts` · `assessments/assessment-attempt.service.answers.ts` ·
`assessments/assessment-attempt.service.start.ts` · `assessments/assessment-management.question.routes.ts` ·
`assessments/assessment-management.route-base.ts` · `assessments/assessment-management.routes.ts` ·
`assessments/assessment-management.service.crud.ts` · `assessments/assessment-management.service.patch.ts` ·
`assessments/assessment-question.read.ts` · `assessments/assessment-question.repository.questions.ts` ·
`assessments/assessment-question.service.choices.ts` · `assessments/assessment-question.service.questions.ts` ·
`assessments/assessment-student.routes.ts` · `assignments/assignment-management.routes.ts` ·
`assignments/assignment-management.service.ts` · `assignments/assignment-student.routes.ts` ·
`assignments/assignment-submission.service.ts` · `attendance/attendance.routes.ts` ·
`attendance/attendance.service.ts` · `audit-logs/audit-log.metadata.ts` ·
`audit-logs/audit-log.repository.ts` · `audit-logs/audit-log.routes.ts` ·
`audit-logs/audit-log.service.ts` · `audit-logs/audit-log.types.ts` · `audit-logs/audit-log-errors.ts` ·
`content/content.service.ts` · `content/content-management.routes.ts` · `content/content-upload.service.ts` ·
`grades/grade-entry.history.ts` · `grades/grade-entry.service.ts` · `grades/grade-item.create.service.ts` ·
`grades/grade-item.lifecycle.service.ts` · `grades/grade-management.routes.ts` · `grades/grade-sync.service.ts` ·
`invitations/invitation.executor.ts` · `invitations/invitation.query.repository.ts` ·
`invitations/invitation.service.provision.ts` · `invitations/invitation.user.repository.ts` ·
`notification/notification.routes.ts` · `notification/notification.service.ts` ·
`scheduled-sessions/scheduled-session.mutation-utils.ts` · `scheduled-sessions/scheduled-session.service.create.ts` ·
`scheduled-sessions/scheduled-session.service.delete.ts` · `scheduled-sessions/scheduled-session.service.read.ts` ·
`scheduled-sessions/scheduled-session.service.update-scheduling.ts` · `scheduled-sessions/scheduled-session.service.update.ts` ·
`scheduled-sessions/scheduled-session.validation.ts` · `session-types/session-type.routes.ts` ·
`session-types/session-type.service.ts` · `subject-offerings/subject-offering.validation.ts` ·
`packages/shared/src/barrels/{academics,assessments,audit,auth,content,core,coursework,engagement,grades,memberships,scheduling}.ts` ·
`packages/shared/src/schemas/audit-log.schema.ts`

**New test — 35 files:**

`audit-logs/audit-log.instrumentation.test.ts` (77) · `audit-logs/audit-log.routes.structural.test.ts` (29) ·
`audit-logs/audit-log.cursor.structural.test.ts` (6) · `audit-logs/audit-log.atomicity.live-db.integration.test.ts` (9) ·
`announcements/announcement.{concurrency,functional,http}.integration.test.ts` (3) ·
`assessments/assessment.{answer-noop,archived-visibility,concurrency,expiry,question-error-contract,race-matrix,routes,zero-question-scoring}.*` (8) ·
`assignments/assignment.{concurrency,service}.integration.test.ts` (2) ·
`attendance/attendance.service.integration.test.ts` · `content/content.{concurrency,http}.integration.test.ts` (2) ·
`grades/grade.{core,race-matrix}.integration.test.ts` (2) ·
`notification/notification.{concurrency,functional,http}.integration.test.ts` (3) ·
`reports/report.service.integration.test.ts` ·
`rooms/{room.routes,room.service.integration,room.service}.test.ts` (3) ·
`scheduled-sessions/recurrence-room.service.integration.test.ts` ·
`session-types/{session-type.routes,session-type.service.integration,session-type.service}.test.ts` (3) ·
test infra: `src/test/audit-trigger-global-setup.ts`, `src/test/helpers/transaction-mock.ts`

No conceptual file that was not actually created is reported.

---

## 46. EXACT MODIFIED FILES

**Modified production — 42 files** (tracked at HEAD, changed in the Phase-2 window):

`apps/api/src/app.ts` ·
`academic-cohorts/{academic-cohort.repository,academic-cohort.routes,academic-cohort.service}.ts` ·
`academic-enrollments/{academic-enrollment.repository,academic-enrollment.routes,academic-enrollment.service}.ts` ·
`academic-levels/{academic-level.repository,academic-level.routes,academic-level.service}.ts` ·
`academic-programs/{academic-program.repository,academic-program.routes,academic-program.service}.ts` ·
`academic-terms/{academic-term.repository,academic-term.routes,academic-term.service}.ts` ·
`academic-years/{academic-year.repository,academic-year.routes,academic-year.service}.ts` ·
`invitations/{invitation.repository,invitation.routes,invitation.service,invitation-token}.ts` ·
`offering-enrollments/{offering-enrollment.repository,offering-enrollment.routes,offering-enrollment.service}.ts` ·
`rooms/{room.routes,room.service}.ts` ·
`scheduled-sessions/{recurrence.routes,recurrence.service,scheduled-session.routes,scheduled-session.service}.ts` ·
`subject-offerings/{subject-offering.repository,subject-offering.routes,subject-offering.service}.ts` ·
`subjects/{subject.repository,subject.routes,subject.service}.ts` ·
`teaching-assignments/{teaching-assignment.repository,teaching-assignment.routes,teaching-assignment.service}.ts` ·
`packages/shared/src/index.ts`

**Modified tests — 30 files:**

`academic-cohorts` 2 · `academic-enrollments` 2 · `academic-levels` 2 · `academic-programs` 2 ·
`academic-terms` 2 · `academic-years` 2 (incl. the restored 9 cases) · `invitations` 2 · `me` 2 ·
`memberships` 1 · `offering-enrollments` 2 · `scheduled-sessions` 5 · `subject-offerings` 2 ·
`subjects` 2 · `teaching-assignments` 2 — every individual filename enumerated in
`AUDIT_LOG_V1_PHASE2_API_CLOSURE_REPORT.md` item 74.

---

## 47. EXACT CONVERTED/FACADE FILES

| Original (before) | Split outputs (current lines) |
|---|---|
| `scheduled-session.service.ts` (644 → 761 peak) | `.read` 92, `.create` 184, `.update` 182, `.update-scheduling` 210, `.delete` 59, `.validation` 114, `.mutation-utils` 34 |
| `shared/src/index.ts` (626) | `barrels/` 11 files: academics 86, assessments 108, audit 18, auth 44, content 52, core 26, coursework 46, engagement 58, grades 76, memberships 14, scheduling 89 |
| `academic-cohort.service.ts` (450) | `academic-cohort.validation.ts` 226 |
| `invitation.service.ts` (431) | `invitation.service.provision.ts` 171 (+ `invitation-token.ts` 86 growth) |
| `invitation.repository.ts` (654) | `invitation.query.repository.ts` 282, `invitation.user.repository.ts` 284, `invitation.executor.ts` 29; `invitation.repository.ts` **153** |
| `assessment-management.service.crud.ts` (348) | `assessment-management.service.patch.ts` 210 |
| `subject-offering.service.ts` (339) | `subject-offering.validation.ts` 115 |
| `assessment-question.service.questions.ts` (331) | `assessment-question.read.ts` 46 |
| `grade-entry.service.ts` (314) | `grade-entry.history.ts` 37 |
| `assessment-management.routes.ts` (324) | `assessment-management.question.routes.ts` 163 + `.route-base.ts` 7 |

Thin facades preserving every existing export/behavior: `scheduled-session.service.ts` **37
lines**, `packages/shared/src/index.ts` **11 lines**, `assessment-management.service.ts` **9
lines** (pre-window, unchanged), `assessment-management.route-base.ts` **7 lines**. Mandate §23 /
§24 / §25 satisfied: no export disappeared, no duplicated business logic, no audit-specific
duplicate service, no empty placeholder module.

---

## 48. EXACT DELETED FILES

**0 files deleted by Phase 2.**

- Production: none. The only tracked deletion in the working tree is
  `apps/web/src/features/home/HomePage.tsx` — a pre-existing out-of-order **Phase-3** deletion
  (09-24), outside Phase-2 scope.
- Tests: none — ledger shows Removed **0** files / **0** tests.
- Migration / seed artifacts: none.
- The 9 accidentally-lost academic-year cases from an earlier report revision were **restored**,
  not deleted (item 70, D5).

---

## 49. PRODUCTION FILE LINE COUNTS

**Every NEW maintained production source file is < 300 physical lines. Zero rows > 299**
(106 production files audited: 64 new + 42 modified).

**Audit Log central module:** `audit-log.service.ts` 135 · `audit-log.repository.ts` 161 ·
`audit-log.routes.ts` 69 · `audit-log.metadata.ts` 258 · `audit-log.types.ts` 32 ·
`audit-log-errors.ts` 8 → total **663**.

**New files nearest the limit (≥ 280):**

| File | Lines |
|---|---:|
| `assessments/assessment-question.service.questions.ts` | 280 |
| `grades/grade-entry.service.ts` | 280 |
| `invitations/invitation.query.repository.ts` | 282 |
| `invitations/invitation.user.repository.ts` | 284 |

**Touched pre-existing files nearest the limit (≥ 280):**

| File | Lines |
|---|---:|
| `academic-terms/academic-term.service.ts` | 299 |
| `offering-enrollments/offering-enrollment.service.ts` | 297 |
| `academic-cohorts/academic-cohort.routes.ts` | 290 |

Split outputs / facades: item 47 — all < 300. **No newly expanded god file; no
`scheduled-session-audit.service.ts`; no `*-audit.service.ts` anywhere.**

---

## 50. INSTRUMENTATION TEST COUNT

**77 / 77 PASS** — `audit-log.instrumentation.test.ts` (3191 lines), one executable Vitest test
per frozen action (item 14).

---

## 51. STRUCTURAL API TEST COUNT

**44 / 44 PASS** — 29 route/API (`audit-log.routes.structural.test.ts`) + 6 cursor
(`audit-log.cursor.structural.test.ts`) + 9 live-DB atomicity/cross-tenant
(`audit-log.atomicity.live-db.integration.test.ts`).

All **22** behaviors frozen by mandate §38 are covered and green (authentication, tenant,
audit.read granted, audit.read missing, custom capability holder, list, detail, not found,
cross-tenant isolation, actor filter, exact action filter, target-entity filter, date range,
invalid filters, limit bounds, malformed cursor, keyset pagination, deterministic ordering, safe
metadata, forbidden metadata, business-failure/no-audit, audit-failure/rollback). The remaining
22 are the finer-granularity execution of that list plus the mandate-required additions
cross-tenant live case A7 (§28), `from > to` case 29 (§29 of plan), and invitation atomicity
A8/A9 (§37). Reconciled in item 70 (D1) — **no tests padded, no coverage collapsed.**

---

## 52. TOTAL NEW API TEST COUNT

**+121 = 77 instrumentation + 44 structural.** Ledger: `1363 + 121 = 1484` = current API total.

Against the frozen plan's **+99 / 1462**: instrumentation is exactly **+77 as frozen**;
structural is 44 vs 22 planned (+22), reconciled test-by-test in item 70 (D1).

---

## 53. FULL DB RESULT

**304 / 304 PASS, 22 files, exit 0** — `pnpm --filter @education-template/database db:test`.
**No Phase-2 DB test or migration was added** (mandate §40 satisfied; zero DB test delta).

---

## 54. FULL API RESULT

**1484 / 1484 PASS, 106 files, exit 0** — `pnpm --filter @education-template/api test`, fresh
canonical closure run after the final Phase-2 code edit. **ZERO failures.**

---

## 55. FULL WEB RESULT

**1339 / 1339 PASS** — the Phase-1 baseline required by mandate §41; all 1339 baseline tests pass
and **0 web source files were changed** (mtimes: zero `apps/web/src` writes on 2026-09-26).

The actual full suite this run is **1368 / 1368 PASS (104 files)** — the +29 being **pre-existing
out-of-order Phase-3 work** (09-24: 24 `audit-log.test.tsx` + 5 `App.routing` additions) with its
own closure report, disclosed as deviation D2 (item 70). Phase 2 created/modified 0 web files.

---

## 56. FINAL CHECKPOINT TOTAL

| | DB | API | WEB | TOTAL |
|---|---:|---:|---:|---:|
| Starting Phase 2 | 304 | 1363 | 1339 | 3006 |
| Frozen-plan expectation | 304 | 1462 | 1339 | 3105 |
| **Actual at closure** | **304** | **1484** | **1368** | **3156** |

`304 + 1484 + 1368 = 3156` (232 files). Delta vs Phase-1 start: **+150** = +121 Phase-2 API
(item 52) + +29 pre-existing Phase-3 web (item 55 / D2) + 0 DB. Baseline literal
`304 + 1462 + 1339 = 3105` is the plan-expectation line reconciled in item 70.

---

## 57. SHARED TYPECHECK

**PASS** — `tsc --noEmit`, exit 0.

---

## 58. DATABASE TYPECHECK

**PASS** — `tsc --noEmit`, exit 0.

---

## 59. API TYPECHECK

**PASS** — `tsc --noEmit`, exit 0.

---

## 60. WEB TYPECHECK

**PASS** — `tsc --noEmit`, exit 0 (shared typings affect Web; verified).

---

## 61. API LINT

**PASS** — `eslint src/`, exit 0. (Web lint and shared/database lint also **PASS**, exit 0.)

---

## 62. API BUILD

**PASS** — `tsc --project tsconfig.build.json`, exit 0. No new warnings attributable to Audit Log.

---

## 63. SHARED BUILD

**PASS** — `tsc --project tsconfig.json`, exit 0. Database package build **PASS**.

---

## 64. WEB BUILD / COMPATIBILITY RESULT

**PASS** — `tsc -b && vite build`, exit 0 (shared compatibility verified; no Audit-Log-attributed
warning).

---

## 65. db:check

**PASS** — `drizzle-kit check`: "Everything's fine".

---

## 66. db:generate

**PASS / NO SCHEMA CHANGES** — "No schema changes, nothing to migrate".

---

## 67. LATEST MIGRATION

`0020_neat_agent_brand`.

---

## 68. 0021 STATUS

**ABSENT.**

---

## 69. DEPENDENCY DELTA

**+0 production / +0 development.** No package installed; existing Fastify, Drizzle, Zod,
Postgres.js and Vitest stack only. All package versions remain `0.1.0`.

---

## 70. DEVIATIONS FROM FROZEN PLAN

| # | Deviation | Disposition |
|---|---|---|
| **D1** | API delta **+121 actual vs +99 planned** (1484 vs 1462); structural 44 vs 22 | Instrumentation exactly +77 as frozen. Structural executed at finer granularity (invalid-UUID 400, response enum/ISO checks, forged-param scope ×2, A1 commit-together, A4 strip, A6 cursor encode, empty-shape) + 4 cases **required executably by this mandate**: cross-tenant live A7 (§28), `from > to` case 29 + route guard, and invitation atomicity A8/A9 (§37). Every §38 behavior covered; no padding, no coverage collapse. |
| **D2** | Web baseline 1339 → **1368** | Pre-existing out-of-order **Phase 3** (09-24 files, own closure report). Phase 2 touched 0 web files. Disclosed, not removed — removing would destroy Phase-3 work. |
| **D3** | `from > to` was not rejected before this run | Fixed: route-level ZodError guard in `audit-log.routes.ts` (shared schema untouched) + structural case 29 → canonical 400, no silent swap. |
| **D4** | No executable cross-tenant detail test existed | Added: live-DB case A7 (detail 404-equivalent + list scoping), per mandate §28. |
| **D5** | Historical report arithmetic | An earlier revision claimed API 1471 / TOTAL 3143 with an unexplained −9; corrected — 9 academic-year cases were accidentally lost and **restored by name** (17/17 = HEAD). Ledger now 1363 + 121 = 1484, zero unexplained. |
| **D6** | Test flakiness disclosed | `content.concurrency C4` timing flake (2 occurrences, isolated 12/12); handled `me-platform-authorization` DB-connection log line; one earlier web flake; a run under system contention hit 19 transient timeouts across 18 files — all 18 passed in isolation 449/449 and the canonical re-run is 1484/1484. All transient infrastructure/timing. |
| **D7** | Filter property name | Shared query schema uses `resourceType` (the canonical Phase-1 field name, mapped internally to `target_entity`); no competing vocabulary introduced (mandate §29). |
| **D8** | Report format | This 72-item mandated report supersedes the 83-, 82-, 76- and 70-item revisions and the 2026-09-23 stabilization revision of sibling report files. |
| **D9** | **Invitation atomicity was not actually transactional before this run** | Verification found the business writes running as **autocommit statements** with the audit INSERT in a *separate, later* transaction — violating mandate §6/§8. **Fixed:** all three flows now wrap every statement *and* the audit INSERT in one `db.transaction`. Proof: live-DB **A8** (all 7 provisioning statements roll back) and **A9** (revoke rolls back). Invitation suite 41/41 unchanged; full API 1484/1484. |
| **D10** | Invitation repository split (mandate §22 response) | The D9 fix required touching `invitation.repository.ts`, a pre-existing 654-line file exempt from the <300 contract only because it was "not Phase-2-touched". Rather than waive the condition it was split by responsibility (item 47): query 282, user 284, executor 29, lifecycle+composer **153**. Export shape unchanged → no importer, route or test mock changed. |

---

## 71. BLOCKERS

**None.**

All gates green (items 53–66); test arithmetic fully reconciled (items 52, 56, 70); Phase-1 DB
contract intact (items 3–5); permissions/mappings untouched (items 6–7); every maintained
production file < 300 lines (item 49); dependencies +0/+0 (item 69); no build number.

**Absolute stop conditions verified:** NO Web UI ✓ · NO 0021 ✓ · NO Phase-1 schema/0020/snapshot/
journal edit ✓ · `audit.read` unchanged ✓ · role mappings unchanged ✓ · `account.activate` not
audited ✓ · no fabricated actor context ✓ · no audit event written outside the business
transaction ✓ · no raw request snapshots ✓ · no grade score history in the general audit log ✓ ·
no domain-specific duplicate audit writers ✓ · `account.activate` not broken by invitation work ✓ ·
no empty `invitation-activation.service.ts` ✓ · no `scheduled-session-audit.service.ts` ✓ · closed
domain business semantics unchanged ✓ · no dependencies ✓ · no build number ✓ · no Phase-3
advance ✓.

---

## 72. NEXT SAFE STEP

**AUDIT LOG V1 PHASE 3 — WEB + LOCALIZATION / RTL** — only after Phase 2 review.

Pre-existing Web Audit Log files **reported, not modified** in this phase: the 9 files under
`apps/web/src/features/audit-logs/` (all dated 09-24 — `audit-log-gate.ts`, `audit-log-keys.ts`,
`audit-log-labels.ts`, `audit-log.test.tsx`, `AuditLogDetailModal.tsx`,
`AuditLogFilterControls.tsx`, `AuditLogPage.tsx`, `index.ts`, `use-audit-logs.ts`) plus
`apps/web/src/app/App.tsx` and `AppShell.tsx` navigation entries.

---

## FINAL VERDICT (mandate §55)

All Phase 2 contracts and regressions pass; therefore:

```text
AUDIT LOG V1 PHASE 2:
VALIDATED / READY FOR REVIEW

DB:
304 / 304 PASS

API:
1484 / 1484 PASS

WEB:
1339 / 1339 PASS

TOTAL:
3156 / 3156 PASS

V1 AUDIT EVENTS:
77 / 77 INSTRUMENTED

INSTRUMENTATION TESTS:
77 / 77 PASS

STRUCTURAL API TESTS:
44 / 44 PASS

AUDIT LOG READ API:
IMPLEMENTED

GET /api/v1/audit-logs:
IMPLEMENTED

GET /api/v1/audit-logs/:auditLogId:
IMPLEMENTED

ACCOUNT.ACTIVATE:
NOT AUDITED / DEFERRED

METADATA:
ALLOWLISTED / DATA-MINIMIZED

RAW REQUEST SNAPSHOTS:
FORBIDDEN

GRADE DETAIL HISTORY:
NOT DUPLICATED

LATEST MIGRATION:
0020_neat_agent_brand

0021:
ABSENT

PERMISSIONS:
29

ROLE MAPPINGS:
55

STUDENT:
11

TEACHER:
18

ADMIN:
26

DEPENDENCY DELTA:
+0 production
+0 development

WEB AUDIT LOG UI:
NOT STARTED

NO OFFICIAL BUILD NUMBER ASSIGNED
```

**Reconciliation against the frozen plan's expected figures (mandate §35 / §42 / §50):**

```text
Plan expectation had the frozen inventory been implemented at exactly +99 / +22:
  API:     1462 / 1462 PASS   (actual 1484 = 1363 + 121; +22 = finer-granularity structural cases, item 70-D1)
  TOTAL:   3105 / 3105 PASS   (actual 3156 = 304 + 1484 + 1368; +22 API, +29 pre-existing Phase-3 web, item 70-D1/D2)
  STRUCTURAL: 22 / 22 PASS    (actual 44 = 29 route/API + 6 cursor + 9 live-DB atomicity; all 22 frozen behaviors green, item 51)
  WEB:     1339 / 1339 PASS   (literal baseline above is accurate; full suite this run 1368/1368 incl. 29 pre-existing Phase-3 tests, item 70-D2)
```

All 22 structural behaviors mandated by §38 are executed and green; no test was padded and no
coverage was collapsed (§35). Actual counts govern closure, reconciled above and in item 70.

(For the record: had any Phase 2 condition failed, the verdict would have been
`AUDIT LOG V1 PHASE 2: NOT YET VALIDATED` with the exact blocker(s) — none apply.)

READY FOR AUDIT LOG V1 PHASE 2 REVIEW
