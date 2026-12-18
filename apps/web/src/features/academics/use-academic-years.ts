import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  AcademicYearResponse,
  CreateAcademicYearRequest,
  UpdateAcademicYearRequest,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { AcademicWriteUnavailableError } from "./academic-error-map";

interface AcademicYearListPayload {
  academicYears: AcademicYearResponse[];
}

/** List all academic years for the selected institution (start_date DESC). */
export function useAcademicYears() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicYearListPayload>({
    queryKey: institutionId
      ? academicKeys.years(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicYearListPayload>(
        "/academic-years",
        institutionId!,
        { signal },
      ),
    enabled,
  });
}

/** Fetch a single academic year by ID. Disabled when id is absent. */
export function useAcademicYear(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicYearResponse>({
    queryKey:
      institutionId && id
        ? academicKeys.year(institutionId, id)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicYearResponse>(
        `/academic-years/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new academic year. */
export function useCreateAcademicYear() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<AcademicYearResponse, Error, CreateAcademicYearRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicYearResponse>(
        "/academic-years",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: (_data, _variables, _context) => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: academicKeys.years(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Update an existing academic year. */
export function useUpdateAcademicYear() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    AcademicYearResponse,
    Error,
    { id: string; input: UpdateAcademicYearRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicYearResponse>(
        `/academic-years/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          academicKeys.year(gate.institutionId, variables.id),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: academicKeys.years(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Delete an academic year. */
export function useDeleteAcademicYear() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/academic-years/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: academicKeys.year(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.years(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}
