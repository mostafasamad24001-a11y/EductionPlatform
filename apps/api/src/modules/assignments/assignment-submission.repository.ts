import { and, eq, sql } from "drizzle-orm";
import { assignment_submissions, offering_enrollments } from "@education-template/database";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { AssignmentContext } from "./assignment.repository.js";

export interface StudentAssignmentContext extends AssignmentContext {
  offeringEnrollmentId: string; currentEligible: boolean; submissionId: string | null;
  textContent: string | null; submittedAt: Date | null; submissionCreatedAt: Date | null;
  submissionUpdatedAt: Date | null;
}
export interface SubmissionRow {
  id: string; textContent: string; submittedAt: Date; createdAt: Date; updatedAt: Date;
}
const date = (value: Date | string | null): Date | null => value === null ? null : value instanceof Date ? value : new Date(value);
function normalizeStudent(row: StudentAssignmentContext): StudentAssignmentContext { return { ...row,
  opensAt: date(row.opensAt), dueAt: date(row.dueAt), closesAt: date(row.closesAt),
  createdAt: date(row.createdAt)!, updatedAt: date(row.updatedAt)!, submittedAt: date(row.submittedAt),
  submissionCreatedAt: date(row.submissionCreatedAt), submissionUpdatedAt: date(row.submissionUpdatedAt) } }

const studentSql = (institutionId: string, assignmentId: string, membershipId: string, lock: boolean) => sql`
  SELECT a.id AS "assignmentId", so.id AS "subjectOfferingId", i.timezone,
    sub.id AS "subjectId", sub.name AS "subjectName", sub.code AS "subjectCode",
    c.id AS "cohortId", c.name AS "cohortName", t.id AS "termId", t.name AS "termName",
    y.id AS "yearId", y.name AS "yearName", a.title, a.instructions, a.status,
    a.opens_at AS "opensAt", a.due_at AS "dueAt", a.closes_at AS "closesAt",
    a.created_by_membership_id AS "createdByMembershipId", cu.display_name AS "createdByName",
    cu.avatar_url AS "createdByAvatar", a.updated_by_membership_id AS "updatedByMembershipId",
    uu.display_name AS "updatedByName", uu.avatar_url AS "updatedByAvatar", a.created_at AS "createdAt",
    a.updated_at AS "updatedAt", oe.id AS "offeringEnrollmentId",
    (oe.status='active' AND ae.status='active' AND student.status='active' AND so.status='active'
      AND sub.status='active' AND t.status='active' AND y.status='active' AND c.status='active') AS "currentEligible",
    s.id AS "submissionId", s.text_content AS "textContent", s.submitted_at AS "submittedAt",
    s.created_at AS "submissionCreatedAt", s.updated_at AS "submissionUpdatedAt"
  FROM assignments a
  JOIN subject_offerings so ON so.institution_id=a.institution_id AND so.id=a.subject_offering_id
  JOIN institutions i ON i.id=a.institution_id
  JOIN subjects sub ON sub.institution_id=so.institution_id AND sub.id=so.subject_id
  JOIN academic_terms t ON t.institution_id=so.institution_id AND t.id=so.academic_term_id
  JOIN academic_years y ON y.institution_id=t.institution_id AND y.id=t.academic_year_id
  JOIN academic_cohorts c ON c.institution_id=so.institution_id AND c.id=so.academic_cohort_id
  JOIN offering_enrollments oe ON oe.institution_id=a.institution_id AND oe.subject_offering_id=a.subject_offering_id
  JOIN academic_enrollments ae ON ae.institution_id=oe.institution_id AND ae.id=oe.academic_enrollment_id
  JOIN institution_memberships student ON student.institution_id=oe.institution_id AND student.id=oe.institution_membership_id
  JOIN institution_memberships cm ON cm.institution_id=a.institution_id AND cm.id=a.created_by_membership_id
  JOIN application_users cu ON cu.id=cm.user_id
  JOIN institution_memberships um ON um.institution_id=a.institution_id AND um.id=a.updated_by_membership_id
  JOIN application_users uu ON uu.id=um.user_id
  LEFT JOIN assignment_submissions s ON s.institution_id=a.institution_id AND s.assignment_id=a.id
    AND s.offering_enrollment_id=oe.id
  WHERE a.institution_id=${institutionId} AND a.id=${assignmentId}
    AND oe.institution_membership_id=${membershipId} AND a.status IN ('published','archived')
    AND (oe.status IN ('active','completed') OR (oe.status='withdrawn' AND s.id IS NOT NULL))
    AND (ae.status IN ('active','completed') OR s.id IS NOT NULL)
  ${lock ? sql.raw("FOR UPDATE OF a") : sql.raw("")}`;

export const assignmentSubmissionRepository = {
  async findStudentContext(db: DbExecutor, institutionId: string, assignmentId: string, membershipId: string,
    lock = false): Promise<StudentAssignmentContext | null> {
    const rows = await db.execute<StudentAssignmentContext>(studentSql(institutionId, assignmentId, membershipId, lock));
    return rows[0] ? normalizeStudent(rows[0]) : null;
  },
  async lockEnrollment(db: DbExecutor, institutionId: string, enrollmentId: string) {
    const rows = await db.select({ id: offering_enrollments.id }).from(offering_enrollments).where(and(
      eq(offering_enrollments.institution_id, institutionId), eq(offering_enrollments.id, enrollmentId),
    )).limit(1).for("update");
    return rows[0] ?? null;
  },
  async find(db: DbExecutor, institutionId: string, assignmentId: string, enrollmentId: string) {
    const rows = await db.select({ id: assignment_submissions.id, textContent: assignment_submissions.text_content,
      submittedAt: assignment_submissions.submitted_at, createdAt: assignment_submissions.created_at,
      updatedAt: assignment_submissions.updated_at }).from(assignment_submissions).where(and(
      eq(assignment_submissions.institution_id, institutionId), eq(assignment_submissions.assignment_id, assignmentId),
      eq(assignment_submissions.offering_enrollment_id, enrollmentId),
    )).limit(1);
    return rows[0] ?? null;
  },
  async insert(db: DbExecutor, value: typeof assignment_submissions.$inferInsert): Promise<SubmissionRow> {
    const rows = await db.insert(assignment_submissions).values(value).returning({ id: assignment_submissions.id,
      textContent: assignment_submissions.text_content, submittedAt: assignment_submissions.submitted_at,
      createdAt: assignment_submissions.created_at, updatedAt: assignment_submissions.updated_at });
    return rows[0]!;
  },
  async update(db: DbExecutor, institutionId: string, id: string, textContent: string, now: Date): Promise<SubmissionRow> {
    const rows = await db.update(assignment_submissions).set({ text_content: textContent, submitted_at: now, updated_at: now })
      .where(and(eq(assignment_submissions.institution_id, institutionId), eq(assignment_submissions.id, id)))
      .returning({ id: assignment_submissions.id, textContent: assignment_submissions.text_content,
        submittedAt: assignment_submissions.submitted_at, createdAt: assignment_submissions.created_at,
        updatedAt: assignment_submissions.updated_at });
    return rows[0]!;
  },
  async existsForOfferingEnrollment(db: DbExecutor, institutionId: string, enrollmentId: string) {
    const rows = await db.select({ id: assignment_submissions.id }).from(assignment_submissions).where(and(
      eq(assignment_submissions.institution_id, institutionId), eq(assignment_submissions.offering_enrollment_id, enrollmentId),
    )).limit(1);
    return rows.length > 0;
  },
};

