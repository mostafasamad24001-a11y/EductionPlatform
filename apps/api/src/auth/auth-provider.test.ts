import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import { createAuthProvider } from "./auth-provider.js";
import {
  clearTestJwksOverride,
  createTestJwks,
  setTestJwksOverride,
} from "./jwt-verify.js";
import { createLocalToken } from "./local-strategy.js";

const PROJECT_URL = "https://provider-test.supabase.co";
const SUBJECT = "123e4567-e89b-12d3-a456-426614174000";
const LOCAL_SECRET = "auth-provider-local-test-secret-0123456789";

describe("server AuthProvider", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_MODE", "local");
    vi.stubEnv("AUTH_LOCAL_JWT_SECRET", LOCAL_SECRET);
  });

  afterEach(() => {
    clearTestJwksOverride();
    vi.unstubAllEnvs();
  });

  it("verifies local identities without requiring hosted provider config", async () => {
    const provider = createAuthProvider("local");
    const token = await createLocalToken(SUBJECT, "local@example.test");

    await expect(provider.verifyAccessToken(token)).resolves.toEqual({
      provider: "local",
      subject: SUBJECT,
      email: "local@example.test",
    });
    provider.close();
  });

  it("verifies hosted subjects before application mapping", async () => {
    const keyPair = await jose.generateKeyPair("ES256");
    setTestJwksOverride(await createTestJwks(keyPair.publicKey, "auth-test-key"));
    const token = await new jose.SignJWT({
      sub: SUBJECT,
      email: "hosted@example.test",
      iss: `${PROJECT_URL}/auth/v1`,
      aud: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 300,
    })
      .setProtectedHeader({ alg: "ES256", kid: "auth-test-key" })
      .sign(keyPair.privateKey);

    const provider = createAuthProvider("supabase", PROJECT_URL);
    await expect(provider.verifyAccessToken(token)).resolves.toEqual({
      provider: "supabase",
      subject: SUBJECT,
      email: "hosted@example.test",
    });
    provider.close();
  });

  it("fails closed when hosted auth has no project URL", async () => {
    const provider = createAuthProvider("supabase", undefined);

    await expect(provider.verifyAccessToken("not-a-token")).rejects.toMatchObject({
      code: "INTERNAL_ERROR",
      statusCode: 500,
    });
  });

  it.each([
    "http://provider-test.supabase.co",
    "https://user:password@provider-test.supabase.co",
    "https://provider-test.supabase.co/auth/v1",
    "https://provider-test.supabase.co/?redirect=elsewhere",
  ])("rejects a non-origin or non-HTTPS provider URL: %s", async (url) => {
    const provider = createAuthProvider("supabase", url);
    let caught: unknown;
    try {
      await provider.verifyAccessToken("not-a-token");
    } catch (error) {
      caught = error;
    }
    expect(caught).toMatchObject({ code: "INTERNAL_ERROR", statusCode: 500 });
    expect((caught as Error).message).not.toContain(url);
  });
});
