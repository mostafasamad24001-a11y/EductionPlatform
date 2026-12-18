import { sql } from "drizzle-orm";
import type { AssignmentOfferingDiscoveryQuery } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { AssignmentAccessPolicy } from "./assignment-policy.js";
import type { OfferingContext } from "./assignment.repository.js";

export const assignmentDiscoveryRepository = {
  async list(db: DbExecutor, institutionId: string, policy: AssignmentAccessPolicy,
    query: AssignmentOfferingDiscoveryQuery): Promise<OfferingContext[]> {
    const q = query.q ? `%${query.q}%` : null;
    return db.execute<OfferingContext>(sql`SELECT so.id AS "subjectOfferingId", i.timezone,
      sub.id AS "subjectId", sub.name AS "subjectName", sub.code AS "subjectCode",
      c.id AS "cohortId", c.name AS "cohortName", t.id AS "termId", t.name AS "termName",
      y.id AS "yearId", y.name AS "yearName"
      FROM subject_offerings so JOIN institutions i ON i.id=so.institution_id
      JOIN subjects sub ON sub.institution_id=so.institution_id AND sub.id=so.subject_id
      JOIN academic_terms t ON t.institution_id=so.institution_id AND t.id=so.academic_term_id
      JOIN academic_years y ON y.institution_id=t.institution_id AND y.id=t.academic_year_id
      JOIN academic_cohorts c ON c.institution_id=so.institution_id AND c.id=so.academic_cohort_id
      WHERE so.institution_id=${institutionId} AND so.status='active' AND sub.status='active'
        AND t.status='active' AND y.status='active' AND c.status='active'
        AND (${policy.broad} OR EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.institution_id=so.institution_id
          AND ta.subject_offering_id=so.id AND ta.institution_membership_id=${policy.callerMembershipId}))
        AND (${q}::text IS NULL OR sub.name ILIKE ${q} OR sub.code ILIKE ${q} OR c.name ILIKE ${q})
      ORDER BY sub.name ASC, c.name ASC, t.name ASC, so.id ASC
      LIMIT ${query.limit + 1} OFFSET ${query.offset}`);
  },
};

