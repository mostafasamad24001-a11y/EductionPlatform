import type { NotificationGate } from "./notification-gate.js";

function scope(gate: NotificationGate) {
  return [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId] as const;
}

export const notificationKeys = {
  all: ["notifications"] as const,
  list: (gate: NotificationGate, query: { limit: number; offset: number; unreadOnly: boolean }) =>
    [...notificationKeys.all, "list", ...scope(gate), query] as const,
  unreadCount: (gate: NotificationGate) =>
    [...notificationKeys.all, "unread-count", ...scope(gate)] as const,
};
