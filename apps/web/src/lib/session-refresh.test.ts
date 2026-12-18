import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * Single-flight session refresh (PHASE 2 PROMPT 5).
 *
 * Proves: one shared in-flight rotation for concurrent callers, memory-only
 * token storage, cookie credentials + CSRF echo, and fail-closed null on
 * every failure path (status, envelope, network).
 */

const mockFetch = vi.fn();

const REFRESH_DATA = {
  accessToken: "fresh-access-token",
  expiresIn: 900,
  userId: "10000000-0000-4000-8000-000000000001",
  email: "admin@education-template.local",
  source: "local",
};

function jsonResponse(payload: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(payload),
  };
}

describe("refreshSessionOnce", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    vi.clearAllMocks();
    globalThis.fetch = mockFetch;
    document.cookie = "edu_csrf=csrf-value; path=/";
    const { clearLocalSession } = await import("./local-auth");
    clearLocalSession();
    mockFetch.mockResolvedValue(
      jsonResponse({ success: true, data: REFRESH_DATA }),
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    document.cookie =
      "edu_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    vi.restoreAllMocks();
  });

  it("posts to the canonical refresh endpoint with cookie credentials", async () => {
    const { refreshSessionOnce } = await import("./session-refresh");

    await refreshSessionOnce();

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("http://localhost:3001/api/v1/auth/refresh");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect((init.headers as Record<string, string>)["x-csrf-token"]).toBe(
      "csrf-value",
    );
    expect((init.headers as Record<string, string>)["Content-Type"]).toBeUndefined();
  });

  it("skips the request when the CSRF cookie is absent", async () => {
    document.cookie =
      "edu_csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    const { refreshSessionOnce } = await import("./session-refresh");

    await expect(refreshSessionOnce()).resolves.toBeNull();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("stores the refreshed access token in memory only", async () => {
    const { refreshSessionOnce } = await import("./session-refresh");
    const { readLocalToken } = await import("./local-auth");

    const data = await refreshSessionOnce();

    expect(data).toEqual(REFRESH_DATA);
    expect(readLocalToken()).toBe("fresh-access-token");
    expect(window.localStorage.length).toBe(0);
  });

  it("shares one in-flight rotation across concurrent callers", async () => {
    let release: (value: unknown) => void = () => {};
    mockFetch.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const { refreshSessionOnce } = await import("./session-refresh");

    const first = refreshSessionOnce();
    const second = refreshSessionOnce();
    const third = refreshSessionOnce();

    expect(mockFetch).toHaveBeenCalledTimes(1);

    release(jsonResponse({ success: true, data: REFRESH_DATA }));

    const results = await Promise.all([first, second, third]);
    expect(results[0]).toEqual(REFRESH_DATA);
    expect(results[1]).toEqual(REFRESH_DATA);
    expect(results[2]).toEqual(REFRESH_DATA);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("starts a new rotation after the previous one settles", async () => {
    const { refreshSessionOnce } = await import("./session-refresh");

    await refreshSessionOnce();
    await refreshSessionOnce();

    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("resolves null when the endpoint answers with a non-2xx status", async () => {
    mockFetch.mockResolvedValue(
      jsonResponse(
        {
          success: false,
          error: { code: "SESSION_EXPIRED", message: "expired" },
        },
        401,
      ),
    );

    const { refreshSessionOnce } = await import("./session-refresh");

    await expect(refreshSessionOnce()).resolves.toBeNull();
  });

  it("resolves null when the payload is not a session", async () => {
    mockFetch.mockResolvedValue(jsonResponse({ success: false }));

    const { refreshSessionOnce } = await import("./session-refresh");

    await expect(refreshSessionOnce()).resolves.toBeNull();
  });

  it("resolves null and stores nothing when the network fails", async () => {
    mockFetch.mockRejectedValue(new TypeError("offline"));
    const { refreshSessionOnce } = await import("./session-refresh");
    const { readLocalToken } = await import("./local-auth");

    await expect(refreshSessionOnce()).resolves.toBeNull();
    expect(readLocalToken()).toBeNull();
  });

  it("rejects concurrent callers as a group when the request fails", async () => {
    mockFetch.mockRejectedValue(new TypeError("offline"));
    const { refreshSessionOnce } = await import("./session-refresh");

    const results = await Promise.all([
      refreshSessionOnce(),
      refreshSessionOnce(),
    ]);

    expect(results).toEqual([null, null]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("single-flights refreshes through the configured hosted auth provider", async () => {
    const { supabase } = await import("./supabase");
    let release: (result: never) => void = () => {};
    const pending = new Promise<never>((resolve) => {
      release = resolve;
    });
    const refreshSpy = vi
      .spyOn(supabase.auth, "refreshSession")
      .mockReturnValue(pending as never);
    const { refreshCurrentSessionOnce } = await import("./session-refresh");

    const first = refreshCurrentSessionOnce();
    const second = refreshCurrentSessionOnce();
    await vi.waitFor(() => {
      expect(refreshSpy).toHaveBeenCalledTimes(1);
    });

    release({
      data: { session: { access_token: "new-in-memory-access-token" } },
      error: null,
    } as never);

    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(refreshSpy).toHaveBeenCalledTimes(1);
  });
});
