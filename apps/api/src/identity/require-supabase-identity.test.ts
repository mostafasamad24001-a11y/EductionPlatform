import { describe, it, expect, vi, beforeEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../auth/jwt-verify.js";
import { requireSupabaseIdentity } from "./require-supabase-identity.js";
import { MissingTokenError, InvalidTokenError, TokenExpiredError } from "../lib/errors/app-errors.js";

/**
 * Unit tests for requireSupabaseIdentity preHandler.
 *
 * Proves:
 * - Missing bearer → AUTH_MISSING_TOKEN
 * - Malformed/bad signature → AUTH_INVALID_TOKEN
 * - Expired → AUTH_TOKEN_EXPIRED
 * - Valid JWT → attaches only { authUserId, email }
 * - Does NOT call resolveApplicationUser
 * - Does NOT attach to request.auth
 */

const FAKE_SUPABASE_URL = "https://test-suppabase-identity.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

// Set SUPABASE_URL for the preHandler
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

let testPrivateKey: jose.CryptoKey;

beforeEach(async () => {
  vi.clearAllMocks();
  // Generate a test key pair
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-001");
  setTestJwksOverride(jwks);

  return () => {
    clearTestJwksOverride();
  };
});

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
    email: "test@example.com",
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

function createMockRequest(authHeader?: string) {
  const request = {
    headers: {
      authorization: authHeader,
    },
    supabaseIdentity: undefined as unknown,
  };
  return request;
}

function createMockReply() {
  return {} as never;
}

describe("requireSupabaseIdentity", () => {
  it("throws MissingTokenError when Authorization header is missing", async () => {
    const request = createMockRequest(undefined);

    await expect(
      requireSupabaseIdentity(request as never, createMockReply()),
    ).rejects.toThrow(MissingTokenError);
  });

  it("throws InvalidTokenError when Authorization header is malformed", async () => {
    const request = createMockRequest("InvalidFormat");

    await expect(
      requireSupabaseIdentity(request as never, createMockReply()),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError when JWT has bad signature", async () => {
    // Create JWT with a different key
    const { privateKey: wrongKey } = await jose.generateKeyPair("ES256");
    const wrongJwt = await new jose.SignJWT({
      sub: "123e4567-e89b-12d3-a456-426614174000",
      email: "test@example.com",
      iss: EXPECTED_ISSUER,
      aud: EXPECTED_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    })
      .setProtectedHeader({ alg: "ES256", kid: "wrong-key" })
      .sign(wrongKey);

    const request = createMockRequest(`Bearer ${wrongJwt}`);

    await expect(
      requireSupabaseIdentity(request as never, createMockReply()),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws TokenExpiredError when JWT is expired", async () => {
    const expiredJwt = await createTestJwt({
      exp: Math.floor(Date.now() / 1000) - 3600, // expired 1 hour ago
    });

    const request = createMockRequest(`Bearer ${expiredJwt}`);

    await expect(
      requireSupabaseIdentity(request as never, createMockReply()),
    ).rejects.toThrow(TokenExpiredError);
  });

  it("attaches only authUserId and email for valid JWT", async () => {
    const jwt = await createTestJwt({
      sub: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      email: "user@example.com",
    });

    const request = createMockRequest(`Bearer ${jwt}`);
    await requireSupabaseIdentity(request as never, createMockReply());

    expect(request.supabaseIdentity).toEqual({
      authUserId: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      email: "user@example.com",
    });
  });

  it("does NOT attach to request.auth", async () => {
    const jwt = await createTestJwt();

    const request = createMockRequest(`Bearer ${jwt}`);
    await requireSupabaseIdentity(request as never, createMockReply());

    expect((request as Record<string, unknown>).auth).toBeUndefined();
  });

  it("does NOT call resolveApplicationUser (no DB query)", async () => {
    const jwt = await createTestJwt();

    const request = createMockRequest(`Bearer ${jwt}`);
    await requireSupabaseIdentity(request as never, createMockReply());

    // If resolveApplicationUser were called, it would throw because
    // there's no application_users row for this auth_user_id.
    // The fact that we reach this assertion proves it wasn't called.
    expect(request.supabaseIdentity).toBeDefined();
  });
});
