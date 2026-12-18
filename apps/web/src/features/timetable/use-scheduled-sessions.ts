import { useInfiniteQuery, type InfiniteData } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  ScheduledSessionListResponse,
  ScheduledSessionResponse,
} from "@education-template/shared";
import { useTimetableReadGate } from "./timetable-gate";
import {
  timetableKeys,
  type NormalizedTimetableFilters,
} from "./timetable-keys";

/**
 * Build the /scheduled-sessions query string for a page.
 * Only consumed dimensions are serialized (Day => date; Agenda => dateFrom
 * + dateTo; always limit, and the given offset from pageParam).
 */
function buildPageQuery(
  filters: NormalizedTimetableFilters,
  offset: number,
): string {
  const params = new URLSearchParams();
  if (filters.date !== undefined) {
    params.set("date", filters.date);
  } else if (filters.dateFrom !== undefined && filters.dateTo !== undefined) {
    params.set("dateFrom", filters.dateFrom);
    params.set("dateTo", filters.dateTo);
  }
  params.set("limit", String(filters.limit));
  params.set("offset", String(offset));
  return params.toString();
}

/**
 * THE single production list hook for the Timetable feature.
 *
 * Used by BOTH Day and Agenda. Page size is fixed at 200 (the backend max),
 * so the number of HTTP pages is ceil(N / 200) where N is the number of
 * authorized sessions in the active window ï¿½?" a dense institution can exceed
 * one page, and no hard cap is assumed.
 *
 * Pagination is user-controlled: no automatic infinite scroll. The caller
 * surfaces "Load more" while `hasNextPage === true`.
 *
 * SECURITY:
 * - No keepPreviousData / placeholderData across key changes. If the exact
 *   target key is already cached, TanStack may render that cache; otherwise
 *   the caller shows a skeleton. Old-scope data (Tenant A, User A, old
 *   membership, full manage schedule after manage is revoked) is NEVER shown
 *   as previous-query placeholder data.
 * - offset is pageParam (page state), never part of the outer query key.
 */
export function useScheduledSessionsInfinite(
  baseFilters: NormalizedTimetableFilters,
) {
  const gate = useTimetableReadGate();

  const enabled =
    gate.enabled &&
    Boolean(gate.institutionId) &&
    Boolean(gate.institutionMembershipId) &&
    Boolean(gate.applicationUserId);

  const queryKey = enabled
    ? timetableKeys.list(
        gate.applicationUserId!,
        gate.institutionMembershipId!,
        gate.institutionId!,
        gate.manageScope,
        baseFilters,
      )
    : timetableKeys.all;

  return useInfiniteQuery<
    ScheduledSessionListResponse,
    Error,
    InfiniteData<ScheduledSessionListResponse, number>,
    readonly unknown[],
    number
  >({
    queryKey,
    queryFn: async ({ pageParam, signal }) => {
      const qs = buildPageQuery(baseFilters, pageParam);
      return tenantApiClient<ScheduledSessionListResponse>(
        `/scheduled-sessions?${qs}`,
        gate.institutionId!,
        { signal },
      );
    },
    initialPageParam: 0,
    getNextPageParam: (lastPage) =>
      lastPage.hasMore ? lastPage.offset + lastPage.limit : undefined,
    enabled,
    staleTime: 30_000,
  });
}

/**
 * Flatten accumulated infinite pages into a single ordered session array.
 * Dedupes by session.id while preserving FIRST-SEEN API order. Does NOT
 * independently resort ï¿½?" the API already returns date ASC, startTime ASC,
 * id ASC, and that ordering ("date, startTime, id") is preserved here.
 */
export function flattenScheduledPages(
  pages: ScheduledSessionListResponse[] | undefined,
): ScheduledSessionResponse[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: ScheduledSessionResponse[] = [];
  for (const page of pages) {
    for (const session of page.scheduledSessions) {
      if (seen.has(session.id)) continue;
      seen.add(session.id);
      out.push(session);
    }
  }
  return out;
}
