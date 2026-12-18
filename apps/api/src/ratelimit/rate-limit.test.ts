import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import type { AppConfig } from "../config/env.js";
import { buildRateLimitConfig } from "./config.js";
import {
  MAX_RATE_LIMIT_KEYS,
  registerRateLimit,
  type RateLimitPolicyName,
} from "./index.js";
import { RateLimitedError } from "../lib/errors/app-errors.js";

/**
 * Rate limiting contract (PHASE 2 PROMPT 9).
 *
 * Covers the two enforcement layers (the global @fastify/rate-limit plugin and
 * the named route policies), the 429 envelope (status, body, Retry-After,
 * requestId), the policy matrix, and trusted-proxy behaviour â€” in particular
 * that a spoofed X-Forwarded-For can neither mint a fresh bucket nor escape
 * the limiter when the application does not trust proxies.
 */

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(async () => {}),
}));

const BASE_CONFIG: AppConfig = {
  mode: "test",
  authMode: "supabase",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

interface ErrorBody {
  success?: boolean;
  error?: {
    code?: string;
    message?: string;
    retryAfter?: number;
    requestId?: string;
  };
}

function parseBody(body: string): ErrorBody {
  return JSON.parse(body) as ErrorBody;
}

/** Reset the route-policy store so policies are counted per test. */
function resetPolicyStore(): void {
  globalThis.__rateLimitStore = undefined;
}

async function buildApp(
  config: AppConfig = BASE_CONFIG,
): Promise<FastifyInstance> {
  const { buildApp: build } = await import("../app.js");
  const app = await build(config);
  await app.ready();
  return app;
}

afterEach(async () => {
  vi.unstubAllEnvs();
  resetPolicyStore();
});

describe("global GENERAL policy", () => {
  it("answers with the canonical 429 envelope, Retry-After and rate headers", async () => {
    vi.stubEnv("RATE_LIMIT_GENERAL_MAX", "2");
    const app = await buildApp();

    const allowed: number[] = [];
    for (let i = 0; i < 2; i += 1) {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/health",
      });
      allowed.push(response.statusCode);
    }
    expect(allowed).toEqual([200, 200]);

    const blocked = await app.inject({ method: "GET", url: "/api/v1/health" });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers["x-ratelimit-limit"]).toBe("2");
    expect(blocked.headers["x-ratelimit-remaining"]).toBe("0");

    const retryAfter = blocked.headers["retry-after"];
    expect(retryAfter).toBeDefined();
    expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);

    const body = parseBody(blocked.body);
    expect(body.success).toBe(false);
    expect(body.error?.code).toBe("RATE_LIMITED");
    expect(body.error?.message).toBe("Too many requests");
    expect(body.error?.retryAfter).toBe(Number(retryAfter));
    expect(body.error?.requestId).toEqual(expect.any(String));
    expect(body.error?.requestId!.length).toBeGreaterThan(0);

    await app.close();
  });

  it("never rate limits when RATE_LIMIT_ENABLED is false", async () => {
    vi.stubEnv("RATE_LIMIT_ENABLED", "false");
    const app = await buildApp();

    const statuses: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/health",
      });
      statuses.push(response.statusCode);
    }

    expect(new Set(statuses)).toEqual(new Set([200]));
    await app.close();
  });

  it.each([
    ["RATE_LIMIT_ENABLED", "tru"],
    ["RATE_LIMIT_ENABLED", "yes"],
    ["RATE_LIMIT_TRUST_PROXY", "enabled"],
    ["RATE_LIMIT_GENERAL_MAX", "1e3"],
    ["RATE_LIMIT_AUTH_WINDOW_MS", "9007199254740992"],
    ["RATE_LIMIT_STORAGE_MAX", "-1"],
  ])("rejects malformed %s configuration", (key, value) => {
    vi.stubEnv(key, value);
    expect(() => buildRateLimitConfig()).toThrow(key);
  });

  it("rejects disabling rate limits in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("RATE_LIMIT_ENABLED", "false");
    expect(() => buildRateLimitConfig()).toThrow(
      "RATE_LIMIT_ENABLED must be true when NODE_ENV is production.",
    );
  });

  it("counts per client address and resets inside the window budget", async () => {
    vi.stubEnv("RATE_LIMIT_GENERAL_MAX", "3");
    const app = await buildApp();

    for (let i = 0; i < 3; i += 1) {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/health",
      });
      expect(response.statusCode).toBe(200);
    }

    const blocked = await app.inject({ method: "GET", url: "/api/v1/health" });
    expect(blocked.statusCode).toBe(429);
    expect(parseBody(blocked.body).error?.code).toBe("RATE_LIMITED");

    await app.close();
  });
});

describe("trusted proxy behaviour (items 37-39)", () => {
  it("ignores a spoofed X-Forwarded-For when proxy trust is off", async () => {
    vi.stubEnv("RATE_LIMIT_GENERAL_MAX", "1");
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY", "false");
    const app = await buildApp();

    const first = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { "x-forwarded-for": "198.51.100.1" },
    });
    expect(first.statusCode).toBe(200);

    // A different forwarded address must NOT open a fresh bucket: the request
    // is still counted against the real peer address and is limited.
    const spoofed = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { "x-forwarded-for": "198.51.100.2" },
    });
    expect(spoofed.statusCode).toBe(429);
    expect(parseBody(spoofed.body).error?.code).toBe("RATE_LIMITED");

    await app.close();
  });

  it("honours X-Forwarded-For and buckets per forwarded address when trusted", async () => {
    vi.stubEnv("RATE_LIMIT_GENERAL_MAX", "1");
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY", "true");
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY_HOPS", "1");
    const app = await buildApp();

    const first = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { "x-forwarded-for": "198.51.100.1" },
    });
    expect(first.statusCode).toBe(200);

    const otherClient = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { "x-forwarded-for": "198.51.100.2" },
    });
    expect(otherClient.statusCode).toBe(200);

    const sameClientAgain = await app.inject({
      method: "GET",
      url: "/api/v1/health",
      headers: { "x-forwarded-for": "198.51.100.2" },
    });
    expect(sameClientAgain.statusCode).toBe(429);

    await app.close();
  });

  it("keeps proxy trust off by default in every mode", () => {
    const config = buildRateLimitConfig();
    expect(config.trustProxy).toBe(false);
    expect(config.trustProxyHops).toBeUndefined();
  });

  it("exposes a hop budget only when it is explicitly configured", () => {
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY", "true");
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY_HOPS", "2");
    const config = buildRateLimitConfig();
    expect(config.trustProxy).toBe(true);
    expect(config.trustProxyHops).toBe(2);
  });

  it("refuses unbounded proxy trust when the hop count is missing", () => {
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY", "true");
    delete process.env["RATE_LIMIT_TRUST_PROXY_HOPS"];
    expect(() => buildRateLimitConfig()).toThrow(
      "RATE_LIMIT_TRUST_PROXY_HOPS must be set",
    );
  });

  it("rejects a proxy hop count above the supported bound", () => {
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY", "true");
    vi.stubEnv("RATE_LIMIT_TRUST_PROXY_HOPS", "17");
    expect(() => buildRateLimitConfig()).toThrow(
      "RATE_LIMIT_TRUST_PROXY_HOPS must be between 1 and 16.",
    );
  });
});

describe("policy matrix", () => {
  it("publishes every named policy with a usable budget and key strategy", () => {
    const config = buildRateLimitConfig();
    const expected: RateLimitPolicyName[] = [
      "GENERAL",
      "AUTH_SENSITIVE",
      "MUTATION",
      "EXPENSIVE",
      "REALTIME_CONNECT",
      "STORAGE_OPERATION",
    ];

    expect([...config.policies.keys()].sort()).toEqual([...expected].sort());

    for (const name of expected) {
      const policy = config.policies.get(name)!;
      expect(policy.max, name).toBeGreaterThan(0);
      expect(policy.windowMs, name).toBeGreaterThan(0);
      expect(["ip", "principal", "ip+principal"]).toContain(policy.keyStrategy);
      expect(policy.code, name).toEqual(expect.any(String));
      expect(policy.message, name).toEqual(expect.any(String));
    }
  });

  it("applies per-policy environment overrides", () => {
    vi.stubEnv("RATE_LIMIT_MUTATION_MAX", "7");
    vi.stubEnv("RATE_LIMIT_EXPENSIVE_WINDOW_MS", "1234");
    vi.stubEnv("RATE_LIMIT_STORAGE_MAX", "9");

    const config = buildRateLimitConfig();
    expect(config.policies.get("MUTATION")!.max).toBe(7);
    expect(config.policies.get("EXPENSIVE")!.windowMs).toBe(1234);
    expect(config.policies.get("STORAGE_OPERATION")!.max).toBe(9);
  });

  it("keeps the documented local development budgets as the defaults", () => {
    const config = buildRateLimitConfig();
    expect(config.policies.get("GENERAL")).toMatchObject({ max: 300 });
    expect(config.policies.get("AUTH_SENSITIVE")).toMatchObject({ max: 20 });
    expect(config.policies.get("MUTATION")).toMatchObject({ max: 60 });
    expect(config.policies.get("EXPENSIVE")).toMatchObject({ max: 30 });
    expect(config.policies.get("REALTIME_CONNECT")).toMatchObject({ max: 10 });
    expect(config.policies.get("STORAGE_OPERATION")).toMatchObject({ max: 30 });
  });
});

describe("route policy engine", () => {
  let applyPolicy: Awaited<
    ReturnType<typeof registerRateLimit>
  >["applyPolicy"];
  let app: FastifyInstance;
  let headers: Record<string, string>;

  function fakeReply(): FastifyReply {
    headers = {};
    return {
      header(name: string, value: string) {
        headers[name] = value;
        return this;
      },
    } as unknown as FastifyReply;
  }

  function fakeRequest(overrides: Partial<FastifyRequest> = {}): FastifyRequest {
    return {
      url: "/api/v1/academic-years",
      ip: "127.0.0.1",
      ...overrides,
    } as unknown as FastifyRequest;
  }

  beforeEach(async () => {
    resetPolicyStore();
    app = Fastify();
    ({ applyPolicy } = await registerRateLimit(app));
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    resetPolicyStore();
  });

  it("rejects an unknown policy name at wiring time", () => {
    expect(() => applyPolicy("NOT_A_POLICY")).toThrow(
      /Rate limit policy not found/,
    );
  });

  it("throws the canonical RateLimitedError once the budget is spent", async () => {
    const handler = applyPolicy("MUTATION");
    const request = fakeRequest({
      auth: { user: { applicationUserId: "user-1" } },
    } as Partial<FastifyRequest>);

    for (let i = 0; i < 60; i += 1) {
      await handler(request, fakeReply());
    }

    await expect(handler(request, fakeReply())).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    await expect(handler(request, fakeReply())).rejects.toMatchObject({
      code: "MUTATION_RATE_LIMITED",
      statusCode: 429,
      retryAfterSeconds: expect.any(Number),
    });
    expect(Number(headers["retry-after"])).toBeGreaterThanOrEqual(1);
  });

  it("buckets principal-keyed policies per identity, not per address", async () => {
    const handler = applyPolicy("MUTATION");
    const alice = fakeRequest({
      auth: { user: { applicationUserId: "alice" } },
    } as Partial<FastifyRequest>);
    const bob = fakeRequest({
      auth: { user: { applicationUserId: "bob" } },
    } as Partial<FastifyRequest>);

    for (let i = 0; i < 60; i += 1) {
      await handler(alice, fakeReply());
    }
    await expect(handler(alice, fakeReply())).rejects.toBeInstanceOf(
      RateLimitedError,
    );

    // Bob shares Alice's address but not her identity, so his budget is intact.
    await expect(handler(bob, fakeReply())).resolves.toBeUndefined();
  });

  it("falls back to the peer address for anonymous callers", async () => {
    const handler = applyPolicy("MUTATION");
    const anonymousA = fakeRequest({ auth: undefined });
    const anonymousB = fakeRequest({ auth: undefined });

    for (let i = 0; i < 60; i += 1) {
      await handler(anonymousA, fakeReply());
    }
    await expect(handler(anonymousA, fakeReply())).rejects.toBeInstanceOf(
      RateLimitedError,
    );
    await expect(handler(anonymousB, fakeReply())).rejects.toBeInstanceOf(
      RateLimitedError,
    );
  });

  it("skips excluded routes entirely", async () => {
    const handler = applyPolicy("AUTH_SENSITIVE");
    const excluded = fakeRequest({ url: "/api/v1/health" });

    for (let i = 0; i < 40; i += 1) {
      await expect(handler(excluded, fakeReply())).resolves.toBeUndefined();
    }
  });

  it("starts a fresh window once the previous one has elapsed", async () => {
    const handler = applyPolicy("STORAGE_OPERATION");
    const request = fakeRequest({
      auth: { user: { applicationUserId: "user-1" } },
    } as Partial<FastifyRequest>);

    for (let i = 0; i < 30; i += 1) {
      await handler(request, fakeReply());
    }
    await expect(handler(request, fakeReply())).rejects.toBeInstanceOf(
      RateLimitedError,
    );

    const store = globalThis.__rateLimitStore!;
    const key = [...store.keys()].find((entry) =>
      entry.startsWith("STORAGE_OPERATION:"),
    )!;
    store.set(key, { count: 30, resetTime: Date.now() - 1 });

    await expect(handler(request, fakeReply())).resolves.toBeUndefined();
  });

  it("bounds route-policy state and fails closed instead of evicting active buckets", async () => {
    const handler = applyPolicy("MUTATION");
    const store = new Map<string, { count: number; resetTime: number }>();
    for (let index = 0; index < MAX_RATE_LIMIT_KEYS; index += 1) {
      store.set(`MUTATION:active-${index}`, {
        count: 1,
        resetTime: Date.now() + 60_000,
      });
    }
    globalThis.__rateLimitStore = store;

    const reply = fakeReply();
    const request = fakeRequest({
      auth: { user: { applicationUserId: "new-principal" } },
    } as Partial<FastifyRequest>);
    await expect(handler(request, reply)).rejects.toMatchObject({
      code: "MUTATION_RATE_LIMITED",
      statusCode: 429,
    });
    expect(headers["retry-after"]).toBe("1");
    expect(store.size).toBe(MAX_RATE_LIMIT_KEYS);
    expect(store.has("MUTATION:active-0")).toBe(true);
  });

  it("reclaims expired buckets when the bounded store is full", async () => {
    const handler = applyPolicy("MUTATION");
    const store = new Map<string, { count: number; resetTime: number }>();
    for (let index = 0; index < MAX_RATE_LIMIT_KEYS; index += 1) {
      store.set(`MUTATION:expired-${index}`, {
        count: 1,
        resetTime: Date.now() - 1,
      });
    }
    globalThis.__rateLimitStore = store;

    const request = fakeRequest({
      auth: { user: { applicationUserId: "new-principal" } },
    } as Partial<FastifyRequest>);
    await expect(handler(request, fakeReply())).resolves.toBeUndefined();
    expect(store.size).toBe(1);
    expect(store.has("MUTATION:new-principal")).toBe(true);
  });
});
