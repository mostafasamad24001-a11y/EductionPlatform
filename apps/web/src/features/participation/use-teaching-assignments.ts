import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  TeachingAssignmentResponse,
  CreateTeachingAssignmentRequest,
} from "@education-template/shared";
import { participationKeys, type NormalizedTAFilters } from "./participation-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "../academics/academic-gate";
import { AcademicWriteUnavailableError } from "../academics/academic-error-map";

interface TeachingAssignmentListPayload {
  teachingAssignments: TeachingAssignmentResponse[];
}

/** List teaching assignments for the current tenant. Read-only access. */
export function useTeachingAssignments(filters?: NormalizedTAFilters) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<TeachingAssignmentListPayload>({
    queryKey: institutionId
      ? participationKeys.teachingAssignments(institutionId, filters ?? {})
      : participationKeys.all,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (filters?.institutionMembershipId) params.set("institutionMembershipId", filters.institutionMembershipId);
      if (filters?.subjectOfferingId) params.set("subjectOfferingId", filters.subjectOfferingId);
      const qs = params.toString();
      return tenantApiClient<TeachingAssignmentListPayload>(
        `/teaching-assignments${qs ? `?${qs}` : ""}`,
        institutionId!,
        { signal },
      );
    },
    enabled,
  });
}

/** Fetch a single teaching assignment by ID. Read-only access. */
export function useTeachingAssignment(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<TeachingAssignmentResponse>({
    queryKey:
      institutionId && id
        ? participationKeys.teachingAssignment(institutionId, id)
        : participationKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<TeachingAssignmentResponse>(
        `/teaching-assignments/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new teaching assignment. */
export function useCreateTeachingAssignment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<TeachingAssignmentResponse, Error, CreateTeachingAssignmentRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<TeachingAssignmentResponse>(
        "/teaching-assignments",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: participationKeys.teachingAssignmentsRoot(gate.institutionId),
        });
      }
    },
  });
}

/** Delete a teaching assignment. */
export function useDeleteTeachingAssignment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/teaching-assignments/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: participationKeys.teachingAssignment(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: participationKeys.teachingAssignmentsRoot(gate.institutionId),
        });
      }
    },
  });
}
