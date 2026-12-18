import { afterEach, describe, expect, it, vi } from "vitest";
import { InstitutionNotFoundError } from "../../lib/errors/app-errors.js";

const adminRepository = vi.hoisted(() => ({
  list: vi.fn(),
  count: vi.fn(),
  findById: vi.fn(),
  findByIdForUpdate: vi.fn(),
  findByUserId: vi.fn(),
  lockActiveAdministratorIds: vi.fn(),
  countActive: vi.fn(),
  findApplicationUserForShare: vi.fn(),
  insertAdministrator: vi.fn(),
  reactivateAdministrator: vi.fn(),
  revokeAdministrator: vi.fn(),
}));

const institutionRepository = vi.hoisted(() => ({
  list: vi.fn(),
  count: vi.fn(),
  findById: vi.fn(),
}));

vi.mock("./platform-admin.repository.js", () => ({
  platformAdminRepository: adminRepository,
}));
vi.mock("./platform-institution.repository.js", () => ({
  platformInstitutionRepository: institutionRepository,
}));
vi.mock("../../lib/db/database.js", () => ({
  getDb: vi.fn(() => ({
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({})),
  })),
  closeDb: vi.fn(),
}));

const { platformAdminService } = await import("./platform-admin.service.js");
const { platformInstitutionService } = await import("./platform-institution.service.js");

const ADMIN_ID = "22222222-2222-4222-8222-222222222222";
const CALLER_ID = "33333333-3333-4333-8333-333333333333";
const OTHER_ID = "44444444-4444-4444-8444-444444444444";
const INST_ID = "55555555-5555-4555-8555-555555555555";
const NOW = new Date("2026-01-01T00:00:00.000Z");

type AdminRow = {
  id: string;
  userId: string;
  status: "active" | "revoked";
  grantedAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function rawAdmin(overrides: Partial<AdminRow> = {}): AdminRow {
  return {
    id: ADMIN_ID,
    userId: OTHER_ID,
    status: "active",
    grantedAt: NOW,
    revokedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

function hydratedAdmin(overrides: Partial<AdminRow> = {}) {
  return {
    ...rawAdmin(overrides),
    user: { email: "admin@example.com", displayName: null, status: "active" as const },
  };
}

afterEach(() => vi.clearAllMocks());

describe("platformAdminService.grant", () => {
  it("1: never-granted active user → created: true", async () => {
    adminRepository.findApplicationUserForShare.mockResolvedValue({
      id: OTHER_ID,
      status: "active",
    });
    adminRepository.findByUserId.mockResolvedValue(null);
    adminRepository.insertAdministrator.mockResolvedValue(rawAdmin());
    adminRepository.findById.mockResolvedValue(hydratedAdmin());

    const result = await platformAdminService.grant({ applicationUserId: OTHER_ID });

    expect(result.created).toBe(true);
    expect(result.administrator.id).toBe(ADMIN_ID);
    expect(adminRepository.reactivateAdministrator).not.toHaveBeenCalled();
    expect(adminRepository.insertAdministrator).toHaveBeenCalledTimes(1);
  });

  it("2: revoked row → regrant created: false with the same id", async () => {
    adminRepository.findApplicationUserForShare.mockResolvedValue({
      id: OTHER_ID,
      status: "active",
    });
    adminRepository.findByUserId.mockResolvedValue(rawAdmin({ status: "revoked" }));
    adminRepository.reactivateAdministrator.mockResolvedValue(rawAdmin());
    adminRepository.findById.mockResolvedValue(hydratedAdmin());

    const result = await platformAdminService.grant({ applicationUserId: OTHER_ID });

    expect(result.created).toBe(false);
    expect(result.administrator.id).toBe(ADMIN_ID);
    expect(adminRepository.reactivateAdministrator).toHaveBeenCalledWith(
      expect.anything(),
      ADMIN_ID,
    );
    expect(adminRepository.insertAdministrator).not.toHaveBeenCalled();
  });

  it("5: target user not active → PLATFORM_ADMIN_TARGET_INACTIVE before any admin read", async () => {
    adminRepository.findApplicationUserForShare.mockResolvedValue({
      id: OTHER_ID,
      status: "suspended",
    });

    await expect(
      platformAdminService.grant({ applicationUserId: OTHER_ID }),
    ).rejects.toMatchObject({
      code: "PLATFORM_ADMIN_TARGET_INACTIVE",
      statusCode: 403,
    });
    expect(adminRepository.findByUserId).not.toHaveBeenCalled();
    expect(adminRepository.insertAdministrator).not.toHaveBeenCalled();
  });

  it("6: row already active → PLATFORM_ADMIN_ALREADY_ACTIVE", async () => {
    adminRepository.findApplicationUserForShare.mockResolvedValue({
      id: OTHER_ID,
      status: "active",
    });
    adminRepository.findByUserId.mockResolvedValue(rawAdmin({ status: "active" }));

    await expect(
      platformAdminService.grant({ applicationUserId: OTHER_ID }),
    ).rejects.toMatchObject({
      code: "PLATFORM_ADMIN_ALREADY_ACTIVE",
      statusCode: 409,
    });
    expect(adminRepository.reactivateAdministrator).not.toHaveBeenCalled();
    expect(adminRepository.insertAdministrator).not.toHaveBeenCalled();
  });
});

describe("platformAdminService.revoke", () => {
  it("3: self-revoke throws before any lifecycle write", async () => {
    adminRepository.lockActiveAdministratorIds.mockResolvedValue([ADMIN_ID]);
    adminRepository.findByIdForUpdate.mockResolvedValue(
      rawAdmin({ userId: CALLER_ID }),
    );

    await expect(
      platformAdminService.revoke(ADMIN_ID, CALLER_ID),
    ).rejects.toMatchObject({
      code: "PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN",
      statusCode: 403,
    });
    expect(adminRepository.revokeAdministrator).not.toHaveBeenCalled();
    expect(adminRepository.countActive).not.toHaveBeenCalled();
  });

  it("4: last-active — lock acquired and count evaluated under it, throws before commit", async () => {
    adminRepository.lockActiveAdministratorIds.mockResolvedValue([ADMIN_ID]);
    adminRepository.findByIdForUpdate.mockResolvedValue(rawAdmin({ userId: OTHER_ID }));
    adminRepository.countActive.mockResolvedValue(1);

    await expect(
      platformAdminService.revoke(ADMIN_ID, CALLER_ID),
    ).rejects.toMatchObject({
      code: "PLATFORM_ADMIN_LAST_ACTIVE",
      statusCode: 409,
    });

    expect(adminRepository.lockActiveAdministratorIds).toHaveBeenCalledTimes(1);
    expect(adminRepository.countActive).toHaveBeenCalledTimes(1);
    expect(
      adminRepository.lockActiveAdministratorIds.mock.invocationCallOrder[0]! <
        adminRepository.countActive.mock.invocationCallOrder[0]!,
    ).toBe(true);
    expect(adminRepository.revokeAdministrator).not.toHaveBeenCalled();
  });

  it("7: already-revoked target → PLATFORM_ADMIN_ALREADY_REVOKED without a count", async () => {
    adminRepository.lockActiveAdministratorIds.mockResolvedValue([OTHER_ID]);
    adminRepository.findByIdForUpdate.mockResolvedValue(
      rawAdmin({ status: "revoked" }),
    );

    await expect(
      platformAdminService.revoke(ADMIN_ID, CALLER_ID),
    ).rejects.toMatchObject({
      code: "PLATFORM_ADMIN_ALREADY_REVOKED",
      statusCode: 409,
    });
    expect(adminRepository.countActive).not.toHaveBeenCalled();
    expect(adminRepository.revokeAdministrator).not.toHaveBeenCalled();
  });
});

describe("platformInstitutionService.getById", () => {
  it("8: unknown institution → InstitutionNotFoundError / INSTITUTION_NOT_FOUND", async () => {
    institutionRepository.findById.mockResolvedValue(null);

    await expect(platformInstitutionService.getById(INST_ID)).rejects.toBeInstanceOf(
      InstitutionNotFoundError,
    );
    await expect(platformInstitutionService.getById(INST_ID)).rejects.toMatchObject({
      code: "INSTITUTION_NOT_FOUND",
      statusCode: 404,
    });
  });
});
