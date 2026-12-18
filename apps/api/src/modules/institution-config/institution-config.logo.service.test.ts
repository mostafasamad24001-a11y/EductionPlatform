import { describe, it, expect, vi, beforeEach } from "vitest";
import { Readable } from "node:stream";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import { institutionConfigService } from "./institution-config.service.js";
import { institutionConfigRepository } from "./institution-config.repository.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

const actor = createTestActor();

vi.mock("../../lib/db/database.js", () => {
  const executor = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue([]),
    execute: vi.fn().mockResolvedValue([]),
  };
  return {
    getDb: vi.fn(() => ({
      ...executor,
      transaction: vi.fn(async (cb: unknown) =>
        (cb as (tx: unknown) => Promise<unknown>)(executor),
      ),
    })),
    closeDb: vi.fn(async () => undefined),
  };
});

vi.mock("./institution-config.repository.js", () => ({
  institutionConfigRepository: {
    findAggregate: vi.fn(),
    lockAggregate: vi.fn(),
    ensureAggregateRow: vi.fn(),
    updateInstitutionLocalization: vi.fn(),
    updateConfig: vi.fn(),
    updateConfigLogo: vi.fn(),
    academicYearExists: vi.fn(),
  },
}));

vi.mock("../audit-logs/audit-log.service.js", () => ({
  appendAuditEvent: vi.fn(),
}));

const mockProviderMethods = {
  putObject: vi.fn(),
  getMetadata: vi.fn(),
  getObject: vi.fn(),
  deleteObject: vi.fn(),
  createSignedReadUrl: vi.fn(),
};

vi.mock("../content/storage-provider-factory.js", () => ({
  getStorageProvider: () => mockProviderMethods,
}));

const mockRepository = vi.mocked(institutionConfigRepository);
const mockAppendAuditEvent = vi.mocked(appendAuditEvent);
const provider = mockProviderMethods;

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
  0x49, 0x48, 0x44, 0x52,
]);

function makeAggregate(version: number, overrides: Record<string, unknown> = {}) {
  return {
    institutionId: "00000000-0000-4000-8000-000000000001",
    institutionName: "Demo School",
    version,
    summary: null,
    defaultAcademicYearId: null,
    timezone: "Asia/Baghdad",
    defaultLocale: "en" as const,
    supportedLocales: ["en", "ar"] as ("en" | "ar")[],
    weekStartDay: 1,
    primaryColor: null,
    secondaryColor: null,
    enabledFeatures: ["announcements", "reports", "content"] as (
      | "announcements"
      | "reports"
      | "content"
    )[],
    supportEmail: null,
    supportUrl: null,
    logoObjectKey: null,
    logoContentType: null,
    logoByteSize: null,
    createdAt: new Date("2026-01-01T00:00:00Z"),
    updatedAt: new Date("2026-01-02T00:00:00Z"),
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRepository.ensureAggregateRow.mockResolvedValue(undefined);
  mockAppendAuditEvent.mockResolvedValue("audit-id");
  mockRepository.updateConfigLogo.mockResolvedValue(true);
  provider.putObject.mockResolvedValue({});
  provider.deleteObject.mockResolvedValue(undefined);
  provider.createSignedReadUrl.mockResolvedValue({
    url: "/api/v1/dev-storage/read/signed",
    expiresAt: new Date("2026-01-02T00:15:00Z"),
  });
});

describe("institutionConfigService.confirmLogoUpload", () => {
  const actorWithMeta = {
    ...actor,
    institutionId: "00000000-0000-4000-8000-000000000001",
  };

  it("rejects an object key outside the institution's branding area", async () => {
    await expect(
      institutionConfigService.confirmLogoUpload(
        actorWithMeta.institutionId,
        { expectedVersion: 1, objectKey: "other/path/logo.png" },
        actorWithMeta,
      ),
    ).rejects.toMatchObject({ code: "LOGO_KEY_INVALID" });
  });

  it("throws when the staged object is missing", async () => {
    provider.getMetadata.mockResolvedValue(null);

    await expect(
      institutionConfigService.confirmLogoUpload(
        actorWithMeta.institutionId,
        {
          expectedVersion: 1,
          objectKey: "institutions/00000000-0000-4000-8000-000000000001/branding/logo/uuid",
        },
        actorWithMeta,
      ),
    ).rejects.toMatchObject({ code: "LOGO_UPLOAD_NOT_FOUND" });
  });

  it("rejects a non-raster payload with UNSUPPORTED_FILE_TYPE and cleans up", async () => {
    provider.getMetadata.mockResolvedValue({
      key: {} as never,
      byteSize: 64,
      contentType: "image/svg+xml",
      lastModified: new Date(),
    });
    provider.getObject.mockResolvedValue({
      stream: Readable.from([
        Buffer.from("<?xml version=\"1.0\"?><svg xmlns=\"http://www.w3.org/2000/svg\"></svg>"),
      ]),
      metadata: {} as never,
    });

    await expect(
      institutionConfigService.confirmLogoUpload(
        actorWithMeta.institutionId,
        {
          expectedVersion: 1,
          objectKey: "institutions/00000000-0000-4000-8000-000000000001/branding/logo/uuid",
        },
        actorWithMeta,
      ),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });

    expect(provider.deleteObject).toHaveBeenCalledTimes(1);
    expect(mockRepository.updateConfigLogo).not.toHaveBeenCalled();
  });

  it("rejects a corrupt raster payload with UNSUPPORTED/INVALID and cleans up", async () => {
    provider.getMetadata.mockResolvedValue({
      key: {} as never,
      byteSize: 4,
      contentType: "image/png",
      lastModified: new Date(),
    });
    provider.getObject.mockResolvedValue({
      stream: Readable.from([Buffer.from([0x00, 0x11, 0x22])]),
      metadata: {} as never,
    });

    await expect(
      institutionConfigService.confirmLogoUpload(
        actorWithMeta.institutionId,
        {
          expectedVersion: 1,
          objectKey: "institutions/00000000-0000-4000-8000-000000000001/branding/logo/uuid",
        },
        actorWithMeta,
      ),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });

    expect(provider.deleteObject).toHaveBeenCalledTimes(1);
  });

  it("overwrites a replaced logo only after the config version commit succeeds", async () => {
    provider.getMetadata.mockResolvedValue({
      key: {} as never,
      byteSize: PNG_BYTES.length,
      contentType: "application/octet-stream",
      lastModified: new Date(),
    });
    provider.getObject.mockResolvedValue({
      stream: Readable.from([Buffer.from(PNG_BYTES)]),
      metadata: {} as never,
    });

    const oldKey =
      "institutions/00000000-0000-4000-8000-000000000001/branding/logo/old.png";
    mockRepository.lockAggregate.mockResolvedValue(
      makeAggregate(1, { logoObjectKey: oldKey }),
    );
    mockRepository.findAggregate.mockResolvedValue(
      makeAggregate(2, {
        logoObjectKey:
          "institutions/00000000-0000-4000-8000-000000000001/branding/logo/uuid.png",
        logoContentType: "image/png",
        logoByteSize: PNG_BYTES.length,
      }),
    );

    const result = await institutionConfigService.confirmLogoUpload(
      actorWithMeta.institutionId,
      {
        expectedVersion: 1,
        objectKey: "institutions/00000000-0000-4000-8000-000000000001/branding/logo/uuid",
      },
      actorWithMeta,
    );

    expect(mockRepository.updateConfigLogo).toHaveBeenCalledWith(
      expect.anything(),
      actorWithMeta.institutionId,
      1,
      expect.objectContaining({ contentType: "image/png" }),
    );
    expect(mockAppendAuditEvent).toHaveBeenCalledTimes(1);
    // Old logo key cleanup attempted after success, staged key removed before.
    expect(provider.deleteObject).toHaveBeenCalled();
    expect(result.branding.logo?.contentType).toBe("image/png");
    expect(result.branding.logo?.signedUrl).toBe(
      "/api/v1/dev-storage/read/signed",
    );
  });

  it("filters too-large staged objects out before parsing bytes", async () => {
    provider.getMetadata.mockResolvedValue({
      key: {} as never,
      byteSize: 4 * 1024 * 1024,
      contentType: "image/png",
      lastModified: new Date(),
    });

    await expect(
      institutionConfigService.confirmLogoUpload(
        actorWithMeta.institutionId,
        {
          expectedVersion: 1,
          objectKey: "institutions/00000000-0000-4000-8000-000000000001/branding/logo/uuid",
        },
        actorWithMeta,
      ),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE" });

    expect(mockRepository.updateConfigLogo).not.toHaveBeenCalled();
  });
});

describe("institutionConfigService.removeLogoUpload", () => {
  it("is an idempotent no-op when no logo is set", async () => {
    mockRepository.lockAggregate.mockResolvedValue(makeAggregate(1));
    mockRepository.findAggregate.mockResolvedValue(makeAggregate(1));

    const result = await institutionConfigService.removeLogoUpload(
      "00000000-0000-4000-8000-000000000001",
      { expectedVersion: 1 },
      actor,
    );

    expect(mockRepository.updateConfigLogo).not.toHaveBeenCalled();
    expect(provider.deleteObject).not.toHaveBeenCalled();
    expect(result.branding.logo).toBeNull();
  });

  it("clears the config and deletes the old object only after a successful CAS", async () => {
    const oldKey =
      "institutions/00000000-0000-4000-8000-000000000001/branding/logo/old.png";
    mockRepository.lockAggregate.mockResolvedValue(
      makeAggregate(3, { logoObjectKey: oldKey }),
    );
    mockRepository.findAggregate.mockResolvedValue(makeAggregate(4));

    const result = await institutionConfigService.removeLogoUpload(
      "00000000-0000-4000-8000-000000000001",
      { expectedVersion: 3 },
      actor,
    );

    expect(mockRepository.updateConfigLogo).toHaveBeenCalledWith(
      expect.anything(),
      "00000000-0000-4000-8000-000000000001",
      3,
      null,
    );
    expect(provider.deleteObject).toHaveBeenCalledTimes(1);
    expect(result.branding.logo).toBeNull();
  });

  it("propagates a version conflict without deleting anything", async () => {
    mockRepository.lockAggregate.mockResolvedValue(
      makeAggregate(5, { logoObjectKey: "old" }),
    );

    await expect(
      institutionConfigService.removeLogoUpload(
        "00000000-0000-4000-8000-000000000001",
        { expectedVersion: 4 },
        actor,
      ),
    ).rejects.toMatchObject({ code: "CONFIG_VERSION_CONFLICT" });

    expect(mockRepository.updateConfigLogo).not.toHaveBeenCalled();
    expect(provider.deleteObject).not.toHaveBeenCalled();
  });
});
