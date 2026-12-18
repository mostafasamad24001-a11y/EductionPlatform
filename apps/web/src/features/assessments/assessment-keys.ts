import type {
  ListStudentAssessmentsQuery,
  ListManagerAssessmentsQuery,
  AssessmentOfferingDiscoveryQuery,
} from "@education-template/shared";
import type { useAssessmentGate } from "./assessment-gate";

type Gate = ReturnType<typeof useAssessmentGate>;

const scope = (g: Gate) =>
  [g.applicationUserId, g.institutionMembershipId, g.institutionId] as const;

export const assessmentKeys = {
  all: ["assessments"] as const,

  studentList: (g: Gate, q: ListStudentAssessmentsQuery) =>
    ["assessments", "student-list", ...scope(g), q] as const,

  studentDetail: (g: Gate, id: string) =>
    ["assessments", "student-detail", ...scope(g), id] as const,

  manageList: (g: Gate, q: ListManagerAssessmentsQuery) =>
    ["assessments", "manage-list", ...scope(g), g.broadManageScope, q] as const,

  manageDetail: (g: Gate, id: string) =>
    ["assessments", "manage-detail", ...scope(g), g.broadManageScope, id] as const,

  discovery: (g: Gate, q: AssessmentOfferingDiscoveryQuery) =>
    ["assessments", "discovery", ...scope(g), g.broadManageScope, q] as const,

  questions: (g: Gate, assessmentId: string) =>
    ["assessments", "questions", ...scope(g), g.broadManageScope, assessmentId] as const,

  roster: (g: Gate, assessmentId: string) =>
    ["assessments", "roster", ...scope(g), g.broadManageScope, assessmentId] as const,

  attemptHistory: (g: Gate, assessmentId: string) =>
    ["assessments", "attempt-history", ...scope(g), assessmentId] as const,
};
