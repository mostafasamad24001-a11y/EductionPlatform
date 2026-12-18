import { describe, it, expect, beforeEach, vi } from "vitest";
import { membershipIdentityService } from "./membership-identity.service.js";
import { membershipIdentityRepository } from "./membership-identity.repository.js";
import { BadRequestError } from "../../lib/errors/app-errors.js";

// Mock the repository
vi.mock("./membership-identity.repository.js", () => ({
  membershipIdentityRepository: {
    resolveIdentities: vi.fn(),
    findCandidateMemberships: vi.fn(),
  },
}));

const mockRepository = vi.mocked(membershipIdentityRepository);

describe("membershipIdentityService", () => {
  const institutionId = "inst-123";

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("resolveIdentities", () => {
    it("should throw BadRequestError when membershipIds is empty", async () => {
      await expect(
        membershipIdentityService.resolveIdentities([], institutionId)
      ).rejects.toThrow(BadRequestError);
    });

    it("should throw BadRequestError when membershipIds exceeds 100", async () => {
      const ids = Array.from({ length: 101 }, (_, i) => `id-${i}`);
      await expect(
        membershipIdentityService.resolveIdentities(ids, institutionId)
      ).rejects.toThrow(BadRequestError);
    });

    it("should deduplicate membership IDs", async () => {
      const ids = ["id-1", "id-1", "id-2", "id-2"];
      mockRepository.resolveIdentities.mockResolvedValue([]);

      await membershipIdentityService.resolveIdentities(ids, institutionId);

      expect(mockRepository.resolveIdentities).toHaveBeenCalledWith(
        ["id-1", "id-2"],
        institutionId
      );
    });

    it("should return minimal identities from repository", async () => {
      const ids = ["id-1", "id-2"];
      const expectedIdentities = [
        { membershipId: "id-1", displayName: "User 1", avatarUrl: null },
        { membershipId: "id-2", displayName: "User 2", avatarUrl: null },
      ];
      mockRepository.resolveIdentities.mockResolvedValue(expectedIdentities);

      const result = await membershipIdentityService.resolveIdentities(ids, institutionId);

      expect(result).toEqual(expectedIdentities);
    });
  });

  describe("findCandidateMemberships", () => {
    it("should enforce maximum limit of 100", async () => {
      mockRepository.findCandidateMemberships.mockResolvedValue({ candidates: [], total: 0 });

      await membershipIdentityService.findCandidateMemberships(institutionId, { limit: 150 });

      expect(mockRepository.findCandidateMemberships).toHaveBeenCalledWith(
        institutionId,
        expect.objectContaining({ limit: 100 })
      );
    });

    it("should use default limit of 50", async () => {
      mockRepository.findCandidateMemberships.mockResolvedValue({ candidates: [], total: 0 });

      await membershipIdentityService.findCandidateMemberships(institutionId);

      expect(mockRepository.findCandidateMemberships).toHaveBeenCalledWith(
        institutionId,
        expect.objectContaining({ limit: 50, offset: 0 })
      );
    });

    it("should enforce non-negative offset", async () => {
      mockRepository.findCandidateMemberships.mockResolvedValue({ candidates: [], total: 0 });

      await membershipIdentityService.findCandidateMemberships(institutionId, { offset: -10 });

      expect(mockRepository.findCandidateMemberships).toHaveBeenCalledWith(
        institutionId,
        expect.objectContaining({ offset: 0 })
      );
    });

    it("should pass filters to repository", async () => {
      const filters = {
        role: "student" as const,
        status: "active" as const,
        search: "john",
        limit: 25,
        offset: 10,
      };
      mockRepository.findCandidateMemberships.mockResolvedValue({ candidates: [], total: 0 });

      await membershipIdentityService.findCandidateMemberships(institutionId, filters);

      expect(mockRepository.findCandidateMemberships).toHaveBeenCalledWith(
        institutionId,
        filters
      );
    });
  });
});
