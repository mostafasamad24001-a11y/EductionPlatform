import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../app.js";
import { ConfigurationError, resolveConfig, type AppConfig } from "./env.js";

const SECRET_SENTINEL = "DO_NOT_LEAK_TEST_SECRET";

function productionEnv(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "production",
    API_CORS_ORIGIN: "https://app.example.com",
    SUPABASE_URL: "https://example.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: SECRET_SENTINEL,
    DATABASE_URL: "postgres://app:password@db.internal:5432/app",
    ...overrides,
  };
}

function captureConfigError(env: NodeJS.ProcessEnv): ConfigurationError {
  try {
    resolveConfig(env);
  } catch (error) {
    if (error instanceof ConfigurationError) {
      return error;
    }
    throw error;
  }
  throw new Error("Expected resolveConfig to throw ConfigurationError.");
}

describe("resolveConfig — mode selection", () => {
  it("defaults to development when NODE_ENV is unset", () => {
    expect(resolveConfig({}).mode).toBe("development");
  });

  it("treats a blank NODE_ENV as development", () => {
    expect(resolveConfig({ NODE_ENV: "   " }).mode).toBe("development");
  });

  it("accepts NODE_ENV test", () => {
    expect(resolveConfig({ NODE_ENV: "test" }).mode).toBe("test");
  });

  it("rejects an unknown NODE_ENV, naming the key only", () => {
    const error = captureConfigError({ NODE_ENV: "staging" });
    expect(error.message).toContain("NODE_ENV");
    expect(error.message).not.toContain("staging");
  });

  it("rejects fake notification providers in production", () => {
    const error = captureConfigError({
      ...productionEnv(),
      NOTIFICATION_PROVIDER_MODE: "fake",
    });
    expect(error.message).toContain("NOTIFICATION_PROVIDER_MODE");
    expect(error.message).not.toContain("fake");
  });

  it("rejects unsupported notification provider modes", () => {
    const error = captureConfigError({
      NODE_ENV: "test",
      NOTIFICATION_PROVIDER_MODE: "real-provider-name",
    });
    expect(error.message).toContain("NOTIFICATION_PROVIDER_MODE");
    expect(error.message).not.toContain("real-provider-name");
  });

  it("rejects a production email provider without its required server settings", () => {
    const error = captureConfigError({
      ...productionEnv(),
      EMAIL_PROVIDER: "resend",
      NOTIFICATION_PROVIDER_MODE: "disabled",
    });
    expect(error.message).toContain("RESEND_API_KEY");
    expect(error.message).not.toContain(SECRET_SENTINEL);
  });

  it("validates Resend settings without returning the API key in app config", () => {
    const config = resolveConfig({
      ...productionEnv(),
      EMAIL_PROVIDER: "resend",
      NOTIFICATION_PROVIDER_MODE: "disabled",
      RESEND_API_KEY: SECRET_SENTINEL,
      EMAIL_FROM_ADDRESS: "notifications@example.com",
    });
    expect(JSON.stringify(config)).not.toContain(SECRET_SENTINEL);
  });

  it("rejects real email-provider selection during tests", () => {
    const error = captureConfigError({
      NODE_ENV: "test",
      EMAIL_PROVIDER: "resend",
      NOTIFICATION_PROVIDER_MODE: "disabled",
      RESEND_API_KEY: SECRET_SENTINEL,
      EMAIL_FROM_ADDRESS: "notifications@example.com",
    });
    expect(error.message).toContain("EMAIL_PROVIDER");
    expect(error.message).not.toContain(SECRET_SENTINEL);
  });
});

describe("resolveConfig — development and test defaults (no new required keys)", () => {
  it("development keeps current defaults with an empty environment", () => {
    expect(resolveConfig({})).toEqual({
      authMode: "supabase",
      mode: "development",
      port: 3001,
      host: "0.0.0.0",
      corsOrigin: "http://localhost:5173",
      logLevel: "info",
    });
  });

  it("test mode requires no new keys and keeps the same defaults", () => {
    const config = resolveConfig({ NODE_ENV: "test" });
    expect(config.port).toBe(3001);
    expect(config.host).toBe("0.0.0.0");
    expect(config.corsOrigin).toBe("http://localhost:5173");
    expect(config.logLevel).toBe("info");
  });
});

describe("resolveConfig — API_CORS_ORIGIN", () => {
  it("production without API_CORS_ORIGIN fails, naming the key", () => {
    const error = captureConfigError({ NODE_ENV: "production" });
    expect(error.message).toContain("API_CORS_ORIGIN");
  });

  it.each([
    "not-a-url",
    "ftp://files.example.com",
    "*",
    "http://app.example.com",
    "https://localhost",
    "https://127.0.0.1",
    "https://user:pass@app.example.com",
    "https://app.example.com/path",
    "https://app.example.com/?q=1",
  ])("production rejects API_CORS_ORIGIN=%s without echoing the value", (value) => {
    const error = captureConfigError({ ...productionEnv(), API_CORS_ORIGIN: value });
    expect(error.message).toContain("API_CORS_ORIGIN");
    expect(error.message).not.toContain(value);
  });

  it("production normalizes a valid origin to its URL origin form", () => {
    const config = resolveConfig({
      ...productionEnv(),
      API_CORS_ORIGIN: "https://app.example.com/",
    });
    expect(config.corsOrigin).toBe("https://app.example.com");
  });

  it("development accepts an explicit valid origin", () => {
    const config = resolveConfig({ API_CORS_ORIGIN: "http://localhost:4000" });
    expect(config.corsOrigin).toBe("http://localhost:4000");
  });

  it("rejects a wildcard origin in development too (no wildcard in any mode)", () => {
    const error = captureConfigError({ API_CORS_ORIGIN: "*" });
    expect(error.message).toContain("API_CORS_ORIGIN");
  });
});

describe("resolveConfig — production-required keys", () => {
  it("production without SUPABASE_URL fails, naming the key", () => {
    const error = captureConfigError({ ...productionEnv(), SUPABASE_URL: undefined });
    expect(error.message).toContain("SUPABASE_URL");
    expect(error.message).not.toContain(SECRET_SENTINEL);
  });

  it("production without SUPABASE_SERVICE_ROLE_KEY fails, naming the key", () => {
    const error = captureConfigError({
      ...productionEnv(),
      SUPABASE_SERVICE_ROLE_KEY: "   ",
    });
    expect(error.message).toContain("SUPABASE_SERVICE_ROLE_KEY");
    expect(error.message).not.toContain(SECRET_SENTINEL);
  });

  it("production without DATABASE_URL fails without leaking any value", () => {
    const error = captureConfigError({ ...productionEnv(), DATABASE_URL: undefined });
    expect(error.message).toContain("DATABASE_URL");
    expect(error.message).not.toContain("postgres://");
    expect(error.message).not.toContain("password");
    expect(error.message).not.toContain(SECRET_SENTINEL);
  });

  it("a valid production environment resolves to a secret-free config object", () => {
    const config = resolveConfig(productionEnv());
    expect(config.mode).toBe("production");
    expect(config.corsOrigin).toBe("https://app.example.com");
    expect(Object.keys(config).sort()).toEqual([
      "authMode",
      "corsOrigin",
      "host",
      "logLevel",
      "mode",
      "port",
    ]);
    const serialized = JSON.stringify(config);
    expect(serialized).not.toContain(SECRET_SENTINEL);
    expect(serialized).not.toContain("postgres://");
  });
});

describe("resolveConfig — API_PORT, API_HOST, LOG_LEVEL", () => {
  it("uses explicit port and host values", () => {
    const config = resolveConfig({ API_PORT: "4000", API_HOST: "127.0.0.1" });
    expect(config.port).toBe(4000);
    expect(config.host).toBe("127.0.0.1");
  });

  it.each(["0", "65536", "-1", "3001.5", "not-a-port"])(
    "rejects invalid API_PORT (%s) without echoing it",
    (value) => {
      const error = captureConfigError({ API_PORT: value });
      expect(error.message).toContain("API_PORT");
      expect(error.message).not.toContain(value);
    },
  );

  it("treats blank port, host and log-level values as unset", () => {
    const config = resolveConfig({
      API_PORT: "  ",
      API_HOST: "",
      LOG_LEVEL: "\t",
    });
    expect(config.port).toBe(3001);
    expect(config.host).toBe("0.0.0.0");
    expect(config.logLevel).toBe("info");
  });

  it("applies a custom LOG_LEVEL", () => {
    expect(resolveConfig({ LOG_LEVEL: "debug" }).logLevel).toBe("debug");
  });

  it.each(["verbose", "TRACE", "chatty"])(
    "rejects invalid LOG_LEVEL (%s) without echoing it",
    (value) => {
      const error = captureConfigError({ LOG_LEVEL: value });
      expect(error.message).toContain("LOG_LEVEL");
      expect(error.message).not.toContain(value);
    },
  );
});

describe("buildApp wiring — CORS contract and logger level", () => {
  const openApps: FastifyInstance[] = [];

  async function createApp(config?: AppConfig): Promise<FastifyInstance> {
    const app = await buildApp(config);
    openApps.push(app);
    return app;
  }

  afterEach(async () => {
    while (openApps.length > 0) {
      const app = openApps.pop();
      if (app !== undefined) {
        await app.close();
      }
    }
  });

  it("echoes the default origin (development/test default)", async () => {
    const app = await createApp(resolveConfig({}));
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { origin: "http://localhost:5173" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("production boots with a valid config and echoes the configured origin", async () => {
    const app = await createApp(resolveConfig(productionEnv()));
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { origin: "https://app.example.com" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "https://app.example.com",
    );
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("production sends no allow-origin header for a disallowed origin", async () => {
    const app = await createApp(resolveConfig(productionEnv()));
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { origin: "https://evil.example" },
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("answers requests without an Origin header (CORS is not authentication)", async () => {
    const app = await createApp(resolveConfig(productionEnv()));
    const response = await app.inject({ method: "GET", url: "/api/v1/health" });
    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("applies LOG_LEVEL from configuration to the Fastify logger", async () => {
    const app = await createApp(
      resolveConfig({ ...productionEnv(), LOG_LEVEL: "debug" }),
    );
    expect(app.log.level).toBe("debug");
  });
});