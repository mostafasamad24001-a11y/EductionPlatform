import { sql } from "drizzle-orm";
import type { ReportSort } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { loadGradebookData } from "../grades/grade-roster.repository.js";
import { computeReleasedStudentSummary } from "../grades/grade-score.js";

export interface GradeReportOfferingMetaRow extends Record<string, unknown> {
  subject_name: string;
  term_name: string;
}

export interface GradeReportEnrollmentRow extends Record<string, unknown> {
  offering_enrollment_id: string;
  display_name: string;
}

export async function findGradeOfferingMeta(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
): Promise<GradeReportOfferingMetaRow | null> {
  const rows = await db.execute<GradeReportOfferingMetaRow>(sql`
    SELECT s.name AS subject_name, t.name AS term_name
    FROM subject_offerings o
    JOIN subjects s ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    WHERE o.institution_id = ${institutionId} AND o.id = ${subjectOfferingId}
    LIMIT 1
  `);
  return rows[0] ?? null;
}

export async function listGradeReportEnrollments(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  limit: number,
  offset: number,
  search?: string,
  sort?: ReportSort,
): Promise<GradeReportEnrollmentRow[]> {
  const trimmed = search?.trim();
  const hasSearch = trimmed !== undefined && trimmed.length > 0;
  const pattern = hasSearch
    ? `%${trimmed.replace(/[!%_]/g, "!$&")}%`
    : undefined;
  const sortField = sort?.field ?? "rowId";
  const sortDirection = sort?.direction ?? "asc";
  const orderBy =
    sortField === "studentName"
      ? sortDirection === "desc"
        ? sql`au.display_name DESC NULLS LAST, oe.id ASC`
        : sql`au.display_name ASC NULLS LAST, oe.id ASC`
      : sortDirection === "desc"
        ? sql`oe.id DESC`
        : sql`oe.id ASC`;
  return db.execute<GradeReportEnrollmentRow>(sql`
    SELECT oe.id AS offering_enrollment_id,
           au.display_name
    FROM offering_enrollments oe
    JOIN institution_memberships im
      ON im.id = oe.institution_membership_id AND im.institution_id = oe.institution_id
    JOIN application_users au ON au.id = im.user_id
    WHERE oe.institution_id = ${institutionId}
      AND oe.subject_offering_id = ${subjectOfferingId}
      ${hasSearch ? sql`AND au.display_name ILIKE ${pattern} ESCAPE '!'` : sql``}
    ORDER BY ${orderBy}
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export interface GradeReportStudentResult {
  rowId: string;
  studentName: string;
  gradeItems: Array<{
    gradeItemId: string;
    gradeItemName: string;
    maxPoints: string;
    points: string | null;
    percentage: number | null;
  }>;
  overall: {
    earnedPoints: number;
    maxPoints: number;
    percentage: number;
  } | null;
}

export async function buildGradeReport(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  enrollments: GradeReportEnrollmentRow[],
): Promise<GradeReportStudentResult[]> {
  if (enrollments.length === 0) return [];
  const gradebook = await loadGradebookData(
    db,
    institutionId,
    subjectOfferingId,
    enrollments.map((enrollment) => enrollment.offering_enrollment_id),
  );
  return enrollments.map((enr) => {
    const summary = computeReleasedStudentSummary(
      gradebook.items,
      gradebook.entries,
      enr.offering_enrollment_id,
    );
    return {
      rowId: enr.offering_enrollment_id,
      studentName: enr.display_name ?? "",
      gradeItems: summary.gradeItems.map((gi) => ({
        gradeItemId: gi.gradeItemId,
        gradeItemName: gi.gradeItemName,
        maxPoints: gi.maxPoints,
        points: gi.points,
        percentage: gi.percentage,
      })),
      overall: summary.overall
        ? {
            earnedPoints: summary.overall.earnedPoints,
            maxPoints: summary.overall.maxPoints,
            percentage: summary.overall.percentage,
          }
        : null,
    };
  });
}

