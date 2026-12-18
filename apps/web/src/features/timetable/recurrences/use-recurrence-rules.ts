import { useQuery } from "@tanstack/react-query";
import type { RecurrenceRuleDetail, RecurrenceRuleSummary } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useTimetableManageGate } from "../timetable-manage-gate";
import { recurrenceKeys } from "./recurrence-keys";

interface RecurrenceListData {
  recurrenceRules: RecurrenceRuleSummary[];
  limit: number;
  offset: number;
  hasMore: boolean;
}

export function useRecurrenceRules(limit = 50, offset = 0) {
  const gate = useTimetableManageGate();
  return useQuery({
    queryKey: recurrenceKeys.list(gate, limit, offset),
    enabled: gate.ready,
    queryFn: ({ signal }) => tenantApiClient<RecurrenceListData>(
      `/scheduled-session-recurrence-rules?limit=${limit}&offset=${offset}`,
      gate.institutionId!, { method: "GET", signal },
    ),
  });
}

export function useRecurrenceRule(id: string | null) {
  const gate = useTimetableManageGate();
  return useQuery({
    queryKey: recurrenceKeys.detail(gate, id ?? ""),
    enabled: gate.ready && Boolean(id),
    queryFn: ({ signal }) => tenantApiClient<RecurrenceRuleDetail>(
      `/scheduled-session-recurrence-rules/${id}`,
      gate.institutionId!, { method: "GET", signal },
    ),
  });
}
