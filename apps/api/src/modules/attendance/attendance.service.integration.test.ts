import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  academic_cohorts, academic_enrollments, academic_terms, academic_years, application_users,
  institution_memberships, institutions, offering_enrollments,
  scheduled_session_recurrence_exceptions, scheduled_session_recurrence_rules,
  scheduled_session_teachers, scheduled_sessions, subject_offerings, subjects, teaching_assignments,
} from "@education-template/database/schema";
import { attendance_records } from "@education-template/database";
import { attendanceRosterResponseSchema } from "@education-template/shared";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "@education-template/database/tests/helpers";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }));
const { attendanceService } = await import("./attendance.service.js");
const { scheduledSessionService } = await import("../scheduled-sessions/scheduled-session.service.js");
const { offeringEnrollmentService } = await import("../offering-enrollments/offering-enrollment.service.js");

const institutionIds: string[] = [];
beforeAll(() => { db = getTestDb(); });
afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(attendance_records).where(inArray(attendance_records.institution_id, institutionIds));
    await db.delete(scheduled_session_recurrence_exceptions)
      .where(inArray(scheduled_session_recurrence_exceptions.institution_id, institutionIds));
    await db.delete(scheduled_session_teachers).where(inArray(scheduled_session_teachers.institution_id, institutionIds));
    await db.delete(scheduled_sessions).where(inArray(scheduled_sessions.institution_id, institutionIds));
    await db.delete(scheduled_session_recurrence_rules)
      .where(inArray(scheduled_session_recurrence_rules.institution_id, institutionIds));
    await db.delete(teaching_assignments).where(inArray(teaching_assignments.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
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

async function member(institutionId: string, name: string) {
  const [user] = await db.insert(application_users).values({ email: uniqueEmail("attendance-api"), display_name: name, status: "active" }).returning();
  const [membership] = await db.insert(institution_memberships).values({ institution_id: institutionId, user_id: user!.id, status: "active" }).returning();
  return membership!;
}

async function context(label: string) {
  const [institution] = await db.insert(institutions).values({ name: label, slug: `attendance-api-${randomUuid()}` }).returning(); institutionIds.push(institution!.id);
  const recorder = await member(institution!.id, "Recorder");
  const [year] = await db.insert(academic_years).values({ institution_id: institution!.id, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [term] = await db.insert(academic_terms).values({ institution_id: institution!.id, academic_year_id: year!.id, sequence: 1, name: label, start_date: "2026-01-01", end_date: "2026-12-31" }).returning();
  const [cohort] = await db.insert(academic_cohorts).values({ institution_id: institution!.id, academic_year_id: year!.id, name: label }).returning();
  const [subject] = await db.insert(subjects).values({ institution_id: institution!.id, name: label }).returning();
  const [offering] = await db.insert(subject_offerings).values({ institution_id: institution!.id, academic_term_id: term!.id, academic_cohort_id: cohort!.id, subject_id: subject!.id }).returning();
  const [session] = await db.insert(scheduled_sessions).values({ institution_id: institution!.id, subject_offering_id: offering!.id, date: "2026-09-01", start_time: "09:00", end_time: "10:00" }).returning();
  async function enroll(name: string) {
    const membership = await member(institution!.id, name);
    const [academic] = await db.insert(academic_enrollments).values({ institution_id: institution!.id, institution_membership_id: membership.id, academic_cohort_id: cohort!.id }).returning();
    const [enrollment] = await db.insert(offering_enrollments).values({ institution_id: institution!.id, academic_enrollment_id: academic!.id, institution_membership_id: membership.id, subject_offering_id: offering!.id }).returning();
    return { membership, academic: academic!, enrollment: enrollment! };
  }
  return { institution: institution!, recorder, offering: offering!, session: session!, enroll };
}

const broad = (membershipId: string) => ({ callerMembershipId: membershipId, broad: true });

describe("Build 3.4 attendance live service", () => {
  it("returns current unmarked/marked and historical marked once in database display-name order", async () => {
    const value = await context("Roster union"); const zed = await value.enroll("Zed"); const amy = await value.enroll("Amy");
    await attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: zed.enrollment.id, status: "present" },
      { offeringEnrollmentId: amy.enrollment.id, status: "late" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }));
    await db.update(offering_enrollments).set({ status: "withdrawn" }).where(eq(offering_enrollments.id, zed.enrollment.id));
    const roster = await attendanceService.roster(value.institution.id, value.session.id, broad(value.recorder.id), { limit: 50, offset: 0 });
    // Raw SQL returns PostgreSQL timestamptz strings. They must be normalized
    // before the route's strict ISO response validation, including marked rows.
    expect(() => attendanceRosterResponseSchema.parse(roster)).not.toThrow();
    expect(roster.entries.map((row) => [row.student.displayName, row.eligibility, row.status])).toEqual([
      ["Amy", "current", "late"], ["Zed", "historical", "present"],
    ]);
    expect(new Set(roster.entries.map((row) => row.offeringEnrollmentId)).size).toBe(2);
  });

  it("classifies mixed inserts, changes, clears, and no-ops while preserving no-op timestamps", async () => {
    const value = await context("Patch state"); const first = await value.enroll("First"); const second = await value.enroll("Second");
    const created = await attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: first.enrollment.id, status: "present" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }));
    expect(created.changed).toEqual([{ offeringEnrollmentId: first.enrollment.id, status: "present" }]);
    const [before] = await db.select().from(attendance_records).where(eq(attendance_records.offering_enrollment_id, first.enrollment.id));
    const noOp = await attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: first.enrollment.id, status: "present" }, { offeringEnrollmentId: second.enrollment.id, status: null },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }));
    const [after] = await db.select().from(attendance_records).where(eq(attendance_records.offering_enrollment_id, first.enrollment.id));
    expect(noOp.unchangedOfferingEnrollmentIds).toEqual([first.enrollment.id, second.enrollment.id].sort());
    expect(after!.updated_at).toEqual(before!.updated_at);
    const changed = await attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: first.enrollment.id, status: null }, { offeringEnrollmentId: second.enrollment.id, status: "excused" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }));
    expect(changed.clearedOfferingEnrollmentIds).toEqual([first.enrollment.id]);
    expect(changed.changed).toEqual([{ offeringEnrollmentId: second.enrollment.id, status: "excused" }]);
  });

  it("rejects one invalid target atomically and blocks writes after cancellation", async () => {
    const value = await context("Atomic eligibility"); const current = await value.enroll("Current"); const historical = await value.enroll("Historical");
    await db.update(offering_enrollments).set({ status: "completed" }).where(eq(offering_enrollments.id, historical.enrollment.id));
    await expect(attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: current.enrollment.id, status: "present" },
      { offeringEnrollmentId: historical.enrollment.id, status: "absent" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }))).rejects.toMatchObject({ code: "ATTENDANCE_ENROLLMENT_NOT_ELIGIBLE" });
    expect(await db.select().from(attendance_records).where(eq(attendance_records.scheduled_session_id, value.session.id))).toHaveLength(0);
    await db.update(scheduled_sessions).set({ status: "cancelled" }).where(eq(scheduled_sessions.id, value.session.id));
    await expect(attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: current.enrollment.id, status: "present" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }))).rejects.toMatchObject({ code: "ATTENDANCE_SESSION_CANCELLED" });
  });

  it("returns only the caller own bounded history and treats foreign offering filters as empty", async () => {
    const value = await context("Own history"); const student = await value.enroll("Student"); const other = await value.enroll("Other");
    await attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: student.enrollment.id, status: "absent" }, { offeringEnrollmentId: other.enrollment.id, status: "present" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }));
    const own = await attendanceService.ownHistory(value.institution.id, student.membership.id, { limit: 50, offset: 0 });
    expect(own.attendance).toHaveLength(1); expect(own.attendance[0]?.status).toBe("absent");
    const empty = await attendanceService.ownHistory(value.institution.id, student.membership.id,
      { subjectOfferingId: randomUuid(), limit: 50, offset: 0 });
    expect(empty.attendance).toEqual([]);
  });

  it("blocks physical session and offering-enrollment deletion while preserving rows", async () => {
    const value = await context("Delete guards"); const student = await value.enroll("Student");
    await attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: student.enrollment.id, status: "present" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }));
    await expect(scheduledSessionService.deleteScheduledSession(value.session.id, value.institution.id, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })))
      .rejects.toMatchObject({ code: "SCHEDULED_SESSION_HAS_ATTENDANCE" });
    await expect(offeringEnrollmentService.deleteOfferingEnrollment(student.enrollment.id, value.institution.id, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })))
      .rejects.toMatchObject({ code: "OFFERING_ENROLLMENT_HAS_ATTENDANCE" });
    expect(await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, value.session.id))).toHaveLength(1);
    expect(await db.select().from(offering_enrollments).where(eq(offering_enrollments.id, student.enrollment.id))).toHaveLength(1);
  });

  it("blocks generated deletion before tombstone creation when attendance exists", async () => {
    const value = await context("Generated delete guard"); const student = await value.enroll("Student");
    const [rule] = await db.insert(scheduled_session_recurrence_rules).values({ institution_id: value.institution.id,
      subject_offering_id: value.offering.id, idempotency_key: randomUuid(), interval_weeks: 1,
      starts_on: "2026-09-01", occurrence_count: 1, start_time: "09:00", end_time: "10:00",
      generated_occurrence_count: 1 }).returning();
    await db.update(scheduled_sessions).set({ recurrence_rule_id: rule!.id, recurrence_occurrence_date: "2026-09-01" })
      .where(eq(scheduled_sessions.id, value.session.id));
    await attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
      { offeringEnrollmentId: student.enrollment.id, status: "present" },
    ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id }));
    await expect(scheduledSessionService.deleteScheduledSession(value.session.id, value.institution.id, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })))
      .rejects.toMatchObject({ code: "SCHEDULED_SESSION_HAS_ATTENDANCE" });
    expect(await db.select().from(scheduled_session_recurrence_exceptions)
      .where(eq(scheduled_session_recurrence_exceptions.recurrence_rule_id, rule!.id))).toHaveLength(0);
  });

  it("serializes overlapping writes to one current attendance row", async () => {
    const value = await context("Concurrent writes"); const student = await value.enroll("Student");
    const results = await Promise.allSettled([
      attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
        { offeringEnrollmentId: student.enrollment.id, status: "present" },
      ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
      attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
        { offeringEnrollmentId: student.enrollment.id, status: "late" },
      ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
    ]);
    expect(results.every((result) => result.status === "fulfilled")).toBe(true);
    const rows = await db.select().from(attendance_records)
      .where(eq(attendance_records.offering_enrollment_id, student.enrollment.id));
    expect(rows).toHaveLength(1); expect(["present", "late"]).toContain(rows[0]!.status);
  }, 60_000);

  it("serializes attendance write against cancellation into a coherent final state", async () => {
    const value = await context("Write versus cancel"); const student = await value.enroll("Student");
    const [write] = await Promise.allSettled([
      attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
        { offeringEnrollmentId: student.enrollment.id, status: "absent" },
      ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
      scheduledSessionService.updateScheduledSession(value.session.id, value.institution.id, { status: "cancelled" }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
    ]);
    const [session] = await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, value.session.id));
    const rows = await db.select().from(attendance_records)
      .where(eq(attendance_records.scheduled_session_id, value.session.id));
    expect(session!.status).toBe("cancelled");
    if (write.status === "fulfilled") expect(rows).toHaveLength(1);
    else { expect(write.reason).toMatchObject({ code: "ATTENDANCE_SESSION_CANCELLED" }); expect(rows).toHaveLength(0); }
  }, 60_000);

  it("serializes attendance write against physical session deletion", async () => {
    const value = await context("Write versus session delete"); const student = await value.enroll("Student");
    const [write, remove] = await Promise.allSettled([
      attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
        { offeringEnrollmentId: student.enrollment.id, status: "excused" },
      ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
      scheduledSessionService.deleteScheduledSession(value.session.id, value.institution.id, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
    ]);
    const sessions = await db.select().from(scheduled_sessions).where(eq(scheduled_sessions.id, value.session.id));
    const rows = await db.select().from(attendance_records)
      .where(eq(attendance_records.scheduled_session_id, value.session.id));
    if (remove.status === "fulfilled") {
      expect(write.status).toBe("rejected"); expect(sessions).toHaveLength(0); expect(rows).toHaveLength(0);
    } else {
      expect(write.status).toBe("fulfilled"); expect(remove.reason).toMatchObject({ code: "SCHEDULED_SESSION_HAS_ATTENDANCE" });
      expect(sessions).toHaveLength(1); expect(rows).toHaveLength(1);
    }
  }, 60_000);

  it("serializes attendance write against offering-enrollment deletion", async () => {
    const value = await context("Write versus enrollment delete"); const student = await value.enroll("Student");
    const [write, remove] = await Promise.allSettled([
      attendanceService.update(value.institution.id, value.session.id, broad(value.recorder.id), { entries: [
        { offeringEnrollmentId: student.enrollment.id, status: "present" },
      ] }, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
      offeringEnrollmentService.deleteOfferingEnrollment(student.enrollment.id, value.institution.id, createTestActor({ institutionId: value.institution.id, actorMembershipId: value.recorder.id })),
    ]);
    const enrollments = await db.select().from(offering_enrollments)
      .where(eq(offering_enrollments.id, student.enrollment.id));
    const rows = await db.select().from(attendance_records)
      .where(eq(attendance_records.offering_enrollment_id, student.enrollment.id));
    if (remove.status === "fulfilled") {
      expect(write.status).toBe("rejected"); expect(enrollments).toHaveLength(0); expect(rows).toHaveLength(0);
    } else {
      expect(write.status).toBe("fulfilled"); expect(remove.reason).toMatchObject({ code: "OFFERING_ENROLLMENT_HAS_ATTENDANCE" });
      expect(enrollments).toHaveLength(1); expect(rows).toHaveLength(1);
    }
  }, 60_000);

  it("enforces teacher link plus current TeachingAssignment while broad scope bypasses resource checks", async () => {
    const value = await context("Resource policy"); const teacher = await member(value.institution.id, "Teacher");
    await expect(attendanceService.roster(value.institution.id, value.session.id,
      { callerMembershipId: teacher.id, broad: false }, { limit: 50, offset: 0 }))
      .rejects.toMatchObject({ code: "ATTENDANCE_SESSION_NOT_FOUND" });
    await db.insert(scheduled_session_teachers).values({ institution_id: value.institution.id,
      scheduled_session_id: value.session.id, institution_membership_id: teacher.id });
    await expect(attendanceService.roster(value.institution.id, value.session.id,
      { callerMembershipId: teacher.id, broad: false }, { limit: 50, offset: 0 }))
      .rejects.toMatchObject({ code: "ATTENDANCE_SESSION_NOT_FOUND" });
    await db.insert(teaching_assignments).values({ institution_id: value.institution.id,
      subject_offering_id: value.offering.id, institution_membership_id: teacher.id });
    await expect(attendanceService.roster(value.institution.id, value.session.id,
      { callerMembershipId: teacher.id, broad: false }, { limit: 50, offset: 0 })).resolves.toMatchObject({ canWrite: true });
  });
});
