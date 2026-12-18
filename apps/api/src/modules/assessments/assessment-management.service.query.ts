import { sql } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import { teaching_assignments } from "@education-template/database/schema";
import type {
  ListManagerAssessmentsQuery,
  AssessmentOfferingDiscoveryQuery,
} from "@education-template/shared";
import { resolveAssessmentAccessPolicy } from "./assessment-policy.js";

export const queryHandlers = {
  async list(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    query: ListManagerAssessmentsQuery,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 20;
    const filters: ReturnType<typeof sql>[] = [sql`a.institution_id = ${institutionId}`];
    if (query.status) filters.push(sql`a.status = ${query.status}`);
    if (query.subjectOfferingId) filters.push(sql`a.subject_offering_id = ${query.subjectOfferingId}`);
    if (query.q) filters.push(sql`a.title ILIKE ${"%" + query.q + "%"}`);
    if (!policy.broad) {
      filters.push(sql`EXISTS (
        SELECT 1 FROM ${teaching_assignments} ta
        WHERE ta.institution_id = a.institution_id
          AND ta.subject_offering_id = a.subject_offering_id
          AND ta.institution_membership_id = ${callerMembershipId}
      )`);
    }
    const whereClause = sql.join(filters, sql` AND `);
    const rows = await db.execute<Record<string, unknown>>(sql`
      SELECT
        a.*,
        subj.id as subject_id, subj.name as subject_name, subj.code as subject_code,
        coh.id as cohort_id, coh.name as cohort_name,
        term.id as term_id, term.name as term_name,
        yr.id as year_id, yr.name as year_name,
        so.status as offering_status,
        subj.status as subject_status,
        term.status as term_status,
        yr.status as year_status,
        coh.status as cohort_status,
        (SELECT COUNT(*)::int FROM assessment_attempts aa
           WHERE aa.institution_id = a.institution_id AND aa.assessment_id = a.id) as attempt_count
      FROM assessments a
      INNER JOIN subject_offerings so ON so.institution_id = a.institution_id AND so.id = a.subject_offering_id
      INNER JOIN subjects subj ON subj.institution_id = so.institution_id AND subj.id = so.subject_id
      INNER JOIN academic_cohorts coh ON coh.institution_id = so.institution_id AND coh.id = so.academic_cohort_id
      INNER JOIN academic_terms term ON term.institution_id = so.institution_id AND term.id = so.academic_term_id
      INNER JOIN academic_years yr ON yr.institution_id = term.institution_id AND yr.id = term.academic_year_id
      WHERE ${whereClause}
      ORDER BY a.created_at DESC, a.id DESC
      LIMIT ${limit + 1} OFFSET ${offset}
    `);
    const hasMore = rows.length > limit;
    return { rows: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },

  async discovery(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    query: AssessmentOfferingDiscoveryQuery,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 50;
    const conditions: ReturnType<typeof sql>[] = [
      sql`so.institution_id = ${institutionId}`,
      sql`so.status = 'active'`,
      sql`subj.status = 'active'`,
      sql`term.status = 'active'`,
      sql`yr.status = 'active'`,
      sql`coh.status = 'active'`,
    ];
    if (query.q) {
      conditions.push(sql`(subj.name ILIKE ${"%" + query.q + "%"} OR coh.name ILIKE ${"%" + query.q + "%"})`);
    }
    if (!policy.broad) {
      conditions.push(sql`EXISTS (
        SELECT 1 FROM ${teaching_assignments} ta
        WHERE ta.institution_id = so.institution_id
          AND ta.subject_offering_id = so.id
          AND ta.institution_membership_id = ${callerMembershipId}
      )`);
    }
    const whereClause = sql.join(conditions, sql` AND `);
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
        coh.status as cohort_status
      FROM subject_offerings so
      INNER JOIN subjects subj ON subj.institution_id = so.institution_id AND subj.id = so.subject_id
      INNER JOIN academic_cohorts coh ON coh.institution_id = so.institution_id AND coh.id = so.academic_cohort_id
      INNER JOIN academic_terms term ON term.institution_id = so.institution_id AND term.id = so.academic_term_id
      INNER JOIN academic_years yr ON yr.institution_id = term.institution_id AND yr.id = term.academic_year_id
      WHERE ${whereClause}
      ORDER BY subj.name ASC, coh.name ASC
      LIMIT ${limit + 1} OFFSET ${offset}
    `);
    const hasMore = rows.length > limit;
    return { rows: hasMore ? rows.slice(0, limit) : rows, hasMore };
  },
};
