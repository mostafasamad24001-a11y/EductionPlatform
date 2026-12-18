import { useQuery } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type { ScheduledSessionResponse } from "@education-template/shared";
import { useTimetableReadGate } from "./timetable-gate";
import { timetableKeys } from "./timetable-keys";

/**
 * Fetch one scheduled session for the detail drawer.
 * GET /scheduled-sessions/:id ï¿½?" one HTTP call, no academic/identity lookups.
 *
 * Key includes applicationUserId, institutionMembershipId, institutionId,
 * manageScope, and sessionId ï¿½?" so scope changes produce a different key and
 * old-scope detail data is never shown as previous-query placeholder.
 */
export function useScheduledSession(sessionId: string | null) {
  const gate = useTimetableReadGate();

  const enabled =
    Boolean(sessionId) &&
    gate.enabled &&
    Boolean(gate.institutionId) &&
    Boolean(gate.institutionMembershipId) &&
    Boolean(gate.applicationUserId);

  const queryKey =
    enabled && sessionId
      ? timetableKeys.detail(
          gate.applicationUserId!,
          gate.institutionMembershipId!,
          gate.institutionId!,
          gate.manageScope,
          sessionId,
        )
      : timetableKeys.all;

  return useQuery<ScheduledSessionResponse, Error>({
    queryKey,
    queryFn: ({ signal }) =>
      tenantApiClient<ScheduledSessionResponse>(
        `/scheduled-sessions/${sessionId}`,
        gate.institutionId!,
        { signal },
      ),
    enabled,
    staleTime: 30_000,
  });
}
