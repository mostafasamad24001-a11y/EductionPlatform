import { useQuery } from "@tanstack/react-query";
import type {
  ListStudentAssessmentsQuery,
  StudentAssessmentDetailResponse,
  StudentAssessmentSummary,
  StudentAttemptSummary,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAssessmentGate } from "./assessment-gate";
import { assessmentKeys } from "./assessment-keys";

export interface StudentAssessmentListData {
  assessments: StudentAssessmentSummary[];
  institutionTimezone: string;
  limit: number;
  offset: number;
  hasMore: boolean;
}

const params = (value: object) =>
  new URLSearchParams(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  ).toString();

export function useStudentAssessments(query: ListStudentAssessmentsQuery) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: assessmentKeys.studentList(gate, query),
    enabled: gate.canRead,
    queryFn: ({ signal }) =>
      tenantApiClient<StudentAssessmentListData>(
        `/me/assessments?${params(query)}`,
        gate.institutionId!,
      { signal },
      ),
  });
}

export function useStudentAssessmentDetail(id: string) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: assessmentKeys.studentDetail(gate, id),
    enabled: gate.canRead && Boolean(id),
    queryFn: ({ signal }) =>
      tenantApiClient<StudentAssessmentDetailResponse>(
        `/me/assessments/${id}`,
        gate.institutionId!,
      { signal },
      ),
  });
}

export function useAttemptHistory(assessmentId: string) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: assessmentKeys.attemptHistory(gate, assessmentId),
    enabled: gate.canRead && Boolean(assessmentId),
    queryFn: ({ signal }) =>
      tenantApiClient<{ assessmentId: string; attempts: StudentAttemptSummary[] }>(
        `/me/assessments/${assessmentId}/attempts`,
        gate.institutionId!,
      { signal },
      ),
  });
}
