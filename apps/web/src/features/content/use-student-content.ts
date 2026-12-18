import { useMutation, useQuery } from "@tanstack/react-query";
import { useContentGate } from "./content-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import { contentKeys } from "./content-keys";
import type {
  ListStudentContentQuery,
  StudentOfferingsResponse,
  StudentContentListResponse,
  StudentContentItemDetail,
  ContentDownloadResponse,
} from "@education-template/shared";

export function useStudentOfferings(offset = 0) {
  const gate = useContentGate();
  return useQuery({
    queryKey: contentKeys.studentOfferings(gate, { limit: 20, offset }),
    enabled: gate.canRead,
    queryFn: ({ signal }) =>
      tenantApiClient<StudentOfferingsResponse>(
        `/content/student/offerings?limit=20&offset=${offset}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useStudentContentItems(
  offeringId: string | null,
  offset = 0,
  filters: Partial<Pick<ListStudentContentQuery, "contentType" | "q">> = {},
) {
  const gate = useContentGate();
  const query = { limit: 20, offset, ...filters };
  const queryString = new URLSearchParams(
    Object.entries(query)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)]),
  ).toString();
  return useQuery({
    queryKey: contentKeys.studentItems(gate, offeringId ?? "", query),
    enabled: gate.canRead && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<StudentContentListResponse>(
        `/content/student/offerings/${offeringId}/items?${queryString}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useStudentContentDetail(contentItemId: string | null) {
  const gate = useContentGate();
  return useQuery({
    queryKey: contentKeys.studentDetail(gate, contentItemId ?? ""),
    enabled: gate.canRead && Boolean(contentItemId),
    queryFn: ({ signal }) =>
      tenantApiClient<StudentContentItemDetail>(
        `/content/student/items/${contentItemId}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useStudentContentDownload(contentItemId: string) {
  const gate = useContentGate();
  return useMutation({
    mutationFn: () => {
      if (!gate.scopeReady || !gate.canRead || !gate.institutionId) {
        throw new Error("Content access is not ready.");
      }
      return tenantApiClient<ContentDownloadResponse>(
        `/content/student/items/${contentItemId}/download`,
        gate.institutionId!,
      );
    },
  });
}
