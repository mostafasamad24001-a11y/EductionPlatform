import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";

export interface OfferingRow extends Record<string, unknown> {
  offering_id: string;
  subject_name: string;
  term_name: string;
  academic_year_id: string;
  academic_year_name: string;
  offering_status: "active" | "archived";
}

export interface ReportOfferingContextRow extends Record<string, unknown> {
  offering_id: string;
  subject_name: string;
  offering_status: "active" | "archived";
  term_id: string;
  term_name: string;
  term_start_date: string;
  term_end_date: string;
  academic_year_id: string;
  academic_year_name: string;
  academic_year_start_date: string;
  academic_year_end_date: string;
  is_institution_default_year: boolean;
  timezone: string;
}

/**
 * Resolves report resource scope and the academic context in one tenant-bound
 * query. Limited staff only receive a row for an offering they currently
 * manage; callers must not query report data until this resolver succeeds.
 */
export async function findAccessibleReportOfferingContext(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  callerMembershipId: string,
  broad: boolean,
): Promise<ReportOfferingContextRow | null> {
  const rows = await db.execute<ReportOfferingContextRow>(sql`
    SELECT
      o.id AS offering_id,
      s.name AS subject_name,
      o.status AS offering_status,
      t.id AS term_id,
      t.name AS term_name,
      t.start_date AS term_start_date,
      t.end_date AS term_end_date,
      ay.id AS academic_year_id,
      ay.name AS academic_year_name,
      ay.start_date AS academic_year_start_date,
      ay.end_date AS academic_year_end_date,
      COALESCE(ic.default_academic_year_id = ay.id, false) AS is_institution_default_year,
      i.timezone
    FROM subject_offerings o
    JOIN subjects s
      ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t
      ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    JOIN academic_years ay
      ON ay.id = t.academic_year_id AND ay.institution_id = t.institution_id
    JOIN institutions i ON i.id = o.institution_id
    LEFT JOIN institution_configs ic ON ic.institution_id = o.institution_id
    WHERE o.institution_id = ${institutionId}
      AND o.id = ${subjectOfferingId}
      AND (
        ${broad}
        OR EXISTS (
          SELECT 1
          FROM teaching_assignments ta
          WHERE ta.institution_id = o.institution_id
            AND ta.subject_offering_id = o.id
            AND ta.institution_membership_id = ${callerMembershipId}
        )
      )
    LIMIT 1
  `);
  return rows[0] ?? null;
}

/** Student reports can resolve only offerings with the caller's own active enrollment. */
export async function findAccessibleStudentReportOfferingContext(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  studentMembershipId: string,
): Promise<ReportOfferingContextRow | null> {
  const rows = await db.execute<ReportOfferingContextRow>(sql`
    SELECT
      o.id AS offering_id,
      s.name AS subject_name,
      o.status AS offering_status,
      t.id AS term_id,
      t.name AS term_name,
      t.start_date AS term_start_date,
      t.end_date AS term_end_date,
      ay.id AS academic_year_id,
      ay.name AS academic_year_name,
      ay.start_date AS academic_year_start_date,
      ay.end_date AS academic_year_end_date,
      COALESCE(ic.default_academic_year_id = ay.id, false) AS is_institution_default_year,
      i.timezone
    FROM subject_offerings o
    JOIN subjects s
      ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t
      ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    JOIN academic_years ay
      ON ay.id = t.academic_year_id AND ay.institution_id = t.institution_id
    JOIN institutions i ON i.id = o.institution_id
    LEFT JOIN institution_configs ic ON ic.institution_id = o.institution_id
    WHERE o.institution_id = ${institutionId}
      AND o.id = ${subjectOfferingId}
      AND EXISTS (
        SELECT 1
        FROM offering_enrollments oe
        JOIN institution_memberships im
          ON im.institution_id = oe.institution_id
         AND im.id = oe.institution_membership_id
        WHERE oe.institution_id = o.institution_id
          AND oe.subject_offering_id = o.id
          AND oe.institution_membership_id = ${studentMembershipId}
          AND oe.status = 'active'
          AND im.status = 'active'
      )
    LIMIT 1
  `);
  return rows[0] ?? null;
}

export async function listReportOfferings(
  db: DbExecutor,
  institutionId: string,
  limit: number,
  offset: number,
  search?: string,
  authorizedMembershipId?: string,
): Promise<OfferingRow[]> {
  const trimmed = search?.trim();
  const hasSearch = trimmed !== undefined && trimmed.length > 0;
  const pattern = hasSearch ? `%${trimmed.replace(/[!%_]/g, "!$&")}%` : undefined;
  return db.execute<OfferingRow>(sql`
    SELECT o.id AS offering_id,
           s.name AS subject_name,
           t.name AS term_name,
           ay.id AS academic_year_id,
           ay.name AS academic_year_name,
           o.status AS offering_status
    FROM subject_offerings o
    JOIN subjects s ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    JOIN academic_years ay ON ay.id = t.academic_year_id AND ay.institution_id = t.institution_id
    WHERE o.institution_id = ${institutionId}
      ${hasSearch ? sql`AND (s.name ILIKE ${pattern} ESCAPE '!' OR t.name ILIKE ${pattern} ESCAPE '!')` : sql``}
      ${authorizedMembershipId !== undefined ? sql`AND EXISTS (
        SELECT 1
        FROM teaching_assignments ta
        WHERE ta.institution_id = o.institution_id
          AND ta.subject_offering_id = o.id
          AND ta.institution_membership_id = ${authorizedMembershipId}
      )` : sql``}
    ORDER BY t.name ASC, s.name ASC, o.id ASC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function listStudentReportOfferings(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
  limit: number,
  offset: number,
  search?: string,
): Promise<OfferingRow[]> {
  const trimmed = search?.trim();
  const pattern = trimmed
    ? `%${trimmed.replace(/[!%_]/g, "!$&")}%`
    : undefined;
  return db.execute<OfferingRow>(sql`
    SELECT o.id AS offering_id,
           s.name AS subject_name,
           t.name AS term_name,
           ay.id AS academic_year_id,
           ay.name AS academic_year_name,
           o.status AS offering_status
    FROM offering_enrollments oe
    JOIN institution_memberships im
      ON im.institution_id = oe.institution_id
     AND im.id = oe.institution_membership_id
     AND im.status = 'active'
    JOIN subject_offerings o
      ON o.institution_id = oe.institution_id
     AND o.id = oe.subject_offering_id
    JOIN subjects s
      ON s.institution_id = o.institution_id
     AND s.id = o.subject_id
    JOIN academic_terms t
      ON t.institution_id = o.institution_id
     AND t.id = o.academic_term_id
    JOIN academic_years ay
      ON ay.institution_id = t.institution_id
     AND ay.id = t.academic_year_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.institution_membership_id = ${studentMembershipId}
      AND oe.status = 'active'
      ${pattern === undefined ? sql`` : sql`AND s.name ILIKE ${pattern} ESCAPE '!'`}
    ORDER BY ay.start_date DESC, t.start_date DESC, s.name ASC, o.id ASC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

