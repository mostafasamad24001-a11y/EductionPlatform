import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  AcademicLevelResponse,
  CreateAcademicLevelRequest,
  UpdateAcademicLevelRequest,
} from "@education-template/shared";
import { academicKeys } from "./academic-keys";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { AcademicWriteUnavailableError } from "./academic-error-map";

interface AcademicLevelListPayload {
  academicLevels: AcademicLevelResponse[];
}

/** List all academic levels for the selected institution (sequence ASC). */
export function useAcademicLevels() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicLevelListPayload>({
    queryKey: institutionId
      ? academicKeys.levels(institutionId)
      : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicLevelListPayload>(
        "/academic-levels",
        institutionId!,
        { signal },
      ),
    enabled,
  });
}

/** List levels filtered by program (GET /academic-levels?academicProgramId=…). */
export function useAcademicLevelsByProgram(academicProgramId: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicLevelListPayload>({
    queryKey:
      institutionId && academicProgramId
        ? academicKeys.levelsByProgram(institutionId, academicProgramId)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicLevelListPayload>(
        `/academic-levels?academicProgramId=${encodeURIComponent(academicProgramId!)}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(academicProgramId),
  });
}

/** Fetch a single academic level by ID. Disabled when id is absent. */
export function useAcademicLevel(id: string | undefined) {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<AcademicLevelResponse>({
    queryKey:
      institutionId && id
        ? academicKeys.level(institutionId, id)
        : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<AcademicLevelResponse>(
        `/academic-levels/${id}`,
        institutionId!,
        { signal },
      ),
    enabled: enabled && Boolean(id),
  });
}

/** Create a new academic level. */
export function useCreateAcademicLevel() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<AcademicLevelResponse, Error, CreateAcademicLevelRequest>({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicLevelResponse>(
        "/academic-levels",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    onSuccess: (data) => {
      if (gate.institutionId) {
        void queryClient.invalidateQueries({
          queryKey: academicKeys.levels(gate.institutionId),
          exact: true,
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.levelsByProgram(
            gate.institutionId,
            data.academicProgramId,
          ),
          exact: true,
        });
      }
    },
  });
}

/** Update an existing academic level. Handles program-move invalidation. */
export function useUpdateAcademicLevel() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<
    AcademicLevelResponse,
    Error,
    { id: string; input: UpdateAcademicLevelRequest }
  >({
    mutationFn: async ({ id, input }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<AcademicLevelResponse>(
        `/academic-levels/${id}`,
        gate.institutionId,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: (data, variables) => {
      if (gate.institutionId) {
        const cached = queryClient.getQueryData<AcademicLevelResponse>(
          academicKeys.level(gate.institutionId, variables.id),
        );
        const oldProgramId = cached?.academicProgramId;

        queryClient.setQueryData(
          academicKeys.level(gate.institutionId, variables.id),
          data,
        );

        void queryClient.invalidateQueries({
          queryKey: academicKeys.levels(gate.institutionId),
          exact: true,
        });

        if (oldProgramId && oldProgramId !== data.academicProgramId) {
          void queryClient.invalidateQueries({
            queryKey: academicKeys.levelsByProgram(
              gate.institutionId,
              oldProgramId,
            ),
            exact: true,
          });
        }
        void queryClient.invalidateQueries({
          queryKey: academicKeys.levelsByProgram(
            gate.institutionId,
            data.academicProgramId,
          ),
          exact: true,
        });
      }
    },
  });
}

/** Delete an academic level. */
export function useDeleteAcademicLevel() {
  const queryClient = useQueryClient();
  const gate = useAcademicWriteGate();

  return useMutation<{ deleted: true }, Error, { id: string; academicProgramId: string }>({
    mutationFn: async ({ id }) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<{ deleted: true }>(
        `/academic-levels/${id}`,
        gate.institutionId,
        { method: "DELETE" },
      );
    },
    onSuccess: (_data, { id, academicProgramId }) => {
      if (gate.institutionId) {
        queryClient.removeQueries({
          queryKey: academicKeys.level(gate.institutionId, id),
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.levels(gate.institutionId),
          exact: true,
        });
        void queryClient.invalidateQueries({
          queryKey: academicKeys.levelsByProgram(
            gate.institutionId,
            academicProgramId,
          ),
          exact: true,
        });
      }
    },
  });
}
