import { afterEach, describe, expect, it, vi } from "vitest";
import {
  InstitutionNotFoundError,
  InvalidInstitutionTransitionError,
} from "../../lib/errors/app-errors.js";

const institutionRepository = vi.hoisted(() => ({
  list: vi.fn(),
  count: vi.fn(),
  findById: vi.fn(),
  findByIdForUpdate: vi.fn(),
  create: vi.fn(),
  transitionStatus: vi.fn(),
  // No config row by default; individual tests opt in via mockResolvedValueOnce.
  hasConfig: vi.fn(async () => false),
}));

const appendAuditEvent = vi.hoisted(() => vi.fn());
const revokeInstitutionSubscriptions = vi.hoisted(() => vi.fn());
const revokeInstitutionStreams = vi.hoisted(() => vi.fn());
const transaction = vi.hoisted(() =>
  vi.fn(async (cb: (tx: unknown) => unknown) => cb({})),
);

vi.mock("./platform-institution.repository.js", () => ({
  platformInstitutionRepository: institutionRepository,
}));
vi.mock("../audit-logs/audit-log.service.js", () => ({
  appendAuditEvent,
}));
vi.mock("../../realtime/index.js", () => ({
  revokeInstitutionSubscriptions,
  revokeInstitutionStreams,
}));
vi.mock("../../lib/db/database.js", () => ({
  getDb: vi.fn(() => ({ transaction })),
  closeDb: vi.fn(),
}));

const { platformInstitutionService } = await import(
  "./platform-institution.service.js"
);
const { institutionLifecycleMetadata } = await import(
  "../audit-logs/audit-log.metadata.js"
);

const INST_ID = "55555555-5555-4555-8555-555555555555";
const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const CALLER = { platformAdministratorId: ADMIN_ID, displayName: "Platform Admin" };
const NOW = new Date("2026-01-01T00:00:00.000Z");
const REASON = "Scheduled maintenance window";

type Status = "active" | "suspended" | "archived";

function institutionRow(status: Status) {
  return {
    id: INST_ID,
    name: "Test Institution",
    slug: "test-institution",
    status,
    defaultLanguage: "en",
    timezone: "UTC",
    createdAt: NOW,
    updatedAt: NOW,
  };
}

afterEach(() => {
  vi.clearAllMocks();
  institutionRepository.findByIdForUpdate.mockReset();
  institutionRepository.transitionStatus.mockReset();
  institutionRepository.create.mockReset();
  appendAuditEvent.mockReset();
});

describe("platformInstitutionService.transition — state machine matrix", () => {
  const valid: ReadonlyArray<readonly [Status, Status, string]> = [
    ["active", "suspended", "institution.suspended"],
    ["active", "archived", "institution.archived"],
    ["suspended", "active", "institution.reactivated"],
    ["suspended", "archived", "institution.archived"],
  ];

  it.each(valid)(
    "1: %s → %s succeeds with audit action %s",
    async (from, to, action) => {
      const fromRow = institutionRow(from);
      const toRow = institutionRow(to);
      institutionRepository.findByIdForUpdate.mockResolvedValue(fromRow);
      institutionRepository.transitionStatus.mockResolvedValue(toRow);

      const result = await platformInstitutionService.transition(
        INST_ID,
        to,
        REASON,
        CALLER,
      );

      expect(result.institution.status).toBe(to);
      expect(institutionRepository.transitionStatus).toHaveBeenCalledWith(
        expect.anything(),
        INST_ID,
        from,
        to,
      );
      expect(appendAuditEvent).toHaveBeenCalledTimes(1);
      expect(appendAuditEvent).toHaveBeenCalledWith(
        expect.anything(),
        {
          institutionId: INST_ID,
          platformAdministratorId: ADMIN_ID,
          actorDisplayName: "Platform Admin",
          actorRoles: ["platform_administrator"],
        },
        {
          action,
          targetEntity: "institution",
          targetEntityId: INST_ID,
          targetLabel: toRow.name,
          metadata: institutionLifecycleMetadata(REASON, from, to),
        },
      );
    },
  );

  const invalid: ReadonlyArray<readonly [Status, Status]> = [
    ["active", "active"],
    ["suspended", "suspended"],
    ["archived", "active"],
    ["archived", "suspended"],
    ["archived", "archived"],
  ];

  it.each(invalid)("2: %s → %s → INVALID_INSTITUTION_TRANSITION", async (from, to) => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(institutionRow(from));

    await expect(
      platformInstitutionService.transition(INST_ID, to, REASON, CALLER),
    ).rejects.toMatchObject({
      code: "INVALID_INSTITUTION_TRANSITION",
      statusCode: 409,
    });
    expect(institutionRepository.transitionStatus).not.toHaveBeenCalled();
    expect(appendAuditEvent).not.toHaveBeenCalled();
    expect(revokeInstitutionSubscriptions).not.toHaveBeenCalled();
    expect(revokeInstitutionStreams).not.toHaveBeenCalled();
  });

  it("3: unknown institution → 404 before any write", async () => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      platformInstitutionService.transition(
        INST_ID,
        "suspended",
        REASON,
        CALLER,
      ),
    ).rejects.toBeInstanceOf(InstitutionNotFoundError);
    expect(institutionRepository.transitionStatus).not.toHaveBeenCalled();
    expect(appendAuditEvent).not.toHaveBeenCalled();
  });

  it("4: concurrent status change (conditional UPDATE returns null) → 409, no audit", async () => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(institutionRow("active"));
    institutionRepository.transitionStatus.mockResolvedValue(null);

    await expect(
      platformInstitutionService.transition(
        INST_ID,
        "suspended",
        REASON,
        CALLER,
      ),
    ).rejects.toBeInstanceOf(InvalidInstitutionTransitionError);
    expect(appendAuditEvent).not.toHaveBeenCalled();
    expect(revokeInstitutionSubscriptions).not.toHaveBeenCalled();
  });
});

describe("platformInstitutionService.transition — audit in transaction", () => {
  it("5: audit failure rejects the transition and skips realtime revocation", async () => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(institutionRow("active"));
    institutionRepository.transitionStatus.mockResolvedValue(institutionRow("suspended"));
    appendAuditEvent.mockRejectedValue(new Error("audit write failed"));

    await expect(
      platformInstitutionService.transition(
        INST_ID,
        "suspended",
        REASON,
        CALLER,
      ),
    ).rejects.toThrow("audit write failed");
    expect(revokeInstitutionSubscriptions).not.toHaveBeenCalled();
    expect(revokeInstitutionStreams).not.toHaveBeenCalled();
  });

  it("6: metadata carries reason plus previous/new status", async () => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(institutionRow("active"));
    institutionRepository.transitionStatus.mockResolvedValue(institutionRow("archived"));

    await platformInstitutionService.transition(INST_ID, "archived", REASON, CALLER);

    const metadata = appendAuditEvent.mock.calls[0]?.[2]?.metadata as Record<
      string,
      unknown
    >;
    expect(metadata).toEqual({
      reason: REASON,
      previousStatus: "active",
      newStatus: "archived",
    });
  });
});

describe("platformInstitutionService.transition — post-commit revocation", () => {
  it("7: suspend revokes subscriptions and streams after the audit commit", async () => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(institutionRow("active"));
    institutionRepository.transitionStatus.mockResolvedValue(institutionRow("suspended"));

    await platformInstitutionService.transition(
      INST_ID,
      "suspended",
      REASON,
      CALLER,
    );

    expect(revokeInstitutionSubscriptions).toHaveBeenCalledWith(INST_ID);
    expect(revokeInstitutionStreams).toHaveBeenCalledWith(INST_ID);
    expect(
      appendAuditEvent.mock.invocationCallOrder[0]! <
        revokeInstitutionSubscriptions.mock.invocationCallOrder[0]!,
    ).toBe(true);
    expect(
      revokeInstitutionSubscriptions.mock.invocationCallOrder[0]! <
        revokeInstitutionStreams.mock.invocationCallOrder[0]!,
    ).toBe(true);
  });

  it("8: archive revokes both; reactivate revokes nothing", async () => {
    institutionRepository.findByIdForUpdate
      .mockResolvedValueOnce(institutionRow("active"))
      .mockResolvedValueOnce(institutionRow("suspended"));
    institutionRepository.transitionStatus
      .mockResolvedValueOnce(institutionRow("archived"))
      .mockResolvedValueOnce(institutionRow("active"));

    await platformInstitutionService.transition(INST_ID, "archived", REASON, CALLER);
    expect(revokeInstitutionSubscriptions).toHaveBeenCalledTimes(1);
    expect(revokeInstitutionStreams).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    institutionRepository.findByIdForUpdate.mockResolvedValue(institutionRow("suspended"));
    institutionRepository.transitionStatus.mockResolvedValue(institutionRow("active"));

    await platformInstitutionService.transition(INST_ID, "active", REASON, CALLER);
    expect(revokeInstitutionSubscriptions).not.toHaveBeenCalled();
    expect(revokeInstitutionStreams).not.toHaveBeenCalled();
    expect(appendAuditEvent).toHaveBeenCalledTimes(1);
  });

  it("9: transition error → no revocation even for an archive target", async () => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(institutionRow("archived"));

    await expect(
      platformInstitutionService.transition(INST_ID, "archived", REASON, CALLER),
    ).rejects.toMatchObject({ code: "INVALID_INSTITUTION_TRANSITION" });
    expect(revokeInstitutionSubscriptions).not.toHaveBeenCalled();
    expect(revokeInstitutionStreams).not.toHaveBeenCalled();
  });
});

describe("platformInstitutionService.create", () => {
  const input = {
    name: "New Institution",
    slug: "new-institution",
    defaultLanguage: "en",
    timezone: "UTC",
  } as const;

  it("10: creates the row and appends institution.create with the platform actor", async () => {
    const row = institutionRow("active");
    institutionRepository.create.mockResolvedValue(row);

    const result = await platformInstitutionService.create(input, CALLER);

    expect(result.institution).toEqual({
      id: INST_ID,
      name: row.name,
      slug: row.slug,
      status: "active",
      defaultLanguage: "en",
      timezone: "UTC",
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      configReady: false,
    });
    expect(institutionRepository.create).toHaveBeenCalledWith(
      expect.anything(),
      input,
    );
    expect(institutionRepository.hasConfig).toHaveBeenCalledWith(
      expect.anything(),
      INST_ID,
    );
    expect(appendAuditEvent).toHaveBeenCalledWith(
      expect.anything(),
      {
        institutionId: INST_ID,
        platformAdministratorId: ADMIN_ID,
        actorDisplayName: "Platform Admin",
        actorRoles: ["platform_administrator"],
      },
      {
        action: "institution.create",
        targetEntity: "institution",
        targetEntityId: INST_ID,
        targetLabel: row.name,
        metadata: { newStatus: "active" },
      },
    );
  });

  it("11: audit failure rejects the create", async () => {
    institutionRepository.create.mockResolvedValue(institutionRow("active"));
    appendAuditEvent.mockRejectedValue(new Error("audit write failed"));

    await expect(platformInstitutionService.create(input, CALLER)).rejects.toThrow(
      "audit write failed",
    );
  });

  it("12: slug unique violation (institutions_slug_idx) → INSTITUTION_SLUG_CONFLICT", async () => {
    institutionRepository.create.mockRejectedValue({
      code: "23505",
      constraint_name: "institutions_slug_idx",
    });

    await expect(platformInstitutionService.create(input, CALLER)).rejects.toMatchObject({
      code: "INSTITUTION_SLUG_CONFLICT",
      statusCode: 409,
    });
    expect(appendAuditEvent).not.toHaveBeenCalled();
  });

  it("13: other unique violation → generic CONFLICT", async () => {
    institutionRepository.create.mockRejectedValue({
      code: "23505",
      constraint_name: "some_other_idx",
    });

    await expect(platformInstitutionService.create(input, CALLER)).rejects.toMatchObject({
      code: "CONFLICT",
      statusCode: 409,
    });
  });

  it("14: non-pg error rethrows unchanged", async () => {
    const boom = new Error("network down");
    institutionRepository.create.mockRejectedValue(boom);

    await expect(platformInstitutionService.create(input, CALLER)).rejects.toBe(boom);
  });
});

// ---------------------------------------------------------------------------
// Read model — search/sort/filter passthrough and config readiness
// (Phase 3, Prompt 4)
// ---------------------------------------------------------------------------

describe("platformInstitutionService.list — search, sort, configReady", () => {
  it("15: forwards search/sort/status, normalizes blank search, maps configReady", async () => {
    institutionRepository.list.mockResolvedValue([
      { ...institutionRow("active"), configReady: true },
    ]);
    institutionRepository.count.mockResolvedValue(3);

    const result = await platformInstitutionService.list({
      limit: 10,
      offset: 0,
      status: "active",
      search: "   ",
      sortBy: "name",
      sortDirection: "asc",
    });

    const expectedFilter = {
      limit: 10,
      offset: 0,
      status: "active",
      search: undefined,
      sortBy: "name",
      sortDirection: "asc",
    };
    expect(institutionRepository.list).toHaveBeenCalledWith(expectedFilter);
    expect(institutionRepository.count).toHaveBeenCalledWith(expectedFilter);
    expect(result.items[0]?.configReady).toBe(true);
    expect(result.total).toBe(3);
    expect(result.hasMore).toBe(true);
  });

  it("16: keeps a non-blank search term intact for the repository", async () => {
    institutionRepository.list.mockResolvedValue([]);
    institutionRepository.count.mockResolvedValue(0);

    await platformInstitutionService.list({
      limit: 20,
      offset: 0,
      status: undefined,
      search: "  lifecycle-smoke  ",
      sortBy: "createdAt",
      sortDirection: "desc",
    });

    expect(institutionRepository.list).toHaveBeenCalledWith(
      expect.objectContaining({ search: "lifecycle-smoke" }),
    );
    expect(institutionRepository.count).toHaveBeenCalledWith(
      expect.objectContaining({ search: "lifecycle-smoke" }),
    );
  });
});

describe("platformInstitutionService.getById — config readiness", () => {
  it("17: unknown id → InstitutionNotFoundError", async () => {
    institutionRepository.findById.mockResolvedValue(null);

    await expect(
      platformInstitutionService.getById(INST_ID),
    ).rejects.toBeInstanceOf(InstitutionNotFoundError);
  });

  it("18: maps configReady from the joined row", async () => {
    institutionRepository.findById.mockResolvedValue({
      ...institutionRow("suspended"),
      configReady: false,
    });

    const result = await platformInstitutionService.getById(INST_ID);

    expect(result.institution.status).toBe("suspended");
    expect(result.institution.configReady).toBe(false);
  });

  it("19: transition response carries configReady from hasConfig", async () => {
    institutionRepository.findByIdForUpdate.mockResolvedValue(
      institutionRow("active"),
    );
    institutionRepository.transitionStatus.mockResolvedValue(
      institutionRow("suspended"),
    );
    institutionRepository.hasConfig.mockResolvedValueOnce(true);

    const result = await platformInstitutionService.transition(
      INST_ID,
      "suspended",
      REASON,
      CALLER,
    );

    expect(result.institution.configReady).toBe(true);
    expect(institutionRepository.hasConfig).toHaveBeenCalledWith(
      expect.anything(),
      INST_ID,
    );
  });
});
