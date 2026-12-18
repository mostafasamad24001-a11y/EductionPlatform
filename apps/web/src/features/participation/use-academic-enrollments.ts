import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  AcademicEnrollmentResponse,
  CreateAcademicEnrollmentRequest,
  UpdateAcademicEnrollmentRequest,
} from "@education-template/shared";
import { participationKeys, type NormalizedAEFilters } from "./participation-keys";
import { useAcademicWriteGate } from "../academics/academic-gate";
import { AcademicWriteUnavailableError } from "../academics/academic-error-map";

interface AcademicEnrollmentListPayload {
  academicEnrollments: AcademicEnrollmentResponse[];
}

/** List academic enrollments for the current tenant. Manage-only. */
export function useAcademicEnrollments(filters?: NormalizedAEFilters) {
  const gate = useAcademicWriteGate();

  return useQuery<AcademicEnrollmentListPayload>({
    queryKey: gate.institutionId
      ? participationKeys.academicEnrollments(gate.institutionId, filters ?? {})
      : participationKeys.all,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (filters?.institutionMembershipId) params.set("institutionMembershipId", filters.institutionMembershipId);
      if (filters?.academicCohortId) params.set("academicCohortId", filters.academicCohortId);
      if (filters?.status) params.set("status", filters.status);
      const qs = params.toString();
      return tenantApiClient<AcademicEnrollmentListPayload>(
        `/academic-enrollments${qs ? `?${qs}` : ""}`,
        gate.institutionId!,
        { signal },
      );
    },
    enabled: gate.canWrite && Boolean(gate.institutionId),
  });
}

/** Fetch a single academic enrollment by ID. Manage-only. */
export function useAcademicEnrollment(id: string | undefined) {
  const gate = useAcademicWriteGate();

  return useQuery<AcademicEnrollmentResponse>({
    queryKey:
      gate.institutionId && id
        ? participationKeys.academicEnrollment(gate.institutionId, id)
        : participationKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicEnrollmentResponse>(
        `/academic-enrollments/${id}`,
        gate.institutionId!,
        { signal },
      ),
    enabled: gate.canWrite && Boolean(gate.institutionId) && Boolean(id),
  });
}

/** Create a new academic enrollment. */
export function useCreateAcademicEnrollment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<AcademicEnrollmentResponse, Error, CreateAcademicEnrollmentRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicEnrollmentResponse>(
        "/academic-enrollments",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: participationKeys.academicEnrollmentsRoot(gate.institutionId),
        });
      }
    },
  });
}

/** Update an academic enrollment status. */
export function useUpdateAcademicEnrollment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    AcademicEnrollmentResponse,
    Error,
    { id: string; input: UpdateAcademicEnrollmentRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicEnrollmentResponse>(
        `/academic-enrollments/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          participationKeys.academicEnrollment(gate.institutionId, variables.id),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: participationKeys.academicEnrollmentsRoot(gate.institutionId),
        });
      }
    },
  });
}

/** Delete an academic enrollment. */
export function useDeleteAcademicEnrollment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/academic-enrollments/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: participationKeys.academicEnrollment(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: participationKeys.academicEnrollmentsRoot(gate.institutionId),
        });
      }
    },
  });
}
