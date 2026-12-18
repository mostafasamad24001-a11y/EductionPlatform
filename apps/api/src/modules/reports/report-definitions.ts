import type {
  ReportCatalogResponse,
  ReportExportFormat,
  ReportKey,
} from "@education-template/shared";

/**
 * Product-defined report capabilities. This registry contains metadata only:
 * all report data continues to come from the owning domain's read path.
 */
interface ReportDefinition {
  key: ReportKey;
  labelKey: string;
  domain: "attendance" | "grades" | "assignments" | "assessments";
  audience: "staff" | "student";
  allowedExportFormats: readonly ReportExportFormat[];
  maxSyncExportRows: number;
  maxSyncExportColumns: number;
  supportedFilters: readonly ("subjectOfferingId" | "dateRange" | "search" | "attemptStatus")[];
  supportsSummary: boolean;
  supportsDetails: boolean;
  supportsPagination: boolean;
  defaultSort: { field: "studentName" | "rowId"; direction: "asc" | "desc" };
  stableTieBreak: "rowId";
}

export const REPORT_DEFINITIONS = [
  {
    key: "attendance",
    labelKey: "reports.attendance",
    domain: "attendance",
    audience: "staff",
    allowedExportFormats: ["csv"],
    maxSyncExportRows: 1_000,
    maxSyncExportColumns: 128,
    supportedFilters: ["subjectOfferingId", "dateRange", "search"],
    supportsSummary: true,
    supportsDetails: true,
    supportsPagination: true,
    defaultSort: { field: "studentName", direction: "asc" },
    stableTieBreak: "rowId",
  },
  {
    key: "grades",
    labelKey: "reports.grades",
    domain: "grades",
    audience: "staff",
    allowedExportFormats: ["csv"],
    maxSyncExportRows: 1_000,
    maxSyncExportColumns: 128,
    supportedFilters: ["subjectOfferingId", "search"],
    supportsSummary: false,
    supportsDetails: true,
    supportsPagination: true,
    defaultSort: { field: "rowId", direction: "asc" },
    stableTieBreak: "rowId",
  },
  {
    key: "assignments",
    labelKey: "reports.assignments",
    domain: "assignments",
    audience: "staff",
    allowedExportFormats: ["csv"],
    maxSyncExportRows: 1_000,
    maxSyncExportColumns: 128,
    supportedFilters: ["subjectOfferingId", "search"],
    supportsSummary: true,
    supportsDetails: true,
    supportsPagination: true,
    defaultSort: { field: "studentName", direction: "asc" },
    stableTieBreak: "rowId",
  },
  {
    key: "assessments",
    labelKey: "reports.assessments",
    domain: "assessments",
    audience: "staff",
    allowedExportFormats: ["csv"],
    maxSyncExportRows: 1_000,
    maxSyncExportColumns: 128,
    supportedFilters: ["subjectOfferingId", "search", "attemptStatus"],
    supportsSummary: true,
    supportsDetails: true,
    supportsPagination: true,
    defaultSort: { field: "studentName", direction: "asc" },
    stableTieBreak: "rowId",
  },
  {
    key: "attendance-own",
    labelKey: "reports.attendanceOwn",
    domain: "attendance",
    audience: "student",
    allowedExportFormats: ["csv"],
    maxSyncExportRows: 1_000,
    maxSyncExportColumns: 128,
    supportedFilters: ["subjectOfferingId", "dateRange"],
    supportsSummary: true,
    supportsDetails: true,
    supportsPagination: true,
    defaultSort: { field: "rowId", direction: "desc" },
    stableTieBreak: "rowId",
  },
] as const satisfies readonly ReportDefinition[];

export function resolveReportDefinition(key: string): ReportDefinition | undefined {
  return REPORT_DEFINITIONS.find((definition) => definition.key === key);
}

export function getAuthorizedReportCatalog(audience: "staff" | "student" = "staff"): ReportCatalogResponse {
  return {
    reports: REPORT_DEFINITIONS.map(
      ({
        key,
        labelKey,
        domain,
        audience: definitionAudience,
        allowedExportFormats,
        supportedFilters,
        supportsSummary,
        supportsDetails,
        supportsPagination,
      }) => ({
        key,
        labelKey,
        domain,
        audience: definitionAudience,
        allowedExportFormats: [...allowedExportFormats],
        supportedFilters: [...supportedFilters],
        supportsSummary,
        supportsDetails,
        supportsPagination,
      }),
    ).filter((definition) => definition.audience === audience),
  };
}
