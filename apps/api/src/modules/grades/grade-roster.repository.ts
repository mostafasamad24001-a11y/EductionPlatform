import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { GradeItemRow } from "./grade-item.repository.js";
import { gradeItemRepository } from "./grade-item.repository.js";
import type { GradeEntryRow } from "./grade-entry.repository.js";

export interface OfferingCandidateRow extends Record<string, unknown> {
  offering_id: string;
  subject_name: string;
  term_name: string | null;
  offering_status: "active" | "archived";
}

export interface StudentOfferingCandidateRow extends Record<string, unknown> {
  offering_id: string;
  offering_enrollment_id: string;
  subject_name: string;
  enrollment_status: "active" | "completed" | "withdrawn";
  offering_status: "active" | "archived";
  academic_year_id: string;
  academic_year_name: string;
  academic_year_start_date: Date | string;
  term_id: string;
  term_name: string;
  term_sequence: number;
}

export interface RosterRowRecord extends Record<string, unknown> {
  offering_enrollment_id: string;
  enrollment_status: "active" | "completed" | "withdrawn";
  institution_membership_id: string;
  display_name: string | null;
  avatar_url: string | null;
}

export interface GradebookData {
  items: GradeItemRow[];
  entries: GradeEntryRow[];
}

/** Manager discovery: ACTIVE offerings with ≥1 grade item, current-TA or broad. */
export async function listManagerOfferings(
  db: DbExecutor,
  institutionId: string,
  membershipId: string,
  broad: boolean,
  limit: number,
  offset: number,
): Promise<OfferingCandidateRow[]> {
  return db.execute<OfferingCandidateRow>(sql`
    SELECT DISTINCT
      o.id AS offering_id,
      s.name AS subject_name,
      t.name AS term_name,
      o.status AS offering_status,
      o.created_at AS created_at
    FROM subject_offerings o
    JOIN subjects s ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    WHERE o.institution_id = ${institutionId}
      AND o.status = 'active'
      AND EXISTS (
        SELECT 1 FROM grade_items gi
        WHERE gi.institution_id = o.institution_id AND gi.subject_offering_id = o.id
      )
      AND (${broad} OR EXISTS (
        SELECT 1 FROM teaching_assignments ta
        WHERE ta.institution_id = o.institution_id
          AND ta.subject_offering_id = o.id
          AND ta.institution_membership_id = ${membershipId}
      ))
    ORDER BY o.created_at DESC, o.id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

/**
 * Student discovery: any offering the student is enrolled in that has ≥1
 * student-visible item (a released item, or a persisted entry on an archived
 * item belonging to this student). Archived offerings are included.
 */
export async function listStudentOfferings(
  db: DbExecutor,
  institutionId: string,
  membershipId: string,
  limit: number,
  offset: number,
): Promise<StudentOfferingCandidateRow[]> {
  return db.execute<StudentOfferingCandidateRow>(sql`
    SELECT DISTINCT
      o.id AS offering_id,
      oe.id AS offering_enrollment_id,
      s.name AS subject_name,
      oe.status AS enrollment_status,
      o.status AS offering_status,
      ay.id AS academic_year_id,
      ay.name AS academic_year_name,
      ay.start_date AS academic_year_start_date,
      t.id AS term_id,
      t.name AS term_name,
      t.sequence AS term_sequence,
      o.created_at AS created_at
    FROM offering_enrollments oe
    JOIN subject_offerings o ON o.id = oe.subject_offering_id AND o.institution_id = oe.institution_id
    JOIN subjects s ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    JOIN academic_years ay ON ay.id = t.academic_year_id AND ay.institution_id = t.institution_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.institution_membership_id = ${membershipId}
      AND (
        EXISTS (
          SELECT 1 FROM grade_items gi
          WHERE gi.institution_id = o.institution_id
            AND gi.subject_offering_id = o.id
            AND gi.status = 'released'
        )
        OR EXISTS (
          SELECT 1 FROM grade_entries ge
          JOIN grade_items gi2 ON gi2.id = ge.grade_item_id
            AND gi2.institution_id = ge.institution_id
          WHERE ge.institution_id = oe.institution_id
            AND ge.offering_enrollment_id = oe.id
            AND gi2.status = 'archived'
        )
      )
    ORDER BY ay.start_date DESC, t.sequence DESC, o.created_at DESC, o.id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

/** The student's own offering enrollment for a direct detail read. */
export async function findStudentEnrollment(
  db: DbExecutor,
  institutionId: string,
  membershipId: string,
  offeringId: string,
): Promise<RosterRowRecord | null> {
  const rows = await db.execute<RosterRowRecord>(sql`
    SELECT oe.id AS offering_enrollment_id,
           oe.status AS enrollment_status,
           im.id AS institution_membership_id,
           au.display_name,
           au.avatar_url
    FROM offering_enrollments oe
    JOIN institution_memberships im ON im.id = oe.institution_membership_id AND im.institution_id = oe.institution_id
    LEFT JOIN application_users au ON au.id = im.user_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.subject_offering_id = ${offeringId}
      AND oe.institution_membership_id = ${membershipId}
    LIMIT 1
  `);
  return rows[0] ?? null;
}

/** Paginated roster rows (all enrollment statuses included). */
export async function listRosterRows(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
  limit: number,
  offset: number,
  search?: string,
): Promise<RosterRowRecord[]> {
  const trimmed = search?.trim();
  const hasSearch = trimmed !== undefined && trimmed.length > 0;
  const pattern = hasSearch ? `%${trimmed.replace(/[!%_]/g, "!$&")}%` : undefined;
  return db.execute<RosterRowRecord>(sql`
    SELECT oe.id AS offering_enrollment_id,
           oe.status AS enrollment_status,
           im.id AS institution_membership_id,
           au.display_name,
           au.avatar_url
    FROM offering_enrollments oe
    JOIN institution_memberships im ON im.id = oe.institution_membership_id AND im.institution_id = oe.institution_id
    LEFT JOIN application_users au ON au.id = im.user_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.subject_offering_id = ${offeringId}
      ${hasSearch ? sql`AND au.display_name ILIKE ${pattern} ESCAPE '!'` : sql``}
    ORDER BY oe.id ASC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

/** Offering identity summary for direct detail reads (manager + student). */
export async function findOfferingSummary(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
): Promise<OfferingCandidateRow | null> {
  const rows = await db.execute<OfferingCandidateRow>(sql`
    SELECT o.id AS offering_id,
           s.name AS subject_name,
           t.name AS term_name,
           o.status AS offering_status
    FROM subject_offerings o
    JOIN subjects s ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    WHERE o.institution_id = ${institutionId} AND o.id = ${offeringId}
    LIMIT 1
  `);
  return rows[0] ?? null;
}

/** Load a gradebook's items + entries for an offering scoped to an enrollment set. */
export async function loadGradebookData(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
  offeringEnrollmentIds?: string[],
): Promise<GradebookData> {
  const items = await gradeItemRepository.listForOffering(db, institutionId, offeringId);
  let entries: GradeEntryRow[];
  if (offeringEnrollmentIds && offeringEnrollmentIds.length > 0) {
    entries = (await db.execute<GradeEntryRow>(sql`
      SELECT ge.* FROM grade_entries ge
      WHERE ge.institution_id = ${institutionId}
        AND ge.subject_offering_id = ${offeringId}
        AND ge.offering_enrollment_id IN (${sql.join(offeringEnrollmentIds.map((id) => sql`${id}`), sql`, `)})
      ORDER BY ge.grade_item_id ASC, ge.id ASC
    `)) as unknown as GradeEntryRow[];
  } else {
    entries = (await db.execute<GradeEntryRow>(sql`
      SELECT ge.* FROM grade_entries ge
      WHERE ge.institution_id = ${institutionId}
        AND ge.subject_offering_id = ${offeringId}
      ORDER BY ge.grade_item_id ASC, ge.id ASC
    `)) as unknown as GradeEntryRow[];
  }
  return { items, entries };
}
