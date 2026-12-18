import { useQuery } from "@tanstack/react-query";
import type {
  ReportCatalogResponse,
  ReportOfferingListV2Response,
  ReportAttendanceV2Response,
  ReportAttendanceOwnV2Response,
  ReportGradeV2Response,
  ReportAssignmentV2Response,
  ReportAssessmentV2Response,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useReportGate } from "./report-gate";
import {
  reportKeys,
  type NormalizedOfferingQuery,
  type NormalizedAttendanceQuery,
  type NormalizedGradeQuery,
  type NormalizedAssignmentQuery,
  type NormalizedAssessmentQuery,
  type NormalizedOwnAttendanceQuery,
} from "./report-keys";

export function useReportOfferings(query: NormalizedOfferingQuery) {
  const gate = useReportGate();
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  params.set("limit", String(query.limit));
  params.set("offset", String(query.offset));
  return useQuery({
    queryKey: reportKeys.offerings(gate, query),
    enabled: gate.reportsRead,
    queryFn: ({ signal }) =>
      tenantApiClient<ReportOfferingListV2Response>(
        `/api/v2/reports/offerings?${params.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useReportCatalog() {
  const gate = useReportGate();
  return useQuery({
    queryKey: reportKeys.catalog(gate),
    enabled: gate.reportsRead,
    queryFn: ({ signal }) =>
      tenantApiClient<ReportCatalogResponse>(
        "/api/v2/reports/catalog",
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useReportAttendance(
  offeringId: string,
  query: NormalizedAttendanceQuery,
) {
  const gate = useReportGate();
  const params = new URLSearchParams();
  params.set("subjectOfferingId", offeringId);
  if (query.dateFrom) params.set("dateFrom", query.dateFrom);
  if (query.dateTo) params.set("dateTo", query.dateTo);
  if (query.search) params.set("search", query.search);
  if (query.sortField) params.set("sortField", query.sortField);
  if (query.sortDirection) params.set("sortDirection", query.sortDirection);
  params.set("limit", String(query.limit));
  params.set("offset", String(query.offset));
  return useQuery({
    queryKey: reportKeys.attendance(gate, offeringId, query),
    enabled: gate.reportsRead && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<ReportAttendanceV2Response>(
        `/api/v2/reports/attendance?${params.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useReportGrades(
  offeringId: string,
  query: NormalizedGradeQuery,
) {
  const gate = useReportGate();
  const params = new URLSearchParams();
  params.set("subjectOfferingId", offeringId);
  if (query.search) params.set("search", query.search);
  if (query.sortField) params.set("sortField", query.sortField);
  if (query.sortDirection) params.set("sortDirection", query.sortDirection);
  params.set("limit", String(query.limit));
  params.set("offset", String(query.offset));
  return useQuery({
    queryKey: reportKeys.grades(gate, offeringId, query),
    enabled: gate.reportsRead && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<ReportGradeV2Response>(
        `/api/v2/reports/grades?${params.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useReportAssignments(
  offeringId: string,
  query: NormalizedAssignmentQuery,
) {
  const gate = useReportGate();
  const params = new URLSearchParams();
  params.set("subjectOfferingId", offeringId);
  if (query.search) params.set("search", query.search);
  if (query.sortField) params.set("sortField", query.sortField);
  if (query.sortDirection) params.set("sortDirection", query.sortDirection);
  params.set("limit", String(query.limit));
  params.set("offset", String(query.offset));
  return useQuery({
    queryKey: reportKeys.assignments(gate, offeringId, query),
    enabled: gate.reportsRead && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<ReportAssignmentV2Response>(
        `/api/v2/reports/assignments?${params.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useReportAssessments(
  offeringId: string,
  query: NormalizedAssessmentQuery,
) {
  const gate = useReportGate();
  const params = new URLSearchParams();
  params.set("subjectOfferingId", offeringId);
  if (query.search) params.set("search", query.search);
  if (query.attemptStatus) params.set("attemptStatus", query.attemptStatus);
  if (query.sortField) params.set("sortField", query.sortField);
  if (query.sortDirection) params.set("sortDirection", query.sortDirection);
  params.set("limit", String(query.limit));
  params.set("offset", String(query.offset));
  return useQuery({
    queryKey: reportKeys.assessments(gate, offeringId, query),
    enabled: gate.reportsRead && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<ReportAssessmentV2Response>(
        `/api/v2/reports/assessments?${params.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useOwnAttendanceOfferings(query: NormalizedOfferingQuery) {
  const gate = useReportGate();
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  params.set("limit", String(query.limit));
  params.set("offset", String(query.offset));
  return useQuery({
    queryKey: reportKeys.ownAttendanceOfferings(gate, query),
    enabled: gate.ownAttendanceRead,
    queryFn: ({ signal }) =>
      tenantApiClient<ReportOfferingListV2Response>(
        `/api/v2/reports/attendance/own/offerings?${params.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useOwnAttendanceReport(query: NormalizedOwnAttendanceQuery) {
  const gate = useReportGate();
  const params = new URLSearchParams();
  params.set("subjectOfferingId", query.subjectOfferingId);
  if (query.dateFrom) params.set("dateFrom", query.dateFrom);
  if (query.dateTo) params.set("dateTo", query.dateTo);
  params.set("limit", String(query.limit));
  params.set("offset", String(query.offset));
  return useQuery({
    queryKey: reportKeys.ownAttendance(gate, query),
    enabled: gate.ownAttendanceRead && Boolean(query.subjectOfferingId),
    queryFn: ({ signal }) =>
      tenantApiClient<ReportAttendanceOwnV2Response>(
        `/api/v2/reports/attendance/own?${params.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}
