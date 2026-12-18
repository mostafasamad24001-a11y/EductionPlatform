import type { SupportGate } from "./support-gate";

function scope(gate: SupportGate) {
  return [gate.institutionMembershipId, gate.institutionId] as const;
}

/** Every filter the queue list sends; all optional so keys stay exact. */
export interface SupportListQuery {
  limit: number;
  offset: number;
  status?: string;
  q?: string;
  caseNumber?: string;
  sortBy?: string;
  sortOrder?: string;
  createdFrom?: string;
  createdTo?: string;
  activityFrom?: string;
  activityTo?: string;
}

export interface SupportTimelinePage {
  limit: number;
  offset: number;
}

/**
 * Query key factory for Support V2.
 *
 * The requester projection and the staff projection are SEPARATE cache
 * families: a staff detail (with internal notes) must never satisfy a
 * requester detail query and vice versa. The two timelines keep the same
 * separation (`timeline` vs `staff-timeline`).
 */
export const supportKeys = {
  all: ["support"] as const,
  lists: (gate: SupportGate) => [...supportKeys.all, "list", ...scope(gate)] as const,
  list: (gate: SupportGate, query: SupportListQuery) =>
    [...supportKeys.lists(gate), query] as const,
  details: (gate: SupportGate) => [...supportKeys.all, "detail", ...scope(gate)] as const,
  detail: (gate: SupportGate, caseId: string) =>
    [...supportKeys.details(gate), caseId] as const,
  timelines: (gate: SupportGate) => [...supportKeys.all, "timeline", ...scope(gate)] as const,
  timeline: (gate: SupportGate, caseId: string, page: SupportTimelinePage) =>
    [...supportKeys.timelines(gate), caseId, page] as const,
  staffLists: (gate: SupportGate) =>
    [...supportKeys.all, "staff-list", ...scope(gate)] as const,
  staffList: (gate: SupportGate, query: SupportListQuery) =>
    [...supportKeys.staffLists(gate), query] as const,
  staffDetails: (gate: SupportGate) =>
    [...supportKeys.all, "staff-detail", ...scope(gate)] as const,
  staffDetail: (gate: SupportGate, caseId: string) =>
    [...supportKeys.staffDetails(gate), caseId] as const,
  staffTimelines: (gate: SupportGate) =>
    [...supportKeys.all, "staff-timeline", ...scope(gate)] as const,
  staffTimeline: (gate: SupportGate, caseId: string, page: SupportTimelinePage) =>
    [...supportKeys.staffTimelines(gate), caseId, page] as const,
  counts: (gate: SupportGate) =>
    [...supportKeys.all, "staff-counts", ...scope(gate)] as const,
};
