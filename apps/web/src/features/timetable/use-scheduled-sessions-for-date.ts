import { useQuery } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type { ScheduledSessionListResponse } from "@education-template/shared";
import { useTimetableReadGate } from "./timetable-gate";
import { timetableKeys, type NormalizedTimetableFilters } from "./timetable-keys";

/**
 * Lightweight non-infinite query for a single date's scheduled sessions.
 *
 * Used by Dashboard Today's Sessions card. Reuses the canonical
 * timetableKeys.list(...) key factory and tenantApiClient, but issues
 * a single useQuery instead of useInfiniteQuery.
 *
 * Cache identity: same key factory as the timetable page, but with
 * { date, limit: 5 } filters â€” DISTINCT from the timetable page's
 * { date/from, limit: 200 } filter shape. No cache collision.
 */
export function useScheduledSessionsForDate(date: string, limit = 5) {
  const gate = useTimetableReadGate();

  const enabled =
    gate.enabled &&
    Boolean(gate.institutionId) &&
    Boolean(gate.institutionMembershipId) &&
    Boolean(gate.applicationUserId);

  const filters: NormalizedTimetableFilters = { date, limit: limit as 200 };

  const queryKey = enabled
    ? timetableKeys.list(
        gate.applicationUserId!,
        gate.institutionMembershipId!,
        gate.institutionId!,
        gate.manageScope,
        filters,
      )
    : timetableKeys.all;

  return useQuery<ScheduledSessionListResponse, Error>({
    queryKey,
    queryFn: ({ signal }) => {
      const params = new URLSearchParams();
      params.set("date", date);
      params.set("limit", String(limit));
      return tenantApiClient<ScheduledSessionListResponse>(
        `/scheduled-sessions?${params.toString()}`,
        gate.institutionId!,
        { signal },
      );
    },
    enabled,
    staleTime: 30_000,
  });
}
