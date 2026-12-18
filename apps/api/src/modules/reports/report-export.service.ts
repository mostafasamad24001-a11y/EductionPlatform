import type {
  OwnAttendanceReportExportQuery,
  PermissionKey,
  ReportExportQuery,
  StaffReportExportKey,
} from "@education-template/shared";
import {
  createCsvStream,
  REPORT_EXPORT_CSV_LIMITS,
  ReportExportTooLargeError,
} from "./report-export.csv.js";
import {
  projectAssignmentReport,
  projectAssessmentReport,
  projectAttendanceReport,
  projectGradeReport,
  projectOwnAttendanceReport,
  type ExportLocale,
  type ReportCsvProjection,
} from "./report-export.projections.js";
import { resolveReportDefinition } from "./report-definitions.js";
import {
  getAssignmentReportV2,
  getAssessmentReportV2,
  getAttendanceReportV2,
  getGradeReport,
  getOwnAttendanceReportV2,
  ReportResultLimitExceededError,
} from "./report.service.js";

export interface ReportCsvDownload {
  body: ReturnType<typeof createCsvStream>["body"];
  contentLength: number;
  reportKey: string;
  filename: string;
  reportName: string;
  generatedAt: string;
  timezone: string;
}

function makeDownload(
  reportKey: string,
  projection: ReportCsvProjection,
  limits: { maxRows: number; maxColumns: number },
): ReportCsvDownload {
  const csv = createCsvStream(projection.table, limits);
  const filenameDate = projection.generatedAt.slice(0, 10).replace(/[^0-9-]/g, "");
  const filename = `${reportKey}-${filenameDate || "report"}.csv`;
  return {
    body: csv.body,
    contentLength: csv.contentLength,
    reportKey,
    filename,
    reportName: projection.reportName,
    generatedAt: projection.generatedAt,
    timezone: projection.timezone,
  };
}

function assertComplete(report: { hasMore: boolean; items: readonly unknown[] }, maxRows: number): void {
  if (report.hasMore || report.items.length > maxRows) {
    throw new ReportExportTooLargeError();
  }
}

async function runBoundedReport<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (error instanceof ReportResultLimitExceededError) {
      throw new ReportExportTooLargeError();
    }
    throw error;
  }
}

export async function getStaffReportCsvDownload(input: {
  reportKey: StaffReportExportKey;
  institutionId: string;
  callerMembershipId: string;
  permissions: ReadonlySet<PermissionKey>;
  query: ReportExportQuery;
}): Promise<ReportCsvDownload> {
  const definition = resolveReportDefinition(input.reportKey);
  if (
    !definition ||
    definition.audience !== "staff" ||
    !definition.allowedExportFormats.includes(input.query.format)
  ) {
    throw new Error("This report format is not supported.");
  }

  const limits = {
    maxRows: definition.maxSyncExportRows,
    maxColumns: definition.maxSyncExportColumns,
  };
  const sort =
    input.query.sortField && input.query.sortDirection
      ? { field: input.query.sortField, direction: input.query.sortDirection }
      : undefined;
  const baseQuery = {
    limit: limits.maxRows,
    offset: 0,
    sort,
  };
  const locale: ExportLocale = input.query.locale;

  switch (input.reportKey) {
    case "attendance": {
      const report = await runBoundedReport(() =>
        getAttendanceReportV2(
          input.institutionId,
          input.callerMembershipId,
          input.permissions,
          input.query.subjectOfferingId,
          {
            ...baseQuery,
            dateFrom: input.query.dateFrom,
            dateTo: input.query.dateTo,
            search: input.query.search,
            rejectWhenMore: true,
          },
        ),
      );
      assertComplete(report, limits.maxRows);
      return makeDownload(
        input.reportKey,
        projectAttendanceReport(report, locale),
        limits,
      );
    }
    case "grades": {
      const report = await runBoundedReport(() =>
        getGradeReport(
          input.institutionId,
          input.callerMembershipId,
          input.permissions,
          input.query.subjectOfferingId,
          { ...baseQuery, search: input.query.search, rejectWhenMore: true },
        ),
      );
      assertComplete(report, limits.maxRows);
      const cellBoundColumns = Math.floor(
        REPORT_EXPORT_CSV_LIMITS.maxCells / (report.items.length + 1),
      );
      return makeDownload(
        input.reportKey,
        projectGradeReport(report, locale, Math.min(limits.maxColumns, cellBoundColumns)),
        limits,
      );
    }
    case "assignments": {
      const report = await runBoundedReport(() =>
        getAssignmentReportV2(
          input.institutionId,
          input.callerMembershipId,
          input.permissions,
          input.query.subjectOfferingId,
          { ...baseQuery, search: input.query.search, rejectWhenMore: true },
        ),
      );
      assertComplete(report, limits.maxRows);
      return makeDownload(
        input.reportKey,
        projectAssignmentReport(report, locale),
        limits,
      );
    }
    case "assessments": {
      const report = await runBoundedReport(() =>
        getAssessmentReportV2(
          input.institutionId,
          input.callerMembershipId,
          input.permissions,
          input.query.subjectOfferingId,
          {
            ...baseQuery,
            search: input.query.search,
            attemptStatus: input.query.attemptStatus,
            rejectWhenMore: true,
          },
        ),
      );
      assertComplete(report, limits.maxRows);
      return makeDownload(
        input.reportKey,
        projectAssessmentReport(report, locale),
        limits,
      );
    }
  }
  throw new Error("Unsupported report export key.");
}

export async function getOwnAttendanceCsvDownload(input: {
  institutionId: string;
  studentMembershipId: string;
  query: OwnAttendanceReportExportQuery;
}): Promise<ReportCsvDownload> {
  const definition = resolveReportDefinition("attendance-own");
  if (!definition || !definition.allowedExportFormats.includes(input.query.format)) {
    throw new Error("This report format is not supported.");
  }
  const limits = {
    maxRows: definition.maxSyncExportRows,
    maxColumns: definition.maxSyncExportColumns,
  };
  const report = await runBoundedReport(() =>
    getOwnAttendanceReportV2(
      input.institutionId,
      input.studentMembershipId,
      input.query.subjectOfferingId,
      {
        dateFrom: input.query.dateFrom,
        dateTo: input.query.dateTo,
        limit: limits.maxRows,
        offset: 0,
        rejectWhenMore: true,
      },
    ),
  );
  assertComplete(report, limits.maxRows);
  return makeDownload(
    "attendance-own",
    projectOwnAttendanceReport(report, input.query.locale),
    limits,
  );
}
