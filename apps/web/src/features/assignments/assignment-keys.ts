import type { AssignmentOfferingDiscoveryQuery, AssignmentSubmissionRosterQuery,
  ListAssignmentsQuery, ListMyAssignmentsQuery } from "@education-template/shared";
import type { useAssignmentGate } from "./assignment-gate";
type Gate = ReturnType<typeof useAssignmentGate>;
const scope = (g: Gate) => [g.applicationUserId, g.institutionMembershipId, g.institutionId] as const;
export const assignmentKeys = {
  all: ["assignments"] as const,
  studentList: (g: Gate, q: ListMyAssignmentsQuery) => ["assignments", "student-list", ...scope(g), q] as const,
  studentDetail: (g: Gate, id: string) => ["assignments", "student-detail", ...scope(g), id] as const,
  manageList: (g: Gate, q: ListAssignmentsQuery) => ["assignments", "manage-list", ...scope(g), g.broadManageScope, q] as const,
  manageDetail: (g: Gate, id: string) => ["assignments", "manage-detail", ...scope(g), g.broadManageScope, id] as const,
  discovery: (g: Gate, q: AssignmentOfferingDiscoveryQuery) => ["assignments", "discovery", ...scope(g), g.broadManageScope, q] as const,
  roster: (g: Gate, id: string, q: AssignmentSubmissionRosterQuery) => ["assignments", "roster", ...scope(g), g.broadManageScope, id, q] as const,
};
