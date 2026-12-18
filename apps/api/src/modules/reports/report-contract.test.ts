import { describe, expect, it } from "vitest";
import {
  reportAttendanceResponseSchema,
  reportAttendanceV2QuerySchema,
  reportAttendanceV2ResponseSchema,
  reportCatalogResponseSchema,
  reportDateRangeSchema,
  reportAssignmentV2QuerySchema,
  reportAssignmentV2ItemSchema,
  reportAssignmentV2ResponseSchema,
  reportAssessmentV2QuerySchema,
  reportAssessmentV2ItemSchema,
  reportAssessmentV2ResponseSchema,
  reportExportQuerySchema,
  ownAttendanceReportExportQuerySchema,
} from "@education-template/shared";
import { getAuthorizedReportCatalog } from "./report-definitions.js";

const offeringId = "11111111-1111-1111-1111-111111111111";

describe("Reports V2 contracts", () => {
  it("keeps the existing V1 attendance response shape separate from V2 metadata", () => {
    const v1 = {
      subjectOffering: { subjectName: "Mathematics", termName: "Term 1" },
      scheduledSessionCount: 0,
      items: [],
      limit: 20,
      offset: 0,
      hasMore: false,
    };
    expect(reportAttendanceResponseSchema.parse(v1)).toEqual(v1);
    expect(reportAttendanceResponseSchema.safeParse({
      ...v1,
      reportKey: "attendance",
    }).success).toBe(false);
  });

  it("requires explicit academic context in the V2 response", () => {
    const response = {
      reportKey: "attendance" as const,
      effectiveContext: {
        academicYear: {
          id: offeringId,
          name: "2026",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          isInstitutionDefault: false,
        },
        term: {
          id: offeringId,
          name: "Term 1",
          startDate: "2026-01-01",
          endDate: "2026-06-30",
        },
        timezone: "UTC",
      },
      appliedFilters: { subjectOfferingId: offeringId },
      sort: { field: "studentName" as const, direction: "asc" as const },
      generatedAt: "2026-10-23T10:00:00.000Z",
      pagination: { limit: 20, offset: 0, hasMore: false },
      subjectOffering: { subjectName: "Mathematics", termName: "Term 1" },
      countableOfferingSessionCount: 0,
      summary: {
        countableOfferingSessionCount: 0,
        eligibleStudentCount: 0,
        eligibleStudentSessions: 0,
        recordedStudentSessions: 0,
        statusCounts: { present: 0, absent: 0, late: 0, excused: 0, missing: 0 },
        attendanceRate: null,
        absenceRate: null,
        calculationState: "NO_COUNTABLE_SESSIONS",
        currentRisk: {
          atRisk: 0,
          safe: 0,
          notEvaluable: 0,
          evaluatedAt: "2026-10-23T10:00:00.000Z",
        },
      },
      items: [],
      limit: 20,
      offset: 0,
      hasMore: false,
    };
    expect(reportAttendanceV2ResponseSchema.parse(response)).toEqual(response);
    expect(reportAttendanceV2ResponseSchema.safeParse({
      ...response,
      effectiveContext: undefined,
    }).success).toBe(false);
  });

  it("bounds V2 pagination, validates civil dates, and accepts inclusive date ranges", () => {
    expect(reportAttendanceV2QuerySchema.safeParse({
      subjectOfferingId: offeringId,
      limit: "100",
      offset: "10000",
    }).success).toBe(true);
    expect(reportAttendanceV2QuerySchema.safeParse({
      subjectOfferingId: offeringId,
      offset: "10001",
    }).success).toBe(false);
    expect(reportAttendanceV2QuerySchema.safeParse({
      subjectOfferingId: offeringId,
      dateFrom: "2026-02-29",
    }).success).toBe(false);
    expect(reportDateRangeSchema.safeParse({
      from: "2026-02-01",
      to: "2026-02-28",
    }).success).toBe(true);
    expect(reportDateRangeSchema.safeParse({
      from: "2026-10-24",
      to: "2026-10-23",
    }).success).toBe(false);
  });

  it("publishes only the statically defined report families", () => {
    const catalog = getAuthorizedReportCatalog();
    expect(reportCatalogResponseSchema.parse(catalog)).toEqual(catalog);
    expect(catalog.reports.map((report) => report.key)).toEqual([
      "attendance",
      "grades",
      "assignments",
      "assessments",
    ]);
    expect(catalog.reports.every((report) => report.allowedExportFormats.includes("csv"))).toBe(true);
    const studentCatalog = getAuthorizedReportCatalog("student");
    expect(studentCatalog.reports.map((report) => report.key)).toEqual(["attendance-own"]);
    expect(studentCatalog.reports[0]?.allowedExportFormats).toEqual(["csv"]);
  });

  it("keeps synchronous exports strict, filtered, and audience-specific", () => {
    const base = {
      format: "csv",
      locale: "ar",
      subjectOfferingId: offeringId,
      search: "student",
      sortField: "studentName",
      sortDirection: "asc",
    };
    expect(reportExportQuerySchema.safeParse(base).success).toBe(true);
    for (const forbidden of ["limit", "offset", "includeAll", "columns", "audience", "institutionId"]) {
      expect(reportExportQuerySchema.safeParse({ ...base, [forbidden]: "all" }).success).toBe(false);
    }
    expect(
      ownAttendanceReportExportQuerySchema.safeParse({
        format: "csv",
        locale: "en",
        subjectOfferingId: offeringId,
        dateFrom: "2026-01-01",
      }).success,
    ).toBe(true);
    expect(
      ownAttendanceReportExportQuerySchema.safeParse({
        format: "csv",
        subjectOfferingId: offeringId,
        search: "another student",
      }).success,
    ).toBe(false);
  });

  it("validates the assignment report source projection without accepting private submission content", () => {
    const query = reportAssignmentV2QuerySchema.parse({
      subjectOfferingId: offeringId,
      search: "  Sam  ",
      limit: "20",
      offset: "0",
    });
    expect(query.search).toBe("Sam");
    expect(reportAssignmentV2ResponseSchema.safeParse({
      reportKey: "assignments",
      effectiveContext: {
        academicYear: {
          id: offeringId,
          name: "2026",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          isInstitutionDefault: false,
        },
        term: {
          id: offeringId,
          name: "Term 1",
          startDate: "2026-01-01",
          endDate: "2026-06-30",
        },
        timezone: "UTC",
      },
      appliedFilters: { subjectOfferingId: offeringId, search: "Sam" },
      sort: { field: "studentName", direction: "asc" },
      generatedAt: "2026-10-23T10:00:00.000Z",
      pagination: { limit: 20, offset: 0, hasMore: false },
      subjectOffering: { subjectName: "Mathematics", termName: "Term 1" },
      summary: { assignmentsRepresented: 1, assignmentStudentRows: 1, submissionRecords: 1 },
      items: [{
        rowId: `${offeringId}:${offeringId}`,
        assignmentId: offeringId,
        assignmentTitle: "Homework",
        assignmentStatus: "published",
        dueAt: "2026-10-24T10:00:00.000Z",
        offeringEnrollmentId: offeringId,
        studentName: "Sam",
        submissionRecorded: true,
        submittedAt: "2026-10-24T09:00:00.000Z",
        isLate: false,
      }],
      limit: 20,
      offset: 0,
      hasMore: false,
    }).success).toBe(true);

    const baseItem = {
      rowId: `${offeringId}:${offeringId}`,
      assignmentId: offeringId,
      assignmentTitle: "Homework",
      assignmentStatus: "published",
      dueAt: null,
      offeringEnrollmentId: offeringId,
      studentName: "Sam",
      submissionRecorded: true,
      submittedAt: "2026-10-24T09:00:00.000Z",
      isLate: false,
    };
    expect(reportAssignmentV2ItemSchema.safeParse({
      ...baseItem,
      textContent: "private submission",
    }).success).toBe(false);
  });

  it("reports only persisted assessment-attempt fields and exact stored attempt states", () => {
    expect(reportAssessmentV2QuerySchema.safeParse({
      subjectOfferingId: offeringId,
      attemptStatus: "submitted",
      offset: "10001",
    }).success).toBe(false);
    expect(reportAssessmentV2QuerySchema.safeParse({
      subjectOfferingId: offeringId,
      attemptStatus: "released",
    }).success).toBe(false);
    const item = {
      rowId: offeringId,
      assessmentId: offeringId,
      assessmentTitle: "Quiz",
      assessmentStatus: "published",
      offeringEnrollmentId: offeringId,
      studentName: "Sam",
      attemptNumber: 1,
      status: "submitted",
      startedAt: "2026-10-24T09:00:00.000Z",
      expiresAt: "2026-10-24T10:00:00.000Z",
      submittedAt: "2026-10-24T09:30:00.000Z",
      score: 8,
      maxScore: 10,
      percentage: 80,
    };
    expect(reportAssessmentV2ItemSchema.safeParse(item).success).toBe(true);
    expect(reportAssessmentV2ResponseSchema.safeParse({
      reportKey: "assessments",
      effectiveContext: {
        academicYear: {
          id: offeringId,
          name: "2026",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          isInstitutionDefault: false,
        },
        term: {
          id: offeringId,
          name: "Term 1",
          startDate: "2026-01-01",
          endDate: "2026-06-30",
        },
        timezone: "UTC",
      },
      appliedFilters: { subjectOfferingId: offeringId, attemptStatus: "submitted" },
      sort: { field: "studentName", direction: "asc" },
      generatedAt: "2026-10-23T10:00:00.000Z",
      pagination: { limit: 20, offset: 0, hasMore: false },
      subjectOffering: { subjectName: "Mathematics", termName: "Term 1" },
      summary: {
        assessments: 1,
        attempts: 1,
        attemptStatuses: { inProgress: 0, submitted: 1 },
      },
      items: [item],
      limit: 20,
      offset: 0,
      hasMore: false,
    }).success).toBe(true);
    expect(reportAssessmentV2ItemSchema.safeParse({
      ...item,
      resultReleased: false,
      answerKey: ["A"],
    }).success).toBe(false);
  });
});
