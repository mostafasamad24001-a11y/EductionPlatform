import {
  ReportExportTooLargeError,
  type CsvCell,
  type CsvTable,
} from "./report-export.csv.js";
import type {
  getAssessmentReportV2,
  getAssignmentReportV2,
  getAttendanceReportV2,
  getGradeReport,
  getOwnAttendanceReportV2,
} from "./report.service.js";

type AttendanceReportSource = Awaited<ReturnType<typeof getAttendanceReportV2>>;
type GradeReportSource = Awaited<ReturnType<typeof getGradeReport>>;
type AssignmentReportSource = Awaited<ReturnType<typeof getAssignmentReportV2>>;
type AssessmentReportSource = Awaited<ReturnType<typeof getAssessmentReportV2>>;
type OwnAttendanceReportSource = Awaited<ReturnType<typeof getOwnAttendanceReportV2>>;

export type ExportLocale = "en" | "ar";

export interface ReportCsvProjection {
  table: CsvTable;
  reportName: string;
  generatedAt: string;
  timezone: string;
}

function label(locale: ExportLocale, en: string, ar: string): string {
  return locale === "ar" ? ar : en;
}

function formatInstant(value: string | null, timezone: string): string | null {
  if (value === null) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new Error("Report timestamps must be valid instants.");
  }
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const byType = new Map(parts.map((part) => [part.type, part.value]));
  return `${byType.get("year")}-${byType.get("month")}-${byType.get("day")} ${byType.get("hour")}:${byType.get("minute")}:${byType.get("second")}`;
}

function safeNumericString(value: string | null): number | null {
  if (value === null) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    throw new Error("Report numeric values must be finite.");
  }
  return parsed;
}

function enumLabel(
  value: string,
  locale: ExportLocale,
  values: Record<string, readonly [string, string]>,
): string {
  const entry = values[value.toLowerCase()];
  return entry ? label(locale, entry[0], entry[1]) : value;
}

function metadata(
  reportName: string,
  generatedAt: string,
  timezone: string,
  table: CsvTable,
): ReportCsvProjection {
  return { reportName, generatedAt, timezone, table };
}

function projectRows<T>(
  items: readonly T[],
  project: (item: T) => readonly CsvCell[],
): CsvTable["rows"] {
  return function* () {
    for (const item of items) yield project(item);
  };
}

export function projectAttendanceReport(
  report: AttendanceReportSource,
  locale: ExportLocale,
): ReportCsvProjection {
  const timezone = report.effectiveContext.timezone;
  const headers = [
    label(locale, "Student", "الطالب"),
    label(locale, "Present", "حاضر"),
    label(locale, "Absent", "غائب"),
    label(locale, "Late", "متأخر"),
    label(locale, "Excused", "بعذر"),
    label(locale, "Recorded sessions", "الجلسات المسجلة"),
    label(locale, "Countable sessions", "الجلسات المحتسبة"),
    label(locale, "Missing marks", "العلامات المفقودة"),
    label(locale, "Attendance rate (%)", "نسبة الحضور (%)"),
    label(locale, "Absence rate (%)", "نسبة الغياب (%)"),
    label(locale, "Current risk", "حالة المخاطر الحالية"),
  ];
  const rows = projectRows(report.items, (item) => [
    item.studentName,
    item.presentCount,
    item.absentCount,
    item.lateCount,
    item.excusedCount,
    item.recordedSessions,
    item.countableSessions,
    item.missingCount,
    item.attendanceRate,
    item.absenceRate,
    enumLabel(item.currentRiskState, locale, {
      safe: ["Safe", "آمن"],
      at_risk: ["At risk", "معرض للخطر"],
      not_evaluable: ["Not evaluable", "غير قابل للتقييم"],
    }),
  ]);
  return metadata(
    label(locale, "Attendance report", "تقرير الحضور"),
    report.generatedAt,
    timezone,
    { headers, rowCount: report.items.length, rows },
  );
}

export function projectGradeReport(
  report: GradeReportSource,
  locale: ExportLocale,
  maxColumns: number,
): ReportCsvProjection {
  const gradeItems = new Map<string, string>();
  const maxGradeItems = Math.max(0, Math.floor((maxColumns - 4) / 3));
  for (const row of report.items) {
    for (const item of row.gradeItems) {
      const existingName = gradeItems.get(item.gradeItemId);
      if (existingName !== undefined && existingName !== item.gradeItemName) {
        throw new Error("A released grade item changed within one report snapshot.");
      }
      if (existingName === undefined && gradeItems.size >= maxGradeItems) {
        throw new ReportExportTooLargeError();
      }
      gradeItems.set(item.gradeItemId, item.gradeItemName);
    }
  }
  const orderedGradeItems = [...gradeItems.entries()];
  const headers = [
    label(locale, "Student", "الطالب"),
    ...orderedGradeItems.flatMap(([, name]) => [
      `${name} — ${label(locale, "points", "الدرجة")}`,
      `${name} — ${label(locale, "maximum points", "الدرجة القصوى")}`,
      `${name} — ${label(locale, "percentage (%)", "النسبة (%)")}`,
    ]),
    label(locale, "Overall earned points", "إجمالي النقاط المكتسبة"),
    label(locale, "Overall maximum points", "إجمالي النقاط القصوى"),
    label(locale, "Overall percentage (%)", "النسبة الإجمالية (%)"),
  ];
  const rows = projectRows(report.items, (row) => {
    const byItem = new Map(row.gradeItems.map((item) => [item.gradeItemId, item]));
    return [
      row.studentName,
      ...orderedGradeItems.flatMap(([gradeItemId]) => {
        const item = byItem.get(gradeItemId);
        return [
          safeNumericString(item?.points ?? null),
          safeNumericString(item?.maxPoints ?? null),
          item?.percentage ?? null,
        ];
      }),
      row.overall?.earnedPoints ?? null,
      row.overall?.maxPoints ?? null,
      row.overall?.percentage ?? null,
    ];
  });
  return metadata(
    label(locale, "Grades report", "تقرير الدرجات"),
    report.generatedAt,
    report.effectiveContext.timezone,
    { headers, rowCount: report.items.length, rows },
  );
}

export function projectAssignmentReport(
  report: AssignmentReportSource,
  locale: ExportLocale,
): ReportCsvProjection {
  const timezone = report.effectiveContext.timezone;
  const headers = [
    label(locale, "Assignment", "الواجب"),
    label(locale, "Assignment status", "حالة الواجب"),
    label(locale, "Student", "الطالب"),
    `${label(locale, "Due at", "موعد التسليم")} (${timezone})`,
    label(locale, "Submission record", "سجل التسليم"),
    `${label(locale, "Submitted at", "وقت التسليم")} (${timezone})`,
    label(locale, "Timing", "التوقيت"),
  ];
  const rows = projectRows(report.items, (item) => [
    item.assignmentTitle,
    enumLabel(item.assignmentStatus, locale, {
      draft: ["Draft", "مسودة"],
      published: ["Published", "منشور"],
      archived: ["Archived", "مؤرشف"],
    }),
    item.studentName,
    formatInstant(item.dueAt, timezone),
    item.submissionRecorded
      ? label(locale, "Record exists", "يوجد سجل تسليم")
      : label(locale, "No submission record", "لا يوجد سجل تسليم"),
    formatInstant(item.submittedAt, timezone),
    item.isLate === null
      ? "—"
      : item.isLate
        ? label(locale, "Late", "متأخر")
        : label(locale, "Not late", "غير متأخر"),
  ]);
  return metadata(
    label(locale, "Assignments report", "تقرير الواجبات"),
    report.generatedAt,
    timezone,
    { headers, rowCount: report.items.length, rows },
  );
}

export function projectAssessmentReport(
  report: AssessmentReportSource,
  locale: ExportLocale,
): ReportCsvProjection {
  const timezone = report.effectiveContext.timezone;
  const headers = [
    label(locale, "Assessment", "التقييم"),
    label(locale, "Assessment status", "حالة التقييم"),
    label(locale, "Student", "الطالب"),
    label(locale, "Attempt", "المحاولة"),
    label(locale, "Attempt status", "حالة المحاولة"),
    `${label(locale, "Started at", "وقت البدء")} (${timezone})`,
    `${label(locale, "Expires at", "وقت الانتهاء")} (${timezone})`,
    `${label(locale, "Submitted at", "وقت التسليم")} (${timezone})`,
    label(locale, "Stored score", "الدرجة المسجلة"),
    label(locale, "Maximum score", "الدرجة القصوى"),
    label(locale, "Percentage (%)", "النسبة (%)"),
  ];
  const rows = projectRows(report.items, (item) => [
    item.assessmentTitle,
    enumLabel(item.assessmentStatus, locale, {
      draft: ["Draft", "مسودة"],
      published: ["Published", "منشور"],
      archived: ["Archived", "مؤرشف"],
    }),
    item.studentName,
    item.attemptNumber,
    enumLabel(item.status, locale, {
      in_progress: ["In progress", "قيد التنفيذ"],
      submitted: ["Submitted", "تم التسليم"],
    }),
    formatInstant(item.startedAt, timezone),
    formatInstant(item.expiresAt, timezone),
    formatInstant(item.submittedAt, timezone),
    item.score,
    item.maxScore,
    item.percentage,
  ]);
  return metadata(
    label(locale, "Assessments report", "تقرير التقييمات"),
    report.generatedAt,
    timezone,
    { headers, rowCount: report.items.length, rows },
  );
}

export function projectOwnAttendanceReport(
  report: OwnAttendanceReportSource,
  locale: ExportLocale,
): ReportCsvProjection {
  const headers = [
    label(locale, "Session date", "تاريخ الجلسة"),
    label(locale, "Start time", "وقت البدء"),
    label(locale, "Session status", "حالة الجلسة"),
    label(locale, "Attendance status", "حالة الحضور"),
    label(locale, "Subject", "المادة"),
    label(locale, "Subject code", "رمز المادة"),
    label(locale, "Session type", "نوع الجلسة"),
  ];
  const rows = projectRows(report.items, (item) => [
    item.sessionDate,
    item.startTime,
    enumLabel(item.sessionStatus, locale, {
      scheduled: ["Scheduled", "مجدولة"],
      cancelled: ["Cancelled", "ملغاة"],
    }),
    enumLabel(item.status, locale, {
      present: ["Present", "حاضر"],
      absent: ["Absent", "غائب"],
      late: ["Late", "متأخر"],
      excused: ["Excused", "بعذر"],
    }),
    item.subjectName,
    item.subjectCode,
    item.sessionTypeName,
  ]);
  return metadata(
    label(locale, "My attendance report", "تقرير حضوري"),
    report.generatedAt,
    report.effectiveContext.timezone,
    { headers, rowCount: report.items.length, rows },
  );
}
