import { eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  assessment_attempts,
  offering_enrollments,
  academic_enrollments,
  subject_offerings,
  institution_memberships,
  academic_cohorts,
  academic_terms,
  academic_years,
  subjects,
  teaching_assignments,
  application_users,
} from "@education-template/database/schema";

export interface AttemptRowFull extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  assessment_id: string;
  offering_enrollment_id: string;
  attempt_number: number;
  status: "in_progress" | "submitted";
  started_at: Date;
  expires_at: Date | null;
  submitted_at: Date | null;
  question_order: string[];
  score: string | null;
  max_score: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface StudentContextRow extends Record<string, unknown> {
  attempt_id: string | null;
  status: "in_progress" | "submitted" | null;
  attempt_number: number | null;
  started_at: Date | null;
  expires_at: Date | null;
  submitted_at: Date | null;
  score: string | null;
  max_score: string | null;
  question_order: string[] | null;
  oe_id: string;
  oe_status: string;
  ae_id: string;
  ae_status: string;
  im_id: string;
  im_status: string;
  offering_id: string;
  offering_status: string;
  subject_status: string;
  term_status: string;
  year_status: string;
  cohort_status: string;
}

export const attemptRepository = {
  async lockForShare(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    offeringEnrollmentId: string,
  ): Promise<AttemptRowFull | null> {
    const rows = await db.execute<AttemptRowFull>(sql`
      SELECT * FROM ${assessment_attempts}
      WHERE institution_id = ${institutionId}
        AND assessment_id = ${assessmentId}
        AND offering_enrollment_id = ${offeringEnrollmentId}
        AND status = 'in_progress'
      FOR SHARE
      LIMIT 1
    `);
    return rows[0] ?? null;
  },

  async lockByIdForOwner(
    db: DbExecutor,
    institutionId: string,
    attemptId: string,
    callerMembershipId: string,
  ): Promise<AttemptRowFull | null> {
    const rows = await db.execute<AttemptRowFull>(sql`
      SELECT a.* FROM ${assessment_attempts} a
      INNER JOIN ${offering_enrollments} oe
        ON oe.institution_id = a.institution_id
       AND oe.subject_offering_id = a.subject_offering_id
       AND oe.id = a.offering_enrollment_id
      WHERE a.institution_id = ${institutionId}
        AND a.id = ${attemptId}
        AND oe.institution_membership_id = ${callerMembershipId}
      FOR UPDATE OF a
      LIMIT 1
    `);
    return rows[0] ?? null;
  },

  async findById(
    db: DbExecutor,
    institutionId: string,
    attemptId: string,
  ): Promise<AttemptRowFull | null> {
    const rows = await db.execute<AttemptRowFull>(sql`
      SELECT * FROM ${assessment_attempts}
      WHERE institution_id = ${institutionId} AND id = ${attemptId}
      LIMIT 1
    `);
    return rows[0] ?? null;
  },

  async findByIdWithOwner(
    db: DbExecutor,
    institutionId: string,
    attemptId: string,
    callerMembershipId: string,
  ): Promise<AttemptRowFull | null> {
    const rows = await db.execute<AttemptRowFull>(sql`
      SELECT a.* FROM ${assessment_attempts} a
      INNER JOIN ${offering_enrollments} oe
        ON oe.institution_id = a.institution_id
       AND oe.subject_offering_id = a.subject_offering_id
       AND oe.id = a.offering_enrollment_id
      WHERE a.institution_id = ${institutionId}
        AND a.id = ${attemptId}
        AND oe.institution_membership_id = ${callerMembershipId}
      LIMIT 1
    `);
    return rows[0] ?? null;
  },

  async listForStudentAssessment(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    callerMembershipId: string,
  ): Promise<AttemptRowFull[]> {
    return db.execute<AttemptRowFull>(sql`
      SELECT a.* FROM ${assessment_attempts} a
      INNER JOIN ${offering_enrollments} oe
        ON oe.institution_id = a.institution_id
       AND oe.subject_offering_id = a.subject_offering_id
       AND oe.id = a.offering_enrollment_id
      WHERE a.institution_id = ${institutionId}
        AND a.assessment_id = ${assessmentId}
        AND oe.institution_membership_id = ${callerMembershipId}
      ORDER BY a.attempt_number DESC
    `);
  },

  async listRoster(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    limit: number,
    offset: number,
    callerMembershipId: string,
    broad: boolean,
  ): Promise<AttemptRowFull[]> {
    const policyClause = broad
      ? sql``
      : sql`AND EXISTS (
          SELECT 1 FROM ${teaching_assignments} ta
          WHERE ta.institution_id = a.institution_id
            AND ta.subject_offering_id = a.subject_offering_id
            AND ta.institution_membership_id = ${callerMembershipId}
)`;
    return db.execute<AttemptRowFull>(sql`
      SELECT a.* FROM ${assessment_attempts} a
      WHERE a.institution_id = ${institutionId}
        AND a.assessment_id = ${assessmentId}
        ${policyClause}
      ORDER BY
        (SELECT au.display_name FROM ${offering_enrollments} oe
         INNER JOIN ${institution_memberships} im ON im.id = oe.institution_membership_id
         INNER JOIN ${application_users} au ON au.id = im.user_id
         WHERE oe.id = a.offering_enrollment_id) ASC NULLS LAST,
        (SELECT oe.institution_membership_id FROM ${offering_enrollments} oe
         WHERE oe.id = a.offering_enrollment_id) ASC,
        a.attempt_number DESC
      LIMIT ${limit + 1} OFFSET ${offset}
    `);
  },

  async countAttemptsForAssessment(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
  ): Promise<number> {
    const rows = await db.execute<{ c: number }>(sql`
      SELECT COUNT(*)::int as c FROM ${assessment_attempts}
      WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId}
    `);
    return rows[0]?.c ?? 0;
  },

  async insert(
    db: DbExecutor,
    value: typeof assessment_attempts.$inferInsert,
  ): Promise<AttemptRowFull> {
    const rows = await db.insert(assessment_attempts).values(value).returning();
    return rows[0] as unknown as AttemptRowFull;
  },

  async markSubmitted(
    db: DbExecutor,
    attemptId: string,
    submittedAt: Date,
    score: string,
    maxScore: string,
  ): Promise<AttemptRowFull | null> {
    const rows = await db
      .update(assessment_attempts)
      .set({ status: "submitted", submitted_at: submittedAt, score, max_score: maxScore })
      .where(eq(assessment_attempts.id, attemptId))
      .returning();
    return (rows[0] as unknown as AttemptRowFull) ?? null;
  },

  async getStudentContext(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    callerMembershipId: string,
  ): Promise<StudentContextRow | null> {
    const rows = await db.execute<StudentContextRow>(sql`
      SELECT
        a.id as attempt_id, a.status, a.attempt_number, a.started_at, a.expires_at,
        a.submitted_at, a.score, a.max_score, a.question_order,
        oe.id as oe_id, oe.status as oe_status,
        ae.id as ae_id, ae.status as ae_status,
        im.id as im_id, im.status as im_status,
        so.id as offering_id, so.status as offering_status,
        subj.status as subject_status,
        term.status as term_status,
        yr.status as year_status,
        coh.status as cohort_status
      FROM ${offering_enrollments} oe
      INNER JOIN ${academic_enrollments} ae
        ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id
      INNER JOIN ${institution_memberships} im
        ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
      INNER JOIN ${subject_offerings} so
        ON so.institution_id = oe.institution_id AND so.id = oe.subject_offering_id
      INNER JOIN ${subjects} subj ON subj.institution_id = so.institution_id AND subj.id = so.subject_id
      INNER JOIN ${academic_cohorts} coh ON coh.institution_id = so.institution_id AND coh.id = so.academic_cohort_id
      INNER JOIN ${academic_terms} term ON term.institution_id = so.institution_id AND term.id = so.academic_term_id
      INNER JOIN ${academic_years} yr ON yr.institution_id = term.institution_id AND yr.id = term.academic_year_id
      LEFT JOIN ${assessment_attempts} a
        ON a.institution_id = oe.institution_id
       AND a.assessment_id = ${assessmentId}
       AND a.offering_enrollment_id = oe.id
      WHERE oe.institution_id = ${institutionId}
        AND oe.institution_membership_id = ${callerMembershipId}
        AND so.id = (SELECT subject_offering_id FROM ${assessment_attempts} WHERE assessment_id = ${assessmentId} LIMIT 1)
      LIMIT 1
    `);
    return rows[0] ?? null;
  },
};

