import { describe, it, expect, vi, beforeEach } from "vitest";
import { projectAuditMetadata, redactAuditSecrets } from "../audit-logs/audit-log.read.js";
import type { PlatformAuditRow } from "./platform-audit.repository.js";

const {
  mockRepo,
  mockGetDb,
} = vi.hoisted(() => ({
  mockRepo: { page: vi.fn(), count: vi.fn(), findById: vi.fn() },
  mockGetDb: vi.fn(),
}));

vi.mock("./platform-audit.repository.js", () => ({
  platformAuditRepository: mockRepo,
}));
vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

import { platformAuditService } from "./platform-audit.service.js";

describe("platformAuditService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetDb.mockReturnValue({});
  });

  describe("projectAuditMetadata", () => {
    it("keeps only allowlisted keys for known action family", () => {
      const out = projectAuditMetadata("institution_config.update", {
        changedSections: ["branding"],
        secret: "should-be-dropped",
        extraField: "also-dropped",
      });
      expect(out).toEqual({ changedSections: ["branding"] });
    });

    it("returns null for unknown action family", () => {
      const out = projectAuditMetadata("unknown.action", { foo: "bar" });
      expect(out).toBeNull();
    });

    it("returns null for non-object metadata", () => {
      expect(projectAuditMetadata("institution_config.update", null)).toBeNull();
      expect(projectAuditMetadata("institution_config.update", "string" as unknown as Record<string, unknown>)).toBeNull();
      expect(projectAuditMetadata("institution_config.update", 123 as unknown as Record<string, unknown>)).toBeNull();
    });

    it("redacts sensitive keys case-insensitively", () => {
      const out = projectAuditMetadata("institution_config.update", {
        changedSections: ["general"],
        AccessToken: "secret",
        REFRESHTOKEN: "secret",
        Cookie: "secret",
      });
      expect(out).toEqual({ changedSections: ["general"] });
    });

    it("truncates long strings to 1000 chars", () => {
      const long = "x".repeat(1500);
      const out = projectAuditMetadata("institution_config.update", { changedSections: [long] });
      const arr = out?.changedSections as string[] | undefined;
      expect(arr?.[0]?.length).toBe(1000);
    });

    it("caps arrays at 50 items", () => {
      const arr = Array.from({ length: 60 }, (_, i) => `item${i}`);
      const out = projectAuditMetadata("institution_config.update", { changedSections: arr });
      expect((out?.changedSections as string[] | undefined)?.length).toBe(50);
    });

    it("drops nested objects entirely", () => {
      const out = projectAuditMetadata("institution_config.update", {
        changedSections: ["branding"],
        nested: { accessToken: "secret" },
      });
      expect(out).toEqual({ changedSections: ["branding"] });
    });
  });

  describe("redactAuditSecrets", () => {
    it("removes sensitive keys at any depth", () => {
      const input = {
        changedSections: ["branding"],
        nested: {
          accessToken: "secret",
          deeper: { refreshToken: "also-secret" },
        },
      };
      const out = redactAuditSecrets(input);
      // Nested objects that become empty after redaction are removed entirely
      expect(out).toEqual({ changedSections: ["branding"] });
    });

    it("filters out objects that become empty after redaction", () => {
      const out = redactAuditSecrets([
        { accessToken: "a" },
        { refreshToken: "b" },
      ]);
      // Objects with only sensitive keys are filtered out
      expect(out).toEqual([]);
    });

    it("preserves safe scalars", () => {
      const out = redactAuditSecrets({
        changedSections: ["branding"],
        count: 5,
        enabled: true,
      });
      expect(out).toEqual({
        changedSections: ["branding"],
        count: 5,
        enabled: true,
      });
    });

    it("caps recursion depth", () => {
      let obj: Record<string, unknown> = { a: 1 };
      for (let i = 0; i < 10; i++) obj = { next: obj };
      const out = redactAuditSecrets(obj);
      // Deeply nested objects eventually become empty and are filtered
      expect(out).toBeUndefined();
    });
  });

  describe("list", () => {
    it("converts string dates to Date objects and passes filters", async () => {
      mockRepo.page.mockResolvedValue([]);
      mockRepo.count.mockResolvedValue(0);

      const query = {
        limit: 10,
        offset: 5,
        scope: "platform" as const,
        institutionId: "inst-1",
        actorUserId: "user-1",
        action: "institution.create",
        targetEntity: "institution",
        targetId: "target-1",
        from: "2026-01-01T00:00:00.000Z",
        to: "2026-12-31T23:59:59.999Z",
        sortDirection: "asc" as const,
      };

      await platformAuditService.list(query as import("@education-template/shared").ListPlatformAuditEventsQuery);

      expect(mockRepo.page).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          limit: 10,
          offset: 5,
          scope: "platform",
          institutionId: "inst-1",
          actorUserId: "user-1",
          action: "institution.create",
          targetEntity: "institution",
          targetId: "target-1",
          from: new Date("2026-01-01T00:00:00.000Z"),
          to: new Date("2026-12-31T23:59:59.999Z"),
          sortDirection: "asc",
        }),
      );
    });
  });

  describe("getById", () => {
    const MOCK_ROW: PlatformAuditRow = {
      id: "11111111-1111-4111-8111-111111111111",
      occurredAt: new Date("2026-01-01T00:00:00.000Z"),
      scope: "tenant",
      action: "institution_config.update",
      institutionId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      institutionName: "Alpha Academy",
      actorMembershipId: "mmmmmmmm-mmmm-4mmm-8mmm-mmmmmmmmmmmm",
      actorPlatformAdministratorId: null,
      actorDisplayName: "Tenant Admin",
      actorRoles: ["admin"],
      actorUserId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      actorUserDisplayName: null,
      targetEntity: "institution_config",
      targetEntityId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      targetLabel: "Alpha Academy",
      metadata: { changedSections: ["branding"], extra: "ignored" },
    };

    it("returns projected event with metadata", async () => {
      mockRepo.findById.mockResolvedValue(MOCK_ROW);

      const result = await platformAuditService.getById(MOCK_ROW.id);
      expect(result.event.id).toBe(MOCK_ROW.id);
      expect(result.event.metadata).toEqual({ changedSections: ["branding"] });
    });

    it("throws AuditLogNotFoundError for unknown id", async () => {
      mockRepo.findById.mockResolvedValue(null);

      await expect(platformAuditService.getById("ffffffff-ffff-4fff-8fff-ffffffffffff")).rejects.toMatchObject(
        { code: "AUDIT_LOG_NOT_FOUND" },
      );
    });

    it("omits metadata when projection returns null", async () => {
      const rowWithoutMetadata = {
        ...MOCK_ROW,
        metadata: { secret: "dropped" },
      };
      mockRepo.findById.mockResolvedValue(rowWithoutMetadata);

      const result = await platformAuditService.getById(MOCK_ROW.id);
      expect(result.event.metadata).toBeUndefined();
    });
  });
});