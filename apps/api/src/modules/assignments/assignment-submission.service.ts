import { getDb } from "../../lib/db/database.js";
import type { AssignmentSubmissionRosterQuery, UpdateOwnAssignmentSubmissionRequest } from "@education-template/shared";
import type { AssignmentAccessPolicy } from "./assignment-policy.js";
import { assignmentRepository } from "./assignment.repository.js";
import { assignmentSubmissionRepository } from "./assignment-submission.repository.js";
import { assignmentRosterRepository } from "./assignment-roster.repository.js";
import { AssignmentNotFoundError, AssignmentSubmissionClosedError,
  AssignmentSubmissionNotEligibleError, AssignmentSubmissionNotOpenError } from "./assignment-errors.js";
import { offeringSummary, submissionResponse } from "./assignment-response.js";
import { iso } from "./assignment-time.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

export const assignmentSubmissionService = {
  async put(institutionId: string, assignmentId: string, membershipId: string,
    input: UpdateOwnAssignmentSubmissionRequest, actor: ActorContext) {
    const db = getDb(); const now = new Date();
    return db.transaction(async (tx) => {
      const initial = await assignmentSubmissionRepository.findStudentContext(tx, institutionId, assignmentId, membershipId);
      if (!initial) throw new AssignmentNotFoundError();
      if (!await assignmentRepository.lockOffering(tx, institutionId, initial.subjectOfferingId)) throw new AssignmentNotFoundError();
      const row = await assignmentSubmissionRepository.findStudentContext(tx, institutionId, assignmentId, membershipId, true);
      if (!row) throw new AssignmentNotFoundError();
      if (!await assignmentSubmissionRepository.lockEnrollment(tx, institutionId, row.offeringEnrollmentId) || !row.currentEligible)
        throw new AssignmentSubmissionNotEligibleError();
      if (row.status !== "published") throw new AssignmentNotFoundError();
      if (row.opensAt && now < row.opensAt) throw new AssignmentSubmissionNotOpenError();
      if (row.closesAt && now >= row.closesAt) throw new AssignmentSubmissionClosedError();
      const existing = await assignmentSubmissionRepository.find(tx, institutionId, assignmentId, row.offeringEnrollmentId);
      const saved = !existing ? await assignmentSubmissionRepository.insert(tx, { institution_id: institutionId,
        subject_offering_id: row.subjectOfferingId, assignment_id: assignmentId,
        offering_enrollment_id: row.offeringEnrollmentId, text_content: input.textContent,
        submitted_at: now,
        created_at: now, updated_at: now })
        : existing.textContent === input.textContent ? existing
          : await assignmentSubmissionRepository.update(tx, institutionId, existing.id, input.textContent, now);
      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assignment.submit",
          targetEntity: "assignment_submission",
          targetEntityId: saved.id,
          targetLabel: row.title ?? null,
          metadata: { draftSave: true }, // distinguish from finalization Audit
        });
      }
      return { submission: submissionResponse(saved, row.dueAt) };
    });
  },
  async roster(institutionId: string, assignmentId: string, policy: AssignmentAccessPolicy,
    query: AssignmentSubmissionRosterQuery) {
    const db = getDb(); const context = await assignmentRepository.getContext(db, institutionId, assignmentId, policy);
    if (!context) throw new AssignmentNotFoundError();
    const rows = await assignmentRosterRepository.list(db, institutionId, assignmentId,
      context.subjectOfferingId, query.limit, query.offset);
    return { assignment: { id: context.assignmentId, title: context.title, status: context.status,
      subjectOffering: offeringSummary(context), dueAt: iso(context.dueAt) },
      entries: rows.slice(0, query.limit).map((row) => ({ offeringEnrollmentId: row.offeringEnrollmentId,
        student: { membershipId: row.membershipId, displayName: row.displayName, avatarUrl: row.avatarUrl },
        eligibility: row.eligibility, submission: row.submissionId && row.textContent !== null && row.submittedAt && row.createdAt && row.updatedAt
          ? submissionResponse({ id: row.submissionId, textContent: row.textContent, submittedAt: row.submittedAt,
            createdAt: row.createdAt, updatedAt: row.updatedAt }, context.dueAt) : null })),
      institutionTimezone: context.timezone, limit: query.limit, offset: query.offset, hasMore: rows.length > query.limit };
  },
};
