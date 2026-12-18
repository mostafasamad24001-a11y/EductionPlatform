import { describe, it, expect, vi, beforeEach } from "vitest";
import { ZodError } from "zod";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import { institutionConfigService } from "./institution-config.service.js";
import { institutionConfigRepository } from "./institution-config.repository.js";
import {
  AcademicYearNotFoundError,
  ConfigVersionConflictError,
  InstitutionConfigNotFoundError,
} from "../../lib/errors/app-errors.js";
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
    academicYearExists: vi.fn(),
  },
}));

vi.mock("../audit-logs/audit-log.service.js", () => ({
  appendAuditEvent: vi.fn(),
}));

const mockRepository = vi.mocked(institutionConfigRepository);
const mockAppendAuditEvent = vi.mocked(appendAuditEvent);

const base = {
  institutionId: "00000000-0000-4000-8000-000000000001",
  institutionName: "Demo School",
  version: 3,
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
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("institutionConfigService.getConfig", () => {
  it("returns the aggregate mapped to the shared response contract", async () => {
    mockRepository.findAggregate.mockResolvedValue(base);

    const result = await institutionConfigService.getConfig(base.institutionId);

    expect(result.institutionId).toBe(base.institutionId);
    expect(result.version).toBe(3);
    expect(result.localization.direction).toBe("ltr");
    expect(result.localization.timezone).toBe("Asia/Baghdad");
    expect(result.createdAt).toBe("2026-01-01T00:00:00.000Z");
  });

  it("derives the rtl direction from an Arabic default locale", async () => {
    mockRepository.findAggregate.mockResolvedValue({
      ...base,
      defaultLocale: "ar",
    });

    const result = await institutionConfigService.getConfig(base.institutionId);

    expect(result.localization.direction).toBe("rtl");
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockRepository.ensureAggregateRow.mockResolvedValue(undefined);
  });

  it("auto-provisions the deterministic row on first read and returns it", async () => {
    mockRepository.findAggregate
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(base);

    const result = await institutionConfigService.getConfig(base.institutionId);

    expect(mockRepository.ensureAggregateRow).toHaveBeenCalledTimes(1);
    expect(result.version).toBe(3);
  });

  it("throws InstitutionConfigNotFoundError when no row exists", async () => {
    mockRepository.findAggregate.mockResolvedValue(null);

    await expect(
      institutionConfigService.getConfig(base.institutionId),
    ).rejects.toBeInstanceOf(InstitutionConfigNotFoundError);
  });
});

describe("institutionConfigService.updateConfig", () => {
  beforeEach(() => {
    mockRepository.lockAggregate.mockResolvedValue({ ...base });
    mockRepository.findAggregate.mockResolvedValue({
      ...base,
      version: 4,
      weekStartDay: 6,
    });
    mockRepository.ensureAggregateRow.mockResolvedValue(undefined);
    mockRepository.updateInstitutionLocalization.mockResolvedValue(undefined);
    mockRepository.updateConfig.mockResolvedValue(true);
    mockRepository.academicYearExists.mockResolvedValue(true);
    mockAppendAuditEvent.mockResolvedValue("audit-log-row-id");
  });

  it("throws 404-style error when the aggregate row is missing", async () => {
    mockRepository.lockAggregate.mockResolvedValue(null);

    await expect(
      institutionConfigService.updateConfig(
        base.institutionId,
        { expectedVersion: 3, weekStartDay: 6 },
        actor,
      ),
    ).rejects.toBeInstanceOf(InstitutionConfigNotFoundError);
  });

  it("rejects a stale expectedVersion with CONFIG_VERSION_CONFLICT and does not write or audit", async () => {
    await expect(
      institutionConfigService.updateConfig(
        base.institutionId,
        { expectedVersion: 99, weekStartDay: 6 },
        actor,
      ),
    ).rejects.toBeInstanceOf(ConfigVersionConflictError);

    expect(mockRepository.updateConfig).not.toHaveBeenCalled();
    expect(mockRepository.updateInstitutionLocalization).not.toHaveBeenCalled();
    expect(mockAppendAuditEvent).not.toHaveBeenCalled();
  });

  it("fails closed when a merged defaultLocale falls outside supportedLocales", async () => {
    await expect(
      institutionConfigService.updateConfig(
        base.institutionId,
        { expectedVersion: 3, defaultLocale: "ar", supportedLocales: ["en"] },
        actor,
      ),
    ).rejects.toBeInstanceOf(ZodError);

    expect(mockRepository.updateConfig).not.toHaveBeenCalled();
    expect(mockAppendAuditEvent).not.toHaveBeenCalled();
  });

  it("fails closed when the referenced academic year belongs to another tenant", async () => {
    mockRepository.academicYearExists.mockResolvedValue(false);

    await expect(
      institutionConfigService.updateConfig(
        base.institutionId,
        {
          expectedVersion: 3,
          defaultAcademicYearId:
            "00000000-0000-4000-8000-000000000099",
        },
        actor,
      ),
    ).rejects.toBeInstanceOf(AcademicYearNotFoundError);

    expect(mockRepository.updateConfig).not.toHaveBeenCalled();
  });

  it("treats the CAS losing a race as a version conflict", async () => {
    mockRepository.updateConfig.mockResolvedValue(false);

    await expect(
      institutionConfigService.updateConfig(
        base.institutionId,
        { expectedVersion: 3, weekStartDay: 6 },
        actor,
      ),
    ).rejects.toBeInstanceOf(ConfigVersionConflictError);

    expect(mockAppendAuditEvent).not.toHaveBeenCalled();
  });

  it("applies a partial patch, appends one audit event and returns the fresh row", async () => {
    const result = await institutionConfigService.updateConfig(
      base.institutionId,
      { expectedVersion: 3, weekStartDay: 6, primaryColor: "#1a56db" },
      actor,
    );

    expect(mockRepository.updateConfig).toHaveBeenCalledTimes(1);
    expect(mockRepository.updateConfig.mock.calls[0]?.[2]).toBe(3);
    expect(mockRepository.updateConfig.mock.calls[0]?.[3]).toEqual({
      weekStartDay: 6,
      primaryColor: "#1a56db",
    });

    expect(mockAppendAuditEvent).toHaveBeenCalledTimes(1);
    expect(mockAppendAuditEvent.mock.calls[0]?.[2]).toMatchObject({
      action: "institution_config.update",
      targetEntity: "institution_config",
      targetEntityId: base.institutionId,
      metadata: { changedSections: ["branding", "localization"] },
    });

    expect(result.version).toBe(4);
    expect(result.localization.weekStartDay).toBe(6);
  });

  it("does not rewrite the institutions table when only branding changes", async () => {
    mockRepository.updateInstitutionLocalization.mockClear();

    await institutionConfigService.updateConfig(
      base.institutionId,
      { expectedVersion: 3, primaryColor: "#1a56db" },
      actor,
    );

    expect(mockRepository.updateInstitutionLocalization).toHaveBeenCalledWith(
      expect.anything(),
      base.institutionId,
      {},
    );
  });
});
