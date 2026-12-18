import type { AssignmentOfferingSummary, AssignmentSubmissionResponse,
  AssignmentSubmissionSummary } from "@education-template/shared";
import type { AssignmentContext, OfferingContext } from "./assignment.repository.js";
import type { AssignmentListRow } from "./assignment-list.repository.js";
import type { SubmissionRow } from "./assignment-submission.repository.js";
import { assignmentAvailability, iso } from "./assignment-time.js";

export function offeringSummary(row: OfferingContext | AssignmentListRow): AssignmentOfferingSummary {
  return { id: row.subjectOfferingId,
    subject: { id: row.subjectId, name: row.subjectName, code: row.subjectCode },
    cohort: { id: row.cohortId, name: row.cohortName }, term: { id: row.termId, name: row.termName },
    academicYear: { id: row.yearId, name: row.yearName } };
}
export function isLateSubmission(submittedAt: Date, dueAt: Date | null): boolean {
  return Boolean(dueAt && submittedAt > dueAt);
}
export function submissionResponse(row: SubmissionRow, dueAt: Date | null): AssignmentSubmissionResponse {
  return { id: row.id, textContent: row.textContent, submittedAt: iso(row.submittedAt)!,
    createdAt: iso(row.createdAt)!, updatedAt: iso(row.updatedAt)!,
    isLate: isLateSubmission(row.submittedAt, dueAt) };
}
export function submissionSummary(row: AssignmentListRow): AssignmentSubmissionSummary | null {
  if (!row.submissionId || !row.submittedAt || !row.submissionUpdatedAt) return null;
  return { id: row.submissionId, submittedAt: iso(row.submittedAt)!, updatedAt: iso(row.submissionUpdatedAt)!,
    isLate: isLateSubmission(row.submittedAt, row.dueAt) };
}
export function managerDetail(row: AssignmentContext, now: Date) {
  return { assignment: { id: row.assignmentId, subjectOffering: offeringSummary(row), title: row.title,
    instructions: row.instructions, status: row.status, opensAt: iso(row.opensAt), dueAt: iso(row.dueAt),
    closesAt: iso(row.closesAt), availability: assignmentAvailability(row.status, row.opensAt, row.dueAt, row.closesAt, now),
    createdBy: { membershipId: row.createdByMembershipId, displayName: row.createdByName, avatarUrl: row.createdByAvatar },
    updatedBy: { membershipId: row.updatedByMembershipId, displayName: row.updatedByName, avatarUrl: row.updatedByAvatar },
    createdAt: iso(row.createdAt)!, updatedAt: iso(row.updatedAt)! }, institutionTimezone: row.timezone };
}
export function managerSummary(row: AssignmentListRow, now: Date) {
  return { id: row.id, subjectOffering: offeringSummary(row), title: row.title, status: row.status,
    opensAt: iso(row.opensAt), dueAt: iso(row.dueAt), closesAt: iso(row.closesAt),
    availability: assignmentAvailability(row.status, row.opensAt, row.dueAt, row.closesAt, now),
    createdAt: iso(row.createdAt)!, updatedAt: iso(row.updatedAt)! };
}
