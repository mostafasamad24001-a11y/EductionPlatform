import { getDb } from "../../lib/db/database.js";
import type { ListMyAssignmentsQuery } from "@education-template/shared";
import { assignmentListRepository } from "./assignment-list.repository.js";
import { assignmentSubmissionRepository } from "./assignment-submission.repository.js";
import { AssignmentNotFoundError } from "./assignment-errors.js";
import { assignmentAvailability, iso } from "./assignment-time.js";
import { offeringSummary, submissionResponse, submissionSummary } from "./assignment-response.js";
import { assignmentManagementService } from "./assignment-management.service.js";

function canSubmit(current: boolean | undefined, status: string, opensAt: Date | null, closesAt: Date | null, now: Date) {
  return Boolean(current && status === "published" && (!opensAt || now >= opensAt) && (!closesAt || now < closesAt));
}
export const assignmentStudentService = {
  async list(institutionId: string, membershipId: string, query: ListMyAssignmentsQuery) {
    const now = new Date(); const rows = await assignmentListRepository.studentList(getDb(), institutionId, membershipId, query);
    return { assignments: rows.slice(0, query.limit).map((row) => ({ id: row.id,
      subjectOffering: offeringSummary(row), title: row.title, status: row.status as "published" | "archived",
      opensAt: iso(row.opensAt), dueAt: iso(row.dueAt), closesAt: iso(row.closesAt),
      availability: assignmentAvailability(row.status, row.opensAt, row.dueAt, row.closesAt, now) as "not_open" | "open" | "late" | "closed" | "archived",
      canSubmit: canSubmit(row.currentEligible, row.status, row.opensAt, row.closesAt, now),
      ownSubmission: submissionSummary(row), createdAt: iso(row.createdAt)!, updatedAt: iso(row.updatedAt)! })),
      institutionTimezone: rows[0]?.timezone ?? await assignmentManagementService.timezone(institutionId),
      limit: query.limit, offset: query.offset, hasMore: rows.length > query.limit };
  },
  async get(institutionId: string, assignmentId: string, membershipId: string) {
    const row = await assignmentSubmissionRepository.findStudentContext(getDb(), institutionId, assignmentId, membershipId);
    if (!row) throw new AssignmentNotFoundError();
    const now = new Date();
    const submission = row.submissionId && row.textContent !== null && row.submittedAt && row.submissionCreatedAt && row.submissionUpdatedAt
      ? submissionResponse({ id: row.submissionId, textContent: row.textContent, submittedAt: row.submittedAt,
        createdAt: row.submissionCreatedAt, updatedAt: row.submissionUpdatedAt }, row.dueAt) : null;
    return { assignment: { id: row.assignmentId, subjectOffering: offeringSummary(row), title: row.title,
      instructions: row.instructions, status: row.status as "published" | "archived", opensAt: iso(row.opensAt),
      dueAt: iso(row.dueAt), closesAt: iso(row.closesAt),
      availability: assignmentAvailability(row.status, row.opensAt, row.dueAt, row.closesAt, now) as "not_open" | "open" | "late" | "closed" | "archived",
      canSubmit: canSubmit(row.currentEligible, row.status, row.opensAt, row.closesAt, now),
      createdAt: iso(row.createdAt)!, updatedAt: iso(row.updatedAt)! }, ownSubmission: submission,
      institutionTimezone: row.timezone };
  },
};
