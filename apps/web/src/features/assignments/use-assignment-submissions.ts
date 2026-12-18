import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AssignmentSubmissionRosterQuery, AssignmentSubmissionRosterResponse,
  UpdateOwnAssignmentSubmissionRequest, AssignmentSubmissionResponse } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { assertAssignmentWriteReady, useAssignmentGate } from "./assignment-gate";
import { assignmentKeys } from "./assignment-keys";
export function useAssignmentRoster(id: string, query: AssignmentSubmissionRosterQuery) { const gate = useAssignmentGate();
  const p = new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]));
  return useQuery({ queryKey: assignmentKeys.roster(gate, id, query), enabled: gate.canManage && Boolean(id),
    queryFn: ({ signal }) => tenantApiClient<AssignmentSubmissionRosterResponse>(`/assignments/${id}/submissions?${p}`, gate.institutionId!, { signal }) }); }
export function useAssignmentSubmission(id: string) { const gate = useAssignmentGate(); const client = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateOwnAssignmentSubmissionRequest) => {
      assertAssignmentWriteReady(gate, true);
      return tenantApiClient<{ submission: AssignmentSubmissionResponse }>(`/me/assignments/${id}/submission`,
        gate.institutionId!, { method: "PUT", body: input });
    },
    onSuccess: () => { void client.invalidateQueries({ predicate: ({ queryKey }) =>
      Array.isArray(queryKey) && queryKey[0] === "assignments" && queryKey[2] === gate.applicationUserId &&
      queryKey[3] === gate.institutionMembershipId && queryKey[4] === gate.institutionId &&
      (queryKey[1] === "student-list" || queryKey[1] === "student-detail" || queryKey[1] === "roster") }); },
  });
}
