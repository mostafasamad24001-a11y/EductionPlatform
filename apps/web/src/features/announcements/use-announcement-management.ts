import { useMutation, useQueryClient } from "@tanstack/react-query";
import { announcementKeys } from "./announcement-keys";
import { useAnnouncementGate, assertAnnouncementManageReady } from "./announcement-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import type {
  CreateAnnouncementRequest,
  UpdateAnnouncementRequest,
  AnnouncementDetail,
} from "@education-template/shared";

export function useCreateAnnouncement() {
  const gate = useAnnouncementGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateAnnouncementRequest) => {
      assertAnnouncementManageReady(gate);
      return tenantApiClient<AnnouncementDetail>(
        "/announcements",
        gate.institutionId!,
        { method: "POST", body },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: announcementKeys.all });
    },
  });
}

export function useUpdateAnnouncement() {
  const gate = useAnnouncementGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateAnnouncementRequest }) => {
      assertAnnouncementManageReady(gate);
      return tenantApiClient<AnnouncementDetail>(
        `/announcements/manage/${encodeURIComponent(id)}`,
        gate.institutionId!,
        { method: "PATCH", body },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: announcementKeys.all });
    },
  });
}

export function usePublishAnnouncement() {
  const gate = useAnnouncementGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (announcementId: string) => {
      assertAnnouncementManageReady(gate);
      return tenantApiClient<AnnouncementDetail>(
        `/announcements/manage/${encodeURIComponent(announcementId)}/publish`,
        gate.institutionId!,
        { method: "POST" },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: announcementKeys.all });
    },
  });
}

export function useArchiveAnnouncement() {
  const gate = useAnnouncementGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (announcementId: string) => {
      assertAnnouncementManageReady(gate);
      return tenantApiClient<AnnouncementDetail>(
        `/announcements/manage/${encodeURIComponent(announcementId)}/archive`,
        gate.institutionId!,
        { method: "POST" },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: announcementKeys.all });
    },
  });
}

export function useDeleteAnnouncement() {
  const gate = useAnnouncementGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (announcementId: string) => {
      assertAnnouncementManageReady(gate);
      return tenantApiClient<void>(
        `/announcements/manage/${encodeURIComponent(announcementId)}`,
        gate.institutionId!,
        { method: "DELETE" },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: announcementKeys.all });
    },
  });
}
