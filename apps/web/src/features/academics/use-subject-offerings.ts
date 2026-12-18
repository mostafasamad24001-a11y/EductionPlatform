import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  SubjectOfferingResponse,
  CreateSubjectOfferingRequest,
  UpdateSubjectOfferingRequest,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { AcademicWriteUnavailableError } from "./academic-error-map";

interface SubjectOfferingListPayload {
  subjectOfferings: SubjectOfferingResponse[];
}

/** List all subject offerings for the selected institution (created_at DESC). */
export function useSubjectOfferings() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<SubjectOfferingListPayload>({
    queryKey: institutionId
      ? academicKeys.offerings(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<SubjectOfferingListPayload>(
        "/subject-offerings",
        institutionId!,
        { signal },
      ),
    enabled,
  });
}

/** Fetch a single subject offering by ID. Disabled when id is absent. */
export function useSubjectOffering(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<SubjectOfferingResponse>({
    queryKey:
      institutionId && id
        ? academicKeys.offering(institutionId, id)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<SubjectOfferingResponse>(
        `/subject-offerings/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new subject offering. */
export function useCreateSubjectOffering() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<SubjectOfferingResponse, Error, CreateSubjectOfferingRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<SubjectOfferingResponse>(
        "/subject-offerings",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: academicKeys.offerings(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Update an existing subject offering. */
export function useUpdateSubjectOffering() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    SubjectOfferingResponse,
    Error,
    { id: string; input: UpdateSubjectOfferingRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<SubjectOfferingResponse>(
        `/subject-offerings/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          academicKeys.offering(gate.institutionId, variables.id),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: academicKeys.offerings(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Delete a subject offering. */
export function useDeleteSubjectOffering() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/subject-offerings/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: academicKeys.offering(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.offerings(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}
