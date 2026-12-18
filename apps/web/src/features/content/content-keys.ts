import type {
  ListStudentOfferingsQuery,
  ListManagementOfferingsQuery,
  ListStudentContentQuery,
  ListManagementContentQuery,
} from "@education-template/shared";
import type { useContentGate } from "./content-gate";

type Gate = ReturnType<typeof useContentGate>;
const scope = (g: Gate) =>
  [g.applicationUserId, g.institutionMembershipId, g.institutionId] as const;

export const contentKeys = {
  all: ["content"] as const,

  studentOfferings: (g: Gate, q: ListStudentOfferingsQuery) =>
    ["content", "student-offerings", ...scope(g), q] as const,
  studentItems: (g: Gate, offeringId: string, q: ListStudentContentQuery) =>
    ["content", "student-items", ...scope(g), offeringId, q] as const,
  studentDetail: (g: Gate, contentItemId: string) =>
    ["content", "student-detail", ...scope(g), contentItemId] as const,

  manageOfferings: (g: Gate, q: ListManagementOfferingsQuery) =>
    ["content", "manage-offerings", ...scope(g), g.broadManageScope, q] as const,
  manageItems: (
    g: Gate,
    offeringId: string,
    q: ListManagementContentQuery,
  ) =>
    [
      "content",
      "manage-items",
      ...scope(g),
      g.broadManageScope,
      offeringId,
      q,
    ] as const,
  manageDetail: (g: Gate, contentItemId: string) =>
    [
      "content",
      "manage-detail",
      ...scope(g),
      g.broadManageScope,
      contentItemId,
    ] as const,
};
