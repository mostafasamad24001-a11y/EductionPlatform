import { describe, expect, it } from "vitest";
import { createAssignmentRequestSchema, listAssignmentsQuerySchema, listMyAssignmentsQuerySchema,
  patchAssignmentRequestSchema, studentAssignmentSummarySchema,
  updateOwnAssignmentSubmissionRequestSchema } from "@education-template/shared";
import { resolveAssignmentAccessPolicy } from "./assignment-policy.js";
import { assignmentAvailability, validateDeadlines } from "./assignment-time.js";
import { AssignmentHasSubmissionsError, AssignmentInvalidStateError, AssignmentNotFoundError,
  AssignmentSubmissionClosedError, AssignmentSubmissionNotEligibleError,
  AssignmentSubmissionNotOpenError } from "./assignment-errors.js";

describe("assignment contracts", () => {
  it("freezes strict create, patch, list, and submission input", () => {
    const id = crypto.randomUUID();
    expect(createAssignmentRequestSchema.parse({ subjectOfferingId: id, title: " Work ", instructions: "" }))
      .toMatchObject({ subjectOfferingId: id, title: "Work", instructions: null });
    expect(() => createAssignmentRequestSchema.parse({ subjectOfferingId: id, title: "Work", status: "published" })).toThrow();
    expect(() => patchAssignmentRequestSchema.parse({})).toThrow();
    expect(() => patchAssignmentRequestSchema.parse({ status: "published", title: "No" })).toThrow();
    expect(listMyAssignmentsQuerySchema.parse({})).toEqual({ status: "published", limit: 50, offset: 0 });
    expect(listAssignmentsQuerySchema.parse({ q: "  Math  " })).toEqual({ q: "Math", limit: 50, offset: 0 });
    expect(updateOwnAssignmentSubmissionRequestSchema.parse({ textContent: "  line one\nline two  " }))
      .toEqual({ textContent: "line one\nline two" });
  });
  it("rejects offset-less timestamps and preserves privacy-minimal list summaries", () => {
    const id = crypto.randomUUID();
    expect(() => createAssignmentRequestSchema.parse({ subjectOfferingId: id, title: "Work", dueAt: "2026-09-01T10:00:00" })).toThrow();
    const value = { id, subjectOffering: { id, subject: { id, name: "Math", code: null }, cohort: { id, name: "A" },
      term: { id, name: "Term" }, academicYear: { id, name: "Year" } }, title: "Work", status: "published",
      opensAt: null, dueAt: null, closesAt: null, availability: "open", canSubmit: true, ownSubmission: null,
      createdAt: "2026-09-01T00:00:00.000Z", updatedAt: "2026-09-01T00:00:00.000Z" };
    expect(studentAssignmentSummarySchema.parse(value)).toEqual(value);
    expect(() => studentAssignmentSummarySchema.parse({ ...value, instructions: "hidden" })).toThrow();
  });
  it("derives exact deadline boundary states", () => {
    const now = new Date("2026-09-01T10:00:00Z");
    expect(assignmentAvailability("published", new Date("2026-09-01T11:00:00Z"), null, null, now)).toBe("not_open");
    expect(assignmentAvailability("published", null, new Date("2026-09-01T10:00:00Z"), null, now)).toBe("open");
    expect(assignmentAvailability("published", null, null, now, now)).toBe("closed");
    expect(() => validateDeadlines(now, null, now)).toThrow(AssignmentInvalidStateError);
  });
  it("derives broad management only from academics.manage", () => {
    const id = crypto.randomUUID();
    expect(resolveAssignmentAccessPolicy(id, new Set(["assignments.manage"]))).toEqual({ callerMembershipId: id, broad: false });
    expect(resolveAssignmentAccessPolicy(id, new Set(["assignments.manage", "academics.manage"]))).toEqual({ callerMembershipId: id, broad: true });
  });
  it.each([
    [new AssignmentNotFoundError(), "ASSIGNMENT_NOT_FOUND", 404],
    [new AssignmentInvalidStateError(), "ASSIGNMENT_INVALID_STATE", 409],
    [new AssignmentSubmissionNotEligibleError(), "ASSIGNMENT_SUBMISSION_NOT_ELIGIBLE", 403],
    [new AssignmentSubmissionNotOpenError(), "ASSIGNMENT_SUBMISSION_NOT_OPEN", 409],
    [new AssignmentSubmissionClosedError(), "ASSIGNMENT_SUBMISSION_CLOSED", 409],
    [new AssignmentHasSubmissionsError(), "ASSIGNMENT_HAS_SUBMISSIONS", 409],
  ])("maps exact assignment error", (error, code, statusCode) => expect(error).toMatchObject({ code, statusCode }));
});
