import { useQuery } from "@tanstack/react-query";
import type { ListMyAssignmentsQuery, StudentAssignmentDetailResponse, StudentAssignmentSummary } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAssignmentGate } from "./assignment-gate";
import { assignmentKeys } from "./assignment-keys";
export interface StudentAssignmentListData { assignments: StudentAssignmentSummary[]; institutionTimezone: string; limit: number; offset: number; hasMore: boolean }
const params = (value: object) => new URLSearchParams(Object.entries(value).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString();
export function useStudentAssignments(query: ListMyAssignmentsQuery) {
  const gate = useAssignmentGate(); return useQuery({ queryKey: assignmentKeys.studentList(gate, query), enabled: gate.canRead,
    queryFn: ({ signal }) => tenantApiClient<StudentAssignmentListData>(`/me/assignments?${params(query)}`, gate.institutionId!, { signal }) });
}
export function useStudentAssignment(id: string) {
  const gate = useAssignmentGate(); return useQuery({ queryKey: assignmentKeys.studentDetail(gate, id), enabled: gate.canRead && Boolean(id),
    queryFn: ({ signal }) => tenantApiClient<StudentAssignmentDetailResponse>(`/me/assignments/${id}`, gate.institutionId!, { signal }) });
}
