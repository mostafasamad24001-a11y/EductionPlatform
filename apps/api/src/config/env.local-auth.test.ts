import { describe, it, expect } from "vitest";
import {
  ConfigurationError,
  LOCAL_JWT_SECRET_KEY,
  LOCAL_JWT_SECRET_MIN_LENGTH,
  resolveAuthMode,
  resolveConfig,
} from "./env.js";

/**
 * Local development auth environment contract (AUTH_MODE=local).
 *
 * The contract fails closed with ConfigurationError whose message names the
 * offending KEY only - never a value, connection string or secret.
 */

const LOOPBACK_DATABASE_URL =
  "postgresql://postgres@127.0.0.1:55432/education_platform_dev";
const HOSTED_DATABASE_URL = "postgresql://user@db.example.com:5432/prod";
const VALID_SECRET = "unit-test-secret-0123456789-0123456789-abcdef";

function localEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    AUTH_MODE: "local",
    DATABASE_URL: LOOPBACK_DATABASE_URL,
    AUTH_LOCAL_JWT_SECRET: VALID_SECRET,
    ...overrides,
  };
}

function expectConfigurationError(
  env: Record<string, string | undefined>,
): string {
  try {
    resolveConfig(env);
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigurationError);
    return (error as Error).message;
  }
  throw new Error("Expected resolveConfig to throw ConfigurationError.");
}

describe("resolveConfig - local auth contract", () => {
  it("accepts local mode with loopback database and long secret", () => {
    const config = resolveConfig(localEnv());
    expect(config.authMode).toBe("local");
    expect(config.mode).toBe("development");
  });

  it("accepts local mode under NODE_ENV=test", () => {
    const config = resolveConfig(localEnv({ NODE_ENV: "test" }));
    expect(config.authMode).toBe("local");
    expect(config.mode).toBe("test");
  });

  it("rejects local mode when NODE_ENV is production", () => {
    const message = expectConfigurationError(
      localEnv({
        NODE_ENV: "production",
        // Keep the rest of the production config valid so this assertion
        // exercises the local-auth production prohibition itself.
        API_CORS_ORIGIN: "https://local-auth.example.com",
        SUPABASE_URL: "https://example.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
      }),
    );
    expect(message).toContain("must not be");
    expect(message).toContain("local");
  });

  it("rejects local mode without DATABASE_URL", () => {
    const message = expectConfigurationError(
      localEnv({ DATABASE_URL: undefined }),
    );
    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("present");
  });

  it("rejects local mode with a hosted (non-loopback) DATABASE_URL", () => {
    const message = expectConfigurationError(
      localEnv({ DATABASE_URL: HOSTED_DATABASE_URL }),
    );
    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("loopback");
    expect(message).not.toContain("db.example.com");
  });

  it("rejects local mode with an unparseable DATABASE_URL (fail closed)", () => {
    const message = expectConfigurationError(
      localEnv({ DATABASE_URL: "not a url" }),
    );
    expect(message).toContain("DATABASE_URL");
    expect(message).toContain("loopback");
  });

  it("rejects local mode without AUTH_LOCAL_JWT_SECRET", () => {
    const message = expectConfigurationError(
      localEnv({ AUTH_LOCAL_JWT_SECRET: undefined }),
    );
    expect(message).toContain(LOCAL_JWT_SECRET_KEY);
    expect(message).toContain(String(LOCAL_JWT_SECRET_MIN_LENGTH));
  });

  it("rejects local mode with a secret shorter than the minimum", () => {
    const shortSecret = "x".repeat(LOCAL_JWT_SECRET_MIN_LENGTH - 1);
    const message = expectConfigurationError(
      localEnv({ AUTH_LOCAL_JWT_SECRET: shortSecret }),
    );
    expect(message).toContain(LOCAL_JWT_SECRET_KEY);
    expect(message).not.toContain(shortSecret);
  });

  it("never echoes the secret value in a configuration error", () => {
    const secretValue = "VALUE-NEVER-ECHOED-0123456789-0123456789";
    const message = expectConfigurationError(
      localEnv({ DATABASE_URL: HOSTED_DATABASE_URL, AUTH_LOCAL_JWT_SECRET: secretValue }),
    );
    expect(message).not.toContain(secretValue);
  });

  it("rejects an unknown AUTH_MODE value", () => {
    const message = expectConfigurationError(localEnv({ AUTH_MODE: "bogus" }));
    expect(message).toContain("AUTH_MODE");
    expect(message).toContain("supabase");
  });

  it("keeps the default mode supabase when AUTH_MODE is absent", () => {
    const config = resolveConfig({});
    expect(config.authMode).toBe("supabase");
  });
});

describe("resolveAuthMode", () => {
  it("defaults to supabase when AUTH_MODE is absent", () => {
    expect(resolveAuthMode({})).toBe("supabase");
  });

  it("resolves local from an explicit environment", () => {
    expect(resolveAuthMode({ AUTH_MODE: "local" })).toBe("local");
  });

  it("resolves none from an explicit environment", () => {
    expect(resolveAuthMode({ AUTH_MODE: "none" })).toBe("none");
  });

  it("throws ConfigurationError for an unknown mode", () => {
    expect(() => resolveAuthMode({ AUTH_MODE: "cloud" })).toThrow(
      ConfigurationError,
    );
  });
});

describe("local secret constants", () => {
  it("uses AUTH_LOCAL_JWT_SECRET with a minimum length of 32", () => {
    expect(LOCAL_JWT_SECRET_KEY).toBe("AUTH_LOCAL_JWT_SECRET");
    expect(LOCAL_JWT_SECRET_MIN_LENGTH).toBe(32);
  });
});
