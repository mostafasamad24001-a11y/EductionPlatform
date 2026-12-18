import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import { academic_cohorts, academic_enrollments, academic_terms, academic_years, application_users,
  assignment_submissions, assignments, institution_memberships, institutions, offering_enrollments,
  notification_recipients, notifications, subject_offerings, subjects, teaching_assignments } from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";
import { createTestActor } from "../../test/helpers/transaction-mock.js";
let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { assignmentManagementService } = await import("./assignment-management.service.js");
const { assignmentStudentService } = await import("./assignment-student.service.js");
const { assignmentSubmissionService } = await import("./assignment-submission.service.js");
const institutionIds: string[] = [];
async function context() {
  const [institution] = await db.insert(institutions).values({ name: "Assignments", slug: `assignments-${randomUuid()}`, timezone: "Asia/Baghdad" }).returning(); institutionIds.push(institution!.id);
  const [teacherUser, studentUser] = await db.insert(application_users).values([{ email: uniqueEmail("teacher"), status: "active", display_name: "Teacher" }, { email: uniqueEmail("student"), status: "active", display_name: "Student" }]).returning();
  const [teacher, student] = await db.insert(institution_memberships).values([{ institution_id: institution!.id, user_id: teacherUser!.id, status: "active" }, { institution_id: institution!.id, user_id: studentUser!.id, status: "active" }]).returning();
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: `Year ${randomUuid()}`, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: "Term", start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: "Cohort" }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: "Mathematics" }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, subject_id: subject!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id }).returning();
  await db.insert(teaching_assignments).values({ institution_id: institution!.id, institution_membership_id: teacher!.id, subject_offering_id: offering!.id });
  const [ae] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: student!.id, academic_cohort_id: cohort!.id }).returning();
  const [oe] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: ae!.id, institution_membership_id: student!.id, subject_offering_id: offering!.id }).returning();
  return { institution: institution!, teacher: teacher!, student: student!, offering: offering!, oe: oe! };
}
beforeAll(() => { db = getTestDb(); });
afterAll(async () => { if (institutionIds.length) {
  await db.delete(assignment_submissions).where(inArray(assignment_submissions.institution_id, institutionIds));
  await db.delete(assignments).where(inArray(assignments.institution_id, institutionIds));
  await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
  await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
  await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, institutionIds));
  await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
  await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds)); await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
  await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds)); await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    await db.delete(notification_recipients).where(inArray(notification_recipients.institution_id, institutionIds));
    await db.delete(notifications).where(inArray(notifications.institution_id, institutionIds));
    const users = await db.select({ id: institution_memberships.user_id }).from(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    const { audit_logs: _al } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(inArray(_al.institution_id, institutionIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds)); } await closeTestDb(); });

describe("assignment live service workflow", () => {
  it("supports scoped discovery, draft creation, publication, student read, submit, roster, and archive", async () => {
    const c = await context(); const policy = { callerMembershipId: c.teacher.id, broad: false };
    const discovery = await assignmentManagementService.discovery(c.institution.id, policy, { limit: 50, offset: 0 });
    expect(discovery.offerings.map((o) => o.id)).toContain(c.offering.id); expect(discovery.institutionTimezone).toBe("Asia/Baghdad");
    const created = await assignmentManagementService.create(c.institution.id, policy, { subjectOfferingId: c.offering.id,
      title: "Essay", dueAt: "2026-12-01T12:00:00.000Z" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })); expect(created.assignment.status).toBe("draft");
    expect((await assignmentStudentService.list(c.institution.id, c.student.id, { status: "published", limit: 50, offset: 0 })).assignments).toHaveLength(0);
    const published = await assignmentManagementService.patch(c.institution.id, created.assignment.id, policy, { status: "published" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })); expect(published.assignment.status).toBe("published");
    const studentDetail = await assignmentStudentService.get(c.institution.id, created.assignment.id, c.student.id); expect(studentDetail.assignment.canSubmit).toBe(true);
    const first = await assignmentSubmissionService.put(c.institution.id, created.assignment.id, c.student.id, { textContent: "Answer" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    const noOp = await assignmentSubmissionService.put(c.institution.id, created.assignment.id, c.student.id, { textContent: "Answer" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })); expect(noOp.submission).toEqual(first.submission);
    const updated = await assignmentSubmissionService.put(c.institution.id, created.assignment.id, c.student.id, { textContent: "Better answer" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id })); expect(updated.submission.id).toBe(first.submission.id);
    const roster = await assignmentSubmissionService.roster(c.institution.id, created.assignment.id, policy, { limit: 50, offset: 0 }); expect(roster.entries[0]?.submission?.textContent).toBe("Better answer");
    await assignmentManagementService.patch(c.institution.id, created.assignment.id, policy, { status: "archived" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await expect(assignmentSubmissionService.put(c.institution.id, created.assignment.id, c.student.id, { textContent: "Too late" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }))).rejects.toMatchObject({ code: "ASSIGNMENT_NOT_FOUND" });
  });
  it("preserves scoped anti-enumeration when TeachingAssignment disappears", async () => {
    const c = await context(); const policy = { callerMembershipId: c.teacher.id, broad: false };
    const created = await assignmentManagementService.create(c.institution.id, policy, { subjectOfferingId: c.offering.id, title: "Scoped" }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }));
    await db.delete(teaching_assignments).where(eq(teaching_assignments.subject_offering_id, c.offering.id));
    await expect(assignmentManagementService.get(c.institution.id, created.assignment.id, policy)).rejects.toMatchObject({ code: "ASSIGNMENT_NOT_FOUND" });
  });
  it("uses source-consistent offering errors for missing and inactive creation targets", async () => {
    const c = await context(); const policy = { callerMembershipId: c.teacher.id, broad: false };
    await expect(assignmentManagementService.create(c.institution.id, policy, {
      subjectOfferingId: randomUuid(), title: "Missing",
    }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }))).rejects.toMatchObject({ code: "SUBJECT_OFFERING_NOT_FOUND" });
    await db.update(subject_offerings).set({ status: "archived" }).where(eq(subject_offerings.id, c.offering.id));
    await expect(assignmentManagementService.create(c.institution.id, policy, {
      subjectOfferingId: c.offering.id, title: "Inactive",
    }, createTestActor({ institutionId: c.institution.id, actorMembershipId: c.teacher.id }))).rejects.toMatchObject({ code: "ACADEMIC_ARCHIVED_PARENT" });
  });
});
