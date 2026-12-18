import { z } from "zod";

// ---------------------------------------------------------------------------
// Identity Resolution — minimal read-label identity
// ---------------------------------------------------------------------------

export const resolveMembershipIdentitiesRequestSchema = z.object({
  membershipIds: z.array(z.string().guid()).min(1).max(100),
});

export type ResolveMembershipIdentitiesRequest = z.infer<typeof resolveMembershipIdentitiesRequestSchema>;

/**
 * Minimal resolved identity — read-label only.
 *
 * Exposes only fields necessary to render a human-readable identity.
 * Does NOT expose userId (internal linkage), email (privacy), or name decomposition.
 * displayName is server-composed from firstName/lastName/source fields.
 */
export const membershipIdentityResponseSchema = z.object({
  membershipId: z.string().guid(),
  displayName: z.string().nullable(),
  avatarUrl: z.string().nullable(),
});

export type MembershipIdentityResponse = z.infer<typeof membershipIdentityResponseSchema>;

export const resolveMembershipIdentitiesResponseSchema = z.object({
  identities: z.array(membershipIdentityResponseSchema),
});

// ---------------------------------------------------------------------------
// Candidate Discovery — manage-only selection identity
// ---------------------------------------------------------------------------

export const listMembershipCandidatesQuerySchema = z.object({
  academicYearId: z.string().guid().optional(),
  academicProgramId: z.string().guid().optional(),
  academicLevelId: z.string().guid().optional(),
  subjectId: z.string().guid().optional(),
  role: z.enum(["student", "teacher"]).optional(),
  status: z.enum(["active"]).optional(),
  search: z.string().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export type ListMembershipCandidatesQuery = z.infer<typeof listMembershipCandidatesQuerySchema>;

/**
 * Candidate identity — selection/disambiguation for write workflows.
 *
 * Includes email for name disambiguation (candidates with duplicate names).
 * Includes role and status for eligibility filtering.
 * Does NOT expose userId (internal linkage).
 */
export const membershipCandidateResponseSchema = z.object({
  membershipId: z.string().guid(),
  displayName: z.string().nullable(),
  email: z.string().email(),
  avatarUrl: z.string().nullable(),
  role: z.string(),
  status: z.string(),
});

export type MembershipCandidateResponse = z.infer<typeof membershipCandidateResponseSchema>;

export const listMembershipCandidatesResponseSchema = z.object({
  candidates: z.array(membershipCandidateResponseSchema),
  total: z.number(),
  hasMore: z.boolean(),
});
