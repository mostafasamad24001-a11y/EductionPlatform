import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  findPlatformAdministratorByUserId,
  resolvePlatformAdministrator,
} from "./platform-admin-context.js";
import {
  PlatformAdminRequiredError,
  PlatformAdminRevokedError,
} from "../lib/errors/app-errors.js";

// ---------------------------------------------------------------------------
// Mock DB
// ---------------------------------------------------------------------------

const { mockGetDb } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
}));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
}));

describe("resolvePlatformAdministrator", () => {
  const USER_ID = "user-001";

  function mockDbQuery(rows: Array<{ id: string; userId: string; status: string; grantedAt: Date }>) {
    mockGetDb.mockReturnValue({
      execute: vi.fn().mockResolvedValue(
        rows.map((row) => ({
          mapped_application_user_id: row.userId,
          platform_administrator_id: row.id,
          status: row.status,
          granted_at: row.grantedAt,
        })),
      ),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("active platform admin → returns context", async () => {
    const grantedAt = new Date("2026-01-01T00:00:00Z");
    mockDbQuery([
      { id: "pa-001", userId: USER_ID, status: "active", grantedAt },
    ]);

    const ctx = await resolvePlatformAdministrator(USER_ID);

    expect(ctx.id).toBe("pa-001");
    expect(ctx.userId).toBe(USER_ID);
    expect(ctx.status).toBe("active");
    expect(ctx.grantedAt).toBe(grantedAt);
  });

  it("no platform admin row → throws PlatformAdminRequiredError", async () => {
    mockDbQuery([]);

    await expect(
      resolvePlatformAdministrator(USER_ID),
    ).rejects.toThrow(PlatformAdminRequiredError);
  });

  it("revoked platform admin → throws PlatformAdminRevokedError", async () => {
    mockDbQuery([
      { id: "pa-002", userId: USER_ID, status: "revoked", grantedAt: new Date() },
    ]);

    await expect(
      resolvePlatformAdministrator(USER_ID),
    ).rejects.toThrow(PlatformAdminRevokedError);
  });

  it("uses the request-bound database helper", async () => {
    mockDbQuery([]);

    await resolvePlatformAdministrator(USER_ID).catch(() => {});

    const db = mockGetDb.mock.results[0]?.value as Record<string, ReturnType<typeof vi.fn>>;
    expect(db).toBeDefined();
    expect(db.execute).toHaveBeenCalledOnce();
  });
});

describe("findPlatformAdministratorByUserId — nullable lookup", () => {
  const USER_ID = "user-001";

  function mockDbQuery(rows: Array<{ id: string; userId: string; status: string; grantedAt: Date }>) {
    mockGetDb.mockReturnValue({
      execute: vi.fn().mockResolvedValue(
        rows.map((row) => ({
          mapped_application_user_id: row.userId,
          platform_administrator_id: row.id,
          status: row.status,
          granted_at: row.grantedAt,
        })),
      ),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("active row → returns row", async () => {
    const grantedAt = new Date("2026-01-01T00:00:00Z");
    mockDbQuery([
      { id: "pa-001", userId: USER_ID, status: "active", grantedAt },
    ]);

    const row = await findPlatformAdministratorByUserId(USER_ID);

    expect(row).not.toBeNull();
    expect(row!.id).toBe("pa-001");
    expect(row!.userId).toBe(USER_ID);
    expect(row!.status).toBe("active");
    expect(row!.grantedAt).toBe(grantedAt);
  });

  it("revoked row → returns row (does NOT throw)", async () => {
    mockDbQuery([
      { id: "pa-002", userId: USER_ID, status: "revoked", grantedAt: new Date() },
    ]);

    const row = await findPlatformAdministratorByUserId(USER_ID);

    expect(row).not.toBeNull();
    expect(row!.status).toBe("revoked");
  });

  it("missing row → returns null (does NOT throw)", async () => {
    mockDbQuery([]);

    const row = await findPlatformAdministratorByUserId(USER_ID);

    expect(row).toBeNull();
  });

  it("DB failure → propagates error (does NOT return null)", async () => {
    mockGetDb.mockReturnValue({
      execute: vi.fn().mockRejectedValue(new Error("DB connection failed")),
    });

    await expect(findPlatformAdministratorByUserId(USER_ID)).rejects.toThrow(
      "DB connection failed",
    );
  });
});
