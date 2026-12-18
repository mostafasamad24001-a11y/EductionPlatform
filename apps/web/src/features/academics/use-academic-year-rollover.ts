import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  RolloverExecuteRequest,
  RolloverExecuteResponse,
  RolloverHistoryResponse,
  RolloverPreviewRequest,
  RolloverPreviewResponse,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAcademicReadGate, useAcademicWriteGate } from "./academic-gate";
import { academicKeys } from "./academic-keys";
import { participationKeys } from "../participation/participation-keys";
import { AcademicWriteUnavailableError } from "./academic-error-map";

export function useAcademicYearRolloverHistory() {
  const { institutionId, enabled } = useAcademicReadGate();

  return useQuery<RolloverHistoryResponse>({
    queryKey: institutionId ? academicKeys.rolloverHistory(institutionId) : academicKeys.all,
    queryFn: ({ signal }) =>
      tenantApiClient<RolloverHistoryResponse>(
        "/academic-years/rollover/history",
        institutionId!,
        { signal },
      ),
    enabled,
    retry: false,
  });
}

export function usePreviewAcademicYearRollover() {
  const gate = useAcademicWriteGate();

  return useMutation<
    RolloverPreviewResponse,
    Error,
    RolloverPreviewRequest
  >({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<RolloverPreviewResponse>(
        "/academic-years/rollover/preview",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    retry: false,
  });
}

export function useExecuteAcademicYearRollover() {
  const gate = useAcademicWriteGate();
  const queryClient = useQueryClient();

  return useMutation<
    RolloverExecuteResponse,
    Error,
    RolloverExecuteRequest
  >({
    mutationFn: async (input) => {
      if (!gate.canWrite || !gate.institutionId) {
        throw new AcademicWriteUnavailableError();
      }
      return tenantApiClient<RolloverExecuteResponse>(
        "/academic-years/rollover",
        gate.institutionId,
        { method: "POST", body: input },
      );
    },
    retry: false,
    onSuccess: async () => {
      if (!gate.institutionId) return;
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: academicKeys.institution(gate.institutionId),
        }),
        queryClient.invalidateQueries({
          queryKey: participationKeys.all,
        }),
        queryClient.invalidateQueries({
          queryKey: academicKeys.rolloverHistory(gate.institutionId),
        }),
      ]);
    },
    onError: async () => {
      // A timeout can happen after the server committed. Refresh history rather
      // than automatically replaying this state-changing request.
      if (!gate.institutionId) return;
      await queryClient.invalidateQueries({
        queryKey: academicKeys.rolloverHistory(gate.institutionId),
      });
    },
  });
}
