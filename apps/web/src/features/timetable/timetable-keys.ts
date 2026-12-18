/**
 * Timetable query-key factory.
 *
 * SECURITY / CACHE PARTITIONING:
 * Every list/detail key MUST contain all four scope dimensions:
 *   applicationUserId
 *   institutionMembershipId
 *   institutionId
 *   manageScope
 *
 * Rationale:
 * - applicationUserId + institutionMembershipId partition the backend's
 *   caller-scoped timetable by the exact current membership.
 * - institutionId partitions by tenant.
 * - manageScope partitions the manage (full same-tenant) vs read
 *   (caller-scoped) server scope �?" full-tenant data must never be rendered
 *   once manage is revoked, and vice versa.
 *
 * OFFSET IS PAGE STATE:
 * The current pagination offset is passed as `pageParam` and must NOT appear
 * in the outer query key. The outer key represents the active timetable
 * window definition only.
 */

/**
 * Normalized request filters actually consumed by the 3.0B frontend.
 * Only either `date` (Day) or `dateFrom`+`dateTo` (Agenda) is set, plus a
 * fixed `limit`. `offset` is deliberately excluded (page state, not key).
 */
export interface NormalizedTimetableFilters {
  /** Day: exact date */
  date?: string;
  /** Agenda: inclusive window start */
  dateFrom?: string;
  /** Agenda: inclusive window end (anchor + 6 by default) */
  dateTo?: string;
  /** Fixed page size �?" always 200. */
  limit: 200;
}

function normalizeFilters(
  filters: NormalizedTimetableFilters,
): NormalizedTimetableFilters {
  const out: Record<string, string | number> = {};
  if (filters.date !== undefined) out["date"] = filters.date;
  if (filters.dateFrom !== undefined) out["dateFrom"] = filters.dateFrom;
  if (filters.dateTo !== undefined) out["dateTo"] = filters.dateTo;
  out["limit"] = filters.limit;
  // Deterministic ordering �?" equivalent filters always produce equal keys.
  return out as unknown as NormalizedTimetableFilters;
}

export const timetableKeys = {
  all: ["timetable"] as const,

  list: (
    applicationUserId: string,
    institutionMembershipId: string,
    institutionId: string,
    manageScope: boolean,
    filters: NormalizedTimetableFilters,
  ) =>
    [
      "timetable",
      "list",
      applicationUserId,
      institutionMembershipId,
      institutionId,
      manageScope,
      normalizeFilters(filters),
    ] as const,

  detail: (
    applicationUserId: string,
    institutionMembershipId: string,
    institutionId: string,
    manageScope: boolean,
    sessionId: string,
  ) =>
    [
      "timetable",
      "detail",
      applicationUserId,
      institutionMembershipId,
      institutionId,
      manageScope,
      sessionId,
    ] as const,
};
