import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  AcademicCohortResponse,
  CreateAcademicCohortRequest,
  UpdateAcademicCohortRequest,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { AcademicWriteUnavailableError } from "./academic-error-map";

interface AcademicCohortListPayload {
  academicCohorts: AcademicCohortResponse[];
}

/** List all academic cohorts for the selected institution (name ASC). */
export function useAcademicCohorts() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicCohortListPayload>({
    queryKey: institutionId
      ? academicKeys.cohorts(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicCohortListPayload>(
        "/academic-cohorts",
        institutionId!,
        { signal },
      ),
    enabled,
  });
}

/** Fetch a single academic cohort by ID. Disabled when id is absent. */
export function useAcademicCohort(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicCohortResponse>({
    queryKey:
      institutionId && id
        ? academicKeys.cohort(institutionId, id)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicCohortResponse>(
        `/academic-cohorts/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new academic cohort. */
export function useCreateAcademicCohort() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<AcademicCohortResponse, Error, CreateAcademicCohortRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicCohortResponse>(
        "/academic-cohorts",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: academicKeys.cohorts(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Update an existing academic cohort. */
export function useUpdateAcademicCohort() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    AcademicCohortResponse,
    Error,
    { id: string; input: UpdateAcademicCohortRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicCohortResponse>(
        `/academic-cohorts/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          academicKeys.cohort(gate.institutionId, variables.id),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: academicKeys.cohorts(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Delete an academic cohort. */
export function useDeleteAcademicCohort() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/academic-cohorts/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: academicKeys.cohort(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.cohorts(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}
