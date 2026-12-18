import type {
  ListStudentGradesQuery,
  ListManagerGradesQuery,
  ListManagerRosterQuery,
  ListGradeHistoryQuery,
} from "@education-template/shared";
import type { useGradeGate } from "./grade-gate";

type Gate = ReturnType<typeof useGradeGate>;

const scope = (g: Gate) =>
  [g.applicationUserId, g.institutionMembershipId, g.institutionId] as const;

export const gradeKeys = {
  all: ["grades"] as const,

  studentList: (g: Gate, q: ListStudentGradesQuery) =>
    ["grades", "student-list", ...scope(g), q] as const,

  studentDetail: (g: Gate, offeringId: string) =>
    ["grades", "student-detail", ...scope(g), offeringId] as const,

  manageList: (g: Gate, q: ListManagerGradesQuery) =>
    ["grades", "manage-list", ...scope(g), g.broadManageScope, q] as const,

  gradebook: (g: Gate, offeringId: string, q: ListManagerRosterQuery) =>
    ["grades", "gradebook", ...scope(g), g.broadManageScope, offeringId, q] as const,

  history: (g: Gate, gradeItemId: string, q: ListGradeHistoryQuery) =>
    ["grades", "history", ...scope(g), g.broadManageScope, gradeItemId, q] as const,
};