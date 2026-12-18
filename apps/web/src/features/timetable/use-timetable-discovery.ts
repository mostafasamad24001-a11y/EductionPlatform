import { useMemo } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  OfferingDiscoveryResponse,
  TeacherBrowseResponse,
  TeacherEligibilityResponse,
  TeacherDiscoveryItem,
} from "@education-template/shared";
import { useTimetableManageGate } from "./timetable-manage-gate";

/**
 * Discovery query-key factory.
 *
 * SECURITY / CACHE PARTITIONING: every discovery key MUST contain all four
 * scope dimensions (applicationUserId, institutionMembershipId, institutionId,
 * manageScope) so data is NEVER shared across scopes â€” in particular, teacher
 * lists / offering lists fetched while `manageScope` was available must not
 * leak into a post-revocation read-only render.
 *
 * `pageSize` is fixed at 100; `offset` is page state (pageParam), never part
 * of the outer key. Eligibility keys add the DEDUPED + SORTED membership ID
 * set (the same set that determines the exact response), so two providers
 * with the same eligible selection share one cache entry and a changed
 * selection forms a distinct key.
 */
export const discoveryKeys = {
  offerings: (
    applicationUserId: string,
    institutionMembershipId: string,
    institutionId: string,
    manageScope: boolean,
    q: string,
    pageSize: number,
  ) =>
    [
      "timetable",
      "discovery",
      "offerings",
      applicationUserId,
      institutionMembershipId,
      institutionId,
      manageScope,
      q,
      pageSize,
    ] as const,

  teacherBrowse: (
    applicationUserId: string,
    institutionMembershipId: string,
    institutionId: string,
    manageScope: boolean,
    subjectOfferingId: string,
    q: string,
    pageSize: number,
  ) =>
    [
      "timetable",
      "discovery",
      "teachers",
      "browse",
      applicationUserId,
      institutionMembershipId,
      institutionId,
      manageScope,
      subjectOfferingId,
      q,
      pageSize,
    ] as const,

  teacherEligibility: (
    applicationUserId: string,
    institutionMembershipId: string,
    institutionId: string,
    manageScope: boolean,
    subjectOfferingId: string,
    sortedMembershipIds: readonly string[],
  ) =>
    [
      "timetable",
      "discovery",
      "teachers",
      "eligibility",
      applicationUserId,
      institutionMembershipId,
      institutionId,
      manageScope,
      subjectOfferingId,
      sortedMembershipIds,
    ] as const,
};

/** Fixed discovery page size (matches the backend offering/teacher max). */
export const DISCOVERY_PAGE_SIZE = 100;

function offeringQuery(q: string, offset: number): string {
  const params = new URLSearchParams();
  params.set("limit", String(DISCOVERY_PAGE_SIZE));
  params.set("offset", String(offset));
  if (q.trim() !== "") params.set("q", q.trim());
  return params.toString();
}

function browseQuery(q: string, offset: number): string {
  const params = new URLSearchParams();
  params.set("limit", String(DISCOVERY_PAGE_SIZE));
  params.set("offset", String(offset));
  if (q.trim() !== "") params.set("q", q.trim());
  return params.toString();
}

/**
 * Offering discovery â€” manage-only infinite list of selectable offerings.
 * `pageParam` is the offset (page state). Enabled only while the manage gate
 * is ready, so a read-only caller never issues a discovery request.
 */
export function useOfferingDiscovery(q: string) {
  const gate = useTimetableManageGate();
  const institutionId = gate.institutionId ?? "";
  const enabled = gate.ready && institutionId !== "";

  return useInfiniteQuery({
    queryKey: enabled
      ? discoveryKeys.offerings(
          gate.applicationUserId!,
          gate.institutionMembershipId!,
          institutionId,
          gate.manageScope,
          q.trim(),
          DISCOVERY_PAGE_SIZE,
        )
      : (["timetable", "discovery", "disabled"] as const),
    queryFn: async ({ pageParam, signal }) => {
      const qs = offeringQuery(q, pageParam);
      return tenantApiClient<OfferingDiscoveryResponse>(
        `/scheduled-sessions/discovery/offerings?${qs}`,
        institutionId,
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
 * Teacher browse â€” manage-only infinite list of eligible teachers for an
 * offering (search on display name). Cleared whenever the offering changes.
 */
export function useTeacherBrowse(subjectOfferingId: string, q: string) {
  const gate = useTimetableManageGate();
  const institutionId = gate.institutionId ?? "";
  const enabled = gate.ready && institutionId !== "" && subjectOfferingId !== "";

  return useInfiniteQuery({
    queryKey: enabled
      ? discoveryKeys.teacherBrowse(
          gate.applicationUserId!,
          gate.institutionMembershipId!,
          institutionId,
          gate.manageScope,
          subjectOfferingId,
          q.trim(),
          DISCOVERY_PAGE_SIZE,
        )
      : (["timetable", "discovery", "disabled"] as const),
    queryFn: async ({ pageParam, signal }) => {
      const qs = browseQuery(q, pageParam);
      return tenantApiClient<TeacherBrowseResponse>(
        `/scheduled-sessions/discovery/offerings/${subjectOfferingId}/teachers?${qs}`,
        institutionId,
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
 * Teacher exact eligibility â€” manage-only, current-only resolution for a set
 * of membership IDs on a given offering. The response is a `{teachers}` list
 * (no paging). Cache key is partitioned by the deduped + sorted ID set, so an
 * unchanged selection reuses cache and a changed selection is a new key â€”
 * never a stale former-set render.
 */
export function useTeacherEligibility(
  subjectOfferingId: string,
  membershipIds: readonly string[],
) {
  const gate = useTimetableManageGate();
  const institutionId = gate.institutionId ?? "";
  const sorted = useMemoSorted(membershipIds);
  const enabled =
    gate.ready &&
    institutionId !== "" &&
    subjectOfferingId !== "" &&
    sorted.length > 0;

  return useQuery<TeacherEligibilityResponse, Error>({
    queryKey: enabled
      ? discoveryKeys.teacherEligibility(
          gate.applicationUserId!,
          gate.institutionMembershipId!,
          institutionId,
          gate.manageScope,
          subjectOfferingId,
          sorted,
        )
      : (["timetable", "discovery", "disabled"] as const),
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams();
      for (const id of sorted) params.append("membershipIds", id);
      return tenantApiClient<TeacherEligibilityResponse>(
        `/scheduled-sessions/discovery/offerings/${subjectOfferingId}/teachers?${params.toString()}`,
        institutionId,
        { signal },
      );
    },
    enabled,
    staleTime: 30_000,
  });
}

/** Dedup + sort the membership-ID set; stable ordering for cache keys. */
export function normalizeMembershipIds(
  ids: readonly string[],
): string[] {
  return [...new Set(ids)].filter(Boolean).sort();
}

function useMemoSorted(ids: readonly string[]): string[] {
  return useMemo(() => normalizeMembershipIds(ids), [ids]);
}

/** Flatten teacher-browse infinite pages into an ordered unique list. */
export function flattenTeacherPages(
  pages: TeacherBrowseResponse[] | undefined,
): TeacherDiscoveryItem[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const out: TeacherDiscoveryItem[] = [];
  for (const page of pages) {
    for (const teacher of page.teachers) {
      if (seen.has(teacher.membershipId)) continue;
      seen.add(teacher.membershipId);
      out.push(teacher);
    }
  }
  return out;
}
