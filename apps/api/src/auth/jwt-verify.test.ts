import { describe, it, expect, beforeEach } from "vitest";
import * as jose from "jose";
import { verifySupabaseAccessToken, createTestJwks } from "./jwt-verify.js";
import { InvalidTokenError, TokenExpiredError } from "../lib/errors/app-errors.js";

const FAKE_SUPABASE_URL = "https://test-project.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

let testPrivateKey: jose.CryptoKey;
let testPublicKey: jose.CryptoKey;
let testJwks: jose.JWTVerifyGetKey;

beforeEach(async () => {
  const keyPair = await jose.generateKeyPair("ES256");
  testPrivateKey = keyPair.privateKey;
  testPublicKey = keyPair.publicKey;
  testJwks = await createTestJwks(testPublicKey, "test-key-001");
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

describe("verifySupabaseAccessToken", () => {
  it("returns verified identity for valid token", async () => {
    const token = await createTestJwt();
    const identity = await verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks);

    expect(identity.authUserId).toBe("123e4567-e89b-12d3-a456-426614174000");
    expect(identity.email).toBe("test@example.com");
  });

  it("throws InvalidTokenError for malformed token", async () => {
    await expect(
      verifySupabaseAccessToken("not-a-jwt", FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for empty token", async () => {
    await expect(
      verifySupabaseAccessToken("", FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for token with bad signature", async () => {
    const otherKeyPair = await jose.generateKeyPair("ES256");
    const token = await new jose.SignJWT({
      sub: "123e4567-e89b-12d3-a456-426614174000",
      email: "test@example.com",
      iss: EXPECTED_ISSUER,
      aud: EXPECTED_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    })
      .setProtectedHeader({ alg: "ES256", kid: "wrong-kid" })
      .sign(otherKeyPair.privateKey);

    await expect(
      verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("rejects symmetric algorithms even when a token supplies a matching kid", async () => {
    const token = await new jose.SignJWT({
      sub: "123e4567-e89b-12d3-a456-426614174000",
      email: "test@example.com",
      iss: EXPECTED_ISSUER,
      aud: EXPECTED_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) + 3600,
    })
      .setProtectedHeader({ alg: "HS256", kid: "test-key-001" })
      .sign(new TextEncoder().encode("untrusted-symmetric-key"));

    await expect(
      verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws TokenExpiredError for expired token", async () => {
    const expiredToken = await new jose.SignJWT({
      sub: "123e4567-e89b-12d3-a456-426614174000",
      email: "test@example.com",
      iss: EXPECTED_ISSUER,
      aud: EXPECTED_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) - 3600,
      iat: Math.floor(Date.now() / 1000) - 7200,
    })
      .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
      .sign(testPrivateKey);

    await expect(
      verifySupabaseAccessToken(expiredToken, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(TokenExpiredError);
  });

  it("throws InvalidTokenError for token with wrong issuer", async () => {
    const token = await createTestJwt({
      iss: "https://wrong-project.supabase.co/auth/v1",
    });

    await expect(
      verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for token with wrong audience", async () => {
    const token = await createTestJwt({
      aud: "wrong-audience",
    });

    await expect(
      verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for token with missing audience", async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      sub: "123e4567-e89b-12d3-a456-426614174000",
      email: "test@example.com",
      iss: EXPECTED_ISSUER,
      exp: now + 3600,
      iat: now,
    };

    const token = await new jose.SignJWT(payload)
      .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
      .sign(testPrivateKey);

    await expect(
      verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for token with invalid sub (non-UUID)", async () => {
    const token = await createTestJwt({
      sub: "not-a-uuid",
    });

    await expect(
      verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("throws InvalidTokenError for token with no sub", async () => {
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      email: "test@example.com",
      iss: EXPECTED_ISSUER,
      aud: EXPECTED_AUDIENCE,
      exp: now + 3600,
      iat: now,
    };

    const token = await new jose.SignJWT(payload)
      .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
      .sign(testPrivateKey);

    await expect(
      verifySupabaseAccessToken(token, FAKE_SUPABASE_URL, testJwks),
    ).rejects.toThrow(InvalidTokenError);
  });

  it("produces a valid JWT structure", async () => {
    const token = await createTestJwt();
    expect(token).toBeTruthy();
    expect(token.split(".")).toHaveLength(3);
  });
});
