import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { AssessmentNotEligibleError } from "./assessment-errors.js";
import type { OfferingSummaryRow } from "./assessment.repository.js";

export interface EligibilityContext {
  offering: OfferingSummaryRow;
  oe: { id: string; status: string };
  ae: { id: string; status: string };
  im: { id: string; status: string };
}

export const contextHandlers = {
  async loadStudentContext(
    db: DbExecutor,
    institutionId: string,
    assessmentId: string,
    callerMembershipId: string,
  ): Promise<EligibilityContext> {
    const rows = await db.execute<Record<string, unknown>>(sql`
      SELECT
        so.id as offering_id, so.institution_id as offering_institution_id,
        subj.id as subject_id, subj.name as subject_name, subj.code as subject_code,
        coh.id as cohort_id, coh.name as cohort_name,
        term.id as term_id, term.name as term_name,
        yr.id as year_id, yr.name as year_name,
        so.status as offering_status,
        subj.status as subject_status,
        term.status as term_status,
        yr.status as year_status,
        coh.status as cohort_status,
        oe.id as oe_id, oe.status as oe_status,
        ae.id as ae_id, ae.status as ae_status,
        im.id as im_id, im.status as im_status
      FROM offering_enrollments oe
      INNER JOIN academic_enrollments ae
        ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id
      INNER JOIN institution_memberships im
        ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
      INNER JOIN subject_offerings so
        ON so.institution_id = oe.institution_id AND so.id = oe.subject_offering_id
      INNER JOIN subjects subj ON subj.institution_id = so.institution_id AND subj.id = so.subject_id
      INNER JOIN academic_cohorts coh ON coh.institution_id = so.institution_id AND coh.id = so.academic_cohort_id
      INNER JOIN academic_terms term ON term.institution_id = so.institution_id AND term.id = so.academic_term_id
      INNER JOIN academic_years yr ON yr.institution_id = term.institution_id AND yr.id = term.academic_year_id
      INNER JOIN assessments a
        ON a.institution_id = so.institution_id AND a.subject_offering_id = so.id
      WHERE oe.institution_id = ${institutionId}
        AND oe.institution_membership_id = ${callerMembershipId}
        AND a.id = ${assessmentId}
        AND oe.status = 'active'
        AND ae.status = 'active'
        AND im.status = 'active'
        AND so.status = 'active'
        AND subj.status = 'active'
        AND term.status = 'active'
        AND yr.status = 'active'
        AND coh.status = 'active'
      LIMIT 1
    `);
    const row = rows[0];
    if (!row) throw new AssessmentNotEligibleError();
    return {
      offering: row as unknown as OfferingSummaryRow,
      oe: { id: row.oe_id as string, status: row.oe_status as string },
      ae: { id: row.ae_id as string, status: row.ae_status as string },
      im: { id: row.im_id as string, status: row.im_status as string },
    };
  },
};
