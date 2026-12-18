import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import {
  AUTH_CSRF_COOKIE_NAME,
  AUTH_CSRF_HEADER_NAME,
  AUTH_REFRESH_COOKIE_NAME,
  AUTH_REFRESH_COOKIE_PATH,
} from "@education-template/shared";
import { findLocalPersona } from "@education-template/shared";
import type { AppConfig } from "../config/env.js";

/**
 * Canonical auth lifecycle (PHASE 2 PROMPT 5): Fastify owns login, refresh
 * and logout. Proves the cookie contract (HttpOnly + path-scoped refresh,
 * readable CSRF), rotation with replay detection, CSRF double-submit,
 * revocation on logout, loopback gating, AUTH_SENSITIVE rate limiting and
 * fail-closed registration outside AUTH_MODE=local.
 */

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(async () => {}),
}));

const TEST_SECRET = "local-routes-test-secret-0123456789-abcdef-0123456";
const ADMIN_EMAIL = "admin@education-template.local";
const ADMIN_PERSONA = findLocalPersona(ADMIN_EMAIL);

if (!ADMIN_PERSONA) {
  throw new Error("Shared admin persona must exist for this suite.");
}

const SUPABASE_CONFIG: AppConfig = {
  mode: "test",
  authMode: "supabase",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

function errorCode(body: string): string | undefined {
  return JSON.parse(body)?.error?.code as string | undefined;
}

interface CookieJar {
  refresh?: string;
  csrf?: string;
}

async function login(
  app: FastifyInstance,
  origin?: string,
): Promise<{ token: string; jar: CookieJar }> {
  const response = await app.inject({
    method: "POST",
    url: "/api/v1/auth/local/login",
    payload: { email: ADMIN_EMAIL, password: "local-dev" },
    ...(origin ? { headers: { origin } } : {}),
  });
  if (response.statusCode !== 200) {
    throw new Error(`login failed: ${response.statusCode} ${response.body}`);
  }
  const jar: CookieJar = {};
  for (const cookie of response.cookies) {
    if (cookie.name === AUTH_REFRESH_COOKIE_NAME) jar.refresh = cookie.value;
    if (cookie.name === AUTH_CSRF_COOKIE_NAME) jar.csrf = cookie.value;
  }
  const token = JSON.parse(response.body).data.token as string;
  return { token, jar };
}

function refresh(
  app: FastifyInstance,
  jar: CookieJar,
  options: {
    csrfHeader?: string | null;
    skipRefreshCookie?: boolean;
    origin?: string;
  } = {},
) {
  const cookies: Record<string, string> = {};
  if (!options.skipRefreshCookie && jar.refresh) {
    cookies[AUTH_REFRESH_COOKIE_NAME] = jar.refresh;
  }
  if (jar.csrf) {
    cookies[AUTH_CSRF_COOKIE_NAME] = jar.csrf;
  }
  const headers: Record<string, string> = {};
  if (options.csrfHeader !== null) {
    headers[AUTH_CSRF_HEADER_NAME] =
      options.csrfHeader ?? jar.csrf ?? "";
  }
  if (options.origin) headers["origin"] = options.origin;
  return app.inject({
    method: "POST",
    url: "/api/v1/auth/refresh",
    cookies,
    headers,
  });
}

function logout(
  app: FastifyInstance,
  jar: CookieJar,
  options: {
    skipCsrfHeader?: boolean;
    skipRefreshCookie?: boolean;
    origin?: string;
  } = {},
) {
  const cookies: Record<string, string> = {};
  if (!options.skipRefreshCookie && jar.refresh) {
    cookies[AUTH_REFRESH_COOKIE_NAME] = jar.refresh;
  }
  if (jar.csrf) {
    cookies[AUTH_CSRF_COOKIE_NAME] = jar.csrf;
  }
  const headers: Record<string, string> = {};
  if (!options.skipCsrfHeader && jar.csrf) {
    headers[AUTH_CSRF_HEADER_NAME] = jar.csrf;
  }
  if (options.origin) headers["origin"] = options.origin;
  return app.inject({
    method: "POST",
    url: "/api/v1/auth/logout",
    cookies,
    headers,
  });
}

interface CookieRecord {
  name: string;
  value: string;
  path?: unknown;
  httpOnly?: unknown;
  sameSite?: unknown;
  secure?: unknown;
  maxAge?: unknown;
}

function cookieNamed(
  response: { cookies: readonly CookieRecord[] },
  name: string,
): CookieRecord | undefined {
  return response.cookies.find((cookie) => cookie.name === name);
}

function sameSiteOf(cookie: CookieRecord | undefined): string {
  return String(cookie?.sameSite ?? "").toLowerCase();
}

describe("canonical auth session lifecycle (AUTH_MODE=local)", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.stubEnv("AUTH_MODE", "local");
    vi.stubEnv("AUTH_LOCAL_JWT_SECRET", TEST_SECRET);
    mockGetDb.mockClear();
    const { buildApp } = await import("../app.js");
    app = await buildApp();
  });

  afterEach(async () => {
    if (app) await app.close();
    vi.unstubAllEnvs();
  });

  describe("session cookies issued at login", () => {
    it("sets an HttpOnly, path-scoped refresh cookie", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/local/login",
        payload: { email: ADMIN_EMAIL, password: "local-dev" },
      });
      expect(response.statusCode).toBe(200);

      const cookie = cookieNamed(response, AUTH_REFRESH_COOKIE_NAME);
      expect(cookie).toBeDefined();
      expect(cookie?.value.length).toBeGreaterThan(20);
      expect(cookie?.httpOnly).toBe(true);
      expect(cookie?.path).toBe(AUTH_REFRESH_COOKIE_PATH);
      expect(sameSiteOf(cookie)).toBe("lax");
      // Secure is a production-only attribute; test mode must stay usable
      // over plain HTTP.
      expect(cookie?.secure).toBeFalsy();
      expect(Number(cookie?.maxAge)).toBe(604_800);
    });

    it("sets a readable, non-HttpOnly CSRF cookie", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/local/login",
        payload: { email: ADMIN_EMAIL, password: "local-dev" },
      });

      const cookie = cookieNamed(response, AUTH_CSRF_COOKIE_NAME);
      expect(cookie).toBeDefined();
      expect(cookie?.path).toBe("/");
      expect(cookie?.httpOnly).toBeFalsy();
      expect(sameSiteOf(cookie)).toBe("lax");
      expect(cookie?.value.length).toBeGreaterThan(20);
    });

    it("returns a short-lived access token in the body, never a refresh token", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/local/login",
        payload: { email: ADMIN_EMAIL, password: "local-dev" },
      });
      const payload = JSON.parse(response.body);
      const refreshValue = cookieNamed(
        response,
        AUTH_REFRESH_COOKIE_NAME,
      )?.value;

      expect(payload.data.token.split(".")).toHaveLength(3);
      expect(payload.data.expiresIn).toBe(900);
      expect(payload.data.source).toBe("local");
      expect(payload.data.refreshToken).toBeUndefined();
      // The rotating refresh token must never travel in a response body.
      expect(refreshValue).toBeTruthy();
      expect(response.body).not.toContain(refreshValue as string);
    });

    it("uses Secure SameSite=None cookies only for known Capacitor origins", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/local/login",
        headers: { origin: "capacitor://localhost" },
        payload: { email: ADMIN_EMAIL, password: "local-dev" },
      });
      expect(response.statusCode).toBe(200);
      const refreshCookie = cookieNamed(response, AUTH_REFRESH_COOKIE_NAME);
      const csrfCookie = cookieNamed(response, AUTH_CSRF_COOKIE_NAME);
      const body = JSON.parse(response.body);
      expect(refreshCookie?.httpOnly).toBe(true);
      expect(refreshCookie?.secure).toBe(true);
      expect(sameSiteOf(refreshCookie)).toBe("none");
      expect(csrfCookie?.secure).toBe(true);
      expect(sameSiteOf(csrfCookie)).toBe("none");
      expect(body.data.csrfToken).toBe(csrfCookie?.value);

      const browser = await app.inject({
        method: "POST",
        url: "/api/v1/auth/local/login",
        payload: { email: ADMIN_EMAIL, password: "local-dev" },
      });
      const browserRefresh = cookieNamed(browser, AUTH_REFRESH_COOKIE_NAME);
      expect(browserRefresh?.secure).toBeFalsy();
      expect(sameSiteOf(browserRefresh)).toBe("lax");
      expect(JSON.parse(browser.body).data.csrfToken).toBeUndefined();
    });
  });

  describe("GET /api/v1/auth/csrf", () => {
    it("bootstraps the readable CSRF header value for Capacitor only", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/csrf",
        headers: { origin: "https://localhost" },
      });
      expect(response.statusCode).toBe(200);
      const token = JSON.parse(response.body).data.csrfToken as string;
      const cookie = cookieNamed(response, AUTH_CSRF_COOKIE_NAME);
      expect(token).toBe(cookie?.value);
      expect(cookie?.secure).toBe(true);
      expect(sameSiteOf(cookie)).toBe("none");
      expect(response.headers["cache-control"]).toContain("no-store");

      const browser = await app.inject({
        method: "GET",
        url: "/api/v1/auth/csrf",
        headers: { origin: "https://untrusted.example" },
      });
      expect(browser.statusCode).toBe(403);
      expect(errorCode(browser.body)).toBe("AUTH_NATIVE_ORIGIN_REQUIRED");
    });
  });

  describe("POST /api/v1/auth/refresh", () => {
    it("rotates the refresh cookie and issues a new access token", async () => {
      const first = await login(app);
      const response = await refresh(app, first.jar);

      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.body);
      expect(payload.success).toBe(true);
      expect(payload.data.userId).toBe(ADMIN_PERSONA.userId);
      expect(payload.data.email).toBe(ADMIN_EMAIL);
      expect(payload.data.source).toBe("local");
      expect(payload.data.expiresIn).toBe(900);
      // The refreshed access token is a real 15-minute JWT for this identity.
      const parts = payload.data.accessToken.split(".");
      expect(parts).toHaveLength(3);
      const claims = JSON.parse(
        Buffer.from(parts[1]!, "base64url").toString("utf8"),
      );
      expect(claims.sub).toBe(ADMIN_PERSONA.userId);
      expect(claims.exp - claims.iat).toBe(900);

      const rotated = cookieNamed(response, AUTH_REFRESH_COOKIE_NAME);
      expect(rotated?.value).toBeDefined();
      expect(rotated?.value).not.toBe(first.jar.refresh);
      expect(cookieNamed(response, AUTH_CSRF_COOKIE_NAME)?.value).toBeDefined();
    });

    it("keeps the rotated session usable (second rotation succeeds)", async () => {
      const first = await login(app);
      const second = await refresh(app, first.jar);
      expect(second.statusCode).toBe(200);

      const jar: CookieJar = {
        refresh: cookieNamed(second, AUTH_REFRESH_COOKIE_NAME)?.value,
        csrf: cookieNamed(second, AUTH_CSRF_COOKIE_NAME)?.value,
      };
      const third = await refresh(app, jar);
      expect(third.statusCode).toBe(200);
    });

    it("rotates a native cookie and returns its fresh CSRF value in memory", async () => {
      const first = await login(app, "capacitor://localhost");
      const response = await refresh(app, first.jar, {
        origin: "capacitor://localhost",
      });
      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.body);
      const refreshCookie = cookieNamed(response, AUTH_REFRESH_COOKIE_NAME);
      const csrfCookie = cookieNamed(response, AUTH_CSRF_COOKIE_NAME);
      expect(refreshCookie?.secure).toBe(true);
      expect(sameSiteOf(refreshCookie)).toBe("none");
      expect(csrfCookie?.secure).toBe(true);
      expect(sameSiteOf(csrfCookie)).toBe("none");
      expect(body.data.csrfToken).toBe(csrfCookie?.value);
    });

    it("rejects a replayed (already rotated) refresh cookie", async () => {
      const first = await login(app);
      const rotated = await refresh(app, first.jar);
      expect(rotated.statusCode).toBe(200);

      const replay = await refresh(app, first.jar);
      expect(replay.statusCode).toBe(401);
      expect(errorCode(replay.body)).toBe("SESSION_EXPIRED");
    });

    it("rejects a replayed cookie even with the rotated CSRF token", async () => {
      const first = await login(app);
      const rotated = await refresh(app, first.jar);
      const replayJar: CookieJar = {
        refresh: first.jar.refresh,
        csrf: cookieNamed(rotated, AUTH_CSRF_COOKIE_NAME)?.value,
      };

      const replay = await refresh(app, replayJar);
      expect(replay.statusCode).toBe(401);
      expect(errorCode(replay.body)).toBe("SESSION_EXPIRED");
    });

    it("fails closed when the refresh cookie is absent", async () => {
      const first = await login(app);
      const response = await refresh(app, first.jar, {
        skipRefreshCookie: true,
      });

      expect(response.statusCode).toBe(401);
      expect(errorCode(response.body)).toBe("SESSION_EXPIRED");
    });

    it("fails closed when the refresh cookie is unknown", async () => {
      const first = await login(app);
      const response = await refresh(app, {
        ...first.jar,
        refresh: "forged-refresh-token",
      });

      expect(response.statusCode).toBe(401);
      expect(errorCode(response.body)).toBe("SESSION_EXPIRED");
    });

    it("rejects a missing CSRF header", async () => {
      const first = await login(app);
      const response = await refresh(app, first.jar, { csrfHeader: null });

      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("CSRF_INVALID");
    });

    it("rejects a mismatched CSRF header", async () => {
      const first = await login(app);
      const response = await refresh(app, first.jar, {
        csrfHeader: "not-the-cookie-value",
      });

      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("CSRF_INVALID");
    });

    it("rejects a caller that is not on loopback", async () => {
      const first = await login(app);
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
        remoteAddress: "203.0.113.10",
        cookies: {
          [AUTH_REFRESH_COOKIE_NAME]: first.jar.refresh ?? "",
          [AUTH_CSRF_COOKIE_NAME]: first.jar.csrf ?? "",
        },
        headers: {
          [AUTH_CSRF_HEADER_NAME]: first.jar.csrf ?? "",
          origin: "capacitor://localhost",
        },
      });

      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("AUTH_LOCAL_LOOPBACK_REQUIRED");
    });
  });

  describe("POST /api/v1/auth/logout", () => {
    it("revokes the refresh family so it can no longer be rotated", async () => {
      const first = await login(app);
      const response = await logout(app, first.jar);

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({ success: true });

      const after = await refresh(app, first.jar);
      expect(after.statusCode).toBe(401);
      expect(errorCode(after.body)).toBe("SESSION_EXPIRED");
    });

    it("clears both session cookies", async () => {
      const first = await login(app);
      const response = await logout(app, first.jar);

      const refreshCookie = cookieNamed(response, AUTH_REFRESH_COOKIE_NAME);
      const csrfCookie = cookieNamed(response, AUTH_CSRF_COOKIE_NAME);
      expect(refreshCookie?.value).toBe("");
      expect(csrfCookie?.value).toBe("");
      expect(refreshCookie?.path).toBe(AUTH_REFRESH_COOKIE_PATH);
    });

    it("clears native cookies with their exact Secure SameSite=None attributes", async () => {
      const first = await login(app, "https://localhost");
      const response = await logout(app, first.jar, { origin: "https://localhost" });
      expect(response.statusCode).toBe(200);
      const refreshCookie = cookieNamed(response, AUTH_REFRESH_COOKIE_NAME);
      const csrfCookie = cookieNamed(response, AUTH_CSRF_COOKIE_NAME);
      expect(refreshCookie?.value).toBe("");
      expect(csrfCookie?.value).toBe("");
      expect(refreshCookie?.secure).toBe(true);
      expect(csrfCookie?.secure).toBe(true);
      expect(sameSiteOf(refreshCookie)).toBe("none");
      expect(sameSiteOf(csrfCookie)).toBe("none");
    });

    it("succeeds without a refresh cookie (idempotent)", async () => {
      const first = await login(app);
      const response = await logout(app, first.jar, {
        skipRefreshCookie: true,
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.body)).toEqual({ success: true });
    });

    it("rejects a logout without the CSRF header", async () => {
      const first = await login(app);
      const response = await logout(app, first.jar, { skipCsrfHeader: true });

      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("CSRF_INVALID");
    });

    it("rejects a caller that is not on loopback", async () => {
      const first = await login(app);
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/logout",
        remoteAddress: "198.51.100.7",
        cookies: {
          [AUTH_REFRESH_COOKIE_NAME]: first.jar.refresh ?? "",
          [AUTH_CSRF_COOKIE_NAME]: first.jar.csrf ?? "",
        },
        headers: {
          [AUTH_CSRF_HEADER_NAME]: first.jar.csrf ?? "",
          origin: "capacitor://localhost",
        },
      });

      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("AUTH_LOCAL_LOOPBACK_REQUIRED");
    });
  });

  describe("AUTH_SENSITIVE rate limiting", () => {
    it("rate limits the auth lifecycle beyond the policy budget", async () => {
      let lastStatus = 0;
      for (let attempt = 0; attempt < 21; attempt += 1) {
        const response = await app.inject({
          method: "POST",
          url: "/api/v1/auth/local/login",
          payload: { email: ADMIN_EMAIL, password: "local-dev" },
        });
        lastStatus = response.statusCode;
        if (lastStatus === 429) {
          expect(errorCode(response.body)).toBe("AUTH_RATE_LIMITED");
          break;
        }
      }
      expect(lastStatus).toBe(429);
    });
  });
});

describe("canonical auth session lifecycle (AUTH_MODE=supabase)", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    mockGetDb.mockClear();
    const { buildApp } = await import("../app.js");
    app = await buildApp(SUPABASE_CONFIG);
  });

  afterEach(async () => {
    if (app) await app.close();
    vi.unstubAllEnvs();
  });

  it("does not register the canonical refresh/logout routes", async () => {
    for (const url of ["/api/v1/auth/refresh", "/api/v1/auth/logout"]) {
      const response = await app.inject({ method: "POST", url });
      expect(response.statusCode).toBe(404);
    }
  });
});
