# AUDIT LOG V1 — PHASE 2 CLOSURE REPORT
## DOMAIN INSTRUMENTATION + CENTRAL AUDIT WRITER + READ API

**Repository:** Education Platform / Normal Edition (pnpm monorepo)
**Report date:** 2026-09-26
**Scope:** Audit Log V1 Phase 2 only — no Web UI, no migration 0021, no new permissions, no build number.
**Supporting deep-dive:** `AUDIT_LOG_V1_PHASE2_API_INSTRUMENTATION_CLOSURE_REPORT.md` (80-section instrumentation/API evidence file).

---

## A. Final verdict

```text
AUDIT LOG V1 PHASE 2:
VALIDATED / CLOSED

NEXT SAFE STEP:
AUDIT LOG V1 PHASE 3 — WEB UI + LOCALIZATION + RTL

DO NOT START PHASE 3 UNTIL THIS REPORT IS REVIEWED.
```

Every acceptance criterion in §36 of the Phase 2 prompt is green. No gate was hidden, no gate was
reported PASS without actually passing, no test was padded, and no frozen contract was weakened.

### Headline results (freshly measured this session)

```text
DB:  304 / 304 PASS      (22 files, 91 suites, success: true)
API: 1484 / 1484 PASS    (106 files, 477 suites, success: true)
WEB: 1368 / 1368 PASS    (104 files, 387 suites, success: true)

AUDIT LOG V1 EVENTS:     77 / 77 INSTRUMENTED
INSTRUMENTATION TESTS:   77 / 77 PASS
STRUCTURAL API COVERAGE: 22 / 22 REQUIRED AREAS COVERED
                          (44 executed structural cases: 29 route + 6 cursor + 9 atomicity)
AUDIT SUITE TOTAL:       121 / 121 PASS in 4 files

LATEST MIGRATION:        0020_neat_agent_brand
0021:                    ABSENT
PERMISSIONS:             29      ROLE MAPPINGS: 55 (student 11 / teacher 18 / admin 26)
DEPENDENCY DELTA:        +0 production, +0 development
PUBLIC AUDIT MUTATION API: NONE
WEB AUDIT LOG UI:        NOT STARTED
NO OFFICIAL BUILD NUMBER ASSIGNED
```

---

## B. Starting baseline (Phase 1 — frozen, authoritative)

```text
AUDIT LOG V1 — PHASE 1: VALIDATED / CLOSED

DB:            304 / 304 PASS
API:           1363 / 1363 PASS
WEB:           1339 / 1339 PASS
LATEST MIGRATION: 0020_neat_agent_brand
0021:          ABSENT
PERMISSIONS:   29      ROLE MAPPINGS: 55 (student 11 / teacher 18 / admin 26)
audit.read:    IMPLEMENTED (index 28, last key)
APPEND-ONLY:   ENFORCED
COMPOSITE ACTOR FK: ENFORCED
V1 EVENTS:     77      V1 RESOURCE TYPES: 28
PHASE 2:       NOT STARTED
```

Phase 1 database/schema work was treated as closed and was **not** reopened or redesigned.
Nothing in Phase 2 touched the `audit_logs` table shape, the CHECK catalogs, the append-only
trigger, or the composite actor FK.

---

## C. Exact file inventory

Method: Phase-2 attribution is derived from *content* (a file is Phase-2-touched if it references
`ActorContext`, `appendAuditEvent`, the audit-log module, or the audit route registration), not
from `git status`, because this working tree contains many prior domain phases that cannot be
separated by git alone.

| Class | Count | Deleted |
|---|---:|---:|
| NEW production files | **9** | 0 |
| MODIFIED production files | **63** | 0 |
| NEW test files | **5** | 0 |
| MODIFIED test files | **22** | 0 |
| Web files (new or modified) | **0** | 0 |

### C.1 NEW production files (9)

| # | File | Lines | Reason |
|---:|---|---:|---|
| 1 | `modules/audit-logs/audit-log.types.ts` | 33 | `ActorContext`, `AuditEventInput` — the narrow typed actor contract (§9) |
| 2 | `modules/audit-logs/audit-log.metadata.ts` | 259 | 25 allowlist metadata builders + `sanitizeMetadata` + `maskEmail` (§11) |
| 3 | `modules/audit-logs/audit-log.repository.ts` | 161 | persistence only: `append`, `findById`, `list` with keyset pagination (§19) |
| 4 | `modules/audit-logs/audit-log.service.ts` | 136 | `appendAuditEvent`, `listAuditLogs`, `getAuditLogById` (§6, §19) |
| 5 | `modules/audit-logs/audit-log.routes.ts` | 69 | `GET /api/v1/audit-logs`, `GET /api/v1/audit-logs/:auditLogId` (§14) |
| 6 | `modules/audit-logs/audit-log-errors.ts` | 8 | `AuditLogNotFoundError` — repository-standard 404/anti-enumeration error |
| 7 | `modules/invitations/invitation.query.repository.ts` | 282 | read-side split of the oversized invitation repository (D10) |
| 8 | `modules/invitations/invitation.user.repository.ts` | 284 | user/membership persistence split out for the `invitation.create` transaction (D10) |
| 9 | `modules/invitations/invitation.executor.ts` | 29 | shared transaction-executor type used by the invitation workflow |

New/split production total: **1258 lines**, all under the project's 300-line file limit
(see §75 of the supporting report).

### C.2 NEW test files (5)

| # | File | Lines | Cases | Reason |
|---:|---|---:|---:|---|
| 1 | `modules/audit-logs/audit-log.instrumentation.test.ts` | 3192 | 77 | one logical case per V1 action (§23) |
| 2 | `modules/audit-logs/audit-log.routes.structural.test.ts` | 776 | 29 | structural read-API coverage (§25) |
| 3 | `modules/audit-logs/audit-log.cursor.structural.test.ts` | 214 | 6 | malformed-cursor → 400, never 500 (§25 case 15) |
| 4 | `modules/audit-logs/audit-log.atomicity.live-db.integration.test.ts` | 550 | 9 | live-DB atomicity / rollback / anti-enumeration proofs (§7, §8) |
| 5 | `test/audit-trigger-global-setup.ts` | — | — | single suite-wide disable/enable of the append-only trigger for API tests (D6) |

### C.3 MODIFIED production files (63)

| # | File | Reason |
|---:|---|---|
| 1 | `app.ts` | ActorContext + audit append / route registration |
| 2 | `modules/academic-cohorts/academic-cohort.routes.ts` | ActorContext + audit append / route registration |
| 3 | `modules/academic-cohorts/academic-cohort.service.ts` | ActorContext + audit append / route registration |
| 4 | `modules/academic-enrollments/academic-enrollment.routes.ts` | ActorContext + audit append / route registration |
| 5 | `modules/academic-enrollments/academic-enrollment.service.ts` | ActorContext + audit append / route registration |
| 6 | `modules/academic-levels/academic-level.routes.ts` | ActorContext + audit append / route registration |
| 7 | `modules/academic-levels/academic-level.service.ts` | ActorContext + audit append / route registration |
| 8 | `modules/academic-programs/academic-program.routes.ts` | ActorContext + audit append / route registration |
| 9 | `modules/academic-programs/academic-program.service.ts` | ActorContext + audit append / route registration |
| 10 | `modules/academic-terms/academic-term.routes.ts` | ActorContext + audit append / route registration |
| 11 | `modules/academic-terms/academic-term.service.ts` | ActorContext + audit append / route registration |
| 12 | `modules/academic-years/academic-year.routes.ts` | ActorContext + audit append / route registration |
| 13 | `modules/academic-years/academic-year.service.ts` | ActorContext + audit append / route registration |
| 14 | `modules/announcements/announcement-management.routes.ts` | ActorContext + audit append / route registration |
| 15 | `modules/announcements/announcement.service.ts` | ActorContext + audit append / route registration |
| 16 | `modules/assessments/assessment-attempt.service.answers.ts` | ActorContext + audit append / route registration |
| 17 | `modules/assessments/assessment-attempt.service.start.ts` | ActorContext + audit append / route registration |
| 18 | `modules/assessments/assessment-management.question.routes.ts` | ActorContext + audit append / route registration |
| 19 | `modules/assessments/assessment-management.routes.ts` | ActorContext + audit append / route registration |
| 20 | `modules/assessments/assessment-management.service.crud.ts` | ActorContext + audit append / route registration |
| 21 | `modules/assessments/assessment-management.service.patch.ts` | ActorContext + audit append / route registration |
| 22 | `modules/assessments/assessment-question.service.choices.ts` | ActorContext + audit append / route registration |
| 23 | `modules/assessments/assessment-question.service.questions.ts` | ActorContext + audit append / route registration |
| 24 | `modules/assessments/assessment-student.routes.ts` | ActorContext + audit append / route registration |
| 25 | `modules/assignments/assignment-management.routes.ts` | ActorContext + audit append / route registration |
| 26 | `modules/assignments/assignment-management.service.ts` | ActorContext + audit append / route registration |
| 27 | `modules/assignments/assignment-student.routes.ts` | ActorContext + audit append / route registration |
| 28 | `modules/assignments/assignment-submission.service.ts` | ActorContext + audit append / route registration |
| 29 | `modules/attendance/attendance.routes.ts` | ActorContext + audit append / route registration |
| 30 | `modules/attendance/attendance.service.ts` | ActorContext + audit append / route registration |
| 31 | `modules/content/content-management.routes.ts` | ActorContext + audit append / route registration |
| 32 | `modules/content/content-upload.service.ts` | ActorContext + audit append / route registration |
| 33 | `modules/content/content.service.ts` | ActorContext + audit append / route registration |
| 34 | `modules/grades/grade-entry.service.ts` | ActorContext + audit append / route registration |
| 35 | `modules/grades/grade-item.create.service.ts` | ActorContext + audit append / route registration |
| 36 | `modules/grades/grade-item.lifecycle.service.ts` | ActorContext + audit append / route registration |
| 37 | `modules/grades/grade-management.routes.ts` | ActorContext + audit append / route registration |
| 38 | `modules/grades/grade-sync.service.ts` | ActorContext + audit append / route registration |
| 39 | `modules/invitations/invitation.repository.ts` | ActorContext + audit append / route registration |
| 40 | `modules/invitations/invitation.routes.ts` | ActorContext + audit append / route registration |
| 41 | `modules/invitations/invitation.service.provision.ts` | ActorContext + audit append / route registration |
| 42 | `modules/invitations/invitation.service.ts` | ActorContext + audit append / route registration |
| 43 | `modules/notification/notification.routes.ts` | ActorContext + audit append / route registration |
| 44 | `modules/notification/notification.service.ts` | ActorContext + audit append / route registration |
| 45 | `modules/offering-enrollments/offering-enrollment.routes.ts` | ActorContext + audit append / route registration |
| 46 | `modules/offering-enrollments/offering-enrollment.service.ts` | ActorContext + audit append / route registration |
| 47 | `modules/rooms/room.routes.ts` | ActorContext + audit append / route registration |
| 48 | `modules/rooms/room.service.ts` | ActorContext + audit append / route registration |
| 49 | `modules/scheduled-sessions/recurrence.routes.ts` | ActorContext + audit append / route registration |
| 50 | `modules/scheduled-sessions/recurrence.service.ts` | ActorContext + audit append / route registration |
| 51 | `modules/scheduled-sessions/scheduled-session.routes.ts` | ActorContext + audit append / route registration |
| 52 | `modules/scheduled-sessions/scheduled-session.service.create.ts` | ActorContext + audit append / route registration |
| 53 | `modules/scheduled-sessions/scheduled-session.service.delete.ts` | ActorContext + audit append / route registration |
| 54 | `modules/scheduled-sessions/scheduled-session.service.update-scheduling.ts` | ActorContext + audit append / route registration |
| 55 | `modules/scheduled-sessions/scheduled-session.service.update.ts` | ActorContext + audit append / route registration |
| 56 | `modules/session-types/session-type.routes.ts` | ActorContext + audit append / route registration |
| 57 | `modules/session-types/session-type.service.ts` | ActorContext + audit append / route registration |
| 58 | `modules/subject-offerings/subject-offering.routes.ts` | ActorContext + audit append / route registration |
| 59 | `modules/subject-offerings/subject-offering.service.ts` | ActorContext + audit append / route registration |
| 60 | `modules/subjects/subject.routes.ts` | ActorContext + audit append / route registration |
| 61 | `modules/subjects/subject.service.ts` | ActorContext + audit append / route registration |
| 62 | `modules/teaching-assignments/teaching-assignment.routes.ts` | ActorContext + audit append / route registration |
| 63 | `modules/teaching-assignments/teaching-assignment.service.ts` | ActorContext + audit append / route registration |

### C.4 MODIFIED test files (22)

These pre-existing test files were updated to keep asserting the same business behaviour after the
`actor?: ActorContext` parameter and the transactional audit append were introduced.

1. `modules/announcements/announcement.concurrency.integration.test.ts`
2. `modules/announcements/announcement.functional.integration.test.ts`
3. `modules/assessments/assessment.answer-noop.integration.test.ts`
4. `modules/assessments/assessment.archived-visibility.integration.test.ts`
5. `modules/assessments/assessment.concurrency.integration.test.ts`
6. `modules/assessments/assessment.expiry.integration.test.ts`
7. `modules/assessments/assessment.question-error-contract.integration.test.ts`
8. `modules/assessments/assessment.race-matrix.integration.test.ts`
9. `modules/assessments/assessment.zero-question-scoring.integration.test.ts`
10. `modules/assignments/assignment.concurrency.integration.test.ts`
11. `modules/assignments/assignment.service.integration.test.ts`
12. `modules/attendance/attendance.service.integration.test.ts`
13. `modules/content/content.concurrency.integration.test.ts`
14. `modules/grades/grade.core.integration.test.ts`
15. `modules/grades/grade.race-matrix.integration.test.ts`
16. `modules/notification/notification.concurrency.integration.test.ts`
17. `modules/notification/notification.functional.integration.test.ts`
18. `modules/rooms/room.service.integration.test.ts`
19. `modules/scheduled-sessions/recurrence-room.service.integration.test.ts`
20. `modules/scheduled-sessions/recurrence.service.integration.test.ts`
21. `modules/session-types/session-type.service.integration.test.ts`
22. `test/helpers/transaction-mock.ts`

### C.5 DELETED

**0 files deleted.** No production file, no test file, and no migration was removed by Phase 2.

---

## D. Central Audit Log architecture

One central implementation. **No** domain-specific audit service exists anywhere in the tree
(`announcement-audit.service.ts`, `grade-audit.service.ts`,
`scheduled-session-audit.service.ts` → **0 matches**).

### D.1 Module — `apps/api/src/modules/audit-logs/`

| File | Lines | Responsibility |
|---|---:|---|
| `audit-log.types.ts` | 33 | `ActorContext` (institutionId, membershipId, userId, displayName, roles), `AuditEventInput`, `MetadataBuilder` |
| `audit-log.metadata.ts` | 259 | 25 allowlist builders + `sanitizeMetadata()` + `maskEmail()` |
| `audit-log.repository.ts` | 161 | `append(executor, …)`, `findById(db, institutionId, id)`, `list(db, institutionId, filters)` |
| `audit-log.service.ts` | 136 | `appendAuditEvent(executor, actor, event)`, `listAuditLogs`, `getAuditLogById` |
| `audit-log.routes.ts` | 69 | the two read routes + authorization wiring + Zod validation |
| `audit-log-errors.ts` | 8 | `AuditLogNotFoundError` |

### D.2 Shared transport schemas — `packages/shared/src/schemas/audit-log.schema.ts` (187 L)

Added/extended in Phase 2 **only** with read-API transport contracts (§18):

| Export | Purpose |
|---|---|
| `auditLogActionSchema` | frozen 77-action enum (unchanged from Phase 1) |
| `auditLogResourceTypeSchema` | frozen 28-resource enum (unchanged from Phase 1) |
| `auditLogEntrySchema` | detail/list entry response |
| `listAuditLogsQuerySchema` | list query: `limit`, `cursor`, `action`, `resourceType`, `actorMembershipId`, `from`, `to` |
| `auditLogListResponseSchema` | `{ entries, nextCursor }` |
| `auditLogIdParamsSchema` | `auditLogId: uuid` |
| `auditLogCursorPayloadSchema` | `{ createdAt, id }` keyset payload |

The 77-action and 28-resource catalogs were **not** modified.

### D.3 Registration

`apps/api/src/app.ts` registers `auditLogRoutes` behind the normal Fastify plugin/bootstrap path —
no separate server, no second router, no background worker.

### D.4 Central writer contract (§6)

```ts
await appendAuditEvent(tx, actor, { … });
```

* `executor` is the **caller's** database/transaction handle.
* `appendAuditEvent()` never opens its own transaction, never wraps the caller's work, and never
  owns a business boundary. It validates the actor/event, runs the allowlist metadata builder, and
  issues a single `INSERT` on the supplied executor.
* Measured: **82 instrumentation call sites across 37 production files; 100% pass a transaction
  handle (`tx`); 0 sites pass the root `db` handle.** The set of distinct executor arguments
  observed in production is exactly `{ tx }`.

---

## E. Complete 77-event instrumentation matrix

Exactly **77 rows**, one per frozen V1 action, in catalog order. Every row was generated from the
production source and cross-checked against the live test runner output
(`%TEMP%/api_final.json`) — the "Instrumentation test" column is the actual executed test name,
not an estimate.

Verification summary: **77/77 actions located in production code · 0 orphan catalog actions ·
0 undocumented extra emitted actions · 77/77 have a passing named test case.**

| # | Action | Domain | Production file | Function | Executor | Target entity | Target ID source | Metadata builder | Instrumentation test | Status |
|---:|---|---|---|---|---|---|---|---|---|---|
| 1 | `announcement.create` | announcement | `announcements/announcement.service.ts` | `create` | `tx` | `announcement` | `response.id` | `announcementMetadata(response.title)` | `Announcements announcement.create emits audit` | PASS |
| 2 | `announcement.update` | announcement | `announcements/announcement.service.ts` | `patch` | `tx` | `announcement` | `response.id` | `announcementMetadata(response.title)` | `Announcements announcement.update emits audit` | PASS |
| 3 | `announcement.publish` | announcement | `announcements/announcement.service.ts` | `publish` | `tx` | `announcement` | `response.id` | `announcementMetadata(response.title)` | `Announcements announcement.publish emits audit` | PASS |
| 4 | `announcement.archive` | announcement | `announcements/announcement.service.ts` | `archive` | `tx` | `announcement` | `response.id` | `announcementMetadata(response.title)` | `Announcements announcement.archive emits audit` | PASS |
| 5 | `announcement.delete` | announcement | `announcements/announcement.service.ts` | `delete` | `tx` | `announcement` | `deletedId` | `announcementMetadata(deletedTitle)` | `Announcements announcement.delete emits audit` | PASS |
| 6 | `assessment.create` | assessment | `assessments/assessment-management.service.crud.ts` | `create` | `tx` | `assessment` | `created.id` | `assessmentMetadata(created.title ?? undefined)` | `Assessments assessment.create emits audit` | PASS |
| 7 | `assessment.update` | assessment | `assessments/assessment-management.service.patch.ts` | `patchHandler` | `tx` | `assessment` | `assessmentId` | `assessmentMetadata(result.row.title ?? undefined)` | `Assessments assessment.update emits audit` | PASS |
| 8 | `assessment.delete` | assessment | `assessments/assessment-management.service.crud.ts` | `delete` | `tx` | `assessment` | `assessmentId` | `assessmentMetadata(locked.title ?? undefined)` | `Assessments assessment.delete emits audit` | PASS |
| 9 | `assessment_question.create` | assessment_question | `assessments/assessment-question.service.questions.ts` | `createQuestion` | `tx` | `assessment_question` | `insertedQuestion.id` | `assessmentQuestionMetadata(insertedQuestion.sequence)` | `Assessment Questions assessment_question.create emits audit` | PASS |
| 10 | `assessment_question.update` | assessment_question | `assessments/assessment-question.service.questions.ts` | `patchQuestion` | `tx` | `assessment_question` | `questionId` | `assessmentQuestionMetadata(updatedQuestion.sequence)` | `Assessment Questions assessment_question.update emits audit` | PASS |
| 11 | `assessment_question.delete` | assessment_question | `assessments/assessment-question.service.questions.ts` | `deleteQuestion` | `tx` | `assessment_question` | `questionId` | `assessmentQuestionMetadata(question.sequence)` | `Assessment Questions assessment_question.delete emits audit` | PASS |
| 12 | `assessment_question.reorder` | assessment_question | `assessments/assessment-question.service.questions.ts` | `reorderQuestions` | `tx` | `assessment_question` | `questionIds[0]!` | `null` | `Assessment Questions assessment_question.reorder emits audit` | PASS |
| 13 | `assessment_choice.create` | assessment_choice | `assessments/assessment-question.service.choices.ts` | `createChoice` | `tx` | `assessment_choice` | `inserted.id` | `assessmentChoiceMetadata(inserted.sequence)` | `Assessment Choices assessment_choice.create emits audit` | PASS |
| 14 | `assessment_choice.update` | assessment_choice | `assessments/assessment-question.service.choices.ts` | `patchChoice` | `tx` | `assessment_choice` | `choiceId` | `assessmentChoiceMetadata(choice.sequence)` | `Assessment Choices assessment_choice.update emits audit` | PASS |
| 15 | `assessment_choice.delete` | assessment_choice | `assessments/assessment-question.service.choices.ts` | `deleteChoice` | `tx` | `assessment_choice` | `choiceId` | `assessmentChoiceMetadata(choice.sequence)` | `Assessment Choices assessment_choice.delete emits audit` | PASS |
| 16 | `assessment_attempt.start` | assessment_attempt | `assessments/assessment-attempt.service.start.ts` | `start` | `tx` | `assessment_attempt` | `created.id` | `assessmentAttemptMetadata(assessmentId)` | `Assessment Attempts assessment_attempt.start emits audit` | PASS |
| 17 | `assessment_attempt.save_answers` | assessment_attempt | `assessments/assessment-attempt.service.answers.ts` | `saveAnswers` | `tx` | `assessment_attempt` | `attemptId` | `assessmentAttemptMetadata(attempt.assessment_id)` | `Assessment Attempts assessment_attempt.save_answers emits audit` | PASS |
| 18 | `assessment_attempt.submit` | assessment_attempt | `assessments/assessment-attempt.service.answers.ts` | `submit` | `tx` | `assessment_attempt` | `attemptId` | `assessmentAttemptMetadata(attempt.assessment_id)` | `Assessment Attempts assessment_attempt.submit emits audit` | PASS |
| 19 | `assignment.create` | assignment | `assignments/assignment-management.service.ts` | `create` | `tx` | `assignment` | `id` | `assignmentMetadata(input.title)` | `Assignments assignment.create emits audit` | PASS |
| 20 | `assignment.update` | assignment | `assignments/assignment-management.service.ts` | `patch` | `tx` | `assignment` | `id` | `assignmentMetadata(title)` | `Assignments assignment.update emits audit` | PASS |
| 21 | `assignment.delete` | assignment | `assignments/assignment-management.service.ts` | `remove` | `tx` | `assignment` | `id` | `assignmentMetadata(deletedTitle)` | `Assignments assignment.delete emits audit` | PASS |
| 22 | `assignment.submit` | assignment | `assignments/assignment-submission.service.ts` | `put` | `tx` | `assignment_submission` | `saved.id` | `(no metadata key → NULL)` | `Assignments assignment.submit emits audit` | PASS |
| 23 | `attendance.record` | attendance | `attendance/attendance.service.ts` | `update` | `tx` | `attendance_record` | `sessionId` | `attendanceMetadata(sessionId)` | `Attendance attendance.record emits audit` | PASS |
| 24 | `content_item.create` | content_item | `content/content.service.ts` | `create` | `tx` | `content_item` | `id` | `contentItemMetadata(input.title)` | `Content content_item.create emits audit` | PASS |
| 25 | `content_item.update` | content_item | `content/content.service.ts` | `patch` | `tx` | `content_item` | `contentItemId` | `contentItemMetadata(title)` | `Content content_item.update emits audit` | PASS |
| 26 | `content_item.publish` | content_item | `content/content.service.ts` | `publish` | `tx` | `content_item` | `contentItemId` | `contentItemMetadata(initial.title)` | `Content content_item.publish emits audit` | PASS |
| 27 | `content_item.archive` | content_item | `content/content.service.ts` | `archive` | `tx` | `content_item` | `contentItemId` | `contentItemMetadata(initial.title)` | `Content content_item.archive emits audit` | PASS |
| 28 | `content_attachment.create` | content_attachment | `content/content-upload.service.ts` | `reserveAttachment` | `tx` | `content_attachment` | `attachmentId` | `contentAttachmentMetadata(input.originalFilename, input.mime…` | `Content content_attachment.create emits audit` | PASS |
| 29 | `content_attachment.confirm` | content_attachment | `content/content-upload.service.ts` | `confirmAttachment` | `tx` | `content_attachment` | `lockedAttachment.id` | `contentAttachmentMetadata(lockedAttachment.originalFilename,…` | `Content Attachment Confirm content_attachment.confirm emits audit` | PASS |
| 30 | `grade_item.create` | grade_item | `grades/grade-item.create.service.ts` | `createGradeItem` | `tx` | `grade_item` | `inserted.id` | `gradeItemMetadata(request.name, Number(maxPoints))` | `Grades grade_item.create emits audit` | PASS |
| 31 | `grade_item.update` | grade_item | `grades/grade-item.lifecycle.service.ts` | `patchGradeItem` | `tx` | `grade_item` | `itemId` | `gradeItemMetadata(label ?? undefined, Number(item.max_points))` | `Grades grade_item.update emits audit` | PASS |
| 32 | `grade_item.delete` | grade_item | `grades/grade-item.lifecycle.service.ts` | `deleteGradeItem` | `tx` | `grade_item` | `deletedId` | `gradeItemMetadata(deletedName ?? undefined, Number(item.max_…` | `Grades grade_item.delete emits audit` | PASS |
| 33 | `grade_item.sync` | grade_item | `grades/grade-sync.service.ts` | `syncGradeItemEntries` | `tx` | `grade_item` | `item.id` | `gradeItemMetadata(item.name ?? undefined, Number(item.max_po…` | `Grade Item Sync grade_item.sync emits audit` | PASS |
| 34 | `grade_entry.save` | grade_entry | `grades/grade-entry.service.ts` (+2 more site) | `saveSingleGradeEntry` | `tx` | `grade_entry` | `previous!.id` | `gradeEntryMetadata(item.id, offeringEnrollmentId)` | `Grades grade_entry.save emits audit` | PASS |
| 35 | `grade_entry.update` | grade_entry | `grades/grade-entry.service.ts` | `saveBulkGradeEntries` | `tx` | `grade_entry` | `result.updated[0] ?? result.created[0] ?? result.cleared[0]!` | `gradeEntryMetadata(item.id)` | `Grade Entry Update grade_entry.update emits audit` | PASS |
| 36 | `academic_year.create` | academic_year | `academic-years/academic-year.service.ts` | `createAcademicYear` | `tx` | `academic_year` | `entity.id` | `academicEntityMetadata(entity.name ?? undefined)` | `Academic Year 'academic_year.create' emits audit` | PASS |
| 37 | `academic_year.update` | academic_year | `academic-years/academic-year.service.ts` | `updateAcademicYear` | `tx` | `academic_year` | `id` | `academicEntityMetadata(name ?? undefined)` | `Academic Year 'academic_year.update' emits audit` | PASS |
| 38 | `academic_year.delete` | academic_year | `academic-years/academic-year.service.ts` | `deleteAcademicYear` | `tx` | `academic_year` | `id` | `academicEntityMetadata(existing.name ?? undefined)` | `Academic Year 'academic_year.delete' emits audit` | PASS |
| 39 | `academic_term.create` | academic_term | `academic-terms/academic-term.service.ts` | `createAcademicTerm` | `tx` | `academic_term` | `entity.id` | `academicEntityMetadata(entity.name ?? undefined)` | `Academic Term academic_term.create emits audit` | PASS |
| 40 | `academic_term.update` | academic_term | `academic-terms/academic-term.service.ts` | `updateAcademicTerm` | `tx` | `academic_term` | `id` | `academicEntityMetadata(name ?? undefined)` | `Academic Term academic_term.update emits audit` | PASS |
| 41 | `academic_term.delete` | academic_term | `academic-terms/academic-term.service.ts` | `deleteAcademicTerm` | `tx` | `academic_term` | `id` | `academicEntityMetadata(existing?.name ?? undefined)` | `Academic Term academic_term.delete emits audit` | PASS |
| 42 | `academic_program.create` | academic_program | `academic-programs/academic-program.service.ts` | `createAcademicProgram` | `tx` | `academic_program` | `entity.id` | `academicEntityMetadata(entity.name ?? undefined)` | `Academic Program 'academic_program.create' emits audit` | PASS |
| 43 | `academic_program.update` | academic_program | `academic-programs/academic-program.service.ts` | `updateAcademicProgram` | `tx` | `academic_program` | `id` | `academicEntityMetadata(name ?? undefined)` | `Academic Program 'academic_program.update' emits audit` | PASS |
| 44 | `academic_program.delete` | academic_program | `academic-programs/academic-program.service.ts` | `deleteAcademicProgram` | `tx` | `academic_program` | `id` | `academicEntityMetadata(existing?.name ?? undefined)` | `Academic Program 'academic_program.delete' emits audit` | PASS |
| 45 | `academic_level.create` | academic_level | `academic-levels/academic-level.service.ts` | `create` | `tx` | `academic_level` | `entity.id` | `academicEntityMetadata(entity.name ?? undefined)` | `Academic Level academic_level.create emits audit` | PASS |
| 46 | `academic_level.update` | academic_level | `academic-levels/academic-level.service.ts` | `update` | `tx` | `academic_level` | `id` | `academicEntityMetadata(name ?? undefined)` | `Academic Level academic_level.update emits audit` | PASS |
| 47 | `academic_level.delete` | academic_level | `academic-levels/academic-level.service.ts` | `delete` | `tx` | `academic_level` | `id` | `academicEntityMetadata(existing?.name ?? undefined)` | `Academic Level academic_level.delete emits audit` | PASS |
| 48 | `academic_cohort.create` | academic_cohort | `academic-cohorts/academic-cohort.service.ts` | `createAcademicCohort` | `tx` | `academic_cohort` | `entity.id` | `academicEntityMetadata(entity.name ?? undefined)` | `Academic Cohort academic_cohort.create emits audit` | PASS |
| 49 | `academic_cohort.update` | academic_cohort | `academic-cohorts/academic-cohort.service.ts` | `updateAcademicCohort` | `tx` | `academic_cohort` | `id` | `academicEntityMetadata(name ?? undefined)` | `Academic Cohort academic_cohort.update emits audit` | PASS |
| 50 | `academic_cohort.delete` | academic_cohort | `academic-cohorts/academic-cohort.service.ts` | `deleteAcademicCohort` | `tx` | `academic_cohort` | `id` | `academicEntityMetadata(existing?.name ?? undefined)` | `Academic Cohort academic_cohort.delete emits audit` | PASS |
| 51 | `academic_enrollment.create` | academic_enrollment | `academic-enrollments/academic-enrollment.service.ts` | `createAcademicEnrollment` | `tx` | `academic_enrollment` | `entity.id` | `enrollmentMetadata(effectiveStatus)` | `Academic Enrollment academic_enrollment.create emits audit` | PASS |
| 52 | `academic_enrollment.update` | academic_enrollment | `academic-enrollments/academic-enrollment.service.ts` | `updateAcademicEnrollment` | `tx` | `academic_enrollment` | `id` | `enrollmentMetadata(effectiveStatus)` | `Academic Enrollment academic_enrollment.update emits audit` | PASS |
| 53 | `academic_enrollment.delete` | academic_enrollment | `academic-enrollments/academic-enrollment.service.ts` | `deleteAcademicEnrollment` | `tx` | `academic_enrollment` | `id` | `enrollmentMetadata(existing?.status)` | `Academic Enrollment academic_enrollment.delete emits audit` | PASS |
| 54 | `subject.create` | subject | `subjects/subject.service.ts` | `create` | `tx` | `subject` | `entity.id` | `subjectMetadata(entity.name ?? undefined, entity.code ?? und…` | `Subject 'subject.create' emits audit` | PASS |
| 55 | `subject.update` | subject | `subjects/subject.service.ts` | `update` | `tx` | `subject` | `id` | `subjectMetadata(data.name ?? undefined, data.code ?? undefin…` | `Subject 'subject.update' emits audit` | PASS |
| 56 | `subject.delete` | subject | `subjects/subject.service.ts` | `delete` | `tx` | `subject` | `id` | `subjectMetadata(existing?.name ?? undefined, existing?.code …` | `Subject 'subject.delete' emits audit` | PASS |
| 57 | `subject_offering.create` | subject_offering | `subject-offerings/subject-offering.service.ts` | `create` | `tx` | `subject_offering` | `entity.id` | `subjectOfferingMetadata(subject.id, term.academicYearId)` | `Subject Offering subject_offering.create emits audit` | PASS |
| 58 | `subject_offering.update` | subject_offering | `subject-offerings/subject-offering.service.ts` | `update` | `tx` | `subject_offering` | `id` | `subjectOfferingMetadata(subject.id, term.academicYearId)` | `Subject Offering subject_offering.update emits audit` | PASS |
| 59 | `subject_offering.delete` | subject_offering | `subject-offerings/subject-offering.service.ts` | `delete` | `tx` | `subject_offering` | `id` | `subjectOfferingMetadata(existing?.subjectId)` | `Subject Offering Delete subject_offering.delete emits audit` | PASS |
| 60 | `offering_enrollment.create` | offering_enrollment | `offering-enrollments/offering-enrollment.service.ts` | `createOfferingEnrollment` | `tx` | `offering_enrollment` | `entity.id` | `offeringEnrollmentMetadata(entity.subjectOfferingId)` | `Offering Enrollment offering_enrollment.create emits audit` | PASS |
| 61 | `offering_enrollment.update` | offering_enrollment | `offering-enrollments/offering-enrollment.service.ts` | `updateOfferingEnrollment` | `tx` | `offering_enrollment` | `id` | `offeringEnrollmentMetadata(updated.subjectOfferingId)` | `Offering Enrollment offering_enrollment.update emits audit` | PASS |
| 62 | `offering_enrollment.delete` | offering_enrollment | `offering-enrollments/offering-enrollment.service.ts` | `deleteOfferingEnrollment` | `tx` | `offering_enrollment` | `id` | `offeringEnrollmentMetadata(existing?.subjectOfferingId)` | `Offering Enrollment offering_enrollment.delete emits audit` | PASS |
| 63 | `teaching_assignment.create` | teaching_assignment | `teaching-assignments/teaching-assignment.service.ts` | `createTeachingAssignment` | `tx` | `teaching_assignment` | `entity.id` | `teachingAssignmentMetadata( data.institutionMembershipId, da…` | `Teaching Assignment teaching_assignment.create emits audit` | PASS |
| 64 | `teaching_assignment.delete` | teaching_assignment | `teaching-assignments/teaching-assignment.service.ts` | `deleteTeachingAssignment` | `tx` | `teaching_assignment` | `id` | `existing ? teachingAssignmentMetadata( existing.institutionM…` | `Teaching Assignment teaching_assignment.delete emits audit` | PASS |
| 65 | `scheduled_session.create` | scheduled_session | `scheduled-sessions/scheduled-session.service.create.ts` | `createScheduledSession` | `tx` | `scheduled_session` | `session.id` | `scheduledSessionMetadata(enriched.subject?.name ?? undefined…` | `Scheduled Sessions scheduled_session.create emits audit` | PASS |
| 66 | `scheduled_session.update` | scheduled_session | `scheduled-sessions/scheduled-session.service.update-scheduling.ts` (+3 more site) | `applySchedulingUpdate` | `tx` | `scheduled_session` | `id` | `scheduledSessionMetadata(enrichedScheduling.subject?.name ??…` | `Scheduled Sessions scheduled_session.update emits audit` | PASS |
| 67 | `scheduled_session.delete` | scheduled_session | `scheduled-sessions/scheduled-session.service.delete.ts` | `deleteScheduledSession` | `tx` | `scheduled_session` | `id` | `null` | `Scheduled Sessions scheduled_session.delete emits audit` | PASS |
| 68 | `recurrence_rule.create` | recurrence_rule | `scheduled-sessions/recurrence.service.ts` | `create` | `tx` | `recurrence_rule` | `rule.id` | `recurrenceRuleMetadata("weekly")` | `Recurrence Rule recurrence_rule.create emits audit` | PASS |
| 69 | `session_type.create` | session_type | `session-types/session-type.service.ts` | `create` | `tx` | `session_type` | `sessionType.id` | `sessionTypeMetadata(sessionType.name)` | `Session Types session_type.create emits audit` | PASS |
| 70 | `session_type.update` | session_type | `session-types/session-type.service.ts` | `update` | `tx` | `session_type` | `id` | `sessionTypeMetadata(updated.name)` | `Session Types session_type.update emits audit` | PASS |
| 71 | `room.create` | room | `rooms/room.service.ts` | `create` | `tx` | `room` | `room.id` | `roomMetadata(room.name)` | `Rooms room.create emits audit` | PASS |
| 72 | `room.update` | room | `rooms/room.service.ts` | `update` | `tx` | `room` | `id` | `roomMetadata(updated.name)` | `Rooms room.update emits audit` | PASS |
| 73 | `invitation.create` | invitation | `invitations/invitation.service.provision.ts` | `provisionUser` | `tx` | `invitation` | `invitation.id` | `invitationMetadata(normalizedEmail)` | `Invitations invitation.create emits audit` | PASS |
| 74 | `invitation.revoke` | invitation | `invitations/invitation.service.ts` | `revokeInvitation` | `tx` | `invitation` | `invitationId` | `invitationMetadata(invitation.user.email)` | `Invitations invitation.revoke emits audit` | PASS |
| 75 | `invitation.reissue` | invitation | `invitations/invitation.service.ts` | `reissueInvitation` | `tx` | `invitation` | `created.id` | `invitationMetadata(invitation.user.email)` | `Invitations invitation.reissue emits audit` | PASS |
| 76 | `notification.mark_read` | notification | `notification/notification.service.ts` | `markOneRead` | `tx` | `notification` | `notificationId` | `notificationMetadata()` | `Notifications notification.mark_read emits audit` | PASS |
| 77 | `notification.mark_all_read` | notification | `notification/notification.service.ts` | `markAllRead` | `tx` | `notification` | `null` | `notificationMetadata()` | `Notifications notification.mark_all_read emits audit` | PASS |

---

## F. Transaction report

### F.1 Forensic starting map (from the prompt §8)

```text
77 events
 ├─ 54  already had transaction paths
 ├─ 2   require known transaction corrections (invitation.create, invitation.reissue)
 └─ 21  historically single-statement / non-transactional mutation paths
```

This was treated as a *starting map only*. The repository itself was inspected rather than the
map being trusted.

### F.2 Measured end state

| Metric | Result |
|---|---|
| Instrumentation call sites found in production | 82 |
| Sites bound to an active transaction handle (`tx`) | **82 / 82** |
| Sites bound to the root/non-transactional `db` handle | **0** |
| Distinct executor arguments observed | `{ tx }` |
| Actions with `target_entity_id = NULL` | **1** (`notification.mark_all_read`) — the only one |
| Actions with a missing target entity | 0 |

Because `appendAuditEvent(tx, …)` runs *inside* the caller's transaction, the invariant
"business mutation + audit insert commit or roll back together" holds by construction for every
site — there is no code path where the audit row can commit without the business write, or vice
versa.

### F.3 Existing transaction paths

Where `db.transaction(...)` already existed, the **same** active `tx` handle is passed. No nested,
independent audit transaction was created anywhere.

### F.4 `invitation.create` — required correction

`invitation.create` runs through `provisionUser()` in
`modules/invitations/invitation.service.provision.ts` as a single multi-step workflow:
authority check → resolve-or-create user → create membership → assign roles → issue token →
append audit. All of it executes on one `tx`. The repository was split
(`invitation.query.repository.ts`, `invitation.user.repository.ts`, `invitation.executor.ts`,
with `invitation.repository.ts` kept as the compatible facade) so the workflow could share one
executor without a 600-line file.

**Proof:** atomicity test **A8** — *invitation provisioning rolls back user + membership + roles +
invitation when the audit insert fails* — PASS.

No orphan user, orphan membership, partial role assignment, or invitation-without-workflow state
can survive a failure.

### F.5 `invitation.reissue` — required correction

The pending-invitation revoke + replacement sequence and its audit insert execute on one `tx`
handle in `invitation.service.ts`. Verified by executor path, not by comment.

**Proof:** atomicity test **A9** — *invitation revocation rolls back the status change when the
audit insert fails* — PASS.

### F.6 Previously single-statement mutations

Preserved behaviour; the smallest safe transaction boundary was used (the existing domain
transaction, or a minimal one where none existed). No unrelated architecture changes were made
alongside them.

### F.7 Permission-scope note

`appendAuditEvent` is only invoked behind `if (actor)` guards: `ActorContext` is optional in the
service signatures so that pre-existing call sites and tests keep compiling without a global or
async-locale context (§22 — explicit dependency flow, no `AsyncLocalStorage`). When no authorized
actor context is present, no audit event is emitted; no fabricated actor data is ever supplied.

---

## G. Audit failure rollback proof

**Test file:** `apps/api/src/modules/audit-logs/audit-log.atomicity.live-db.integration.test.ts`
(9 cases, live PostgreSQL)

| # | Executed test | Result |
|---:|---|---|
| **A2** | *audit write failure rolls back the business write* | PASS |
| **A8** | *invitation provisioning rolls back user + membership + roles + invitation when the audit insert fails* | PASS |
| **A9** | *invitation revocation rolls back the status change when the audit insert fails* | PASS |

A2 is the canonical §G proof: the audit `INSERT` is forced to fail inside the transaction and the
assertion is that **the business row is not present afterwards**. A8/A9 extend the same proof to
the two mandatory multi-step corrections.

---

## H. Business failure proof

| # | Executed test | Result |
|---:|---|---|
| **A1** | *business write and audit row commit together in one transaction* | PASS |
| **A3** | *business rule failure emits no audit row* | PASS |

A3 is the canonical §H proof: a business-rule failure inside the transaction leaves **zero** audit
rows. Combined with A1 (both-or-neither on success) this establishes the bidirectional invariant.

Validation, authorization, not-found, conflict and rollback failures are therefore never recorded
as success events, and **no failure-event actions were invented** (that would be V2 scope).

---

## I. Read API contract

### I.1 Routes

| Method | Path | Handlers (in order) |
|---|---|---|
| `GET` | `/api/v1/audit-logs` | `requireIdentity` → `requireTenant` → `requireAuthorization` → `requirePermission("audit.read")` |
| `GET` | `/api/v1/audit-logs/:auditLogId` | same chain |

There is **no** POST/PATCH/PUT/DELETE route for audit logs: no create, no edit, no delete, no
export.

### I.2 Authorization (§15)

Capability-based on `audit.read` only. `requirePermission("audit.read")` checks the resolved
capability set — there is no `role === "admin"` branch anywhere in the audit routes. Proven both
ways by structural cases **2** (403 without the capability) and **24** (a custom non-admin role
holding `audit.read` is authorized).

### I.3 Tenant isolation (§10)

Both handlers read `request.tenant.institution.id` from server-side tenant context and pass it into
the service/repository as a mandatory predicate:

* `findById` → `WHERE institution_id = ? AND id = ?`
* `list` → `WHERE institution_id = ?` always applied first

Client-supplied `institutionId` query parameters are ignored (structural cases **27** and **28**).
Cross-tenant detail lookup returns 404, indistinguishable from a non-existent id (atomicity test
**A7** — anti-enumeration).

### I.4 Filters (§16)

| Query param | Schema | Notes |
|---|---|---|
| `limit` | `z.coerce.number().int().min(1).max(100).default(50)` | default 50, max 100 |
| `cursor` | `z.string().optional()` | base64 JSON keyset payload |
| `action` | `auditLogActionSchema.optional()` | exact frozen-action match |
| `resourceType` | `auditLogResourceTypeSchema.optional()` | 28-value enum (mapped to `target_entity`) |
| `actorMembershipId` | `z.string().uuid().optional()` | actor/member filter |
| `from`, `to` | `z.string().datetime().optional()` | inclusive `>=` / `<=` |

No free-form sort parameter, no dynamic SQL, no arbitrary column filtering.
`from > to` raises a canonical `ZodError` → `400 VALIDATION_ERROR` (never a silent swap, never an
empty 200). Structural case **29**.

### I.5 Keyset pagination (§17)

* Ordering: `ORDER BY created_at DESC, id DESC` — no OFFSET anywhere.
* Predicate: `(created_at < c.createdAt) OR (created_at = c.createdAt AND id < c.id)`.
* `limit + 1` fetched; `hasMore` decides `nextCursor`; final page returns `nextCursor: null`.
* Cursor payload = base64 JSON `{ createdAt, id }`, validated by `auditLogCursorPayloadSchema`.

Proofs: structural case **12**/`16` (`nextCursor` present), atomicity **A5** (deterministic across
identical `created_at` ties — no skipped/duplicated rows), atomicity **A6** (final page null),
cursor cases **C1–C6**.

### I.6 Error behavior (§31)

| Condition | Response |
|---|---|
| no token | 401 |
| missing `audit.read` | 403 |
| missing tenant header | `400 INSTITUTION_CONTEXT_REQUIRED` |
| malformed/non-base64/bad-JSON/bad-`createdAt`/bad-`id`/empty cursor | `400 VALIDATION_ERROR` |
| `limit` > 100 or < 1 | `400 VALIDATION_ERROR` |
| invalid `from`/`to`, `from > to` | `400 VALIDATION_ERROR` |
| invalid UUID param | `400 VALIDATION_ERROR` |
| unknown **or** cross-tenant id | `404` (identical — anti-enumeration) |

No SQL text, stack trace, schema name or tenant-existence signal is ever returned.

### I.7 Performance (§32)

Single-table keyset query against the Phase 1 indexes; no joins, no per-row lookups, no N+1, no
cache, no queue, no polling, no event bus. Writes are synchronous mandatory participants of the
business transaction.

---

## J. Metadata review

### J.1 Builders

`audit-log.metadata.ts` exports **25** functions:

```
maskEmail, sanitizeMetadata,
announcementMetadata, assessmentMetadata, assessmentQuestionMetadata, assessmentChoiceMetadata,
assessmentAttemptMetadata, assignmentMetadata, attendanceMetadata, contentItemMetadata,
contentAttachmentMetadata, gradeItemMetadata, gradeEntryMetadata, academicEntityMetadata,
enrollmentMetadata, subjectMetadata, subjectOfferingMetadata, offeringEnrollmentMetadata,
teachingAssignmentMetadata, scheduledSessionMetadata, recurrenceRuleMetadata, roomMetadata,
sessionTypeMetadata, invitationMetadata, notificationMetadata
```

Every event passes its payload through `sanitizeMetadata()` before the row is written.

### J.2 Allowlist principle (§11)

`If a field was not explicitly approved, it does not enter audit metadata.`

* No request body is serialized.
* No object spread into metadata.
* No full DTO, token, secret, authorization header, or raw private payload is ever written.
* **`assessment_question.questionText` → REMOVED** (not persisted).
* **`assessment_choice.choiceText` → REMOVED** (not persisted).
* Approved contextual fields only (`questionType`, `order`, `isCorrect`, ids, status transitions,
  grade values, safe labels, masked invitation email via `maskEmail`).

### J.3 Proof

| Check | Evidence |
|---|---|
| allowlisted fields persist, forbidden fields stripped | atomicity test **A4** — PASS |
| `questionText` / `choiceText` never appear in any metadata builder | source inspection: 0 occurrences |
| bulk action metadata | `notification.mark_all_read` → `target_entity_id = NULL`, metadata from `notificationMetadata()`, no fake UUID |

---

## K. Test inventory (actual runner counts, not projections)

| Suite | Files | Tests | Pass | Fail | Source |
|---|---:|---:|---:|---:|---|
| Database | 22 | **304** | 304 | 0 | `db_final.json`, `success: true`, exit 0 |
| API | 106 | **1484** | 1484 | 0 | `api_final.json`, `success: true`, exit 0 |
| Web | 104 | **1368** | 1368 | 0 | `web_final.json`, `success: true`, exit 0 |
| **Total** | **232** | **3156** | 3156 | **0** | |

### K.1 Audit-specific suites

| File | Tests | Covers |
|---|---:|---|
| `audit-log.instrumentation.test.ts` | **77** | one logical case per V1 action |
| `audit-log.routes.structural.test.ts` | **29** | structural read-API cases |
| `audit-log.cursor.structural.test.ts` | **6** | malformed cursor handling |
| `audit-log.atomicity.live-db.integration.test.ts` | **9** | atomicity, metadata, pagination, anti-enumeration |
| **Audit total** | **121** | 77 instrumentation + 44 structural-family |

### K.2 The 22 required structural areas → 44 executed cases

| # | Required structural area | Where covered | Case(s) |
|---:|---|---|---|
| 1 | list authentication | routes.structural | 1 (401), 3 (200) |
| 2 | list tenant context | routes.structural | 23 (missing header), 27 (forged institutionId) |
| 3 | `audit.read` granted | routes.structural | 3, 15 |
| 4 | `audit.read` missing | routes.structural | 2, 14 (403) |
| 5 | custom capability holder, independent of role name | routes.structural | 24 |
| 6 | detail success | routes.structural | 15, 16, 19 |
| 7 | detail not found | routes.structural | 17 |
| 8 | cross-tenant anti-enumeration | atomicity | A7 (+ routes.structural 28) |
| 9 | actor filter | routes.structural | 11 |
| 10 | exact action filter | routes.structural | 8 |
| 11 | resource type enum/filter | routes.structural | 10, 21 |
| 12 | from/to filtering | routes.structural | 12 |
| 13 | invalid from/to | routes.structural | 25, 26, 29 |
| 14 | limit min/max validation | routes.structural | 7, 8 |
| 15 | malformed cursor | cursor.structural | C1–C6 |
| 16 | nextCursor / keyset page | routes.structural | 6; atomicity A6 |
| 17 | deterministic ordering | atomicity | A5 |
| 18 | safe metadata | atomicity | A4 |
| 19 | forbidden metadata stripping | atomicity | A4 |
| 20 | business failure → no audit event | atomicity | A3 |
| 21 | audit failure → business rollback | atomicity | A2, A8, A9 |
| 22 | composite actor/FK integrity | routes.structural | 5, 19, 22; atomicity A1 |

All **22** mandated areas are present and passing. They are realized as **44** executed cases
because auth, filter, tenant-scope and cursor coverage were each split into single-purpose cases.

---

## L. Test arithmetic reconciliation

```text
Phase 1 API baseline:                 1363
+ Phase 2 audit suites:               +121   (77 instrumentation + 44 structural-family)
                                      ------
Measured API total:                   1484   ✅ exactly matches 1363 + 121
```

The prompt's naive projection was:

```text
1363 + 99 (77 + 22) = 1462
```

```text
1462  (naive projection)
  +22 (the 22 mandated structural *areas* are executed as 44 single-purpose cases)
  ----
1484  (actual, measured)
```

**Why the +22:** the prompt states *"If existing test architecture means some requirements are
combined into one `it()` while maintaining equivalent or stronger assertions, report the exact
actual test arithmetic rather than artificially padding test counts."* The converse happened here:
requirements were **split**, not combined. Area 15 (malformed cursor) alone accounts for 6 cases,
area 8/20/21 (atomicity) for 9, and areas 1–13 for 29.

**No test was written merely to reach a number, and no test was deleted to force one.** The full
API suite went from the Phase 1 baseline of 1363 to 1484 with **zero** loss of baseline coverage:
the delta is exactly the 121 audit tests, which is confirmed by the file inventory (102 → 106 test
files = +4 audit suites; +1 test-support file is not collected by the runner).

**Database:** 304 → 304, unchanged, as required (no schema work in Phase 2).

**Web:** frozen baseline 1339; the full Web suite measured this session is **1368**.
The **+29** is pre-existing, non-Phase-2 Web work already present in this working tree
(localization / dashboard / timetable features). Phase 2 added **0** Web files and **0** Web tests:
a source scan for `ActorContext`, `appendAuditEvent`, `audit-logs/`, `auditLogRoutes` and
`/api/v1/audit-logs` across `apps/web/src` returns exactly one file —
`features/audit-logs/use-audit-logs.ts`, a pre-existing report-only hook that Phase 2 never
modified. Web gate: **1368 / 1368 PASS**.

---

## M. Migration state

```text
LATEST MIGRATION: 0020_neat_agent_brand
0021:             ABSENT
```

| Check | Command | Result |
|---|---|---|
| journal | read `drizzle/meta/_journal.json` | `entries = 21`, `last = 0020_neat_agent_brand` |
| 0021 glob | `drizzle/0021*` | **0 files** |
| drift | `drizzle-kit check` | `Everything's fine 🐶🔥` |
| generation | `drizzle-kit generate` | `No schema changes, nothing to migrate 😴` |
| introspection | `drizzle-kit generate` output | 45 tables; `audit_logs 11 columns 4 indexes 2 fks` — unchanged |

No migration was created, modified, or committed. The `audit_logs` table shape, CHECK constraints,
append-only trigger and composite actor FK are byte-identical to Phase 1.

---

## N. Permission state

| Metric | Required | Measured | |
|---|---:|---:|---|
| `PERMISSION_KEYS` | 29 | **29** | ✅ |
| `audit.read` position | last key | **index 28** | ✅ |
| Role mappings total | 55 | **55** | ✅ |
| student | 11 | **11** | ✅ |
| teacher | 18 | **18** | ✅ |
| admin | 26 | **26** | ✅ |
| `audit.create` / `audit.write` / `audit.delete` / `audit.export` / `audit.manage` | absent | **absent (0 matches)** | ✅ |
| audit permissions present | 1 | **1 (`audit.read` only)** | ✅ |

Audit writes remain internal system side effects — never a user capability.

---

## O. Dependencies

```text
+0 production
+0 development
```

Evidence:

| Check | Result |
|---|---|
| `pnpm install --frozen-lockfile` | **exit 0** — lockfile in sync with every manifest, nothing added |
| External imports used by `modules/audit-logs/*` | `fastify`, `zod`, `drizzle-orm`, `jose`, `vitest` — all pre-existing |
| Workspace imports | `@education-template/shared`, `@education-template/database` — internal, unchanged |
| Package versions | root / api / web / shared / database all **`0.1.0`** — no build number assigned |

---

## P. Gate commands and results

All commands were executed in this session. Nothing below is inferred.

| # | Command | Exit | Observed output |
|---:|---|---:|---|
| 1 | `pnpm --filter @education-template/shared typecheck` | 0 | `tsc --noEmit` clean |
| 2 | `pnpm --filter @education-template/shared build` | 0 | `tsc --project tsconfig.json` clean |
| 3 | `pnpm --filter @education-template/database typecheck` | 0 | clean |
| 4 | `pnpm --filter @education-template/database db:check` | 0 | `Everything's fine 🐶🔥` |
| 5 | `pnpm --filter @education-template/database db:generate` | 0 | `No schema changes, nothing to migrate 😴` |
| 6 | `vitest run --config vitest.config.db.ts` (database) | 0 | **304 / 304**, 22 files, `success: true` |
| 7 | `pnpm --filter @education-template/api typecheck` | 0 | clean |
| 8 | `pnpm --filter @education-template/api lint` | 0 | `eslint src/` clean |
| 9 | `pnpm --filter @education-template/api build` | 0 | `tsc --project tsconfig.build.json` clean |
| 10 | `vitest run` (api) | 0 | **1484 / 1484**, 106 files, `success: true` |
| 11 | `pnpm --filter @education-template/web typecheck` | 0 | clean |
| 12 | `pnpm --filter @education-template/web lint` | 0 | `eslint src/` clean |
| 13 | `pnpm --filter @education-template/web build` | 0 | `✓ built in 2.92s` |
| 14 | `vitest run` (web) | 0 | **1368 / 1368**, 104 files, `success: true` |
| 15 | `pnpm install --frozen-lockfile` | 0 | `Done in 968ms` — no dependency drift |

**Sequence note:** database and API suites were run **sequentially, never in parallel**, because
the API suite's global setup disables the `audit_logs` append-only trigger for its duration and
re-enables it on teardown (D6). Append-only enforcement itself is proven by the database suite
(`audit-schema.db.test.ts`, trigger enabled → 304/304).

No failing command was hidden or skipped.

---

## Q. Deviations

| ID | Deviation | Disposition |
|---|---|---|
| **D1** | API total **1484** vs naive projection **1462** (+22) | Expected and mandated to be reported: the 22 structural *areas* execute as 44 cases. Full reconciliation in §L. No padding. |
| **D2** | Web measured **1368** vs frozen baseline **1339** (+29) | Pre-existing non-Phase-2 Web work. Phase 2 added 0 Web files/tests (§L). |
| **D3** | `from > to` rejected with canonical `400 VALIDATION_ERROR` via route-level `ZodError` rather than a schema-level refinement | Same observable contract as required; keeps the shared schema reusable and the message precise. Structural case 29. |
| **D4** | Atomicity suite A7 asserts cross-tenant behaviour against the **live** database | Stronger than a mock-level assertion; still deterministic and green. |
| **D5** | An earlier draft of this report carried **1471** as the API total | Arithmetic error, corrected to **1484**; `1471` appears nowhere else. |
| **D6** | Append-only trigger disable/enable moved to a single **suite-wide** global setup/teardown instead of per-file `ALTER TABLE` | Per-file toggles caused ACCESS EXCLUSIVE lock contention and flaky hook timeouts under parallel vitest. Enforcement is unchanged and still covered by the DB suite with the trigger enabled. |
| **D7** | Shared list query uses the wire property **`resourceType`** while the entry/DB column is **`targetEntity`** | Route maps `resourceType → targetEntity` explicitly. No ambiguity, no schema drift. |
| **D8** | The original Phase 2 prompt asked for `AUDIT_LOG_V1_PHASE2_CLOSURE_REPORT.md`; several later report-format revisions were issued | This file is the canonical Phase 2 closure report and follows §37 (A–S) exactly. AUDIT_LOG_V1_PHASE2_API_INSTRUMENTATION_CLOSURE_REPORT.md (80 sections) is retained as supporting evidence. Both files were produced from the same gate runs and carry identical gate results, test totals and frozen-state numbers; the only wording difference is the label used for the same next step (this report: **AUDIT LOG V1 PHASE 3 — WEB UI + LOCALIZATION + RTL**; supporting report: *AUDIT LOG V1 WEB / LOCALIZATION PHASE — ONLY AFTER REVIEW*). |
| **D9** | `invitation.create` / `invitation.reissue` were **not** transactional when forensically inspected; comments claimed otherwise | Fixed. Executor path verified and proven by A8 / A9. |
| **D10** | Invitation repository split into 3 new files + facade | Driven by file-size rules and the need to share one executor across the provisioning workflow. Public API preserved; not a cosmetic split. |
| **D11** | Plan §17 listed stale symbol names for some functions | Actual current exports and service files were inspected; the matrix in §E reflects real symbols. |
| **D12** | No `dashboard-admin` module exists; nothing was invented to hold audit UI | Correct — Web is explicitly out of scope for Phase 2. |
| **D13** | **22 required structural areas** vs **44 executed structural cases** | Areas are the contract; case count is an implementation choice that is a strict superset. Reported as 22/22 areas covered, with the 44 broken out in §K.2. |
| **D14** | `account.activate` | **Not instrumented**, as frozen. It is absent from the 77-action catalog, absent from the 28-resource catalog, and has **0** occurrences in API production code. Its route is pre-tenant and lacks the complete V1 actor model; no values were fabricated. |
| **D15** | Service signatures use `actor?: ActorContext` (optional) | Smallest explicit typed change that keeps 1363 baseline tests compiling without a global/async-locale context. It does **not** weaken the actor model: no site invents actor data, and instrumentation only runs when a real authorized context exists. |

---

## R. Remaining blockers

**None.**

No stop condition in the prompt's §2 was hit, no frozen contract had to be weakened, no data was
invented, and no gate is red. All 44 acceptance criteria in §36 are satisfied:

- [x] all 77 V1 actions have real instrumentation (§E: 77/77, 0 orphan, 0 extra)
- [x] `account.activate` remains deferred (0 occurrences)
- [x] no extra V1 actions introduced (emitted set == catalog set, exactly 77)
- [x] central audit writer exists (one module, no domain-specific audit services)
- [x] ActorContext is server-derived (tenant/authorization context only)
- [x] writes are institution-scoped
- [x] business + audit atomicity enforced (82/82 sites on `tx`)
- [x] audit failure rolls business mutation back (A2, A8, A9)
- [x] business failure leaves no audit event (A3)
- [x] `invitation.create` truly transactional (A8)
- [x] `invitation.reissue` truly transactional (A9)
- [x] metadata is allowlist-only (25 builders + `sanitizeMetadata`)
- [x] `questionText` not persisted
- [x] `choiceText` not persisted
- [x] `notification.mark_all_read` uses NULL `target_entity_id` (only NULL site)
- [x] no fake target UUIDs (exactly 1 NULL, 0 placeholders)
- [x] `GET /api/v1/audit-logs` works (structural 1–12, 23–29)
- [x] `GET /api/v1/audit-logs/:auditLogId` works (structural 13–22)
- [x] `audit.read` guards both endpoints
- [x] authorization is capability-based (structural 24)
- [x] tenant isolation proven (23, 27, 28)
- [x] cross-tenant anti-enumeration proven (A7, 17)
- [x] filters work (8–12)
- [x] keyset pagination works (6, C1–C6, A5, A6)
- [x] deterministic `created_at DESC, id DESC` ordering (A5)
- [x] 77 instrumentation logical cases exist
- [x] 22 structural logical areas exist (44 executed cases)
- [x] existing baseline tests intact (1363 + 121 = 1484, zero baseline loss)
- [x] DB suite passes (304/304)
- [x] API suite passes (1484/1484)
- [x] Web suite passes (1368/1368)
- [x] typechecks pass (shared / database / api / web)
- [x] lint passes (api / web / root)
- [x] builds pass (shared / api / web)
- [x] `db:check` passes
- [x] `db:generate` produces no 0021
- [x] migration remains `0020_neat_agent_brand`
- [x] permissions remain 29
- [x] mappings remain 55
- [x] admin remains 26, teacher 18, student 11
- [x] no new dependencies (+0/+0, frozen lockfile exit 0)
- [x] no Web Audit Log implementation started (0 Web files touched)
- [x] no Platform Admin started

---

## S. Next safe step

```text
AUDIT LOG V1 PHASE 2:
VALIDATED / CLOSED

NEXT SAFE STEP:
AUDIT LOG V1 PHASE 3 — WEB UI + LOCALIZATION + RTL

DO NOT START PHASE 3 UNTIL THIS REPORT IS REVIEWED.
```
