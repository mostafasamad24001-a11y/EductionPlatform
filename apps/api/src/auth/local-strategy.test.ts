import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { SignJWT } from "jose";
import {
  LOCAL_PERSONAS,
  LOCAL_PERSONA_EMAILS,
  findLocalPersona,
} from "@education-template/shared";
import {
  ConfigurationError,
  LOCAL_JWT_SECRET_KEY,
  LOCAL_JWT_SECRET_MIN_LENGTH,
} from "../config/env.js";
import {
  AuthInvalidTokenError,
  AuthLocalModeError,
  AuthMissingTokenError,
  AuthTokenExpiredError,
} from "./local-errors.js";
import {
  LOCAL_DEMO_IDENTITIES,
  LOCAL_PERSONA_ALLOWLIST,
  createLocalToken,
  getDemoIdentity,
  isLocalAuthMode,
  isNoAuthMode,
  isSupabaseAuthMode,
  verifyLocalToken,
} from "./local-strategy.js";

/**
 * Local development JWT security contract.
 *
 * Every case stubs AUTH_MODE/AUTH_LOCAL_JWT_SECRET through vi.stubEnv so the
 * suite stays independent of ambient process state (the vitest config forces
 * AUTH_MODE=supabase for the rest of the API suite).
 */

const TEST_SECRET = "local-strategy-test-secret-0123456789-abcdef-012345";
const LOCAL_ISSUER = "education-template-local";
const LOCAL_AUDIENCE = "education-template-local-dev";
const ADMIN_EMAIL = "admin@education-template.local";
const ADMIN_USER_ID = findLocalPersona(ADMIN_EMAIL)?.userId;

const now = () => Math.floor(Date.now() / 1000);

function useLocalMode(): void {
  vi.stubEnv("AUTH_MODE", "local");
  vi.stubEnv("AUTH_LOCAL_JWT_SECRET", TEST_SECRET);
}

function baseClaims(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  if (!ADMIN_USER_ID) {
    throw new Error("Shared admin persona must exist for this suite.");
  }
  return {
    sub: ADMIN_USER_ID,
    email: ADMIN_EMAIL,
    iss: LOCAL_ISSUER,
    aud: LOCAL_AUDIENCE,
    iat: now(),
    exp: now() + 3600,
    ...overrides,
  };
}

async function signClaims(
  payload: Record<string, unknown>,
  secret: string = TEST_SECRET,
): Promise<string> {
  const key = new TextEncoder().encode(secret);
  return new SignJWT(payload).setProtectedHeader({ alg: "HS256" }).sign(key);
}

async function expectAuthError<T>(
  promise: Promise<T>,
  expected: new () => Error,
): Promise<void> {
  await expect(promise).rejects.toBeInstanceOf(expected);
}

beforeEach(() => {
  useLocalMode();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("verifyLocalToken - happy path", () => {
  it("round-trips a token created by createLocalToken", async () => {
    const token = await createLocalToken(
      ADMIN_USER_ID as string,
      ADMIN_EMAIL,
    );
    const identity = await verifyLocalToken(token);
    expect(identity).toEqual({
      userId: ADMIN_USER_ID,
      email: ADMIN_EMAIL,
      source: "local",
    });
  });

  it("marks the identity source as local", async () => {
    const token = await createLocalToken(
      ADMIN_USER_ID as string,
      ADMIN_EMAIL,
    );
    const identity = await verifyLocalToken(token);
    expect(identity.source).toBe("local");
  });
});

describe("verifyLocalToken - rejects malformed and forged tokens", () => {
  it("rejects an absent token", async () => {
    await expectAuthError(verifyLocalToken(""), AuthMissingTokenError);
  });

  it("rejects a whitespace-only token", async () => {
    await expectAuthError(verifyLocalToken("   "), AuthMissingTokenError);
  });

  it("rejects a non-JWT string", async () => {
    await expectAuthError(verifyLocalToken("not-a-jwt"), AuthInvalidTokenError);
  });

  it("rejects a structurally broken three-part string", async () => {
    await expectAuthError(verifyLocalToken("a.b.c"), AuthInvalidTokenError);
  });

  it("rejects a tampered signature segment", async () => {
    const token = await signClaims(baseClaims());
    const parts = token.split(".");
    const header = parts[0] ?? "";
    const payload = parts[1] ?? "";
    const signature = parts[2] ?? "";
    const flipped = (signature.startsWith("A") ? "B" : "A") + signature.slice(1);
    await expectAuthError(
      verifyLocalToken([header, payload, flipped].join(".")),
      AuthInvalidTokenError,
    );
  });

  it("rejects a token signed with a different secret", async () => {
    const forged = await signClaims(baseClaims(), "another-secret-0123456789-0123456789");
    await expectAuthError(verifyLocalToken(forged), AuthInvalidTokenError);
  });

  it("rejects an expired token", async () => {
    const expired = await signClaims(baseClaims({ exp: now() - 60 }));
    await expectAuthError(verifyLocalToken(expired), AuthTokenExpiredError);
  });

  it("rejects the wrong issuer", async () => {
    const token = await signClaims(baseClaims({ iss: "someone-else" }));
    await expectAuthError(verifyLocalToken(token), AuthInvalidTokenError);
  });

  it("rejects the wrong audience", async () => {
    const token = await signClaims(baseClaims({ aud: "other-audience" }));
    await expectAuthError(verifyLocalToken(token), AuthInvalidTokenError);
  });

  it("rejects a missing audience", async () => {
    const claims = baseClaims();
    delete claims["aud"];
    const token = await signClaims(claims);
    await expectAuthError(verifyLocalToken(token), AuthInvalidTokenError);
  });

  it("rejects a missing subject", async () => {
    const claims = baseClaims();
    delete claims["sub"];
    const token = await signClaims(claims);
    await expectAuthError(verifyLocalToken(token), AuthInvalidTokenError);
  });

  it("rejects a non-UUID subject", async () => {
    const token = await signClaims(baseClaims({ sub: "not-a-uuid" }));
    await expectAuthError(verifyLocalToken(token), AuthInvalidTokenError);
  });
});

describe("local strategy - auth mode guards (fail closed)", () => {
  it("throws AuthLocalModeError when AUTH_MODE is supabase", async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    await expectAuthError(verifyLocalToken("whatever"), AuthLocalModeError);
    await expectAuthError(
      createLocalToken(ADMIN_USER_ID as string, ADMIN_EMAIL),
      AuthLocalModeError,
    );
    expect(isLocalAuthMode()).toBe(false);
    expect(isSupabaseAuthMode()).toBe(true);
    expect(isNoAuthMode()).toBe(false);
  });

  it("throws AuthLocalModeError when AUTH_MODE is none", async () => {
    vi.stubEnv("AUTH_MODE", "none");
    await expectAuthError(verifyLocalToken("whatever"), AuthLocalModeError);
    expect(isNoAuthMode()).toBe(true);
    expect(isLocalAuthMode()).toBe(false);
  });

  it("reports local mode only when AUTH_MODE is local", () => {
    expect(isLocalAuthMode()).toBe(true);
    expect(isSupabaseAuthMode()).toBe(false);
    expect(isNoAuthMode()).toBe(false);
  });
});

describe("local strategy - secret configuration guards", () => {
  it("throws ConfigurationError for a blank secret naming only the key", async () => {
    vi.stubEnv(LOCAL_JWT_SECRET_KEY, "");
    let message = "";
    try {
      await createLocalToken(ADMIN_USER_ID as string, ADMIN_EMAIL);
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError);
      message = (error as Error).message;
    }
    expect(message).toContain(LOCAL_JWT_SECRET_KEY);
    expect(message).toContain(String(LOCAL_JWT_SECRET_MIN_LENGTH));
    expect(message.length).toBeGreaterThan(0);
  });

  it("throws ConfigurationError for a short secret without echoing it", async () => {
    const shortSecret = "x".repeat(LOCAL_JWT_SECRET_MIN_LENGTH - 1);
    vi.stubEnv(LOCAL_JWT_SECRET_KEY, shortSecret);
    let message = "";
    try {
      await verifyLocalToken("anything");
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigurationError);
      message = (error as Error).message;
    }
    expect(message).toContain(LOCAL_JWT_SECRET_KEY);
    expect(message).not.toContain(shortSecret);
  });

  it("treats a whitespace-only secret as missing", async () => {
    vi.stubEnv(LOCAL_JWT_SECRET_KEY, "     ");
    await expect(
      createLocalToken(ADMIN_USER_ID as string, ADMIN_EMAIL),
    ).rejects.toBeInstanceOf(ConfigurationError);
  });
});

describe("createLocalToken - subject validation", () => {
  it("rejects a non-UUID subject", async () => {
    await expectAuthError(
      createLocalToken("not-a-uuid", ADMIN_EMAIL),
      AuthInvalidTokenError,
    );
  });
});

describe("persona allowlist and demo identities", () => {
  it("exposes every shared persona email in the allowlist", () => {
    for (const email of LOCAL_PERSONA_EMAILS) {
      expect(LOCAL_PERSONA_ALLOWLIST.has(email)).toBe(true);
    }
    expect(LOCAL_PERSONA_ALLOWLIST.size).toBe(LOCAL_PERSONA_EMAILS.length);
  });

  it("derives demo identities from the shared persona list", () => {
    expect(LOCAL_DEMO_IDENTITIES.size).toBe(LOCAL_PERSONAS.length);
    for (const persona of LOCAL_PERSONAS) {
      expect(LOCAL_DEMO_IDENTITIES.get(persona.email)).toBe(persona.userId);
    }
  });

  it("resolves a demo identity case-insensitively", () => {
    const identity = getDemoIdentity("ADMIN@EDUCATION-TEMPLATE.LOCAL");
    expect(identity).not.toBeNull();
    expect(identity?.userId).toBe(ADMIN_USER_ID);
    expect(identity?.email).toBe(ADMIN_EMAIL);
  });

  it("returns null for an unknown email", () => {
    expect(getDemoIdentity("stranger@example.com")).toBeNull();
  });
});
