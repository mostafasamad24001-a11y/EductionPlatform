import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  AcademicProgramResponse,
  CreateAcademicProgramRequest,
  UpdateAcademicProgramRequest,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { AcademicWriteUnavailableError } from "./academic-error-map";

interface AcademicProgramListPayload {
  academicPrograms: AcademicProgramResponse[];
}

/** List all academic programs for the selected institution (name ASC). */
export function useAcademicPrograms() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicProgramListPayload>({
    queryKey: institutionId
      ? academicKeys.programs(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicProgramListPayload>(
        "/academic-programs",
        institutionId!,
        { signal },
      ),
    enabled,
  });
}

/** Fetch a single academic program by ID. Disabled when id is absent. */
export function useAcademicProgram(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicProgramResponse>({
    queryKey:
      institutionId && id
        ? academicKeys.program(institutionId, id)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicProgramResponse>(
        `/academic-programs/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new academic program. */
export function useCreateAcademicProgram() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<AcademicProgramResponse, Error, CreateAcademicProgramRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicProgramResponse>(
        "/academic-programs",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: academicKeys.programs(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Update an existing academic program. */
export function useUpdateAcademicProgram() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    AcademicProgramResponse,
    Error,
    { id: string; input: UpdateAcademicProgramRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicProgramResponse>(
        `/academic-programs/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        queryClient.setQueryData(
          academicKeys.program(gate.institutionId, variables.id),
          data,
        );
        void queryClient.invalidateQueries({
          queryKey: academicKeys.programs(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}

/** Delete an academic program. */
export function useDeleteAcademicProgram() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, string>({
    mutationFn: async (id) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/academic-programs/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, id) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: academicKeys.program(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.programs(gate.institutionId),
          exact: true,
        });
      }
    },
  });
}
