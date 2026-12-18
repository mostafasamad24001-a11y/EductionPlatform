import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import { academic_cohorts, academic_enrollments, academic_terms, academic_years, application_users,
  assignment_submissions, assignments, institution_memberships, institutions, offering_enrollments,
  notification_recipients, notifications, subject_offerings, subjects, teaching_assignments } from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { assignmentManagementService } = await import("./assignment-management.service.js");
const { assignmentSubmissionService } = await import("./assignment-submission.service.js");
const { offeringEnrollmentService } = await import("../offering-enrollments/offering-enrollment.service.js");
const { subjectOfferingService } = await import("../subject-offerings/subject-offering.service.js");
const { teachingAssignmentService } = await import("../teaching-assignments/teaching-assignment.service.js");

const institutionIds: string[] = [];
interface Context { institutionId: string; teacherId: string; studentId: string; offeringId: string;
  offeringEnrollmentId: string; teachingAssignmentId: string }
async function context(label: string): Promise<Context> {
  const [institution] = await db.insert(institutions).values({ name: label,
    slug: `assignment-race-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning();
  institutionIds.push(institution!.id);
  const [teacherUser, studentUser] = await db.insert(application_users).values([
    { email: uniqueEmail("race-teacher"), status: "active", display_name: "Teacher" },
    { email: uniqueEmail("race-student"), status: "active", display_name: "Student" },
  ]).returning();
  const [teacher, student] = await db.insert(institution_memberships).values([
    { institution_id: institution!.id, user_id: teacherUser!.id, status: "active" },
    { institution_id: institution!.id, user_id: studentUser!.id, status: "active" },
  ]).returning();
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label,
    start_date: "2026-01-01", end_date: "2027-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id,
    academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2027-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id,
    academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id,
    subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  const [teaching] = await db.insert(teaching_assignments).values({ institution_id: institution!.id,
    institution_membership_id: teacher!.id, subject_offering_id: offering!.id }).returning();
  const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id,
    institution_membership_id: student!.id, academic_cohort_id: cohort!.id }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id,
    academic_enrollment_id: academic!.id, institution_membership_id: student!.id,
    subject_offering_id: offering!.id }).returning();
  return { institutionId: institution!.id, teacherId: teacher!.id, studentId: student!.id,
    offeringId: offering!.id, offeringEnrollmentId: enrollment!.id, teachingAssignmentId: teaching!.id };
}
const policy = (value: Context) => ({ callerMembershipId: value.teacherId, broad: false });
async function publish(value: Context, title: string) {
  const draft = await assignmentManagementService.create(value.institutionId, policy(value), {
    subjectOfferingId: value.offeringId, title,
  }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId }));
  return assignmentManagementService.patch(value.institutionId, draft.assignment.id, policy(value), { status: "published" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId }));
}
function rejectedCode(result: PromiseSettledResult<unknown>): string | null {
  return result.status === "rejected" && typeof result.reason === "object" && result.reason !== null &&
    "code" in result.reason ? String(result.reason.code) : null;
}

beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(assignment_submissions).where(inArray(assignment_submissions.institution_id, institutionIds));
    await db.delete(assignments).where(inArray(assignments.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    await db.delete(notification_recipients).where(inArray(notification_recipients.institution_id, institutionIds));
    await db.delete(notifications).where(inArray(notifications.institution_id, institutionIds));
    const users = await db.select({ id: institution_memberships.user_id }).from(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    const { audit_logs: _al } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(inArray(_al.institution_id, institutionIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((row) => row.id)));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  await closeTestDb();
});

describe("assignment real PostgreSQL concurrency", () => {
  it("serializes publish versus content edit into one coherent published row", async () => {
    const value = await context("Publish edit race");
    const draft = await assignmentManagementService.create(value.institutionId, policy(value), {
      subjectOfferingId: value.offeringId, title: "Original",
    }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId }));
    const results = await Promise.allSettled([
      assignmentManagementService.patch(value.institutionId, draft.assignment.id, policy(value), { status: "published" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
      assignmentManagementService.patch(value.institutionId, draft.assignment.id, policy(value), { title: "Edited" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
    ]);
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    const final = await assignmentManagementService.get(value.institutionId, draft.assignment.id, policy(value));
    expect(final.assignment).toMatchObject({ status: "published", title: "Edited" });
  });

  it("serializes submit against archive and close-time updates without stale commits", async () => {
    const archiveContext = await context("Submit archive race");
    const archiveAssignment = await publish(archiveContext, "Archive race");
    const archiveResults = await Promise.allSettled([
      assignmentSubmissionService.put(archiveContext.institutionId, archiveAssignment.assignment.id,
        archiveContext.studentId, { textContent: "Archive answer" }, createTestActor({ institutionId: archiveContext.institutionId, actorMembershipId: archiveContext.teacherId })),
      assignmentManagementService.patch(archiveContext.institutionId, archiveAssignment.assignment.id,
        policy(archiveContext), { status: "archived" }, createTestActor({ institutionId: archiveContext.institutionId, actorMembershipId: archiveContext.teacherId })),
    ]);
    expect(archiveResults[1]!.status).toBe("fulfilled");
    expect([null, "ASSIGNMENT_NOT_FOUND"]).toContain(rejectedCode(archiveResults[0]!));
    const archived = await db.select().from(assignments).where(eq(assignments.id, archiveAssignment.assignment.id));
    expect(archived[0]?.status).toBe("archived");

    const closeContext = await context("Submit close race");
    const closeAssignment = await publish(closeContext, "Close race");
    const closeResults = await Promise.allSettled([
      assignmentSubmissionService.put(closeContext.institutionId, closeAssignment.assignment.id,
        closeContext.studentId, { textContent: "Close answer" }, createTestActor({ institutionId: closeContext.institutionId, actorMembershipId: closeContext.teacherId })),
      assignmentManagementService.patch(closeContext.institutionId, closeAssignment.assignment.id,
        policy(closeContext), { closesAt: new Date(Date.now() - 1_000).toISOString() }, createTestActor({ institutionId: closeContext.institutionId, actorMembershipId: closeContext.teacherId })),
    ]);
    expect(closeResults[1]!.status).toBe("fulfilled");
    expect([null, "ASSIGNMENT_SUBMISSION_CLOSED"]).toContain(rejectedCode(closeResults[0]!));
    const submissions = await db.select().from(assignment_submissions).where(
      eq(assignment_submissions.assignment_id, closeAssignment.assignment.id));
    expect(submissions.length).toBeLessThanOrEqual(1);
  });

  it("prevents orphans across submit versus draft/OE deletion races", async () => {
    const draftContext = await context("Draft delete race");
    const draft = await assignmentManagementService.create(draftContext.institutionId, policy(draftContext), {
      subjectOfferingId: draftContext.offeringId, title: "Draft race",
    }, createTestActor({ institutionId: draftContext.institutionId, actorMembershipId: draftContext.teacherId }));
    const draftResults = await Promise.allSettled([
      assignmentSubmissionService.put(draftContext.institutionId, draft.assignment.id,
        draftContext.studentId, { textContent: "Impossible draft answer" }, createTestActor({ institutionId: draftContext.institutionId, actorMembershipId: draftContext.teacherId })),
      assignmentManagementService.remove(draftContext.institutionId, draft.assignment.id, policy(draftContext), createTestActor({ institutionId: draftContext.institutionId, actorMembershipId: draftContext.teacherId })),
    ]);
    expect(draftResults[1]!.status).toBe("fulfilled");
    expect(rejectedCode(draftResults[0]!)).toBe("ASSIGNMENT_NOT_FOUND");
    expect(await db.select().from(assignments).where(eq(assignments.id, draft.assignment.id))).toHaveLength(0);

    const enrollmentContext = await context("Enrollment delete race");
    const assignment = await publish(enrollmentContext, "Enrollment race");
    const enrollmentResults = await Promise.allSettled([
      assignmentSubmissionService.put(enrollmentContext.institutionId, assignment.assignment.id,
        enrollmentContext.studentId, { textContent: "Enrollment answer" }, createTestActor({ institutionId: enrollmentContext.institutionId, actorMembershipId: enrollmentContext.teacherId })),
      offeringEnrollmentService.deleteOfferingEnrollment(enrollmentContext.offeringEnrollmentId,
        enrollmentContext.institutionId, createTestActor({ institutionId: enrollmentContext.institutionId, actorMembershipId: enrollmentContext.teacherId })),
    ]);
    expect(enrollmentResults.some((result) => result.status === "fulfilled")).toBe(true);
    expect(enrollmentResults.filter((result) => result.status === "rejected").every((result) =>
      ["ASSIGNMENT_NOT_FOUND", "ASSIGNMENT_SUBMISSION_NOT_ELIGIBLE", "OFFERING_ENROLLMENT_HAS_SUBMISSIONS"]
        .includes(rejectedCode(result) ?? ""))).toBe(true);
    const [remainingEnrollment] = await db.select().from(offering_enrollments).where(
      eq(offering_enrollments.id, enrollmentContext.offeringEnrollmentId));
    const remainingSubmissions = await db.select().from(assignment_submissions).where(
      eq(assignment_submissions.assignment_id, assignment.assignment.id));
    expect(!remainingEnrollment && remainingSubmissions.length > 0).toBe(false);
  });

  it("serializes assignment create against subject-offering delete", async () => {
    const value = await context("Offering delete race");
    await db.delete(teaching_assignments).where(eq(teaching_assignments.id, value.teachingAssignmentId));
    await db.delete(offering_enrollments).where(eq(offering_enrollments.id, value.offeringEnrollmentId));
    const results = await Promise.allSettled([
      assignmentManagementService.create(value.institutionId, { callerMembershipId: value.teacherId, broad: true }, {
        subjectOfferingId: value.offeringId, title: "Creation race",
      }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
      subjectOfferingService.delete(value.offeringId, value.institutionId, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
    ]);
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    const rejectionCodes = results.filter((result) => result.status === "rejected").map(rejectedCode);
    expect(rejectionCodes).toEqual(rejectionCodes.filter((code) =>
      ["SUBJECT_OFFERING_NOT_FOUND", "SUBJECT_OFFERING_HAS_ASSIGNMENTS"].includes(code ?? "")));
    const existingOffering = await db.select().from(subject_offerings).where(eq(subject_offerings.id, value.offeringId));
    const existingAssignments = await db.select().from(assignments).where(and(
      eq(assignments.institution_id, value.institutionId), eq(assignments.subject_offering_id, value.offeringId)));
    expect(existingAssignments.length === 0 || existingOffering.length === 1).toBe(true);
  });

  it("serializes same-student writes and TeachingAssignment removal", async () => {
    const value = await context("Student and teacher races");
    const assignment = await publish(value, "Concurrent submissions");
    const first = await Promise.all([
      assignmentSubmissionService.put(value.institutionId, assignment.assignment.id, value.studentId,
        { textContent: "First A" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
      assignmentSubmissionService.put(value.institutionId, assignment.assignment.id, value.studentId,
        { textContent: "First B" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
    ]);
    expect(first[0].submission.id).toBe(first[1].submission.id);
    const resubmitted = await Promise.all([
      assignmentSubmissionService.put(value.institutionId, assignment.assignment.id, value.studentId,
        { textContent: "Second A" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
      assignmentSubmissionService.put(value.institutionId, assignment.assignment.id, value.studentId,
        { textContent: "Second B" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
    ]);
    expect(new Set(resubmitted.map((result) => result.submission.id))).toEqual(new Set([first[0].submission.id]));
    expect(await db.select().from(assignment_submissions).where(eq(
      assignment_submissions.assignment_id, assignment.assignment.id))).toHaveLength(1);

    const teacherResults = await Promise.allSettled([
      assignmentManagementService.patch(value.institutionId, assignment.assignment.id, policy(value), { title: "Teacher edit" }, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
      teachingAssignmentService.deleteTeachingAssignment(value.teachingAssignmentId, value.institutionId, createTestActor({ institutionId: value.institutionId, actorMembershipId: value.teacherId })),
    ]);
    expect(teacherResults[1]!.status).toBe("fulfilled");
    expect([null, "ASSIGNMENT_NOT_FOUND"]).toContain(rejectedCode(teacherResults[0]!));
    await expect(assignmentManagementService.get(value.institutionId, assignment.assignment.id, policy(value)))
      .rejects.toMatchObject({ code: "ASSIGNMENT_NOT_FOUND" });
    expect((await assignmentManagementService.get(value.institutionId, assignment.assignment.id,
      { callerMembershipId: value.teacherId, broad: true })).assignment.id).toBe(assignment.assignment.id);
  });
});
