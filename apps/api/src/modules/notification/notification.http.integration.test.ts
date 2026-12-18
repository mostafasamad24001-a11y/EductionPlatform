import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-notif.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
const INST_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const NOTIF_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const NOTIF_ID_2 = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";

process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const { mockNotificationService, mockIdentityUser, mockGetDb } = vi.hoisted(() => ({
  mockNotificationService: {
    list: vi.fn(),
    unreadCount: vi.fn(),
    markOneRead: vi.fn(),
    markAllRead: vi.fn(),
  },
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
}));

vi.mock("./notification.service.js", () => mockNotificationService);

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (mockIdentityUser.current) return Promise.resolve(mockIdentityUser.current);
    throw new Error("No mock user configured");
  }),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string) => val),
  resolveTenantContext: vi.fn().mockImplementation((_userId: string, institutionId: string) =>
    Promise.resolve({
      institution: { id: institutionId, name: "Test Institution", slug: "test-inst" },
      membership: { id: "actor-membership-001", status: "active" },
    }),
  ),
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["notifications.read"]),
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createAuthToken(
  overrides: Partial<{ sub: string; email: string }> = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "123e4567-e89b-12d3-a456-426614174000",
    email: "test@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
    ...overrides,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-notif-001" })
    .sign(testPrivateKey);
}

beforeEach(async () => {
  vi.clearAllMocks();
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-notif-001");
  setTestJwksOverride(jwks);
  mockIdentityUser.current = {
    id: "app-user-001",
    authUserId: "123e4567-e89b-12d3-a456-426614174000",
    email: "test@example.com",
    displayName: "Test User",
    preferredLanguage: "en",
    status: "active",
  };
  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue([]),
    then: vi.fn().mockImplementation((resolve: (v: unknown[]) => unknown) => resolve([])),
  
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
        }),
      }),
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockResolvedValue([]),
      orderBy: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
    })),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
      }),
    }),
});
});

afterAll(() => {
  clearTestJwksOverride();
});

describe("GET /api/v1/notifications", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/notifications",
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("returns notifications list for authenticated user", async () => {
    mockNotificationService.list.mockResolvedValue({
      notifications: [
        { id: NOTIF_ID, eventType: "assignment_published", title: "New assignment", body: "Body", targetPath: "/assignments/1", createdAt: "2026-01-01T00:00:00Z", readAt: null },
      ],
      limit: 20,
      offset: 0,
      hasMore: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/notifications",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.notifications).toHaveLength(1);
    expect(body.data.notifications[0].id).toBe(NOTIF_ID);
    await app.close();
  });

  it("supports unreadOnly query parameter", async () => {
    mockNotificationService.list.mockResolvedValue({
      notifications: [],
      limit: 20,
      offset: 0,
      hasMore: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/notifications?unreadOnly=true",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    expect(mockNotificationService.list).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(String),
      expect.objectContaining({ unreadOnly: true }),
    );
    await app.close();
  });
});

describe("GET /api/v1/notifications/unread-count", () => {
  it("returns unread count", async () => {
    mockNotificationService.unreadCount.mockResolvedValue({ count: 5 });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/notifications/unread-count",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.count).toBe(5);
    await app.close();
  });
});

describe("POST /api/v1/notifications/:notificationId/read", () => {
  it("marks notification as read", async () => {
    mockNotificationService.markOneRead.mockResolvedValue({ readAt: "2026-09-12T00:00:00Z" });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/notifications/${NOTIF_ID}/read`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.readAt).toBe("2026-09-12T00:00:00Z");
    await app.close();
  });

  it("returns 404 for non-existent notification", async () => {
    const { NotificationNotFoundError } = await import("./notification-errors.js");
    mockNotificationService.markOneRead.mockRejectedValue(new NotificationNotFoundError("bad-id"));

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/notifications/${NOTIF_ID_2}/read`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });
});

describe("POST /api/v1/notifications/read-all", () => {
  it("marks all notifications as read", async () => {
    mockNotificationService.markAllRead.mockResolvedValue({ updatedCount: 3 });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/notifications/read-all",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.updatedCount).toBe(3);
    await app.close();
  });
});

describe("Notifications permission enforcement", () => {
  it("returns 403 when token lacks notifications.read permission", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    const original = vi.mocked(resolveMembershipAuthorization).getMockImplementation();
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["admin"],
      permissions: new Set([]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/notifications",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(403);
    await app.close();

    if (original) {
      vi.mocked(resolveMembershipAuthorization).mockImplementation(original);
    }
  });
});

describe("Notifications route absence", () => {
  it("POST /api/v1/notifications returns 404 (no creation route)", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/notifications",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
      payload: { title: "test", body: "test" },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("GET /api/v1/notifications/manage returns 404 (no management route)", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/notifications/manage",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(404);
    await app.close();
  });
});
