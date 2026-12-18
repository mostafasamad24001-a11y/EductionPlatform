import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notificationKeys } from "./notification-keys";
import { useNotificationGate, assertNotificationWriteReady } from "./notification-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import type { MarkReadResponse, MarkAllReadResponse } from "@education-template/shared";

export function useMarkNotificationRead() {
  const gate = useNotificationGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (notificationId: string) => {
      assertNotificationWriteReady(gate);
      return tenantApiClient<MarkReadResponse>(
        `/notifications/${encodeURIComponent(notificationId)}/read`,
        gate.institutionId!,
        { method: "POST" },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useMarkAllNotificationsRead() {
  const gate = useNotificationGate();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => {
      assertNotificationWriteReady(gate);
      return tenantApiClient<MarkAllReadResponse>(
        `/notifications/read-all`,
        gate.institutionId!,
        { method: "POST" },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}
