import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { contentKeys } from "./content-keys";
import { useContentGate, assertContentWriteReady } from "./content-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  CreateContentRequest,
  PatchContentRequest,
  CreateContentAttachmentReservationRequest,
  ManagementOfferingsResponse,
  ManagementContentListResponse,
  ManagerContentItem,
  ContentDownloadResponse,
  ContentAttachmentReservationResponse,
  ContentAttachmentConfirmResponse,
} from "@education-template/shared";

export function useManageOfferings(offset = 0) {
  const gate = useContentGate();
  return useQuery({
    queryKey: contentKeys.manageOfferings(gate, { limit: 20, offset }),
    enabled: gate.canManage,
    queryFn: ({ signal }) =>
      tenantApiClient<ManagementOfferingsResponse>(
        `/content/management/offerings?limit=20&offset=${offset}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useManageContentItems(
  offeringId: string | null,
  params: { limit?: number; offset?: number; status?: string } = {},
) {
  const gate = useContentGate();
  const searchParams = new URLSearchParams();
  if (params.limit) searchParams.set("limit", String(params.limit));
  if (params.offset) searchParams.set("offset", String(params.offset));
  if (params.status) searchParams.set("status", params.status);
  const qs = searchParams.toString();

  return useQuery({
    queryKey: contentKeys.manageItems(gate, offeringId ?? "", {
      limit: params.limit ?? 20,
      offset: params.offset ?? 0,
      status: params.status as "draft" | "published" | "archived" | undefined,
    }),
    enabled: gate.canManage && Boolean(offeringId),
    queryFn: ({ signal }) =>
      tenantApiClient<ManagementContentListResponse>(
        `/content/management/offerings/${offeringId}/items${qs ? `?${qs}` : ""}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useManageContentDetail(contentItemId: string | null) {
  const gate = useContentGate();
  return useQuery({
    queryKey: contentKeys.manageDetail(gate, contentItemId ?? ""),
    enabled: gate.canManage && Boolean(contentItemId),
    queryFn: ({ signal }) =>
      tenantApiClient<ManagerContentItem>(
        `/content/management/items/${contentItemId}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useManageContentDownload(contentItemId: string) {
  const gate = useContentGate();
  return useMutation({
    mutationFn: () => {
      if (!gate.scopeReady || !gate.canManage || !gate.institutionId) {
        throw new Error("Content access is not ready.");
      }
      return tenantApiClient<ContentDownloadResponse>(
        `/content/management/items/${contentItemId}/download`,
        gate.institutionId!,
      );
    },
  });
}

export function useCreateContent() {
  const gate = useContentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateContentRequest) => {
      assertContentWriteReady(gate);
      return tenantApiClient<ManagerContentItem>(
        `/content/management/offerings/${input.subjectOfferingId}/items`,
        gate.institutionId!,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: contentKeys.all });
    },
  });
}

export function usePatchContent(contentItemId: string) {
  const gate = useContentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: PatchContentRequest) => {
      assertContentWriteReady(gate);
      return tenantApiClient<ManagerContentItem>(
        `/content/management/items/${contentItemId}`,
        gate.institutionId!,
        { method: "PATCH", body: input },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: contentKeys.all });
    },
  });
}

export function usePublishContent(contentItemId: string) {
  const gate = useContentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      assertContentWriteReady(gate);
      return tenantApiClient<ManagerContentItem>(
        `/content/management/items/${contentItemId}/publish`,
        gate.institutionId!,
        { method: "POST", body: {} },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: contentKeys.all });
    },
  });
}

export function useArchiveContent(contentItemId: string) {
  const gate = useContentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      assertContentWriteReady(gate);
      return tenantApiClient<ManagerContentItem>(
        `/content/management/items/${contentItemId}/archive`,
        gate.institutionId!,
        { method: "POST", body: {} },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: contentKeys.all });
    },
  });
}

export function useReserveAttachment(contentItemId: string) {
  const gate = useContentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateContentAttachmentReservationRequest) => {
      assertContentWriteReady(gate);
      return tenantApiClient<ContentAttachmentReservationResponse>(
        `/content/management/items/${contentItemId}/attachment`,
        gate.institutionId!,
        { method: "POST", body: input },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: contentKeys.all });
    },
  });
}

export function useConfirmAttachment(contentItemId: string) {
  const gate = useContentGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      assertContentWriteReady(gate);
      return tenantApiClient<ContentAttachmentConfirmResponse>(
        `/content/management/items/${contentItemId}/attachment/confirm`,
        gate.institutionId!,
        { method: "POST", body: {} },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: contentKeys.all });
    },
  });
}
