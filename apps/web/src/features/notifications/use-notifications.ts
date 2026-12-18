import { useQuery } from "@tanstack/react-query";
import { useNotificationGate } from "./notification-gate";
import { tenantApiClient } from "@/lib/tenant-request";
import { notificationKeys } from "./notification-keys";
import type {
  NotificationsListResponse,
  UnreadCountResponse,
} from "@education-template/shared";

export function useNotifications(params: { limit?: number; offset?: number; unreadOnly?: boolean } = {}) {
  const gate = useNotificationGate();
  const limit = params.limit ?? 20;
  const offset = params.offset ?? 0;
  const unreadOnly = params.unreadOnly ?? false;

  const searchParams = new URLSearchParams();
  searchParams.set("limit", String(limit));
  searchParams.set("offset", String(offset));
  if (unreadOnly) searchParams.set("unreadOnly", "true");

  return useQuery({
    queryKey: notificationKeys.list(gate, { limit, offset, unreadOnly }),
    enabled: gate.canRead,
    refetchInterval: 30000,
    queryFn: ({ signal }) =>
      tenantApiClient<NotificationsListResponse>(
        `/notifications?${searchParams.toString()}`,
        gate.institutionId!,
        { signal },
      ),
  });
}

export function useUnreadCount() {
  const gate = useNotificationGate();

  return useQuery({
    queryKey: notificationKeys.unreadCount(gate),
    enabled: gate.canRead,
    refetchInterval: 30000,
    queryFn: ({ signal }) =>
      tenantApiClient<UnreadCountResponse>(
        `/notifications/unread-count`,
        gate.institutionId!,
        { signal },
      ),
  });
}
