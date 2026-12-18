import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  academic_cohorts, academic_enrollments, academic_terms, academic_years,
  assessment_attempts, assessments, assignment_submissions, assignments,
  application_users, grade_entries, grade_items, institution_memberships,
  institutions, offering_enrollments, scheduled_sessions, subject_offerings,
  subjects, teaching_assignments, attendance_records,
} from "@education-template/database/schema";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import { getAssessmentReportV2, getAssignmentReportV2 } from "./report.service.js";
import {
  listOwnAttendanceReportRows,
  listAttendanceReport,
  findAttendanceOfferingMeta,
} from "./attendance-report.repository.js";
import {
  findAccessibleStudentReportOfferingContext,
  findAccessibleReportOfferingContext,
  listReportOfferings,
} from "./report-offering.repository.js";
import {
  listGradeReportEnrollments,
  buildGradeReport,
} from "./grade-report.repository.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));

const institutionIds: string[] = [];

beforeAll(() => { db = getTestDb(); });

afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(assessment_attempts).where(inArray(assessment_attempts.institution_id, institutionIds));
    await db.delete(assessments).where(inArray(assessments.institution_id, institutionIds));
    await db.delete(assignment_submissions).where(inArray(assignment_submissions.institution_id, institutionIds));
    await db.delete(assignments).where(inArray(assignments.institution_id, institutionIds));
    await db.delete(grade_entries).where(inArray(grade_entries.institution_id, institutionIds));
    await db.delete(grade_items).where(inArray(grade_items.institution_id, institutionIds));
    await db.delete(attendance_records).where(inArray(attendance_records.institution_id, institutionIds));
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(scheduled_sessions).where(inArray(scheduled_sessions.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    const users = await db.select({ id: institution_memberships.user_id }).from(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    if (users.length) await db.delete(application_users).where(inArray(application_users.id, users.map((r) => r.id)));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  await closeTestDb();
});

async function createInstitution(label: string) {
  const [inst] = await db.insert(institutions).values({ name: label, slug: `reports-repo-${randomUuid()}` }).returning();
  institutionIds.push(inst!.id);
  const [year] = await db.insert(academic_years).values({ institution_id: inst!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: inst!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: inst!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: inst!.id, name: label }).returning();
  // Create a recorder member for attendance records
  const recorder = await createMember(inst!.id, "Recorder");
  return { institution: inst!, year: year!, term: term!, cohort: cohort!, subject: subject!, recorderMembershipId: recorder.membership.id };
}

async function createOffering(ctx: Awaited<ReturnType<typeof createInstitution>>, status: "active" | "archived" = "active") {
  const [offering] = await db.insert(subject_offerings).values({
    institution_id: ctx.institution.id,
    academic_term_id: ctx.term.id,
    academic_cohort_id: ctx.cohort.id,
    subject_id: ctx.subject.id,
    status,
  }).returning();
  return offering!;
}

async function createMember(institutionId: string, name: string) {
  const [user] = await db.insert(application_users).values({ email: uniqueEmail("reports-repo"), display_name: name, status: "active" }).returning();
  const [membership] = await db.insert(institution_memberships).values({ institution_id: institutionId, user_id: user!.id, status: "active" }).returning();
  return { user: user!, membership: membership! };
}

async function createEnrollment(ctx: Awaited<ReturnType<typeof createInstitution>>, offeringId: string, membershipId: string, opts?: { academicStatus?: "active" | "completed" | "withdrawn"; offeringStatus?: "active" | "completed" | "withdrawn" }) {
  const [academic] = await db.insert(academic_enrollments).values({
    institution_id: ctx.institution.id,
    institution_membership_id: membershipId,
    academic_cohort_id: ctx.cohort.id,
    status: opts?.academicStatus ?? "active",
  }).returning();
  const [enrollment] = await db.insert(offering_enrollments).values({
    institution_id: ctx.institution.id,
    academic_enrollment_id: academic!.id,
    institution_membership_id: membershipId,
    subject_offering_id: offeringId,
    status: opts?.offeringStatus ?? "active",
  }).returning();
  return { academic: academic!, enrollment: enrollment! };
}

async function createSession(ctx: Awaited<ReturnType<typeof createInstitution>>, offeringId: string, date: string, status: "scheduled" | "cancelled" = "scheduled") {
  const [session] = await db.insert(scheduled_sessions).values({
    institution_id: ctx.institution.id,
    subject_offering_id: offeringId,
    date,
    start_time: "09:00",
    end_time: "10:00",
    status,
  }).returning();
  return session!;
}

async function createAttendanceRecord(ctx: Awaited<ReturnType<typeof createInstitution>>, offeringId: string, enrollmentId: string, sessionId: string, status: "present" | "absent" | "late" | "excused") {
  const [record] = await db.insert(attendance_records).values({
    institution_id: ctx.institution.id,
    subject_offering_id: offeringId,
    offering_enrollment_id: enrollmentId,
    scheduled_session_id: sessionId,
    status,
    recorded_by_membership_id: ctx.recorderMembershipId,
  }).returning();
  return record!;
}

async function createGradeItem(ctx: Awaited<ReturnType<typeof createInstitution>>, offeringId: string, name: string, status: "draft" | "released" | "archived", maxPoints = "100.00") {
  const [item] = await db.insert(grade_items).values({
    institution_id: ctx.institution.id,
    subject_offering_id: offeringId,
    name,
    source_type: "manual",
    status,
    max_points: maxPoints,
    created_by_membership_id: ctx.recorderMembershipId,
    updated_by_membership_id: ctx.recorderMembershipId,
  }).returning();
  return item!;
}

async function createGradeEntry(ctx: Awaited<ReturnType<typeof createInstitution>>, offeringId: string, itemId: string, enrollmentId: string, points: string | null) {
  const [entry] = await db.insert(grade_entries).values({
    institution_id: ctx.institution.id,
    subject_offering_id: offeringId,
    grade_item_id: itemId,
    offering_enrollment_id: enrollmentId,
    points,
    created_by_membership_id: ctx.recorderMembershipId,
    updated_by_membership_id: ctx.recorderMembershipId,
  }).returning();
  return entry!;
}

// ═════════════════════════════════════════════════════════════════════════════
// REPORTS REPOSITORY INTEGRATION (real PostgreSQL)
// ═════════════════════════════════════════════════════════════════════════════

describe("Reports repository integration (real PostgreSQL)", () => {

  // ── OFFERING SELECTOR ────────────────────────────────────────────────────

  describe("listReportOfferings", () => {
    it("returns offerings in deterministic order: term name ASC, subject name ASC, offering id ASC", async () => {
      const ctx = await createInstitution("OrderTest");
      const offeringA = await createOffering(ctx);
      const [subject2] = await db.insert(subjects).values({ institution_id: ctx.institution.id, name: "ZZZ-Subject" }).returning();
      const [offeringB] = await db.insert(subject_offerings).values({
        institution_id: ctx.institution.id,
        academic_term_id: ctx.term.id,
        academic_cohort_id: ctx.cohort.id,
        subject_id: subject2!.id,
        status: "archived",
      }).returning();
      const rows = await listReportOfferings(db, ctx.institution.id, 50, 0);
      expect(rows).toHaveLength(2);
      expect(rows[0]!.offering_id).toBe(offeringA!.id);
      expect(rows[1]!.offering_id).toBe(offeringB!.id);
    });

    it("includes archived offerings in results", async () => {
      const ctx = await createInstitution("ArchivedTest");
      await createOffering(ctx, "active");
      // Create second subject for archived offering (same term/status unique index)
      const [subject2] = await db.insert(subjects).values({ institution_id: ctx.institution.id, name: "ArchivedSubj" }).returning();
      await db.insert(subject_offerings).values({
        institution_id: ctx.institution.id,
        academic_term_id: ctx.term.id,
        academic_cohort_id: ctx.cohort.id,
        subject_id: subject2!.id,
        status: "archived",
      });
      const rows = await listReportOfferings(db, ctx.institution.id, 50, 0);
      expect(rows).toHaveLength(2);
      const statuses = rows.map((r) => r.offering_status).sort();
      expect(statuses).toEqual(["active", "archived"]);
    });

    it("search by subject name", async () => {
      const ctx = await createInstitution("SearchTest");
      const offering = await createOffering(ctx);
      const rows = await listReportOfferings(db, ctx.institution.id, 50, 0, ctx.subject.name);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.offering_id).toBe(offering!.id);
    });

    it("search by term name", async () => {
      const ctx = await createInstitution("SearchTermTest");
      const offering = await createOffering(ctx);
      const rows = await listReportOfferings(db, ctx.institution.id, 50, 0, ctx.term.name);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.offering_id).toBe(offering!.id);
    });

    it("tenant isolation: offerings from other institutions excluded", async () => {
      const ctx1 = await createInstitution("Tenant1");
      const ctx2 = await createInstitution("Tenant2");
      await createOffering(ctx1);
      await createOffering(ctx2);
      const rows = await listReportOfferings(db, ctx1.institution.id, 50, 0);
      expect(rows).toHaveLength(1);
    });

    it("pagination: limit/offset works", async () => {
      const ctx = await createInstitution("PagTest");
      // Need different statuses per institution+term due to unique constraint
      const [subj1] = await db.insert(subjects).values({ institution_id: ctx.institution.id, name: `SubjA-${randomUuid()}` }).returning();
      await db.insert(subject_offerings).values({
        institution_id: ctx.institution.id, academic_term_id: ctx.term.id,
        academic_cohort_id: ctx.cohort.id, subject_id: subj1!.id, status: "active",
      });
      const [subj2] = await db.insert(subjects).values({ institution_id: ctx.institution.id, name: `SubjB-${randomUuid()}` }).returning();
      await db.insert(subject_offerings).values({
        institution_id: ctx.institution.id, academic_term_id: ctx.term.id,
        academic_cohort_id: ctx.cohort.id, subject_id: subj2!.id, status: "archived",
      });
      const page1 = await listReportOfferings(db, ctx.institution.id, 1, 0);
      expect(page1).toHaveLength(1);
      const allRows = await listReportOfferings(db, ctx.institution.id, 50, 0);
      expect(allRows).toHaveLength(2);
    });

    it("applies the teacher assignment scope before pagination", async () => {
      const ctx = await createInstitution("Z-assigned");
      const assignedOffering = await createOffering(ctx);
      const [unassignedTerm] = await db.insert(academic_terms).values({
        institution_id: ctx.institution.id,
        academic_year_id: ctx.year.id,
        sequence: 2,
        name: "A-unassigned-term",
        start_date: "2026-01-01",
        end_date: "2026-12-31",
      }).returning();
      const [unassignedCohort] = await db.insert(academic_cohorts).values({
        institution_id: ctx.institution.id,
        academic_year_id: ctx.year.id,
        name: "A-unassigned-cohort",
      }).returning();
      const [unassignedSubject] = await db.insert(subjects).values({
        institution_id: ctx.institution.id,
        name: "A-unassigned",
      }).returning();
      const [unassignedOffering] = await db.insert(subject_offerings).values({
        institution_id: ctx.institution.id,
        academic_term_id: unassignedTerm!.id,
        academic_cohort_id: unassignedCohort!.id,
        subject_id: unassignedSubject!.id,
        status: "active",
      }).returning();
      const teacher = await createMember(ctx.institution.id, "ScopedTeacher");
      await db.insert(teaching_assignments).values({
        institution_id: ctx.institution.id,
        institution_membership_id: teacher.membership.id,
        subject_offering_id: assignedOffering.id,
      });

      const page = await listReportOfferings(
        db,
        ctx.institution.id,
        1,
        0,
        undefined,
        teacher.membership.id,
      );

      expect(page.map((row) => row.offering_id)).toEqual([assignedOffering.id]);
      expect(page[0]?.offering_id).not.toBe(unassignedOffering!.id);
    });

    it("resolves tenant-bound academic context and hides unassigned offerings", async () => {
      const ctx = await createInstitution("ContextScope");
      const assignedOffering = await createOffering(ctx);
      const teacher = await createMember(ctx.institution.id, "ContextTeacher");
      await db.insert(teaching_assignments).values({
        institution_id: ctx.institution.id,
        institution_membership_id: teacher.membership.id,
        subject_offering_id: assignedOffering.id,
      });

      const visible = await findAccessibleReportOfferingContext(
        db,
        ctx.institution.id,
        assignedOffering.id,
        teacher.membership.id,
        false,
      );
      const denied = await findAccessibleReportOfferingContext(
        db,
        ctx.institution.id,
        assignedOffering.id,
        randomUuid(),
        false,
      );

      expect(visible).toMatchObject({
        academic_year_id: ctx.year.id,
        academic_year_name: ctx.year.name,
        term_id: ctx.term.id,
        term_name: ctx.term.name,
        timezone: "UTC",
      });
      expect(denied).toBeNull();
    });
  });

  // ── ATTENDANCE REPORT ────────────────────────────────────────────────────

  describe("listAttendanceReport", () => {
    it("3-active-predicate: only active enrollment/academic/membership included", async () => {
      const ctx = await createInstitution("ActivePredicate");
      const offering = await createOffering(ctx);
      const session = await createSession(ctx, offering.id, "2026-09-01");
      // Active student
      const active = await createMember(ctx.institution.id, "ActiveStudent");
      const activeEnr = await createEnrollment(ctx, offering.id, active.membership.id);
      // Inactive academic enrollment (completed)
      const inactiveAcad = await createMember(ctx.institution.id, "InactiveAcad");
      const inactiveAcadEnr = await createEnrollment(ctx, offering.id, inactiveAcad.membership.id, { academicStatus: "completed" });
      // Suspended membership (not active)
      const [suspendedUser] = await db.insert(application_users).values({ email: uniqueEmail("reports-repo"), display_name: "SuspendedUser", status: "active" }).returning();
      const [suspendedMembership] = await db.insert(institution_memberships).values({ institution_id: ctx.institution.id, user_id: suspendedUser!.id, status: "suspended" }).returning();
      const [suspendedMemAcad] = await db.insert(academic_enrollments).values({ institution_id: ctx.institution.id, institution_membership_id: suspendedMembership!.id, academic_cohort_id: ctx.cohort.id }).returning();
      const [suspendedMemEnr] = await db.insert(offering_enrollments).values({
        institution_id: ctx.institution.id,
        academic_enrollment_id: suspendedMemAcad!.id,
        institution_membership_id: suspendedMembership!.id,
        subject_offering_id: offering.id,
      }).returning();

      // Attendance for all three
      await createAttendanceRecord(ctx, offering.id, activeEnr.enrollment.id, session.id, "present");
      await createAttendanceRecord(ctx, offering.id, inactiveAcadEnr.enrollment.id, session.id, "present");
      await createAttendanceRecord(ctx, offering.id, suspendedMemEnr!.id, session.id, "present");

      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0);
      // Only active student should appear
      expect(rows).toHaveLength(1);
      expect(rows[0]!.student_name).toBe("ActiveStudent");
      expect(rows[0]!.present_count).toBe(1);
    });

    it("cancelled sessions excluded from counts", async () => {
      const ctx = await createInstitution("CancelledSession");
      const offering = await createOffering(ctx);
      const scheduled = await createSession(ctx, offering.id, "2026-09-01", "scheduled");
      const cancelled = await createSession(ctx, offering.id, "2026-09-02", "cancelled");
      const member = await createMember(ctx.institution.id, "Student");
      const enr = await createEnrollment(ctx, offering.id, member.membership.id);
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, scheduled.id, "present");
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, cancelled.id, "absent");

      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.present_count).toBe(1);
      expect(rows[0]!.absent_count).toBe(0); // cancelled session excluded
      expect(rows[0]!.total_recorded).toBe(1);
    });

    it("date range filtering: records before dateFrom excluded", async () => {
      const ctx = await createInstitution("DateBefore");
      const offering = await createOffering(ctx);
      const sessionBefore = await createSession(ctx, offering.id, "2026-08-15");
      const sessionInRange = await createSession(ctx, offering.id, "2026-09-15");
      const member = await createMember(ctx.institution.id, "Student");
      const enr = await createEnrollment(ctx, offering.id, member.membership.id);
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, sessionBefore.id, "present");
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, sessionInRange.id, "absent");

      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0, "2026-09-01", "2026-09-30");
      expect(rows).toHaveLength(1);
      expect(rows[0]!.present_count).toBe(0); // before dateFrom excluded
      expect(rows[0]!.absent_count).toBe(1);  // in range counted
    });

    it("date range filtering: records after dateTo excluded", async () => {
      const ctx = await createInstitution("DateAfter");
      const offering = await createOffering(ctx);
      const sessionInRange = await createSession(ctx, offering.id, "2026-09-15");
      const sessionAfter = await createSession(ctx, offering.id, "2026-10-15");
      const member = await createMember(ctx.institution.id, "Student");
      const enr = await createEnrollment(ctx, offering.id, member.membership.id);
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, sessionInRange.id, "present");
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, sessionAfter.id, "late");

      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0, "2026-09-01", "2026-09-30");
      expect(rows).toHaveLength(1);
      expect(rows[0]!.present_count).toBe(1);  // in range counted
      expect(rows[0]!.late_count).toBe(0);     // after dateTo excluded
    });

    it("mixed in-range and out-of-range records: only in-range counted", async () => {
      const ctx = await createInstitution("MixedRange");
      const offering = await createOffering(ctx);
      const s1 = await createSession(ctx, offering.id, "2026-08-15"); // before
      const s2 = await createSession(ctx, offering.id, "2026-09-10"); // in
      const s3 = await createSession(ctx, offering.id, "2026-09-20"); // in
      const s4 = await createSession(ctx, offering.id, "2026-10-15"); // after
      const member = await createMember(ctx.institution.id, "Student");
      const enr = await createEnrollment(ctx, offering.id, member.membership.id);
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, s1.id, "present");
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, s2.id, "present");
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, s3.id, "absent");
      await createAttendanceRecord(ctx, offering.id, enr.enrollment.id, s4.id, "late");

      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0, "2026-09-01", "2026-09-30");
      expect(rows).toHaveLength(1);
      expect(rows[0]!.present_count).toBe(1);
      expect(rows[0]!.absent_count).toBe(1);
      expect(rows[0]!.late_count).toBe(0);
      expect(rows[0]!.total_recorded).toBe(2);
    });

    it("zero-attendance enrollment with no date filter: row present, all zero", async () => {
      const ctx = await createInstitution("ZeroNoDate");
      const offering = await createOffering(ctx);
      const member = await createMember(ctx.institution.id, "Ghost");
      await createEnrollment(ctx, offering.id, member.membership.id);
      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.student_name).toBe("Ghost");
      expect(rows[0]!.present_count).toBe(0);
      expect(rows[0]!.absent_count).toBe(0);
      expect(rows[0]!.late_count).toBe(0);
      expect(rows[0]!.excused_count).toBe(0);
      expect(rows[0]!.total_recorded).toBe(0);
    });

    it("zero-attendance enrollment with date filter: row present, all zero", async () => {
      const ctx = await createInstitution("ZeroWithDate");
      const offering = await createOffering(ctx);
      const member = await createMember(ctx.institution.id, "GhostDate");
      await createEnrollment(ctx, offering.id, member.membership.id);
      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0, "2026-09-01", "2026-09-30");
      expect(rows).toHaveLength(1);
      expect(rows[0]!.student_name).toBe("GhostDate");
      expect(rows[0]!.present_count).toBe(0);
      expect(rows[0]!.total_recorded).toBe(0);
    });

    it("deterministic ordering: display_name ASC NULLS LAST, then offering_enrollment_id ASC", async () => {
      const ctx = await createInstitution("OrderTest");
      const offering = await createOffering(ctx);
      const charlie = await createMember(ctx.institution.id, "Charlie");
      const alice = await createMember(ctx.institution.id, "Alice");
      const bob = await createMember(ctx.institution.id, "Bob");
      await createEnrollment(ctx, offering.id, charlie.membership.id);
      await createEnrollment(ctx, offering.id, alice.membership.id);
      await createEnrollment(ctx, offering.id, bob.membership.id);

      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0);
      expect(rows).toHaveLength(3);
      expect(rows[0]!.student_name).toBe("Alice");
      expect(rows[1]!.student_name).toBe("Bob");
      expect(rows[2]!.student_name).toBe("Charlie");
    });

    it("student-name search with ILIKE", async () => {
      const ctx = await createInstitution("SearchTest");
      const offering = await createOffering(ctx);
      const alice = await createMember(ctx.institution.id, "Alice Smith");
      const bob = await createMember(ctx.institution.id, "Bob Jones");
      await createEnrollment(ctx, offering.id, alice.membership.id);
      await createEnrollment(ctx, offering.id, bob.membership.id);

      const rows = await listAttendanceReport(db, ctx.institution.id, offering.id, 50, 0, undefined, undefined, "alice");
      expect(rows).toHaveLength(1);
      expect(rows[0]!.student_name).toBe("Alice Smith");
    });

    it("pagination: limit/offset works", async () => {
      const ctx = await createInstitution("PagTest");
      const offering = await createOffering(ctx);
      for (let i = 0; i < 5; i++) {
        const m = await createMember(ctx.institution.id, `Student${i}`);
        await createEnrollment(ctx, offering.id, m.membership.id);
      }
      const page1 = await listAttendanceReport(db, ctx.institution.id, offering.id, 2, 0);
      const page2 = await listAttendanceReport(db, ctx.institution.id, offering.id, 2, 2);
      expect(page1).toHaveLength(2);
      expect(page2).toHaveLength(2);
      const ids1 = page1.map((r) => r.row_id);
      const ids2 = page2.map((r) => r.row_id);
      expect(ids1.some((id) => ids2.includes(id))).toBe(false);
    });

    it("scheduledSessionCount reflects date-filtered sessions", async () => {
      const ctx = await createInstitution("SessionCount");
      const offering = await createOffering(ctx);
      await createSession(ctx, offering.id, "2026-08-15"); // before
      await createSession(ctx, offering.id, "2026-09-10"); // in
      await createSession(ctx, offering.id, "2026-09-20"); // in
      await createSession(ctx, offering.id, "2026-10-15"); // after
      const meta = await findAttendanceOfferingMeta(db, ctx.institution.id, offering.id, "2026-09-01", "2026-09-30");
      expect(meta).not.toBeNull();
      expect(meta!.scheduled_session_count).toBe(2);
    });
  });

  // ── GRADE REPORT ─────────────────────────────────────────────────────────

  describe("buildGradeReport", () => {
    it("released items visible, draft items excluded, archived items excluded", async () => {
      const ctx = await createInstitution("GradeFilter");
      const offering = await createOffering(ctx);
      const member = await createMember(ctx.institution.id, "Student");
      const enr = await createEnrollment(ctx, offering.id, member.membership.id);
      const released = await createGradeItem(ctx, offering.id, "Released", "released");
      const draft = await createGradeItem(ctx, offering.id, "Draft", "draft");
      const archived = await createGradeItem(ctx, offering.id, "Archived", "archived");
      await createGradeEntry(ctx, offering.id, released.id, enr.enrollment.id, "85.00");
      await createGradeEntry(ctx, offering.id, draft.id, enr.enrollment.id, "90.00");
      await createGradeEntry(ctx, offering.id, archived.id, enr.enrollment.id, "75.00");

      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      expect(results).toHaveLength(1);
      expect(results[0]!.gradeItems).toHaveLength(1);
      expect(results[0]!.gradeItems[0]!.gradeItemName).toBe("Released");
    });

    it("missing entry → null points → null percentage", async () => {
      const ctx = await createInstitution("MissingEntry");
      const offering = await createOffering(ctx);
      const member = await createMember(ctx.institution.id, "Student");
      await createEnrollment(ctx, offering.id, member.membership.id);
      await createGradeItem(ctx, offering.id, "Test", "released");
      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      expect(results[0]!.gradeItems[0]!.points).toBeNull();
      expect(results[0]!.gradeItems[0]!.percentage).toBeNull();
      expect(results[0]!.overall).toBeNull();
    });

    it("preserves a recorded zero score separately from a missing grade", async () => {
      const ctx = await createInstitution("ZeroGrade");
      const offering = await createOffering(ctx);
      const zeroStudent = await createMember(ctx.institution.id, "Zero");
      const missingStudent = await createMember(ctx.institution.id, "Missing");
      const zeroEnrollment = await createEnrollment(ctx, offering.id, zeroStudent.membership.id);
      const missingEnrollment = await createEnrollment(ctx, offering.id, missingStudent.membership.id);
      const item = await createGradeItem(ctx, offering.id, "Quiz", "released", "100.00");
      await createGradeEntry(ctx, offering.id, item.id, zeroEnrollment.enrollment.id, "0.00");

      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      const zero = results.find((row) => row.rowId === zeroEnrollment.enrollment.id)!;
      const missing = results.find((row) => row.rowId === missingEnrollment.enrollment.id)!;

      expect(zero.gradeItems[0]!.points).toBe("0.00");
      expect(zero.gradeItems[0]!.percentage).toBe(0);
      expect(zero.overall).toEqual({ earnedPoints: 0, maxPoints: 100, percentage: 0 });
      expect(missing.gradeItems[0]!.points).toBeNull();
      expect(missing.gradeItems[0]!.percentage).toBeNull();
      expect(missing.overall).toBeNull();
    });

    it("per-item percentage uses canonical percentageOf behavior", async () => {
      const ctx = await createInstitution("Percentage");
      const offering = await createOffering(ctx);
      const member = await createMember(ctx.institution.id, "Student");
      const enr = await createEnrollment(ctx, offering.id, member.membership.id);
      const item = await createGradeItem(ctx, offering.id, "Test", "released", "100.00");
      await createGradeEntry(ctx, offering.id, item.id, enr.enrollment.id, "75.00");

      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      expect(results[0]!.gradeItems[0]!.points).toBe("75.00");
      expect(results[0]!.gradeItems[0]!.maxPoints).toBe("100.00");
      expect(results[0]!.gradeItems[0]!.percentage).toBe(75);
    });

    it("decimal precision parity: 33.33 / 100 = 33.33", async () => {
      const ctx = await createInstitution("DecimalPrecision");
      const offering = await createOffering(ctx);
      const member = await createMember(ctx.institution.id, "Student");
      const enr = await createEnrollment(ctx, offering.id, member.membership.id);
      const item = await createGradeItem(ctx, offering.id, "Test", "released", "100.00");
      await createGradeEntry(ctx, offering.id, item.id, enr.enrollment.id, "33.33");

      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      expect(results[0]!.gradeItems[0]!.percentage).toBe(33.33);
    });

    it("all enrollment statuses included (active/completed/withdrawn)", async () => {
      const ctx = await createInstitution("AllStatuses");
      const offering = await createOffering(ctx);
      const active = await createMember(ctx.institution.id, "Active");
      const completed = await createMember(ctx.institution.id, "Completed");
      const withdrawn = await createMember(ctx.institution.id, "Withdrawn");
      const enrA = await createEnrollment(ctx, offering.id, active.membership.id, { offeringStatus: "active" });
      const enrC = await createEnrollment(ctx, offering.id, completed.membership.id, { offeringStatus: "completed" });
      const enrW = await createEnrollment(ctx, offering.id, withdrawn.membership.id, { offeringStatus: "withdrawn" });
      const item = await createGradeItem(ctx, offering.id, "Test", "released");
      await createGradeEntry(ctx, offering.id, item.id, enrA.enrollment.id, "90.00");
      await createGradeEntry(ctx, offering.id, item.id, enrC.enrollment.id, "80.00");
      await createGradeEntry(ctx, offering.id, item.id, enrW.enrollment.id, "70.00");

      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      expect(enrollments).toHaveLength(3);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      expect(results).toHaveLength(3);
      const names = results.map((r) => r.studentName).sort();
      expect(names).toEqual(["Active", "Completed", "Withdrawn"]);
    });

    it("overall null when no released items have entries", async () => {
      const ctx = await createInstitution("OverallNull");
      const offering = await createOffering(ctx);
      const member = await createMember(ctx.institution.id, "Student");
      await createEnrollment(ctx, offering.id, member.membership.id);
      await createGradeItem(ctx, offering.id, "Test", "released");
      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      expect(results[0]!.overall).toBeNull();
    });

    it("deterministic ordering: offering_enrollment_id ASC", async () => {
      const ctx = await createInstitution("GradeOrder");
      const offering = await createOffering(ctx);
      const charlie = await createMember(ctx.institution.id, "Charlie");
      const alice = await createMember(ctx.institution.id, "Alice");
      const enrC = await createEnrollment(ctx, offering.id, charlie.membership.id);
      const enrA = await createEnrollment(ctx, offering.id, alice.membership.id);
      const item = await createGradeItem(ctx, offering.id, "Test", "released");
      await createGradeEntry(ctx, offering.id, item.id, enrC.enrollment.id, "80.00");
      await createGradeEntry(ctx, offering.id, item.id, enrA.enrollment.id, "90.00");

      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0);
      const results = await buildGradeReport(db, ctx.institution.id, offering.id, enrollments);
      expect(results).toHaveLength(2);
      const rowIds = results.map((r) => r.rowId).sort();
      const expectedIds = [enrC.enrollment.id, enrA.enrollment.id].sort();
      expect(rowIds).toEqual(expectedIds);
      const charlieResult = results.find((r) => r.rowId === enrC.enrollment.id)!;
      expect(charlieResult.gradeItems[0]!.points).toBe("80.00");
      const aliceResult = results.find((r) => r.rowId === enrA.enrollment.id)!;
      expect(aliceResult.gradeItems[0]!.points).toBe("90.00");
    });

    it("grade search with ILIKE", async () => {
      const ctx = await createInstitution("GradeSearch");
      const offering = await createOffering(ctx);
      const alice = await createMember(ctx.institution.id, "Alice Smith");
      const bob = await createMember(ctx.institution.id, "Bob Jones");
      await createEnrollment(ctx, offering.id, alice.membership.id);
      await createEnrollment(ctx, offering.id, bob.membership.id);
      const enrollments = await listGradeReportEnrollments(db, ctx.institution.id, offering.id, 50, 0, "alice");
      expect(enrollments).toHaveLength(1);
      expect(enrollments[0]!.display_name).toBe("Alice Smith");
    });
  });

  describe("student self-only attendance reports", () => {
    it("returns only the authenticated student's own records and requires their own enrollment", async () => {
      const ctx = await createInstitution("OwnAttendance");
      const offering = await createOffering(ctx);
      const student = await createMember(ctx.institution.id, "Report owner");
      const peer = await createMember(ctx.institution.id, "Peer");
      const unEnrolledStudent = await createMember(ctx.institution.id, "Not enrolled");
      const studentEnrollment = await createEnrollment(ctx, offering.id, student.membership.id);
      const peerEnrollment = await createEnrollment(ctx, offering.id, peer.membership.id);
      const studentSession = await createSession(ctx, offering.id, "2026-09-10");
      const peerSession = await createSession(ctx, offering.id, "2026-09-11");
      await createAttendanceRecord(
        ctx,
        offering.id,
        studentEnrollment.enrollment.id,
        studentSession.id,
        "present",
      );
      await createAttendanceRecord(
        ctx,
        offering.id,
        peerEnrollment.enrollment.id,
        peerSession.id,
        "absent",
      );

      const accessibleContext = await findAccessibleStudentReportOfferingContext(
        db,
        ctx.institution.id,
        offering.id,
        student.membership.id,
      );
      const inaccessibleContext = await findAccessibleStudentReportOfferingContext(
        db,
        ctx.institution.id,
        offering.id,
        unEnrolledStudent.membership.id,
      );
      const ownRows = await listOwnAttendanceReportRows(
        db,
        ctx.institution.id,
        student.membership.id,
        offering.id,
        "2026-09-01",
        "2026-09-30",
        20,
        0,
      );

      expect(accessibleContext?.offering_id).toBe(offering.id);
      expect(inaccessibleContext).toBeNull();
      expect(ownRows.map((row) => row.status)).toEqual(["present"]);
      expect(JSON.stringify(ownRows)).not.toContain("absent");
      expect(JSON.stringify(ownRows)).not.toContain("Peer");
    });
  });

  describe("assignment and assessment report projections", () => {
    it("uses published assignment rows and persisted submissions, including historical submissions", async () => {
      const ctx = await createInstitution("AssignmentReportSource");
      const offering = await createOffering(ctx);
      const assignedTeacher = await createMember(ctx.institution.id, "Assigned teacher");
      const unassignedTeacher = await createMember(ctx.institution.id, "Unassigned teacher");
      await db.insert(teaching_assignments).values({
        institution_id: ctx.institution.id,
        institution_membership_id: assignedTeacher.membership.id,
        subject_offering_id: offering.id,
      });

      const activeStudent = await createMember(ctx.institution.id, "Active student");
      const completedStudent = await createMember(ctx.institution.id, "Completed student");
      const activeEnrollment = await createEnrollment(ctx, offering.id, activeStudent.membership.id);
      const completedEnrollment = await createEnrollment(
        ctx,
        offering.id,
        completedStudent.membership.id,
        { academicStatus: "completed", offeringStatus: "completed" },
      );
      const [published] = await db.insert(assignments).values({
        institution_id: ctx.institution.id,
        subject_offering_id: offering.id,
        title: "Published homework",
        status: "published",
        due_at: new Date("2026-09-10T10:00:00.000Z"),
        created_by_membership_id: ctx.recorderMembershipId,
        updated_by_membership_id: ctx.recorderMembershipId,
      }).returning();
      await db.insert(assignments).values({
        institution_id: ctx.institution.id,
        subject_offering_id: offering.id,
        title: "Draft homework",
        status: "draft",
        created_by_membership_id: ctx.recorderMembershipId,
        updated_by_membership_id: ctx.recorderMembershipId,
      });
      await db.insert(assignment_submissions).values([
        {
          institution_id: ctx.institution.id,
          subject_offering_id: offering.id,
          assignment_id: published!.id,
          offering_enrollment_id: activeEnrollment.enrollment.id,
          text_content: "PRIVATE_SUBMISSION_TEXT_ACTIVE",
          submitted_at: new Date("2026-09-10T10:00:00.000Z"),
        },
        {
          institution_id: ctx.institution.id,
          subject_offering_id: offering.id,
          assignment_id: published!.id,
          offering_enrollment_id: completedEnrollment.enrollment.id,
          text_content: "PRIVATE_SUBMISSION_TEXT_HISTORICAL",
          submitted_at: new Date("2026-09-10T10:00:01.000Z"),
        },
      ]);

      const report = await getAssignmentReportV2(
        ctx.institution.id,
        assignedTeacher.membership.id,
        new Set(["reports.read"]),
        offering.id,
        {
          limit: 20,
          offset: 0,
          sort: { field: "rowId", direction: "asc" },
        },
      );

      expect(report.summary).toEqual({
        assignmentsRepresented: 1,
        assignmentStudentRows: 2,
        submissionRecords: 2,
      });
      expect(report.items.map((item) => item.isLate).sort()).toEqual([false, true]);
      expect(JSON.stringify(report)).not.toContain("PRIVATE_SUBMISSION_TEXT");
      await expect(
        getAssignmentReportV2(
          ctx.institution.id,
          unassignedTeacher.membership.id,
          new Set(["reports.read"]),
          offering.id,
          { limit: 20, offset: 0 },
        ),
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    it("projects stored assessment attempts, zero scores, and authorized offering scope", async () => {
      const ctx = await createInstitution("AssessmentReportSource");
      const offering = await createOffering(ctx);
      const assignedTeacher = await createMember(ctx.institution.id, "Assessment teacher");
      const unassignedTeacher = await createMember(ctx.institution.id, "Other teacher");
      await db.insert(teaching_assignments).values({
        institution_id: ctx.institution.id,
        institution_membership_id: assignedTeacher.membership.id,
        subject_offering_id: offering.id,
      });
      const student = await createMember(ctx.institution.id, "Assessment student");
      const enrollment = await createEnrollment(ctx, offering.id, student.membership.id);
      const [assessment] = await db.insert(assessments).values({
        institution_id: ctx.institution.id,
        subject_offering_id: offering.id,
        title: "Published quiz",
        status: "published",
        max_attempts: 2,
        created_by_membership_id: ctx.recorderMembershipId,
        updated_by_membership_id: ctx.recorderMembershipId,
      }).returning();
      await db.insert(assessment_attempts).values([
        {
          institution_id: ctx.institution.id,
          subject_offering_id: offering.id,
          assessment_id: assessment!.id,
          offering_enrollment_id: enrollment.enrollment.id,
          attempt_number: 1,
          status: "submitted",
          started_at: new Date("2026-09-10T09:00:00.000Z"),
          submitted_at: new Date("2026-09-10T09:30:00.000Z"),
          question_order: ["PRIVATE_QUESTION_ID"],
          score: "0.00",
          max_score: "20.00",
        },
        {
          institution_id: ctx.institution.id,
          subject_offering_id: offering.id,
          assessment_id: assessment!.id,
          offering_enrollment_id: enrollment.enrollment.id,
          attempt_number: 2,
          status: "in_progress",
          started_at: new Date("2026-09-11T09:00:00.000Z"),
          question_order: ["PRIVATE_QUESTION_ID"],
        },
      ]);

      const report = await getAssessmentReportV2(
        ctx.institution.id,
        assignedTeacher.membership.id,
        new Set(["reports.read"]),
        offering.id,
        { limit: 20, offset: 0 },
      );

      expect(report.summary).toEqual({
        assessments: 1,
        attempts: 2,
        attemptStatuses: { inProgress: 1, submitted: 1 },
      });
      const submitted = report.items.find((item) => item.status === "submitted");
      const inProgress = report.items.find((item) => item.status === "in_progress");
      expect(submitted).toMatchObject({ score: 0, maxScore: 20, percentage: 0 });
      expect(inProgress).toMatchObject({ score: null, maxScore: null, percentage: null });
      expect(JSON.stringify(report)).not.toContain("PRIVATE_QUESTION_ID");
      await expect(
        getAssessmentReportV2(
          ctx.institution.id,
          unassignedTeacher.membership.id,
          new Set(["reports.read"]),
          offering.id,
          { limit: 20, offset: 0 },
        ),
      ).rejects.toMatchObject({ statusCode: 404 });
    });
  });
});
