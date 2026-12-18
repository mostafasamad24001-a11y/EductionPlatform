import type { PermissionKey } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { resolveReportAccessPolicy } from "./report-policy.js";
import {
  findAccessibleStudentReportOfferingContext,
  findAccessibleReportOfferingContext,
  listStudentReportOfferings,
  listReportOfferings,
  type ReportOfferingContextRow,
} from "./report-offering.repository.js";
import {
  findAttendanceOfferingMeta,
  listOwnAttendanceReportRows,
  listAttendanceReport,
} from "./attendance-report.repository.js";
import {
  listGradeReportEnrollments,
  buildGradeReport,
} from "./grade-report.repository.js";
import {
  listAssignmentReportRows,
  summarizeAssignmentReport,
} from "./assignment-report.repository.js";
import {
  listAssessmentReportRows,
  summarizeAssessmentReport,
} from "./assessment-report.repository.js";
import { GradeOfferingNotFoundError } from "../grades/grade-errors.js";
import { isLateSubmission } from "../assignments/assignment-response.js";
import { percentage } from "../assessments/assessment-scoring.js";
import { getAuthorizedReportCatalog, resolveReportDefinition } from "./report-definitions.js";
import type {
  ReportAcademicContext,
  ReportDateRange,
  ReportKey,
  ReportSort,
  AssessmentAttemptStatus,
} from "@education-template/shared";
import {
  AttendanceSourceLimitExceededError,
  buildOfferingAttendanceSummary,
  buildOwnOfferingAttendanceSummary,
} from "../attendance/attendance-intelligence.read-model.js";
import {
  computeAbsenceRate,
  computeAttendanceRate,
} from "../attendance/attendance-intelligence.service.js";
import {
  evaluateStudentRisk,
  evaluateStudentRiskRoster,
  listOfferingStudents,
} from "../attendance/attendance-risk.service.js";

const MAX_REPORT_ATTENDANCE_ROSTER_ROWS = 1_000;
const MAX_REPORT_ATTENDANCE_SOURCE_RECORDS = 100_000;

// ── Offerings ────────────────────────────────────────────────────────────────

export interface ReportOfferingSummary {
  subjectOfferingId: string;
  subjectName: string;
  termName: string;
  academicYearId: string;
  academicYearName: string;
  offeringStatus: "active" | "archived";
}

function toAcademicContext(row: ReportOfferingContextRow): ReportAcademicContext {
  return {
    academicYear: {
      id: row.academic_year_id,
      name: row.academic_year_name,
      startDate: row.academic_year_start_date,
      endDate: row.academic_year_end_date,
      isInstitutionDefault: row.is_institution_default_year,
    },
    term: {
      id: row.term_id,
      name: row.term_name,
      startDate: row.term_start_date,
      endDate: row.term_end_date,
    },
    timezone: row.timezone,
  };
}

function normalizedDateRange(dateFrom?: string, dateTo?: string): ReportDateRange | undefined {
  if (!dateFrom && !dateTo) return undefined;
  return {
    ...(dateFrom ? { from: dateFrom } : {}),
    ...(dateTo ? { to: dateTo } : {}),
  };
}

function normalizedSearch(search?: string): string | undefined {
  const trimmed = search?.trim();
  return trimmed ? trimmed : undefined;
}

function effectiveSort(reportKey: ReportKey, requested?: ReportSort): ReportSort {
  return requested ?? resolveReportDefinition(reportKey)!.defaultSort;
}

export function getReportCatalog(audience: "staff" | "student" = "staff") {
  return getAuthorizedReportCatalog(audience);
}

export class ReportDateRangeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportDateRangeError";
  }
}

export class ReportResultLimitExceededError extends Error {
  constructor() {
    super("The report exceeds the requested result limit.");
    this.name = "ReportResultLimitExceededError";
  }
}

interface EffectiveReportDateRange {
  from: string;
  to: string;
}

function resolveReportDateRange(
  context: ReportOfferingContextRow,
  dateFrom?: string,
  dateTo?: string,
): EffectiveReportDateRange {
  const termStart = String(context.term_start_date).slice(0, 10);
  const termEnd = String(context.term_end_date).slice(0, 10);
  const from = dateFrom ?? termStart;
  const to = dateTo ?? termEnd;
  if (from < termStart || to > termEnd) {
    throw new ReportDateRangeError("Date range must stay within the selected academic term");
  }
  const days =
    Math.floor((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
  if (days < 1 || days > 366) {
    throw new ReportDateRangeError("Date range must be between 1 and 366 days");
  }
  return { from, to };
}

function summarizeRiskStates(states: readonly ("safe" | "at_risk" | "not_evaluable")[]) {
  return states.reduce(
    (counts, state) => {
      if (state === "safe") counts.safe++;
      else if (state === "at_risk") counts.atRisk++;
      else counts.notEvaluable++;
      return counts;
    },
    { safe: 0, atRisk: 0, notEvaluable: 0 },
  );
}

export async function listReportOfferingsService(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  query: { search?: string; limit: number; offset: number },
): Promise<{ offerings: ReportOfferingSummary[]; limit: number; offset: number; hasMore: boolean }> {
  const db = getDb();
  const policy = resolveReportAccessPolicy(callerMembershipId, permissions);
  try {
    const rows = await listReportOfferings(
      db,
      institutionId,
      query.limit + 1,
      query.offset,
      query.search,
      policy.broad ? undefined : callerMembershipId,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      offerings: page.map((r) => ({
        subjectOfferingId: r.offering_id,
        subjectName: r.subject_name,
        termName: r.term_name,
        academicYearId: r.academic_year_id,
        academicYearName: r.academic_year_name,
        offeringStatus: r.offering_status,
      })),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    mapPgError(error);
  }
}

export async function listStudentReportOfferingsService(
  institutionId: string,
  studentMembershipId: string,
  query: { search?: string; limit: number; offset: number },
): Promise<{ offerings: ReportOfferingSummary[]; limit: number; offset: number; hasMore: boolean }> {
  const db = getDb();
  try {
    const rows = await listStudentReportOfferings(
      db,
      institutionId,
      studentMembershipId,
      query.limit + 1,
      query.offset,
      query.search,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      offerings: page.map((row) => ({
        subjectOfferingId: row.offering_id,
        subjectName: row.subject_name,
        termName: row.term_name,
        academicYearId: row.academic_year_id,
        academicYearName: row.academic_year_name,
        offeringStatus: row.offering_status,
      })),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    mapPgError(error);
  }
}

// ── Attendance ───────────────────────────────────────────────────────────────

export async function getAttendanceReport(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  subjectOfferingId: string,
  query: {
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    limit: number;
    offset: number;
    sort?: ReportSort;
  },
) {
  const db = getDb();
  const policy = resolveReportAccessPolicy(callerMembershipId, permissions);
  const sort = effectiveSort("attendance", query.sort);
  try {
    const context = await findAccessibleReportOfferingContext(
      db,
      institutionId,
      subjectOfferingId,
      callerMembershipId,
      policy.broad,
    );
    if (!context) throw new GradeOfferingNotFoundError();

    const meta = await findAttendanceOfferingMeta(db, institutionId, subjectOfferingId, query.dateFrom, query.dateTo);
    if (!meta) throw new GradeOfferingNotFoundError();
    const rows = await listAttendanceReport(
      db,
      institutionId,
      subjectOfferingId,
      query.limit + 1,
      query.offset,
      query.dateFrom,
      query.dateTo,
      query.search,
      sort,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const dateRange = normalizedDateRange(query.dateFrom, query.dateTo);
    const search = normalizedSearch(query.search);
    return {
      reportKey: "attendance" as const,
      effectiveContext: toAcademicContext(context),
      appliedFilters: {
        subjectOfferingId,
        ...(dateRange ? { dateRange } : {}),
        ...(search ? { search } : {}),
      },
      sort,
      generatedAt: new Date().toISOString(),
      pagination: { limit: query.limit, offset: query.offset, hasMore },
      subjectOffering: { subjectName: meta.subject_name, termName: meta.term_name },
      scheduledSessionCount: meta.scheduled_session_count,
      summary: { scheduledSessionCount: meta.scheduled_session_count },
      items: page.map((r) => ({
        rowId: r.row_id,
        studentName: r.student_name ?? "",
        presentCount: r.present_count,
        absentCount: r.absent_count,
        lateCount: r.late_count,
        excusedCount: r.excused_count,
        totalRecorded: r.total_recorded,
      })),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    mapPgError(error);
  }
}

/** Reports V2 attendance projection: canonical Phase 8 metrics, not a new formula. */
export async function getAttendanceReportV2(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  subjectOfferingId: string,
  query: {
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    limit: number;
    offset: number;
    sort?: ReportSort;
    rejectWhenMore?: boolean;
  },
) {
  const db = getDb();
  const policy = resolveReportAccessPolicy(callerMembershipId, permissions);
  const sort = effectiveSort("attendance", query.sort);
  try {
    const context = await findAccessibleReportOfferingContext(
      db,
      institutionId,
      subjectOfferingId,
      callerMembershipId,
      policy.broad,
    );
    if (!context) throw new GradeOfferingNotFoundError();
    const dateRange = resolveReportDateRange(context, query.dateFrom, query.dateTo);
    const search = normalizedSearch(query.search);
    const requestedRosterLimit = query.rejectWhenMore
      ? query.offset + query.limit + 1
      : MAX_REPORT_ATTENDANCE_ROSTER_ROWS + 1;
    const rosterLimit = Math.min(
      requestedRosterLimit,
      MAX_REPORT_ATTENDANCE_ROSTER_ROWS + 1,
    );
    const students = await listOfferingStudents(
      db,
      institutionId,
      subjectOfferingId,
      search,
      rosterLimit,
    );
    if (students.length > MAX_REPORT_ATTENDANCE_ROSTER_ROWS) {
      throw new ReportResultLimitExceededError();
    }
    if (query.rejectWhenMore && students.length > query.offset + query.limit) {
      throw new ReportResultLimitExceededError();
    }
    const readModel = await buildOfferingAttendanceSummary(
      db,
      institutionId,
      subjectOfferingId,
      dateRange,
      "custom_range",
      false,
      students,
      MAX_REPORT_ATTENDANCE_SOURCE_RECORDS,
    );

    const riskEvaluatedAt = new Date();
    const risks = await evaluateStudentRiskRoster(
      db,
      institutionId,
      students.map((student) => student.studentMembershipId),
      riskEvaluatedAt,
      MAX_REPORT_ATTENDANCE_SOURCE_RECORDS,
    );
    const summaryByStudent = new Map(
      readModel.summaries.map((summary) => [summary.studentId, summary]),
    );
    const fullItems = students.map((student) => {
      const summary = summaryByStudent.get(student.studentMembershipId);
      const risk = risks.get(student.studentMembershipId);
      if (!summary || !risk) {
        throw new Error("Attendance report read model is missing an authorized roster row");
      }
      return {
        rowId: student.offeringEnrollmentId,
        studentName: student.displayName ?? "",
        presentCount: summary.presentCount,
        absentCount: summary.absentCount,
        lateCount: summary.lateCount,
        excusedCount: summary.excusedCount,
        totalRecorded: summary.recordedSessions,
        countableSessions: summary.countableSessions,
        recordedSessions: summary.recordedSessions,
        missingCount: summary.missingCount,
        attendanceRate: summary.attendanceRate,
        absenceRate: summary.absenceRate,
        calculationState: summary.calculationState,
        currentRiskState: risk.riskState,
      };
    });
    const direction = sort.direction === "asc" ? 1 : -1;
    fullItems.sort((a, b) => {
      const primary = sort.field === "rowId"
        ? a.rowId.localeCompare(b.rowId)
        : a.studentName.localeCompare(b.studentName, undefined, { sensitivity: "base" });
      if (primary !== 0) return primary * direction;
      return a.rowId.localeCompare(b.rowId);
    });
    const page = fullItems.slice(query.offset, query.offset + query.limit);
    const hasMore = fullItems.length > query.offset + query.limit;

    const statusCounts = {
      present: 0,
      absent: 0,
      late: 0,
      excused: 0,
      missing: readModel.summaries.reduce((total, summary) => total + summary.missingCount, 0),
    };
    for (const record of readModel.allRecords) {
      statusCounts[record.status as keyof Omit<typeof statusCounts, "missing">]++;
    }
    const currentRisk = summarizeRiskStates(
      [...risks.values()].map((risk) => risk.riskState),
    );
    const calculationState =
      readModel.countableOfferingSessionCount === 0 || readModel.totalStudentSessions === 0
        ? "NO_COUNTABLE_SESSIONS"
        : readModel.allRecords.length === 0
          ? "INCOMPLETE_DATA"
          : "VALID";

    return {
      reportKey: "attendance" as const,
      effectiveContext: toAcademicContext(context),
      appliedFilters: {
        subjectOfferingId,
        dateRange,
        ...(search ? { search } : {}),
      },
      sort,
      generatedAt: new Date().toISOString(),
      pagination: { limit: query.limit, offset: query.offset, hasMore },
      subjectOffering: { subjectName: context.subject_name, termName: context.term_name },
      countableOfferingSessionCount: readModel.countableOfferingSessionCount,
      summary: {
        countableOfferingSessionCount: readModel.countableOfferingSessionCount,
        eligibleStudentCount: readModel.summaries.length,
        eligibleStudentSessions: readModel.totalStudentSessions,
        recordedStudentSessions: readModel.allRecords.length,
        statusCounts,
        attendanceRate: computeAttendanceRate(readModel.allRecords, readModel.totalStudentSessions),
        absenceRate: computeAbsenceRate(readModel.allRecords, readModel.totalStudentSessions, false),
        calculationState,
        currentRisk: { ...currentRisk, evaluatedAt: riskEvaluatedAt.toISOString() },
      },
      items: page,
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    if (error instanceof AttendanceSourceLimitExceededError) {
      throw new ReportResultLimitExceededError();
    }
    if (error instanceof ReportDateRangeError) throw error;
    mapPgError(error);
  }
}

export async function getOwnAttendanceReportV2(
  institutionId: string,
  studentMembershipId: string,
  subjectOfferingId: string,
  query: {
    dateFrom?: string;
    dateTo?: string;
    limit: number;
    offset: number;
    rejectWhenMore?: boolean;
  },
) {
  const db = getDb();
  try {
    const context = await findAccessibleStudentReportOfferingContext(
      db,
      institutionId,
      subjectOfferingId,
      studentMembershipId,
    );
    if (!context) throw new GradeOfferingNotFoundError();
    const dateRange = resolveReportDateRange(context, query.dateFrom, query.dateTo);
    const preflightRows = query.rejectWhenMore
      ? await listOwnAttendanceReportRows(
          db,
          institutionId,
          studentMembershipId,
          subjectOfferingId,
          dateRange.from,
          dateRange.to,
          query.limit + 1,
          query.offset,
        )
      : undefined;
    if (preflightRows && preflightRows.length > query.limit) {
      throw new ReportResultLimitExceededError();
    }
    const summary = await buildOwnOfferingAttendanceSummary(
      db,
      institutionId,
      subjectOfferingId,
      studentMembershipId,
      dateRange,
      MAX_REPORT_ATTENDANCE_SOURCE_RECORDS,
    );
    const evaluatedAt = new Date();
    const risk = await evaluateStudentRisk(db, institutionId, studentMembershipId, {
      asOf: evaluatedAt,
      maxSourceRecords: MAX_REPORT_ATTENDANCE_SOURCE_RECORDS,
    });
    const rows = preflightRows ?? await listOwnAttendanceReportRows(
      db,
      institutionId,
      studentMembershipId,
      subjectOfferingId,
      dateRange.from,
      dateRange.to,
      query.limit + 1,
      query.offset,
    );
    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;

    return {
      reportKey: "attendance-own" as const,
      effectiveContext: toAcademicContext(context),
      appliedFilters: { subjectOfferingId, dateRange },
      generatedAt: evaluatedAt.toISOString(),
      pagination: { limit: query.limit, offset: query.offset, hasMore },
      subjectOffering: { subjectName: context.subject_name, termName: context.term_name },
      summary: {
        countableSessions: summary.countableSessions,
        recordedSessions: summary.recordedSessions,
        presentCount: summary.presentCount,
        absentCount: summary.absentCount,
        lateCount: summary.lateCount,
        excusedCount: summary.excusedCount,
        missingCount: summary.missingCount,
        attendanceRate: summary.attendanceRate,
        absenceRate: summary.absenceRate,
        calculationState: summary.calculationState,
        currentRiskState: risk.riskState,
        currentRiskEvaluatedAt: risk.evaluatedAt,
      },
      items: page.map((row) => ({
        sessionDate: String(row.session_date).slice(0, 10),
        startTime: row.start_time,
        sessionStatus: row.session_status,
        status: row.status,
        subjectName: row.subject_name,
        subjectCode: row.subject_code,
        sessionTypeName: row.session_type_name,
      })),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    if (error instanceof AttendanceSourceLimitExceededError) {
      throw new ReportResultLimitExceededError();
    }
    if (error instanceof ReportDateRangeError) throw error;
    mapPgError(error);
  }
}

// ── Grades ───────────────────────────────────────────────────────────────────

export async function getGradeReport(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  subjectOfferingId: string,
  query: {
    search?: string;
    limit: number;
    offset: number;
    sort?: ReportSort;
    rejectWhenMore?: boolean;
  },
) {
  const db = getDb();
  const policy = resolveReportAccessPolicy(callerMembershipId, permissions);
  const sort = effectiveSort("grades", query.sort);
  try {
    const context = await findAccessibleReportOfferingContext(
      db,
      institutionId,
      subjectOfferingId,
      callerMembershipId,
      policy.broad,
    );
    if (!context) throw new GradeOfferingNotFoundError();

    const enrollments = await listGradeReportEnrollments(
      db,
      institutionId,
      subjectOfferingId,
      query.limit + 1,
      query.offset,
      query.search,
      sort,
    );
    const hasMore = enrollments.length > query.limit;
    if (query.rejectWhenMore && hasMore) throw new ReportResultLimitExceededError();
    const page = hasMore ? enrollments.slice(0, query.limit) : enrollments;
    const items = await buildGradeReport(db, institutionId, subjectOfferingId, page);
    const search = normalizedSearch(query.search);
    return {
      reportKey: "grades" as const,
      effectiveContext: toAcademicContext(context),
      appliedFilters: {
        subjectOfferingId,
        ...(search ? { search } : {}),
      },
      sort,
      generatedAt: new Date().toISOString(),
      pagination: { limit: query.limit, offset: query.offset, hasMore },
      subjectOffering: { subjectName: context.subject_name, termName: context.term_name },
      items,
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    mapPgError(error);
  }
}

// ── Assignments ──────────────────────────────────────────────────────────────

function reportIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export async function getAssignmentReportV2(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  subjectOfferingId: string,
  query: {
    search?: string;
    limit: number;
    offset: number;
    sort?: ReportSort;
    rejectWhenMore?: boolean;
  },
) {
  const db = getDb();
  const policy = resolveReportAccessPolicy(callerMembershipId, permissions);
  const sort = effectiveSort("assignments", query.sort);
  try {
    const context = await findAccessibleReportOfferingContext(
      db,
      institutionId,
      subjectOfferingId,
      callerMembershipId,
      policy.broad,
    );
    if (!context) throw new GradeOfferingNotFoundError();

    const search = normalizedSearch(query.search);
    const rowsPromise = listAssignmentReportRows(
      db,
      institutionId,
      subjectOfferingId,
      callerMembershipId,
      policy.broad,
      search,
      query.limit,
      query.offset,
      sort,
    );
    const summaryPromise = query.rejectWhenMore
      ? undefined
      : summarizeAssignmentReport(
          db,
          institutionId,
          subjectOfferingId,
          callerMembershipId,
          policy.broad,
          search,
        );
    const rows = await rowsPromise;
    const hasMore = rows.length > query.limit;
    if (query.rejectWhenMore && hasMore) throw new ReportResultLimitExceededError();
    const summary = summaryPromise
      ? await summaryPromise
      : await summarizeAssignmentReport(
          db,
          institutionId,
          subjectOfferingId,
          callerMembershipId,
          policy.broad,
          search,
        );
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      reportKey: "assignments" as const,
      effectiveContext: toAcademicContext(context),
      appliedFilters: {
        subjectOfferingId,
        ...(search ? { search } : {}),
      },
      sort,
      generatedAt: new Date().toISOString(),
      pagination: { limit: query.limit, offset: query.offset, hasMore },
      subjectOffering: { subjectName: context.subject_name, termName: context.term_name },
      summary: {
        assignmentsRepresented: summary.assignment_count,
        assignmentStudentRows: summary.assignment_student_rows,
        submissionRecords: summary.submission_records,
      },
      items: page.map((row) => {
        const submittedAt = row.submitted_at
          ? row.submitted_at instanceof Date
            ? row.submitted_at
            : new Date(row.submitted_at)
          : null;
        const dueAt = row.due_at
          ? row.due_at instanceof Date
            ? row.due_at
            : new Date(row.due_at)
          : null;
        return {
          rowId: row.row_id,
          assignmentId: row.assignment_id,
          assignmentTitle: row.assignment_title,
          assignmentStatus: row.assignment_status,
          dueAt: reportIso(row.due_at),
          offeringEnrollmentId: row.offering_enrollment_id,
          studentName: row.student_name,
          submissionRecorded: row.submission_id !== null,
          submittedAt: reportIso(row.submitted_at),
          isLate: row.submission_id && submittedAt
            ? isLateSubmission(submittedAt, dueAt)
            : null,
        };
      }),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    mapPgError(error);
  }
}

// ── Assessments ──────────────────────────────────────────────────────────────

export async function getAssessmentReportV2(
  institutionId: string,
  callerMembershipId: string,
  permissions: ReadonlySet<PermissionKey>,
  subjectOfferingId: string,
  query: {
    search?: string;
    attemptStatus?: AssessmentAttemptStatus;
    limit: number;
    offset: number;
    sort?: ReportSort;
    rejectWhenMore?: boolean;
  },
) {
  const db = getDb();
  const policy = resolveReportAccessPolicy(callerMembershipId, permissions);
  const sort = effectiveSort("assessments", query.sort);
  try {
    const context = await findAccessibleReportOfferingContext(
      db,
      institutionId,
      subjectOfferingId,
      callerMembershipId,
      policy.broad,
    );
    if (!context) throw new GradeOfferingNotFoundError();

    const search = normalizedSearch(query.search);
    const rowsPromise = listAssessmentReportRows(
      db,
      institutionId,
      subjectOfferingId,
      callerMembershipId,
      policy.broad,
      search,
      query.attemptStatus,
      query.limit,
      query.offset,
      sort,
    );
    const summaryPromise = query.rejectWhenMore
      ? undefined
      : summarizeAssessmentReport(
          db,
          institutionId,
          subjectOfferingId,
          callerMembershipId,
          policy.broad,
          search,
          query.attemptStatus,
        );
    const rows = await rowsPromise;
    const hasMore = rows.length > query.limit;
    if (query.rejectWhenMore && hasMore) throw new ReportResultLimitExceededError();
    const summary = summaryPromise
      ? await summaryPromise
      : await summarizeAssessmentReport(
          db,
          institutionId,
          subjectOfferingId,
          callerMembershipId,
          policy.broad,
          search,
          query.attemptStatus,
        );
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    return {
      reportKey: "assessments" as const,
      effectiveContext: toAcademicContext(context),
      appliedFilters: {
        subjectOfferingId,
        ...(search ? { search } : {}),
        ...(query.attemptStatus ? { attemptStatus: query.attemptStatus } : {}),
      },
      sort,
      generatedAt: new Date().toISOString(),
      pagination: { limit: query.limit, offset: query.offset, hasMore },
      subjectOffering: { subjectName: context.subject_name, termName: context.term_name },
      summary: {
        assessments: summary.assessment_count,
        attempts: summary.attempt_count,
        attemptStatuses: {
          inProgress: summary.in_progress_count,
          submitted: summary.submitted_count,
        },
      },
      items: page.map((row) => {
        const score = row.score === null ? null : Number(row.score);
        const maxScore = row.max_score === null ? null : Number(row.max_score);
        return {
          rowId: row.row_id,
          assessmentId: row.assessment_id,
          assessmentTitle: row.assessment_title,
          assessmentStatus: row.assessment_status,
          offeringEnrollmentId: row.offering_enrollment_id,
          studentName: row.student_name,
          attemptNumber: row.attempt_number,
          status: row.status,
          startedAt: reportIso(row.started_at)!,
          expiresAt: reportIso(row.expires_at),
          submittedAt: reportIso(row.submitted_at),
          score,
          maxScore,
          percentage: score !== null && maxScore !== null
            ? percentage(score, maxScore)
            : null,
        };
      }),
      limit: query.limit,
      offset: query.offset,
      hasMore,
    };
  } catch (error) {
    mapPgError(error);
  }
}
