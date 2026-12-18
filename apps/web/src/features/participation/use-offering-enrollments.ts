import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  OfferingEnrollmentResponse,
  CreateOfferingEnrollmentRequest,
  UpdateOfferingEnrollmentRequest,
} from "@education-template/shared";
import { participationKeys, type NormalizedOEFilters } from "./participation-keys";
import { useAcademicWriteGate } from "../academics/academic-gate";
import { AcademicWriteUnavailableError } from "../academics/academic-error-map";

interface OfferingEnrollmentListPayload {
  offeringEnrollments: OfferingEnrollmentResponse[];
}

/** List offering enrollments for the current tenant. Manage-only. */
export function useOfferingEnrollments(filters?: NormalizedOEFilters) {
  const gate = useAcademicWriteGate();

  return useQuery<OfferingEnrollmentListPayload>({
    queryKey: gate.institutionId
      ? participationKeys.offeringEnrollments(gate.institutionId, filters ?? {})
      : participationKeys.all,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      if (filters?.institutionMembershipId) params.set("institutionMembershipId", filters.institutionMembershipId);
      if (filters?.academicEnrollmentId) params.set("academicEnrollmentId", filters.academicEnrollmentId);
      if (filters?.subjectOfferingId) params.set("subjectOfferingId", filters.subjectOfferingId);
      if (filters?.status) params.set("status", filters.status);
      const qs = params.toString();
      return tenantApiClient<OfferingEnrollmentListPayload>(
        `/offering-enrollments${qs ? `?${qs}` : ""}`,
        gate.institutionId!,
        { signal },
      );
    },
    enabled: gate.canWrite && Boolean(gate.institutionId),
  });
}

/** Fetch a single offering enrollment by ID. Manage-only. */
export function useOfferingEnrollment(id: string | undefined) {
  const gate = useAcademicWriteGate();

  return useQuery<OfferingEnrollmentResponse>({
    queryKey:
      gate.institutionId && id
        ? participationKeys.offeringEnrollment(gate.institutionId, id)
        : participationKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<OfferingEnrollmentResponse>(
        `/offering-enrollments/${id}`,
        gate.institutionId!,
        { signal },
      ),
    enabled: gate.canWrite && Boolean(gate.institutionId) && Boolean(id),
  });
}

/** Create a new offering enrollment. */
export function useCreateOfferingEnrollment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<OfferingEnrollmentResponse, Error, CreateOfferingEnrollmentRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<OfferingEnrollmentResponse>(
        "/offering-enrollments",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: participationKeys.offeringEnrollmentsRoot(gate.institutionId),
        });
      }
    },
  });
}

/** Update an offering enrollment status. */
export function useUpdateOfferingEnrollment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    OfferingEnrollmentResponse,
    Error,
    { id: string; input: UpdateOfferingEnrollmentRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<OfferingEnrollmentResponse>(
        `/offering-enrollments/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          participationKeys.offeringEnrollment(gate.institutionId, variables.id),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: participationKeys.offeringEnrollmentsRoot(gate.institutionId),
        });
      }
    },
  });
}

/** Delete an offering enrollment. */
export function useDeleteOfferingEnrollment() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/offering-enrollments/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: participationKeys.offeringEnrollment(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: participationKeys.offeringEnrollmentsRoot(gate.institutionId),
        });
      }
    },
  });
}
