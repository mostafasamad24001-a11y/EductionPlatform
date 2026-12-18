import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { resolveApiBaseUrl } from "./api-client";

// ---------------------------------------------------------------------------
// Mock getAccessToken (the narrow boundary)
// ---------------------------------------------------------------------------

const { mockGetAccessToken } = vi.hoisted(() => ({
  mockGetAccessToken: vi.fn(),
}));

vi.mock("./auth-token", () => ({
  getAccessToken: (...args: unknown[]) => mockGetAccessToken(...args),
}));

// ---------------------------------------------------------------------------
// Mock the provider-aware single-flight refresh helper.
// ---------------------------------------------------------------------------

const { mockRefreshSession } = vi.hoisted(() => ({
  mockRefreshSession: vi.fn(),
}));

vi.mock("./session-refresh", () => ({
  refreshCurrentSessionOnce: (...args: unknown[]) => mockRefreshSession(...args),
}));

// ---------------------------------------------------------------------------
// Mock fetch
// ---------------------------------------------------------------------------

const mockFetch = vi.fn();

describe("API Client", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = mockFetch;
    mockGetAccessToken.mockResolvedValue(null);
    mockRefreshSession.mockResolvedValue(null);
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ success: true, data: { id: "1" } }),
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("exports ApiClientError class", async () => {
    const { ApiClientError } = await import("./api-client");
    expect(ApiClientError).toBeDefined();
    expect(typeof ApiClientError).toBe("function");
  });

  it("ApiClientError has correct properties", async () => {
    const { ApiClientError } = await import("./api-client");
    const error = new ApiClientError(404, {
      code: "NOT_FOUND",
      message: "Resource not found",
    });

    expect(error).toBeInstanceOf(Error);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(error.status).toBe(404);
    expect(error.code).toBe("NOT_FOUND");
    expect(error.message).toBe("Resource not found");
    expect(error.name).toBe("ApiClientError");
  });

  it("ApiClientError stores details", async () => {
    const { ApiClientError } = await import("./api-client");
    const error = new ApiClientError(400, {
      code: "VALIDATION_ERROR",
      message: "Invalid input",
      details: [{ field: "email", message: "required" }],
    });

    expect(error.details).toEqual([{ field: "email", message: "required" }]);
  });

  it("ApiClientError preserves the server request ID", async () => {
    const { ApiClientError } = await import("./api-client");
    const error = new ApiClientError(404, {
      code: "NOT_FOUND",
      message: "Resource not found",
      requestId: "trace-from-proxy",
    });

    expect(error.requestId).toBe("trace-from-proxy");
  });

  it("apiClient is a function", async () => {
    const { apiClient } = await import("./api-client");
    expect(typeof apiClient).toBe("function");
  });

  // -----------------------------------------------------------------------
  // Bearer token injection
  // -----------------------------------------------------------------------

  it("includes Authorization header when session exists", async () => {
    mockGetAccessToken.mockResolvedValue("abc123");
    const { apiClient } = await import("./api-client");

    await apiClient("/me");

    expect(mockFetch).toHaveBeenCalledWith(
      "http://localhost:3001/api/v1/me",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer abc123",
        }),
      }),
    );
  });

  it("omits Authorization header when no session", async () => {
    mockGetAccessToken.mockResolvedValue(null);
    const { apiClient } = await import("./api-client");

    await apiClient("/me");

    const callHeaders = mockFetch.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(callHeaders).toBeDefined();
    expect(callHeaders["Authorization"]).toBeUndefined();
  });

  it("uses new access token after session refresh", async () => {
    // First request with old token
    mockGetAccessToken.mockResolvedValue("old-token");
    const { apiClient } = await import("./api-client");

    await apiClient("/me");
    expect(mockFetch.mock.calls[0]?.[1]?.headers).toEqual(
      expect.objectContaining({ Authorization: "Bearer old-token" }),
    );

    // Session refreshed — second request uses new token
    mockGetAccessToken.mockResolvedValue("new-token");
    await apiClient("/me");
    expect(mockFetch.mock.calls[1]?.[1]?.headers).toEqual(
      expect.objectContaining({ Authorization: "Bearer new-token" }),
    );
  });

  it("calls getAccessToken at request time (not cached)", async () => {
    mockGetAccessToken.mockResolvedValue("token-a");
    const { apiClient } = await import("./api-client");

    await apiClient("/me");
    await apiClient("/me");
    await apiClient("/me");

    expect(mockGetAccessToken).toHaveBeenCalledTimes(3);
  });

  // -----------------------------------------------------------------------
  // Error handling
  // -----------------------------------------------------------------------

  it("throws ApiClientError on non-success response", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          success: false,
          error: { code: "NOT_FOUND", message: "Not found" },
        }),
    });

    const { apiClient, ApiClientError } = await import("./api-client");

    await expect(apiClient("/missing")).rejects.toThrow(ApiClientError);
  });

  it("returns normal 200 success-envelope data unchanged", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ success: true, data: { value: 123 } }),
    });
    const { apiClient } = await import("./api-client");

    await expect(apiClient("/value")).resolves.toEqual({ value: 123 });
  });

  it("real non-2xx error envelope preserves ApiClientError status and fields", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 409,
      json: () => Promise.resolve({
        success: false,
        error: {
          code: "SCHEDULED_SESSION_DUPLICATE",
          message: "Duplicate session",
          details: { field: "startTime" },
          requestId: "reporting-trace-42",
        },
      }),
    });
    const { apiClient } = await import("./api-client");

    await expect(apiClient("/scheduled-sessions")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 409,
      code: "SCHEDULED_SESSION_DUPLICATE",
      message: "Duplicate session",
      details: { field: "startTime" },
      requestId: "reporting-trace-42",
    });
  });

  it("maps malformed 5xx bodies to a safe localized API error", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: () => Promise.reject(new SyntaxError("<private server html>")),
    });
    const { apiClient } = await import("./api-client");

    await expect(apiClient("/reports")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 500,
      code: "INVALID_API_RESPONSE",
      message: expect.stringContaining("Something went wrong"),
    });
    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("rejects malformed success envelopes without exposing their payload", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () =>
        Promise.resolve({
          success: true,
          privateDiagnostic: "database host details",
        }),
    });
    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 200,
      code: "INVALID_API_RESPONSE",
    });
  });

  it("does not accept a success envelope on a failing HTTP status", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: () =>
        Promise.resolve({
          success: true,
          data: { private: "must not be exposed as success" },
        }),
    });
    const { apiClient } = await import("./api-client");

    await expect(apiClient("/reports")).rejects.toMatchObject({
      name: "ApiClientError",
      status: 500,
      code: "INVALID_API_RESPONSE",
    });
  });

  it("does not accept response fields inherited from a prototype", async () => {
    const inheritedEnvelope = Object.create({
      success: true,
      data: { private: "must not be accepted" },
    }) as unknown;
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(inheritedEnvelope),
    });
    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).rejects.toMatchObject({
      name: "ApiClientError",
      code: "INVALID_API_RESPONSE",
    });
  });

  it("apiClient passes custom headers", async () => {
    mockGetAccessToken.mockResolvedValue("token");
    const { apiClient } = await import("./api-client");

    await apiClient("/me", {
      headers: { "X-Custom": "test" },
    });

    expect(mockFetch).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        headers: expect.objectContaining({ "X-Custom": "test" }),
      }),
    );
  });

  it("204 No Content returns undefined", async () => {
    // simulate a 204 No Content response — json() is NOT called
    // because the 204 guard returns undefined before reaching response.json()
    mockFetch.mockResolvedValue({
      ok: true,
      status: 204,
    });
    const { apiClient } = await import("./api-client");

    const result = await apiClient("/test-endpoint");

    expect(result).toBeUndefined();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    // apiClient prepends API_BASE_URL ("http://localhost:3001/api/v1") to the path
    expect(mockFetch.mock.calls[0]![0]).toBe("http://localhost:3001/api/v1/test-endpoint");
  });
});

describe("resolveApiBaseUrl", () => {
  it("uses an explicitly configured value in production", () => {
    expect(resolveApiBaseUrl("https://api.example.com/api/v1", false)).toBe(
      "https://api.example.com/api/v1",
    );
  });

  it("keeps the development localhost fallback when unset", () => {
    expect(resolveApiBaseUrl(undefined, true)).toBe("http://localhost:3001/api/v1");
  });

  it("treats a blank value as unset (development fallback)", () => {
    expect(resolveApiBaseUrl("   ", true)).toBe("http://localhost:3001/api/v1");
  });

  it("throws naming VITE_API_BASE_URL when unset in production", () => {
    expect(() => resolveApiBaseUrl(undefined, false)).toThrow("VITE_API_BASE_URL");
  });

  it.each([
    "http://api.example.com/api/v1",
    "https://localhost/api/v1",
    "https://127.0.0.1/api/v1",
    "/api/v1",
    "https://user:password@api.example.com/api/v1",
    "https://api.example.com/api/v1?debug=1",
  ])("rejects unsafe production API URLs: %s", (value) => {
    expect(() => resolveApiBaseUrl(value, false)).toThrow(
      "absolute HTTPS URL in production",
    );
  });

  it("accepts a configured HTTPS production API origin", () => {
    expect(
      resolveApiBaseUrl("https://api.example.com/api/v1", false),
    ).toBe("https://api.example.com/api/v1");
  });

  it("requires an absolute HTTPS API URL in native builds", () => {
    expect(() => resolveApiBaseUrl("/api/v1", true, true)).toThrow(
      "absolute HTTPS URL",
    );
    expect(() =>
      resolveApiBaseUrl("http://api.example.test/api/v1", false, true),
    ).toThrow("absolute HTTPS URL");
    expect(
      resolveApiBaseUrl("https://api.example.test/api/v1", false, true),
    ).toBe("https://api.example.test/api/v1");
  });
});

// ---------------------------------------------------------------------------
// Cookie credentials + CSRF double-submit (PHASE 2 PROMPT 5)
// ---------------------------------------------------------------------------

function errorResponse(
  status: number,
  code: string,
  message = "boom",
  retryAfter?: string,
) {
  return {
    ok: false,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "retry-after" ? retryAfter ?? null : null,
    },
    json: () =>
      Promise.resolve({
        success: false,
        error: {
          code,
          message,
          ...(retryAfter ? { retryAfter: Number(retryAfter) } : {}),
        },
      }),
  };
}

function successResponse(data: unknown = { id: "1" }) {
  return {
    ok: true,
    status: 200,
    json: () => Promise.resolve({ success: true, data }),
  };
}

function requestHeaders(callIndex: number): Record<string, string> {
  return (mockFetch.mock.calls[callIndex]?.[1]?.headers ?? {}) as Record<
    string,
    string
  >;
}

describe("API Client cookie credentials and CSRF", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = mockFetch;
    mockGetAccessToken.mockResolvedValue("abc123");
    mockRefreshSession.mockResolvedValue(null);
    mockFetch.mockResolvedValue(successResponse());
    document.cookie = "edu_csrf=csrf-cookie-value; path=/";
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.cookie =
      "edu_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    vi.restoreAllMocks();
  });

  it("sends cookie credentials on every request", async () => {
    const { apiClient } = await import("./api-client");

    await apiClient("/me");

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("echoes the CSRF cookie in the header on mutating requests", async () => {
    const { apiClient } = await import("./api-client");

    await apiClient("/users", { method: "POST", body: { a: 1 } });

    expect(requestHeaders(0)["x-csrf-token"]).toBe("csrf-cookie-value");
  });

  it("does not declare an empty logout request as JSON, and retains CSRF", async () => {
    const { apiClient } = await import("./api-client");
    await apiClient("/auth/logout", { method: "POST" });
    expect(requestHeaders(0)["Content-Type"]).toBeUndefined();
    expect(requestHeaders(0)["x-csrf-token"]).toBe("csrf-cookie-value");
    expect(mockFetch.mock.calls[0]?.[1]?.body).toBeUndefined();
  });

  it("declares a supplied JSON body including null as JSON", async () => {
    const { apiClient } = await import("./api-client");
    await apiClient("/example", { method: "POST", body: null });
    expect(requestHeaders(0)["Content-Type"]).toBe("application/json");
    expect(mockFetch.mock.calls[0]?.[1]?.body).toBe("null");
  });

  it("omits the CSRF header on GET requests", async () => {
    const { apiClient } = await import("./api-client");

    await apiClient("/users");

    expect(requestHeaders(0)["x-csrf-token"]).toBeUndefined();
  });

  it("omits the CSRF header when the cookie is absent", async () => {
    document.cookie =
      "edu_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    const { apiClient } = await import("./api-client");

    await apiClient("/users", { method: "POST", body: { a: 1 } });

    expect(requestHeaders(0)["x-csrf-token"]).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Single-flight refresh policy (PHASE 2 PROMPT 5)
// ---------------------------------------------------------------------------

describe("API Client refresh policy", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.fetch = mockFetch;
    mockGetAccessToken.mockResolvedValue("stale-token");
    mockRefreshSession.mockResolvedValue({
      accessToken: "fresh-token",
      expiresIn: 900,
      userId: "user-1",
      email: "a@b.c",
      source: "local",
    });
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("refreshes once and retries with the new token on a refreshable 401", async () => {
    // Mirrors production: the refresh helper stores the new token in memory,
    // and getAccessToken() reads it back on the retry.
    mockRefreshSession.mockImplementation(async () => {
      mockGetAccessToken.mockResolvedValue("fresh-token");
      return {
        accessToken: "fresh-token",
        expiresIn: 900,
        userId: "user-1",
        email: "a@b.c",
        source: "local",
      };
    });
    mockFetch
      .mockResolvedValueOnce(errorResponse(401, "AUTH_TOKEN_EXPIRED"))
      .mockResolvedValueOnce(successResponse({ ok: true }));

    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).resolves.toEqual({ ok: true });

    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(requestHeaders(0)["Authorization"]).toBe("Bearer stale-token");
    // The retry carries the refreshed token, not the stale one.
    expect(requestHeaders(1)["Authorization"]).toBe("Bearer fresh-token");
  });

  it("propagates the original 401 when no session can be refreshed", async () => {
    mockRefreshSession.mockResolvedValue(null);
    mockFetch.mockResolvedValue(
      errorResponse(401, "AUTH_MISSING_TOKEN", "No token"),
    );

    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).rejects.toMatchObject({
      status: 401,
      code: "AUTH_MISSING_TOKEN",
    });
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, "FORBIDDEN"],
    [409, "CONFLICT"],
    [422, "VALIDATION_ERROR"],
    [429, "AUTH_RATE_LIMITED"],
    [500, "INTERNAL_ERROR"],
  ])("never refreshes on %s responses", async (status, code) => {
    mockFetch.mockResolvedValue(errorResponse(status, code));

    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).rejects.toMatchObject({ status, code });

    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it.each(["POST", "PATCH", "PUT", "DELETE"] as const)(
    "does not replay %s after a successful session refresh",
    async (method) => {
      mockRefreshSession.mockImplementation(async () => {
        mockGetAccessToken.mockResolvedValue("fresh-token");
        return {
          accessToken: "fresh-token",
          expiresIn: 900,
          userId: "user-1",
          email: "a@b.c",
          source: "local",
        };
      });
      mockFetch.mockResolvedValueOnce(errorResponse(401, "AUTH_TOKEN_EXPIRED"));
      const { apiClient } = await import("./api-client");

      await expect(
        apiClient("/stateful-action", {
          method,
          body: { value: "once" },
        }),
      ).rejects.toMatchObject({
        status: 401,
        code: "AUTH_TOKEN_EXPIRED",
      });

      expect(mockRefreshSession).toHaveBeenCalledTimes(1);
      expect(mockFetch).toHaveBeenCalledTimes(1);
    },
  );

  it("does not retry a state-changing request after a network timeout", async () => {
    let serverSideEffects = 0;
    mockFetch.mockImplementationOnce(async () => {
      // The server committed the mutation, then the response was lost.
      serverSideEffects += 1;
      throw new TypeError("network timeout");
    });
    const { apiClient } = await import("./api-client");

    await expect(
      apiClient("/stateful-action", {
        method: "POST",
        body: { value: "once" },
      }),
    ).rejects.toMatchObject({
      name: "TypeError",
      message: "network timeout",
    });

    expect(serverSideEffects).toBe(1);
    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("preserves a bounded Retry-After hint for safe 429 guidance", async () => {
    mockFetch.mockResolvedValue(
      errorResponse(429, "AUTH_RATE_LIMITED", "private backend text", "7"),
    );
    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).rejects.toMatchObject({
      status: 429,
      retryAfterSeconds: 7,
    });
    expect(mockRefreshSession).not.toHaveBeenCalled();
  });

  it("never refreshes on a 401 whose code is not in the refreshable set", async () => {
    mockFetch.mockResolvedValue(errorResponse(401, "AUTH_SIGNATURE_INVALID"));

    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).rejects.toMatchObject({
      status: 401,
      code: "AUTH_SIGNATURE_INVALID",
    });

    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("never refreshes the refresh endpoint itself (no recursion)", async () => {
    mockFetch.mockResolvedValue(errorResponse(401, "SESSION_EXPIRED"));

    const { apiClient } = await import("./api-client");

    await expect(apiClient("/auth/refresh", { method: "POST" })).rejects
      .toMatchObject({ status: 401, code: "SESSION_EXPIRED" });

    expect(mockRefreshSession).not.toHaveBeenCalled();
  });

  it("never refreshes the logout endpoint (no session revival)", async () => {
    mockFetch.mockResolvedValue(errorResponse(401, "SESSION_EXPIRED"));

    const { apiClient } = await import("./api-client");

    await expect(apiClient("/auth/logout", { method: "POST" })).rejects
      .toMatchObject({ status: 401, code: "SESSION_EXPIRED" });

    expect(mockRefreshSession).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("gives up after exactly one retry when the retry also fails", async () => {
    mockFetch
      .mockResolvedValueOnce(errorResponse(401, "AUTH_TOKEN_EXPIRED"))
      .mockResolvedValueOnce(errorResponse(401, "SESSION_EXPIRED"));

    const { apiClient } = await import("./api-client");

    await expect(apiClient("/me")).rejects.toMatchObject({
      status: 401,
      code: "SESSION_EXPIRED",
    });

    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("downloads binary data through the authenticated API client", async () => {
    mockGetAccessToken.mockResolvedValue("access-token");
    const blob = new Blob(["csv-data"], { type: "text/csv" });
    mockFetch.mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name: string) => (name === "Content-Disposition" ? 'attachment; filename="attendance.csv"' : null) },
      blob: () => Promise.resolve(blob),
    });
    const { apiDownload } = await import("./api-client");
    const controller = new AbortController();

    const result = await apiDownload("/api/v2/reports/attendance/export", {
      signal: controller.signal,
    });

    expect(result.blob).toBe(blob);
    expect(result.contentDisposition).toBe('attachment; filename="attendance.csv"');
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v2/reports/attendance/export"),
      expect.objectContaining({
        credentials: "include",
        signal: controller.signal,
        headers: expect.objectContaining({ Authorization: "Bearer access-token" }),
      }),
    );
  });

  it("preserves structured export errors for the UI", async () => {
    mockFetch.mockResolvedValue(errorResponse(413, "EXPORT_TOO_LARGE"));
    const { apiDownload } = await import("./api-client");

    await expect(apiDownload("/api/v2/reports/attendance/export")).rejects.toMatchObject({
      status: 413,
      code: "EXPORT_TOO_LARGE",
    });
    expect(mockRefreshSession).not.toHaveBeenCalled();
  });
});
