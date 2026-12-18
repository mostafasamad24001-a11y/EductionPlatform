import { and, eq, sql } from "drizzle-orm";
import { assignments, assignment_submissions, teaching_assignments } from "@education-template/database";
import type { NewAssignment } from "@education-template/database";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { AssignmentAccessPolicy } from "./assignment-policy.js";

export interface OfferingContext extends Record<string, unknown> {
  subjectOfferingId: string; timezone: string; subjectId: string; subjectName: string; subjectCode: string | null;
  cohortId: string; cohortName: string; termId: string; termName: string; yearId: string; yearName: string;
  offeringStatus: string; subjectStatus: string; cohortStatus: string; termStatus: string; yearStatus: string;
}
export interface AssignmentContext extends OfferingContext {
  assignmentId: string; title: string; instructions: string | null; status: "draft" | "published" | "archived";
  opensAt: Date | null; dueAt: Date | null; closesAt: Date | null;
  createdByMembershipId: string; createdByName: string | null; createdByAvatar: string | null;
  updatedByMembershipId: string; updatedByName: string | null; updatedByAvatar: string | null;
  createdAt: Date; updatedAt: Date;
}
const date = (value: Date | string | null): Date | null => value === null ? null : value instanceof Date ? value : new Date(value);
function normalizeContext(row: AssignmentContext): AssignmentContext {
  return { ...row, opensAt: date(row.opensAt), dueAt: date(row.dueAt), closesAt: date(row.closesAt),
    createdAt: date(row.createdAt)!, updatedAt: date(row.updatedAt)! };
}

const offeringSelect = sql`
  so.id AS "subjectOfferingId", i.timezone, sub.id AS "subjectId", sub.name AS "subjectName", sub.code AS "subjectCode",
  c.id AS "cohortId", c.name AS "cohortName", t.id AS "termId", t.name AS "termName",
  y.id AS "yearId", y.name AS "yearName", so.status AS "offeringStatus", sub.status AS "subjectStatus",
  c.status AS "cohortStatus", t.status AS "termStatus", y.status AS "yearStatus"`;
const offeringJoins = sql`
  JOIN institutions i ON i.id=so.institution_id
  JOIN subjects sub ON sub.institution_id=so.institution_id AND sub.id=so.subject_id
  JOIN academic_terms t ON t.institution_id=so.institution_id AND t.id=so.academic_term_id
  JOIN academic_years y ON y.institution_id=t.institution_id AND y.id=t.academic_year_id
  JOIN academic_cohorts c ON c.institution_id=so.institution_id AND c.id=so.academic_cohort_id`;

export const assignmentRepository = {
  async lockOffering(db: DbExecutor, institutionId: string, offeringId: string) {
    const rows = await db.execute<OfferingContext>(sql`SELECT ${offeringSelect} FROM subject_offerings so
      ${offeringJoins} WHERE so.institution_id=${institutionId} AND so.id=${offeringId}
      FOR SHARE OF so`);
    return rows[0] ?? null;
  },
  async lockTeachingAssignment(db: DbExecutor, institutionId: string, offeringId: string, membershipId: string) {
    const rows = await db.select({ id: teaching_assignments.id }).from(teaching_assignments).where(and(
      eq(teaching_assignments.institution_id, institutionId), eq(teaching_assignments.subject_offering_id, offeringId),
      eq(teaching_assignments.institution_membership_id, membershipId),
    )).limit(1).for("share");
    return rows[0] ?? null;
  },
  async getContext(db: DbExecutor, institutionId: string, assignmentId: string,
    policy: AssignmentAccessPolicy, lock = false): Promise<AssignmentContext | null> {
    const lockSql = lock ? sql.raw("FOR UPDATE OF a") : sql.raw("");
    const rows = await db.execute<AssignmentContext>(sql`SELECT a.id AS "assignmentId", ${offeringSelect}, a.title, a.instructions,
      a.status, a.opens_at AS "opensAt", a.due_at AS "dueAt", a.closes_at AS "closesAt",
      a.created_by_membership_id AS "createdByMembershipId", cu.display_name AS "createdByName",
      cu.avatar_url AS "createdByAvatar", a.updated_by_membership_id AS "updatedByMembershipId",
      uu.display_name AS "updatedByName", uu.avatar_url AS "updatedByAvatar",
      a.created_at AS "createdAt", a.updated_at AS "updatedAt"
      FROM assignments a JOIN subject_offerings so ON so.institution_id=a.institution_id AND so.id=a.subject_offering_id
      ${offeringJoins}
      JOIN institution_memberships cm ON cm.institution_id=a.institution_id AND cm.id=a.created_by_membership_id
      JOIN application_users cu ON cu.id=cm.user_id
      JOIN institution_memberships um ON um.institution_id=a.institution_id AND um.id=a.updated_by_membership_id
      JOIN application_users uu ON uu.id=um.user_id
      WHERE a.institution_id=${institutionId} AND a.id=${assignmentId} AND (${policy.broad} OR EXISTS (
        SELECT 1 FROM teaching_assignments ta WHERE ta.institution_id=a.institution_id
          AND ta.subject_offering_id=a.subject_offering_id AND ta.institution_membership_id=${policy.callerMembershipId}))
      ${lockSql}`);
    return rows[0] ? normalizeContext(rows[0]) : null;
  },
  async create(db: DbExecutor, value: NewAssignment) {
    const rows = await db.insert(assignments).values(value).returning({ id: assignments.id });
    return rows[0]!.id;
  },
  async update(db: DbExecutor, institutionId: string, id: string, values: Partial<NewAssignment>) {
    await db.update(assignments).set(values).where(and(eq(assignments.institution_id, institutionId), eq(assignments.id, id)));
  },
  async remove(db: DbExecutor, institutionId: string, id: string) {
    await db.delete(assignments).where(and(eq(assignments.institution_id, institutionId), eq(assignments.id, id)));
  },
  async hasSubmissions(db: DbExecutor, institutionId: string, id: string) {
    const rows = await db.select({ id: assignment_submissions.id }).from(assignment_submissions).where(and(
      eq(assignment_submissions.institution_id, institutionId), eq(assignment_submissions.assignment_id, id),
    )).limit(1);
    return rows.length > 0;
  },
  async existsForOffering(db: DbExecutor, institutionId: string, offeringId: string) {
    const rows = await db.select({ id: assignments.id }).from(assignments).where(and(
      eq(assignments.institution_id, institutionId), eq(assignments.subject_offering_id, offeringId),
    )).limit(1);
    return rows.length > 0;
  },
};

