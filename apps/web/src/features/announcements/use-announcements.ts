import { useQuery } from "@tanstack/react-query";
import { useAnnouncementGate } from "./announcement-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import { announcementKeys } from "./announcement-keys";
import type { AnnouncementListResponse, AnnouncementDetail } from "@education-template/shared";

export function useAnnouncements(params: { limit?: number; offset?: number } = {}) {
  const gate = useAnnouncementGate();
  const limit = params.limit ?? 20;
  const offset = params.offset ?? 0;

  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(limit));
  searchParams.set("offset", String(offset));

  return useQuery({
    queryKey: announcementKeys.list(gate, { limit, offset }),
    enabled: gate.canRead,
    refetchInterval: 30000,
    queryFn: ({ signal }) =>
      tenantApiClient<AnnouncementListResponse>(
        `/announcements?${searchParams.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useAnnouncementDetail(announcementId: string | null) {
  const gate = useAnnouncementGate();

  return useQuery({
    queryKey: announcementKeys.detail(gate, announcementId ?? ""),
    enabled: gate.canRead && Boolean(announcementId),
    queryFn: ({ signal }) =>
      tenantApiClient<AnnouncementDetail>(
        `/announcements/${encodeURIComponent(announcementId!)}`,
        gate.institutionId!,
        { signal },
      ),
  });
}
