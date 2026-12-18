import { useQuery } from "@tanstack/react-query";
import type {
  ListStudentGradesQuery,
  StudentGradesListResponse,
  StudentGradebookDetail,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useGradeGate } from "./grade-gate";
import { gradeKeys } from "./grade-keys";

const params = (value: object) =>
  new URLSearchParams(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  ).toString();

export function useStudentGrades(query: ListStudentGradesQuery) {
  const gate = useGradeGate();
  return useQuery({
    queryKey: gradeKeys.studentList(gate, query),
    enabled: gate.canReadOwn,
    queryFn: ({ signal }) =>
      tenantApiClient<StudentGradesListResponse>(
        `/me/grades?${params(query)}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useStudentGradebook(offeringId: string) {
  const gate = useGradeGate();
  return useQuery({
    queryKey: gradeKeys.studentDetail(gate, offeringId),
    enabled: gate.canReadOwn && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<StudentGradebookDetail>(
        `/me/grades/${offeringId}`,
        gate.institutionId!,
        { signal },
      ),
  });
}