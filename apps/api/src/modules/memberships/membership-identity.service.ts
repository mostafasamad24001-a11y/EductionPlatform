import { membershipIdentityRepository } from "./membership-identity.repository.js";
import { BadRequestError } from "../../lib/errors/app-errors.js";

const MAX_IDS_PER_REQUEST = 100;

export const membershipIdentityService = {
  /**
   * Batch resolve membership IDs to user profiles.
   * Validates input and enforces limits.
   */
  async resolveIdentities(membershipIds: string[], institutionId: string) {
    if (!membershipIds.length) {
      throw new BadRequestError("At least one membership ID is required", "MEMBERSHIP_IDS_EMPTY");
    }

    if (membershipIds.length > MAX_IDS_PER_REQUEST) {
      throw new BadRequestError(
        `Maximum ${MAX_IDS_PER_REQUEST} membership IDs allowed per request`,
        "MEMBERSHIP_IDS_LIMIT_EXCEEDED",
      );
    }

    // Deduplicate IDs
    const uniqueIds = [...new Set(membershipIds)];

    return membershipIdentityRepository.resolveIdentities(uniqueIds, institutionId);
  },

  /**
   * Find memberships eligible for participation creation.
   * Validates filters and enforces pagination limits.
   */
  async findCandidateMemberships(
    institutionId: string,
    filters?: {
      academicYearId?: string;
      academicProgramId?: string;
      academicLevelId?: string;
      subjectId?: string;
      role?: string;
      status?: string;
      search?: string;
      limit?: number;
      offset?: number;
    },
  ) {
    // Validate limit
    const limit = Math.min(filters?.limit ?? 50, 100);
    const offset = Math.max(filters?.offset ?? 0, 0);

    return membershipIdentityRepository.findCandidateMemberships(institutionId, {
      ...filters,
      limit,
      offset,
    });
  },
};
