import type { CandidateDiscoveryFilters } from "./use-candidate-discovery";

/**
 * Normalized filter types for deterministic query keys.
 * Only recognized server-supported fields are included.
 */
export interface NormalizedAEFilters {
  institutionMembershipId?: string;
  academicCohortId?: string;
  status?: string;
}

export interface NormalizedOEFilters {
  institutionMembershipId?: string;
  academicEnrollmentId?: string;
  subjectOfferingId?: string;
  status?: string;
}

export interface NormalizedTAFilters {
  institutionMembershipId?: string;
  subjectOfferingId?: string;
}

/**
 * Tenant-scoped query key factory for participation queries.
 * Follows the same pattern as academic-keys.ts.
 * All keys include institutionId for tenant isolation.
 *
 * Key architecture:
 * - Root keys for list-root prefix invalidation
 * - Filtered keys for specific list queries
 * - Detail keys are structurally separate from list keys
 */
export const participationKeys = {
  all: ["participation"] as const,

  // Frozen from 2.2C
  identities: (institutionId: string, membershipIds: string[]) =>
    [...participationKeys.all, "identities", institutionId, ...membershipIds.sort()] as const,

  candidates: (institutionId: string, filters: CandidateDiscoveryFilters) =>
    [...participationKeys.all, "candidates", institutionId, filters] as const,

  // AcademicEnrollments
  academicEnrollmentsRoot: (institutionId: string) =>
    ["participation", "academicEnrollments", institutionId, "list"] as const,
  academicEnrollments: (institutionId: string, filters: NormalizedAEFilters) =>
    [...participationKeys.academicEnrollmentsRoot(institutionId), filters] as const,
  academicEnrollment: (institutionId: string, enrollmentId: string) =>
    ["participation", "academicEnrollments", institutionId, "detail", enrollmentId] as const,

  // OfferingEnrollments
  offeringEnrollmentsRoot: (institutionId: string) =>
    ["participation", "offeringEnrollments", institutionId, "list"] as const,
  offeringEnrollments: (institutionId: string, filters: NormalizedOEFilters) =>
    [...participationKeys.offeringEnrollmentsRoot(institutionId), filters] as const,
  offeringEnrollment: (institutionId: string, enrollmentId: string) =>
    ["participation", "offeringEnrollments", institutionId, "detail", enrollmentId] as const,

  // TeachingAssignments
  teachingAssignmentsRoot: (institutionId: string) =>
    ["participation", "teachingAssignments", institutionId, "list"] as const,
  teachingAssignments: (institutionId: string, filters: NormalizedTAFilters) =>
    [...participationKeys.teachingAssignmentsRoot(institutionId), filters] as const,
  teachingAssignment: (institutionId: string, assignmentId: string) =>
    ["participation", "teachingAssignments", institutionId, "detail", assignmentId] as const,
};
