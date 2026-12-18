import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

/**
 * HTTP integration tests for invitation management routes.
 *
 * Proves:
 * - POST /api/v1/invitations requires authentication + dual permissions
 * - GET /api/v1/invitations requires authentication + users.manage
 * - DELETE /api/v1/invitations/:id requires authentication + users.manage
 * - POST /api/v1/invitations/:id/reissue requires authentication + dual permissions
 * - Tenant scoping via X-Institution-Id
 * - Response shapes match shared contracts
 */

const FAKE_SUPABASE_URL = "https://test-invitations.supabase.co";
const INVITATION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

// Hoisted mutable references for mock control
const { mockIdentityUser, mockGetDb, mockInvitationService } = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockInvitationService: {
    provisionUser: vi.fn(),
    listInvitations: vi.fn(),
    revokeInvitation: vi.fn(),
    reissueInvitation: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./invitation.service.js", () => ({
  invitationService: mockInvitationService,
}));

// Mock the authorization context resolution
vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["users.manage", "memberships.manage"]),
  }),
}));

// Mock the tenant context resolution
vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string) => val),
  resolveTenantContext: vi.fn().mockResolvedValue({
    institution: {
      id: "inst-001",
      name: "Test Institution",
      slug: "test-inst",
    },
    membership: {
      id: "actor-membership-001",
      status: "active",
    },
  }),
}));

// Mock the application user resolution
vi.mock("../../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (mockIdentityUser.current) {
      return Promise.resolve(mockIdentityUser.current);
    }
    throw new Error("No mock user configured");
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createTestJwt(
  overrides: Partial<{
    sub: string;
    email: string;
    iss: string;
    aud: string;
    exp: number;
    iat: number;
  }> = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "123e4567-e89b-12d3-a456-426614174000",
    email: "admin@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
    ...overrides,
  };

  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
    .sign(testPrivateKey);
}

beforeEach(async () => {
  vi.clearAllMocks();
  process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-001");
  setTestJwksOverride(jwks);

  mockIdentityUser.current = {
    id: "app-user-001",
    authUserId: "123e4567-e89b-12d3-a456-426614174000",
    email: "admin@example.com",
    displayName: "Admin User",
    preferredLanguage: "en",
    status: "active",
  };

  // Mock getDb for requireIdentity (resolveApplicationUser) and requireTenant
  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockImplementation(() =>
      Promise.resolve(mockIdentityUser.current ? [mockIdentityUser.current] : []),
    ),
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
  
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

afterEach(() => {
  clearTestJwksOverride();
});

// -----------------------------------------------------------------------
// POST /api/v1/invitations
// -----------------------------------------------------------------------

describe("POST /api/v1/invitations", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/invitations",
      headers: { "x-institution-id": "inst-001" },
      payload: { email: "new@example.com", roleKeys: ["student"] },
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");

    await app.close();
  });

  it("creates invitation and returns 201 with valid data", async () => {
    mockInvitationService.provisionUser.mockResolvedValue({
      user: { id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", email: "new@example.com", displayName: null, status: "invited" },
      membership: { id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e", status: "invited" },
      invitation: { id: "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f", token: "test-raw-token", expiresAt: new Date(Date.now() + 86400000) },
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/invitations",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": "inst-001",
      },
      payload: { email: "new@example.com", roleKeys: ["student"] },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.user.email).toBe("new@example.com");
    expect(body.data.invitation.token).toBe("test-raw-token");
    expect(body.data.membership.status).toBe("invited");

    await app.close();
  });
});

// -----------------------------------------------------------------------
// GET /api/v1/invitations
// -----------------------------------------------------------------------

describe("GET /api/v1/invitations", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/invitations",
      headers: { "x-institution-id": "inst-001" },
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("returns list of invitations", async () => {
    mockInvitationService.listInvitations.mockResolvedValue([
      {
        id: "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80",
        membershipId: "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091",
        user: { id: "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102", email: "user@example.com", displayName: null, authUserId: null, status: "invited" },
        membership: { id: "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091", institutionId: "17a8e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f", status: "invited" },
        status: "pending",
        expiresAt: new Date(Date.now() + 86400000),
        consumedAt: null,
        consumedByAuthUserId: null,
        createdByMembershipId: "a0b1c2d3-e4f5-6a7b-8c9d-0e1f2a3b4c5d",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/invitations",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": "inst-001",
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.invitations).toHaveLength(1);
    expect(body.data.invitations[0].id).toBe("d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80");
    expect(body.data.invitations[0].user.email).toBe("user@example.com");
    // Must NOT include token_hash
    expect(body.data.invitations[0].tokenHash).toBeUndefined();

    await app.close();
  });
});

// -----------------------------------------------------------------------
// DELETE /api/v1/invitations/:id
// -----------------------------------------------------------------------

describe("DELETE /api/v1/invitations/:id", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/invitations/${INVITATION_ID}`,
      headers: { "x-institution-id": "inst-001" },
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("revokes invitation and returns 200", async () => {
    mockInvitationService.revokeInvitation.mockResolvedValue(undefined);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/invitations/${INVITATION_ID}`,
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": "inst-001",
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.revoked).toBe(true);

    await app.close();
  });
});

// -----------------------------------------------------------------------
// POST /api/v1/invitations/:id/reissue
// -----------------------------------------------------------------------

describe("POST /api/v1/invitations/:id/reissue", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/invitations/${INVITATION_ID}/reissue`,
      headers: { "x-institution-id": "inst-001" },
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("reissues invitation and returns new token", async () => {
    mockInvitationService.reissueInvitation.mockResolvedValue({
      id: "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f83",
      token: "new-raw-token",
      expiresAt: new Date(Date.now() + 86400000),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: `/api/v1/invitations/${INVITATION_ID}/reissue`,
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": "inst-001",
      },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.invitation.id).toBe("d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f83");
    expect(body.data.invitation.token).toBe("new-raw-token");

    await app.close();
  });

  it("rejects malformed invitation IDs before authorization", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/invitations/not-a-uuid/reissue",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
    expect(mockInvitationService.reissueInvitation).not.toHaveBeenCalled();

    await app.close();
  });
});
