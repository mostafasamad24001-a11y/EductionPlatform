import type { useReportGate } from "./report-gate";

type Gate = ReturnType<typeof useReportGate>;

const scope = (g: Gate) =>
  [g.applicationUserId, g.institutionMembershipId, g.institutionId, g.persona] as const;

export interface NormalizedOfferingQuery {
  search: string;
  limit: number;
  offset: number;
}

export interface NormalizedAttendanceQuery {
  dateFrom: string | undefined;
  dateTo: string | undefined;
  search: string;
  limit: number;
  offset: number;
  sortField?: "studentName" | "rowId";
  sortDirection?: "asc" | "desc";
}

export interface NormalizedGradeQuery {
  search: string;
  limit: number;
  offset: number;
  sortField?: "studentName" | "rowId";
  sortDirection?: "asc" | "desc";
}

export interface NormalizedAssignmentQuery {
  search: string;
  limit: number;
  offset: number;
  sortField?: "studentName" | "rowId";
  sortDirection?: "asc" | "desc";
}

export interface NormalizedAssessmentQuery {
  search: string;
  attemptStatus: "in_progress" | "submitted" | undefined;
  limit: number;
  offset: number;
  sortField?: "studentName" | "rowId";
  sortDirection?: "asc" | "desc";
}

export interface NormalizedOwnAttendanceQuery {
  subjectOfferingId: string;
  dateFrom: string | undefined;
  dateTo: string | undefined;
  limit: number;
  offset: number;
}

export const reportKeys = {
  all: ["reports"] as const,

  catalog: (g: Gate) =>
    ["reports", "catalog", ...scope(g)] as const,

  offerings: (g: Gate, q: NormalizedOfferingQuery) =>
    ["reports", "offerings", ...scope(g), q] as const,

  attendance: (g: Gate, offeringId: string, q: NormalizedAttendanceQuery) =>
    ["reports", "attendance", ...scope(g), offeringId, q] as const,

  grades: (g: Gate, offeringId: string, q: NormalizedGradeQuery) =>
    ["reports", "grades", ...scope(g), offeringId, q] as const,

  assignments: (g: Gate, offeringId: string, q: NormalizedAssignmentQuery) =>
    ["reports", "assignments", ...scope(g), offeringId, q] as const,

  assessments: (g: Gate, offeringId: string, q: NormalizedAssessmentQuery) =>
    ["reports", "assessments", ...scope(g), offeringId, q] as const,

  ownAttendanceOfferings: (g: Gate, q: NormalizedOfferingQuery) =>
    ["reports", "attendance-own", "offerings", ...scope(g), q] as const,

  ownAttendance: (g: Gate, q: NormalizedOwnAttendanceQuery) =>
    ["reports", "attendance-own", ...scope(g), q.subjectOfferingId, q] as const,
};
