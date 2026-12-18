import type { AnnouncementGate } from "./announcement-gate.js";

function scope(gate: AnnouncementGate) {
  return [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId] as const;
}

export const announcementKeys = {
  all: ["announcements"] as const,
  lists: (gate: AnnouncementGate) =>
    [...announcementKeys.all, "list", ...scope(gate)] as const,
  list: (gate: AnnouncementGate, query: { limit: number; offset: number; status?: string }) =>
    [...announcementKeys.lists(gate), query] as const,
  details: (gate: AnnouncementGate) =>
    [...announcementKeys.all, "detail", ...scope(gate)] as const,
  detail: (gate: AnnouncementGate, announcementId: string) =>
    [...announcementKeys.details(gate), announcementId] as const,
};
