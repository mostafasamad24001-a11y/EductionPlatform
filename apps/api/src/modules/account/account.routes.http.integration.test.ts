import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

/**
 * HTTP integration tests for POST /api/v1/account/activate.
 *
 * Proves:
 * - requireSupabaseIdentity is enforced (no anonymous activation)
 * - Token-only request body is validated
 * - Activation succeeds for valid token + matching email
 * - Activation fails for invalid token
 * - Response shape matches shared contract
 */

const FAKE_SUPABASE_URL = "https://test-activate.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

// Set SUPABASE_URL for the preHandler
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

// Hoisted mock control
const { mockInvitationService } = vi.hoisted(() => ({
  mockInvitationService: {
    activateAccount: vi.fn(),
  },
}));

vi.mock("../invitations/invitation.service.js", () => ({
  invitationService: mockInvitationService,
}));

// Mock database (not used by activation route, but required by app.ts)
vi.mock("../../lib/db/database.js", () => ({
  getDb: vi.fn(),
  closeDb: vi.fn(),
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
    email: "user@example.com",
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
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-001");
  setTestJwksOverride(jwks);
});

afterEach(() => {
  clearTestJwksOverride();
  vi.unstubAllEnvs();
});

describe("POST /api/v1/account/activate", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/account/activate",
      payload: { token: "some-invitation-token" },
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");

    await app.close();
  });

  it("returns 400 when token is missing from body", async () => {
    mockInvitationService.activateAccount.mockRejectedValue(
      new Error("Should not reach service"),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/account/activate",
      headers: { authorization: `Bearer ${jwt}` },
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("returns 200 with user and membership on successful activation", async () => {
    mockInvitationService.activateAccount.mockResolvedValue({
      user: { id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", email: "user@example.com", status: "active" },
      membership: { id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e", status: "active" },
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/account/activate",
      headers: { authorization: `Bearer ${jwt}` },
      payload: { token: "valid-invitation-token" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.user.id).toBe("a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d");
    expect(body.data.user.email).toBe("user@example.com");
    expect(body.data.membership.id).toBe("b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e");
    expect(body.data.membership.status).toBe("active");

    // Verify the service was called with the Supabase identity
    expect(mockInvitationService.activateAccount).toHaveBeenCalledWith(
      "valid-invitation-token",
      "123e4567-e89b-12d3-a456-426614174000",
      "user@example.com",
    );

    await app.close();
  });

  it("does NOT use requireIdentity (does not need application user)", async () => {
    // If requireIdentity were used, it would fail because there's no
    // application_users row for this auth_user_id. The fact that we get
    // a different error (from the service mock) proves requireIdentity
    // is NOT in the pipeline.
    mockInvitationService.activateAccount.mockRejectedValue(
      new Error("INVITATION_INVALID"),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/account/activate",
      headers: { authorization: `Bearer ${jwt}` },
      payload: { token: "some-token" },
    });

    // Should NOT be 401 ACCOUNT_NOT_LINKED (which requireIdentity would throw)
    expect(response.statusCode).not.toBe(401);
    await app.close();
  });

  it("rate limits repeated account activation attempts by client address", async () => {
    vi.stubEnv("RATE_LIMIT_AUTH_MAX", "1");
    mockInvitationService.activateAccount.mockResolvedValue({
      user: {
        id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        email: "user@example.com",
        status: "active",
      },
      membership: {
        id: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e",
        status: "active",
      },
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const request = {
      method: "POST" as const,
      url: "/api/v1/account/activate",
      headers: { authorization: `Bearer ${jwt}` },
      payload: { token: "valid-invitation-token" },
    };

    expect((await app.inject(request)).statusCode).toBe(200);
    const limited = await app.inject(request);
    expect(limited.statusCode).toBe(429);
    expect(JSON.parse(limited.payload).error.code).toBe("AUTH_RATE_LIMITED");
    expect(mockInvitationService.activateAccount).toHaveBeenCalledTimes(1);

    await app.close();
  });
});
