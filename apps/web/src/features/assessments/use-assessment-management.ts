import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  ListManagerAssessmentsQuery,
  ManagerAssessmentDetailResponse,
  ManagerAssessmentSummary,
  ManagerAttemptDetailResponse,
  ManagerAttemptRosterResponse,
  CreateAssessmentRequest,
  PatchAssessmentRequest,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAssessmentGate } from "./assessment-gate";
import { assessmentKeys } from "./assessment-keys";

export interface ManagerAssessmentListRow {
  id: string;
  title: string;
  status: ManagerAssessmentSummary["status"];
  subject_name: string;
  cohort_name: string;
  term_name: string;
  attempt_count: number;
  time_limit_minutes: number | null;
}

export type ManagerAssessmentListData =
  | {
      assessments: ManagerAssessmentSummary[];
      hasMore: boolean;
    }
  | {
      rows: ManagerAssessmentListRow[];
      hasMore: boolean;
    };

export interface ManagerQuestionRow {
  id: string;
  text: string;
  questionType: "single_choice" | "multiple_choice" | "true_false";
  points: string | number;
  sequence: number;
}

export interface ManagerChoiceRow {
  id: string;
  question_id: string;
  text: string;
  sequence: number;
  is_correct: boolean;
}

export type ManagerAttemptDetailWithAnswers = ManagerAttemptDetailResponse & {
  answers?: ManagerAttemptDetailResponse["questions"][number][];
};

const params = (value: object) =>
  new URLSearchParams(
    Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .map(([k, v]) => [k, String(v)]),
  ).toString();

export function useManagerAssessments(query: ListManagerAssessmentsQuery) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: assessmentKeys.manageList(gate, query),
    enabled: gate.canManage,
    queryFn: ({ signal }) =>
      tenantApiClient<ManagerAssessmentListData>(
        `/assessments?${params(query)}`,
        gate.institutionId!,
      { signal },
      ),
  });
}

export function useManagerAssessmentDetail(id: string) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: assessmentKeys.manageDetail(gate, id),
    enabled: gate.canManage && Boolean(id),
    queryFn: ({ signal }) =>
      tenantApiClient<ManagerAssessmentDetailResponse>(
        `/assessments/${id}`,
        gate.institutionId!,
      { signal },
      ),
  });
}

export function useCreateAssessment() {
  const gate = useAssessmentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateAssessmentRequest) =>
      tenantApiClient<ManagerAssessmentSummary>("/assessments", gate.institutionId!, {
        method: "POST",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: assessmentKeys.all });
    },
  });
}

export function usePatchAssessment(assessmentId: string) {
  const gate = useAssessmentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: PatchAssessmentRequest) =>
      tenantApiClient<unknown>(`/assessments/${assessmentId}`, gate.institutionId!, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: assessmentKeys.all });
    },
  });
}

export function useDeleteAssessment() {
  const gate = useAssessmentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (assessmentId: string) =>
      tenantApiClient<void>(`/assessments/${assessmentId}`, gate.institutionId!, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: assessmentKeys.all });
    },
  });
}

export function useAssessmentQuestions(assessmentId: string) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: assessmentKeys.questions(gate, assessmentId),
    enabled: gate.canManage && Boolean(assessmentId),
    queryFn: ({ signal }) =>
      tenantApiClient<{ questions: ManagerQuestionRow[]; choices: ManagerChoiceRow[] }>(
        `/assessments/${assessmentId}/questions`,
        gate.institutionId!,
      { signal },
      ),
  });
}

export function useAssessmentRoster(assessmentId: string) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: assessmentKeys.roster(gate, assessmentId),
    enabled: gate.canManage && Boolean(assessmentId),
    queryFn: ({ signal }) =>
      tenantApiClient<ManagerAttemptRosterResponse>(
        `/assessments/${assessmentId}/attempts?limit=50&offset=0`,
        gate.institutionId!,
      { signal },
      ),
  });
}

export function useManagerAttemptDetail(assessmentId: string, attemptId: string) {
  const gate = useAssessmentGate();
  return useQuery({
    queryKey: [...assessmentKeys.roster(gate, assessmentId), "attempt", attemptId],
    enabled: gate.canManage && Boolean(assessmentId) && Boolean(attemptId),
    queryFn: ({ signal }) =>
      tenantApiClient<ManagerAttemptDetailWithAnswers>(
        `/assessments/${assessmentId}/attempts/${attemptId}`,
        gate.institutionId!,
      { signal },
      ),
  });
}
