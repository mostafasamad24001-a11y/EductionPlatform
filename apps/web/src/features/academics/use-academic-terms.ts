import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  AcademicTermResponse,
  CreateAcademicTermRequest,
  UpdateAcademicTermRequest,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { AcademicWriteUnavailableError } from "./academic-error-map";

interface AcademicTermListPayload {
  academicTerms: AcademicTermResponse[];
}

/** List all academic terms for the selected institution (sequence ASC). */
export function useAcademicTerms() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicTermListPayload>({
    queryKey: institutionId
      ? academicKeys.terms(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicTermListPayload>(
        "/academic-terms",
        institutionId!,
        { signal },
      ),
    enabled,
  });
}

/** List terms filtered by academic year (GET /academic-terms?academicYearId=…). */
export function useAcademicTermsByYear(academicYearId: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicTermListPayload>({
    queryKey:
      institutionId && academicYearId
        ? academicKeys.termsByYear(institutionId, academicYearId)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicTermListPayload>(
        `/academic-terms?academicYearId=${encodeURIComponent(academicYearId!)}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(academicYearId),
  });
}

/** Fetch a single academic term by ID. Disabled when id is absent. */
export function useAcademicTerm(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicTermResponse>({
    queryKey:
      institutionId && id
        ? academicKeys.term(institutionId, id)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicTermResponse>(
        `/academic-terms/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new academic term. */
export function useCreateAcademicTerm() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<AcademicTermResponse, Error, CreateAcademicTermRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicTermResponse>(
        "/academic-terms",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: (data) => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: academicKeys.terms(gate.institutionId),
          exact: true,
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.termsByYear(
            gate.institutionId,
            data.academicYearId,
          ),
          exact: true,
        });
      }
    },
  });
}

/** Update an existing academic term. Handles year-move invalidation. */
export function useUpdateAcademicTerm() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    AcademicTermResponse,
    Error,
    { id: string; input: UpdateAcademicTermRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicTermResponse>(
        `/academic-terms/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        // Capture old year from cached entity before mutation
        const cached = queryClient.getQueryData<AcademicTermResponse>(
          academicKeys.term(gate.institutionId, variables.id),
        );
        const oldYearId = cached?.academicYearId;

        queryClient.setQueryData(
          academicKeys.term(gate.institutionId, variables.id),
          data,
        );

        void queryClient.invalidateQueries({
          queryKey: academicKeys.terms(gate.institutionId),
          exact: true,
        });

        // Invalidate old year filtered cache if year changed
        if (oldYearId && oldYearId !== data.academicYearId) {
          void queryClient.invalidateQueries({
            queryKey: academicKeys.termsByYear(gate.institutionId, oldYearId),
            exact: true,
          });
        }
        // Invalidate new year filtered cache
        void queryClient.invalidateQueries({
          queryKey: academicKeys.termsByYear(
            gate.institutionId,
            data.academicYearId,
          ),
          exact: true,
        });
      }
    },
  });
}

/** Delete an academic term. */
export function useDeleteAcademicTerm() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, { id: string; academicYearId: string }>({
    mutationFn: async ({ id }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/academic-terms/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, { id, academicYearId }) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: academicKeys.term(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.terms(gate.institutionId),
          exact: true,
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.termsByYear(
            gate.institutionId,
            academicYearId,
          ),
          exact: true,
        });
      }
    },
  });
}
