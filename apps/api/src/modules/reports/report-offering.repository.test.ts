import { describe, expect, it, vi } from "vitest";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import {
  findAccessibleReportOfferingContext,
  listReportOfferings,
} from "./report-offering.repository.js";
import { listAttendanceReport } from "./attendance-report.repository.js";
import { listGradeReportEnrollments } from "./grade-report.repository.js";
import {
  listAssignmentReportRows,
  summarizeAssignmentReport,
} from "./assignment-report.repository.js";
import {
  listAssessmentReportRows,
  summarizeAssessmentReport,
} from "./assessment-report.repository.js";

function sqlSnapshot(execute: ReturnType<typeof vi.fn>): string {
  return JSON.stringify(execute.mock.calls[0]?.[0]);
}

describe("report offering authorization query", () => {
  it("uses one tenant- and membership-scoped query before pagination", async () => {
    const execute = vi.fn().mockResolvedValue([
      {
        offering_id: "offering-1",
        subject_name: "Mathematics",
        term_name: "Term 1",
        academic_year_id: "year-1",
        academic_year_name: "2026",
        offering_status: "active",
      },
    ]);
    const db = { execute } as unknown as DbExecutor;

    const rows = await listReportOfferings(
      db,
      "tenant-1",
      1,
      0,
      undefined,
      "teacher-membership-1",
    );

    const query = sqlSnapshot(execute);
    expect(rows).toHaveLength(1);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(query).toContain("teaching_assignments");
    expect(query).toContain("EXISTS");
    expect(query).toContain("tenant-1");
    expect(query).toContain("teacher-membership-1");
    expect(query.indexOf("teaching_assignments")).toBeLessThan(query.indexOf("LIMIT"));
  });

  it("checks resource scope and derives academic context in the same tenant-bound read", async () => {
    const row = {
      offering_id: "offering-1",
      subject_name: "Mathematics",
      offering_status: "active",
      term_id: "term-1",
      term_name: "Term 1",
      term_start_date: "2026-01-01",
      term_end_date: "2026-06-30",
      academic_year_id: "year-1",
      academic_year_name: "2026",
      academic_year_start_date: "2026-01-01",
      academic_year_end_date: "2026-12-31",
      is_institution_default_year: true,
      timezone: "UTC",
    };
    const execute = vi.fn().mockResolvedValue([row]);
    const db = { execute } as unknown as DbExecutor;

    const result = await findAccessibleReportOfferingContext(
      db,
      "tenant-1",
      "offering-1",
      "teacher-membership-1",
      false,
    );

    const query = sqlSnapshot(execute);
    expect(result).toEqual(row);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(query).toContain("academic_years");
    expect(query).toContain("institutions");
    expect(query).toContain("teaching_assignments");
    expect(query).toContain("tenant-1");
    expect(query).toContain("offering-1");
    expect(query).toContain("teacher-membership-1");
  });

  it("uses only allow-listed sort choices and a stable tie-breaker", async () => {
    const execute = vi.fn().mockResolvedValue([]);
    const db = { execute } as unknown as DbExecutor;

    await listAttendanceReport(db, "tenant-1", "offering-1", 20, 0, undefined, undefined, undefined, {
      field: "studentName",
      direction: "desc",
    });
    const attendanceQuery = sqlSnapshot(execute);
    expect(attendanceQuery).toContain("ee.display_name DESC NULLS LAST");
    expect(attendanceQuery).toContain("ee.offering_enrollment_id ASC");

    execute.mockClear();
    await listGradeReportEnrollments(db, "tenant-1", "offering-1", 20, 0, undefined, {
      field: "rowId",
      direction: "desc",
    });
    expect(sqlSnapshot(execute)).toContain("oe.id DESC");
  });

  it("keeps assignment reports on persisted roster and submission facts only", async () => {
    const execute = vi.fn().mockResolvedValue([]);
    const db = { execute } as unknown as DbExecutor;

    await listAssignmentReportRows(
      db,
      "tenant-1",
      "offering-1",
      "teacher-membership-1",
      false,
      "Sam",
      20,
      0,
      { field: "studentName", direction: "asc" },
    );
    const query = sqlSnapshot(execute);
    expect(query).toContain("assignment_submissions");
    expect(query).toContain("academic_enrollments");
    expect(query).toContain("institution_memberships");
    expect(query).toContain("teaching_assignments");
    expect(query).toContain("tenant-1");
    expect(query).toContain("offering-1");
    expect(query).toContain("teacher-membership-1");
    expect(query).toContain("published");
    expect(query).toContain("archived");
    expect(query).not.toContain("text_content");
    expect(query).not.toContain("file_url");
    expect(query).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i);
    expect(query).toContain("student_name ASC NULLS LAST");

    execute.mockClear();
    await summarizeAssignmentReport(
      db,
      "tenant-1",
      "offering-1",
      "teacher-membership-1",
      false,
    );
    expect(sqlSnapshot(execute)).toContain("COUNT(submission_id)");
  });

  it("lists persisted assessment attempts without answer or release-policy reads", async () => {
    const execute = vi.fn().mockResolvedValue([]);
    const db = { execute } as unknown as DbExecutor;

    await listAssessmentReportRows(
      db,
      "tenant-1",
      "offering-1",
      "teacher-membership-1",
      false,
      undefined,
      "submitted",
      20,
      0,
      { field: "rowId", direction: "desc" },
    );
    const query = sqlSnapshot(execute);
    expect(query).toContain("assessment_attempts");
    expect(query).toContain("assessments");
    expect(query).toContain("teaching_assignments");
    expect(query).toContain("a.score");
    expect(query).toContain("a.max_score");
    expect(query).toContain("submitted");
    expect(query).toContain("tenant-1");
    expect(query).toContain("offering-1");
    expect(query).not.toContain("assessment_questions");
    expect(query).not.toContain("correct_answer");
    expect(query).not.toContain("result_released");
    expect(query).not.toMatch(/\b(?:INSERT|UPDATE|DELETE)\b/i);

    execute.mockClear();
    await summarizeAssessmentReport(
      db,
      "tenant-1",
      "offering-1",
      "teacher-membership-1",
      false,
    );
    const summaryQuery = sqlSnapshot(execute);
    expect(summaryQuery).toContain("COUNT(DISTINCT assessment_id)");
    expect(summaryQuery).toContain("in_progress");
    expect(summaryQuery).toContain("submitted");
  });
});
