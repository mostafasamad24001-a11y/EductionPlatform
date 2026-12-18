import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  CreateRecurrenceResponse, RecurrenceDefinition, RecurrencePreviewResponse,
} from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useTimetableManageGate } from "./timetable-manage-gate";
import { assertTimetableWriteReady } from "./timetable-write-guard";
import { invalidateTimetableAfterWrite } from "./use-scheduled-session-mutations";
import { invalidateRecurrenceAfterWrite } from "./recurrences/recurrence-keys";

export function useRecurrenceGeneration() {
  const gate = useTimetableManageGate();
  const queryClient = useQueryClient();
  const institutionId = gate.institutionId ?? "";

  const preview = useMutation<RecurrencePreviewResponse, Error, RecurrenceDefinition>({
    mutationFn: async (definition) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient("/scheduled-session-recurrence-rules/preview", institutionId, {
        method: "POST", body: definition,
      });
    },
  });

  const create = useMutation<CreateRecurrenceResponse, Error, { definition: RecurrenceDefinition; idempotencyKey: string }>({
    mutationFn: async ({ definition, idempotencyKey }) => {
      assertTimetableWriteReady(gate);
      return tenantApiClient("/scheduled-session-recurrence-rules", institutionId, {
        method: "POST", body: { ...definition, idempotencyKey },
      });
    },
    onSuccess: () => {
      invalidateTimetableAfterWrite(queryClient, gate);
      invalidateRecurrenceAfterWrite(queryClient, gate);
    },
  });

  return { preview, create };
}
