import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-announce.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const INST_ID = "11111111-1111-1111-1111-111111111111";
const MEMBERSHIP_ID = "22222222-2222-2222-2222-222222222222";

const {
  mockManagementService,
  mockReadService,
  mockIdentityUser,
  mockGetDb,
} = vi.hoisted(() => ({
  mockManagementService: {
    create: vi.fn(),
    list: vi.fn(),
    getById: vi.fn(),
    patch: vi.fn(),
    publish: vi.fn(),
    archive: vi.fn(),
    delete: vi.fn(),
  },
  mockReadService: {
    list: vi.fn(),
    getById: vi.fn(),
  },
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
}));

vi.mock("./announcement.service.js", () => ({
  announcementManagementService: mockManagementService,
}));
vi.mock("./announcement-read.service.js", () => ({
  announcementReadService: mockReadService,
}));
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
      institution: { id: institutionId, name: "Test Institution", slug: "test-inst", enabledFeatures: ["announcements", "reports", "content"] },
      membership: { id: MEMBERSHIP_ID, status: "active" },
    }),
  ),
}));
vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["announcements.read", "announcements.manage"]),
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createAuthToken(
  overrides: Partial<{ sub: string; email: string }> = {},
) {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    email: "test-announce@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
    ...overrides,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-announce-001" })
    .sign(testPrivateKey);
}

const DETAIL_RESPONSE = {
  id: "33333333-3333-3333-3333-333333333333",
  title: "Test Announcement",
  body: "Test body",
  status: "draft",
  visibility: "all",
  pinned: false,
  author: { id: "33333333-3333-3333-3333-333333333333", firstName: "Test", lastName: "User" },
  publishedAt: null,
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
};

const LIST_RESPONSE = {
  items: [DETAIL_RESPONSE],
  limit: 20,
  offset: 0,
  hasMore: false,
};

beforeEach(async () => {
  vi.clearAllMocks();
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-announce-001");
  setTestJwksOverride(jwks);

  mockIdentityUser.current = {
    id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    authUserId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    email: "test-announce@example.com",
    displayName: "Test User",
    firstName: "Test",
    lastName: "User",
    preferredLanguage: "en",
    status: "active",
  };

  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue([]),
    then: vi.fn().mockImplementation((resolve: (value: unknown[]) => void) => resolve([])),
  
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

// ---------------------------------------------------------------------------
// 1-2: Unauthenticated → 401
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Authentication", () => {
  it("1: unauthenticated reader list → 401", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements",
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("2: unauthenticated create → 401", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/announcements",
      payload: { title: "Test", body: "Body" },
    });
    expect(response.statusCode).toBe(401);
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// 3: No tenant → 400
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Tenant", () => {
  it("3: authenticated non-tenant → 400", async () => {
    const { resolveTenantContext } = await import("../../authorization/tenant-context.js");
    vi.mocked(resolveTenantContext).mockRejectedValueOnce(new Error("Institution context is required"));

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// 4: No authorization context → 403
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Authorization", () => {
  it("4: no authorization context → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: [],
      permissions: new Set(),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// 5-6: Permission enforcement
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Permissions", () => {
  it("5: announcements.manage missing on manage route → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["announcements.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements/manage",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("6: announcements.read missing on reader route → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: [],
      permissions: new Set(),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// 7: Success envelope shape
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Response Shape", () => {
  it("7: success envelope shape {success:true,data}", async () => {
    mockReadService.list.mockResolvedValueOnce(LIST_RESPONSE);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data).toBeDefined();
    expect(body.data.items).toBeDefined();
    await app.close();
  });

  it("reader list and detail pass the caller's server-derived audience", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["student"],
      permissions: new Set(["announcements.read"]),
    });
    mockReadService.list.mockResolvedValueOnce(LIST_RESPONSE);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const headers = {
      authorization: `Bearer ${token}`,
      "x-institution-id": INST_ID,
    };
    const listResponse = await app.inject({
      method: "GET",
      url: "/api/v1/announcements",
      headers,
    });
    expect(listResponse.statusCode).toBe(200);
    expect(mockReadService.list).toHaveBeenCalledWith(
      INST_ID,
      20,
      0,
      ["all", "students"],
    );

    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["announcements.read"]),
    });
    mockReadService.getById.mockResolvedValueOnce(DETAIL_RESPONSE);
    const detailResponse = await app.inject({
      method: "GET",
      url: `/api/v1/announcements/${DETAIL_RESPONSE.id}`,
      headers,
    });
    expect(detailResponse.statusCode).toBe(200);
    expect(mockReadService.getById).toHaveBeenCalledWith(
      INST_ID,
      DETAIL_RESPONSE.id,
      ["all", "teachers"],
    );
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// 8-9: Validation
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Validation", () => {
  it("8: pagination params validation (limit>100 → 400)", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements?limit=999",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBeGreaterThanOrEqual(400);
    await app.close();
  });

  it("9: invalid announcement id (non-uuid) → 400/404", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements/not-a-uuid",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect([400, 404]).toContain(response.statusCode);
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// 10: Error envelope shape for 409
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Error Envelope", () => {
  it("10: error envelope shape for 409", async () => {
    mockManagementService.list.mockImplementationOnce(() => {
      throw Object.assign(new Error("Announcement is in an invalid state for this operation"), {
        code: "ANNOUNCEMENT_STATE_INVALID",
        statusCode: 409,
      });
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/announcements/manage",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error).toBeDefined();
    expect(body.error.code).toBeDefined();
    await app.close();
  });
});

// ---------------------------------------------------------------------------
// 11: Route registration (management + reader mounted)
// ---------------------------------------------------------------------------

describe("Announcement HTTP — Route Registration", () => {
  it("11: management + reader routes are mounted", async () => {
    mockReadService.list.mockResolvedValue(LIST_RESPONSE);
    mockManagementService.list.mockResolvedValue(LIST_RESPONSE);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();
    const token = await createAuthToken();

    const readerRes = await app.inject({
      method: "GET",
      url: "/api/v1/announcements",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(readerRes.statusCode).toBe(200);

    const manageRes = await app.inject({
      method: "GET",
      url: "/api/v1/announcements/manage",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });
    expect(manageRes.statusCode).toBe(200);

    await app.close();
  });
});
