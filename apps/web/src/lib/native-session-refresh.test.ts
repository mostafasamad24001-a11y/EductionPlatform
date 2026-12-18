import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => true },
}));

const mockFetch = vi.fn();
const CSRF_TOKEN = "native-csrf-token-value-with-more-than-32-characters";
const ROTATED_CSRF_TOKEN =
  "rotated-native-csrf-token-value-with-more-than-32-characters";

function jsonResponse(payload: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(payload),
  };
}

describe("native cookie session refresh", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv("VITE_AUTH_MODE", "local");
    vi.stubEnv("VITE_API_BASE_URL", "https://api.example.test/api/v1");
    vi.stubGlobal("fetch", mockFetch);
    mockFetch.mockReset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("bootstraps CSRF, restores the canonical cookie session, and keeps tokens in memory", async () => {
    mockFetch
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { csrfToken: CSRF_TOKEN } }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          success: true,
          data: {
            accessToken: "memory-only-access-token",
            csrfToken: ROTATED_CSRF_TOKEN,
            email: "admin@education-template.local",
            expiresIn: 900,
            source: "local",
            userId: "10000000-0000-4000-8000-000000000001",
          },
        }),
      );

    const { refreshSessionOnce } = await import("./session-refresh");
    const { csrfHeaders } = await import("./csrf");
    const { readLocalToken } = await import("./local-auth");
    const session = await refreshSessionOnce();

    expect(session?.accessToken).toBe("memory-only-access-token");
    expect(readLocalToken()).toBe("memory-only-access-token");
    expect(mockFetch).toHaveBeenCalledTimes(2);

    const [csrfUrl, csrfInit] = mockFetch.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(csrfUrl).toBe("https://api.example.test/api/v1/auth/csrf");
    expect(csrfInit.method).toBe("GET");
    expect(csrfInit.credentials).toBe("include");
    expect(csrfInit.cache).toBe("no-store");

    const [refreshUrl, refreshInit] = mockFetch.mock.calls[1] as [
      string,
      RequestInit,
    ];
    expect(refreshUrl).toBe("https://api.example.test/api/v1/auth/refresh");
    expect(refreshInit.method).toBe("POST");
    expect(refreshInit.credentials).toBe("include");
    expect((refreshInit.headers as Record<string, string>)["x-csrf-token"]).toBe(
      CSRF_TOKEN,
    );
    expect(csrfHeaders()).toEqual({
      "x-csrf-token": ROTATED_CSRF_TOKEN,
    });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it("shares a CSRF bootstrap request between concurrent callers", async () => {
    let release: (value: unknown) => void = () => {};
    mockFetch.mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );

    const { bootstrapNativeCsrfToken } = await import("./csrf");
    const first = bootstrapNativeCsrfToken();
    const second = bootstrapNativeCsrfToken();
    await Promise.resolve();
    expect(mockFetch).toHaveBeenCalledTimes(1);

    release(jsonResponse({ success: true, data: { csrfToken: CSRF_TOKEN } }));
    await expect(Promise.all([first, second])).resolves.toEqual([
      CSRF_TOKEN,
      CSRF_TOKEN,
    ]);
  });
});
