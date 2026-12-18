import { useQuery } from "@tanstack/react-query";
import { useSupportGate } from "./support-gate";
import { supportKeys, type SupportListQuery } from "./support-keys";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  RequesterSupportTimelineListResponse,
  StaffSupportCaseDetail,
  StaffSupportCaseListResponse,
  StaffSupportTimelineListResponse,
  SupportCaseDetail,
  SupportCaseListResponse,
  SupportQueueCounts,
} from "@education-template/shared";

function buildQuery(query: SupportListQuery): string {
  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(query.limit));
  searchParams.set("offset", String(query.offset));
  // Only defined filters travel — absent means "no constraint" server-side.
  if (query.status) searchParams.set("status", query.status);
  if (query.q) searchParams.set("q", query.q);
  if (query.caseNumber) searchParams.set("caseNumber", query.caseNumber);
  if (query.sortBy) searchParams.set("sortBy", query.sortBy);
  if (query.sortOrder) searchParams.set("sortOrder", query.sortOrder);
  if (query.createdFrom) searchParams.set("createdFrom", query.createdFrom);
  if (query.createdTo) searchParams.set("createdTo", query.createdTo);
  if (query.activityFrom) searchParams.set("activityFrom", query.activityFrom);
  if (query.activityTo) searchParams.set("activityTo", query.activityTo);
  return searchParams.toString();
}

/** Requester projection — the caller's OWN cases only (`/support/cases`). */
export function useOwnSupportCases(params: SupportListQuery | null = null) {
  const gate = useSupportGate();
  const query: SupportListQuery = params ?? { limit: 20, offset: 0 };

  return useQuery({
    queryKey: supportKeys.list(gate, query),
    enabled: gate.canCreate,
    queryFn: ({ signal }) => tenantApiClient<SupportCaseListResponse>(
      `/support/cases?${buildQuery(query)}`,
      gate.institutionId!,
      { signal },
    ),
  });
}

export function useOwnSupportCase(caseId: string | null) {
  const gate = useSupportGate();

  return useQuery({
    queryKey: supportKeys.detail(gate, caseId ?? ""),
    enabled: gate.canCreate && Boolean(caseId),
    queryFn: ({ signal }) => tenantApiClient<SupportCaseDetail>(
      `/support/cases/${encodeURIComponent(caseId!)}`,
      gate.institutionId!,
      { signal },
    ),
  });
}

/**
 * Requester case timeline — derived read model (Prompt 8). Separate cache
 * family from the staff timeline: a requester page can never be satisfied by
 * staff data carrying internal notes.
 */
export function useOwnSupportTimeline(
  caseId: string | null,
  page: { limit: number; offset: number },
) {
  const gate = useSupportGate();

  return useQuery({
    queryKey: supportKeys.timeline(gate, caseId ?? "", page),
    enabled: gate.canCreate && Boolean(caseId),
    queryFn: ({ signal }) => tenantApiClient<RequesterSupportTimelineListResponse>(
      `/support/cases/${encodeURIComponent(caseId!)}/timeline?limit=${page.limit}&offset=${page.offset}`,
      gate.institutionId!,
      { signal },
    ),
  });
}

/** Staff projection — the institution's queue (`/support/manage`). */
export function useStaffSupportCases(params: SupportListQuery | null = null) {
  const gate = useSupportGate();
  const query: SupportListQuery = params ?? { limit: 20, offset: 0 };

  return useQuery({
    queryKey: supportKeys.staffList(gate, query),
    enabled: gate.canManage,
    queryFn: ({ signal }) => tenantApiClient<StaffSupportCaseListResponse>(
      `/support/manage?${buildQuery(query)}`,
      gate.institutionId!,
      { signal },
    ),
  });
}

export function useStaffSupportCase(caseId: string | null) {
  const gate = useSupportGate();

  return useQuery({
    queryKey: supportKeys.staffDetail(gate, caseId ?? ""),
    enabled: gate.canManage && Boolean(caseId),
    queryFn: ({ signal }) => tenantApiClient<StaffSupportCaseDetail>(
      `/support/manage/${encodeURIComponent(caseId!)}`,
      gate.institutionId!,
      { signal },
    ),
  });
}

/** Server-computed queue counts — same authorization as the queue itself. */
export function useStaffSupportCounts() {
  const gate = useSupportGate();

  return useQuery({
    queryKey: supportKeys.counts(gate),
    enabled: gate.canManage,
    queryFn: ({ signal }) => tenantApiClient<SupportQueueCounts>(
      "/support/manage/counts",
      gate.institutionId!,
      { signal },
    ),
  });
}

/** Staff case timeline — includes internal notes (staff cache family). */
export function useStaffSupportTimeline(
  caseId: string | null,
  page: { limit: number; offset: number },
) {
  const gate = useSupportGate();

  return useQuery({
    queryKey: supportKeys.staffTimeline(gate, caseId ?? "", page),
    enabled: gate.canManage && Boolean(caseId),
    queryFn: ({ signal }) => tenantApiClient<StaffSupportTimelineListResponse>(
      `/support/manage/${encodeURIComponent(caseId!)}/timeline?limit=${page.limit}&offset=${page.offset}`,
      gate.institutionId!,
      { signal },
    ),
  });
}
