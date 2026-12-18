import { describe, it, expect, vi, beforeEach } from "vitest";
import { tenantApiClient } from "./tenant-request";

/**
 * Unit tests for tenant API client.
 *
 * Proves:
 * - X-Institution-Id header is added to requests
 * - Fails locally if institutionId is empty
 * - Institution resolved at request time
 * - Supports different HTTP methods
 */

// Mock the token boundary used by apiClient.
vi.mock("@/lib/auth-token", () => ({
  getAccessToken: vi.fn().mockResolvedValue("mock-access-token"),
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

function createSuccessResponse(data: unknown) {
  return new Response(
    JSON.stringify({ success: true, data }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  // Return a fresh Response for each fetch call to avoid body-already-read errors
  mockFetch.mockImplementation(() =>
    Promise.resolve(createSuccessResponse({ ok: true })),
  );
});

describe("tenantApiClient", () => {
  it("adds X-Institution-Id header to request", async () => {
    await tenantApiClient("/some-tenant-route", "inst-aaa");

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/some-tenant-route");
    const headers = options.headers as Record<string, string>;
    expect(headers["X-Institution-Id"]).toBe("inst-aaa");
  });

  it("adds Authorization header via apiClient", async () => {
    await tenantApiClient("/some-tenant-route", "inst-aaa");

    const [, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = options.headers as Record<string, string>;
    expect(headers["Authorization"]).toBeDefined();
    expect(headers["Authorization"]).toMatch(/^Bearer /);
  });

  it("fails locally if institutionId is empty string", async () => {
    await expect(
      tenantApiClient("/some-tenant-route", ""),
    ).rejects.toMatchObject({
      name: "Error",
      message: expect.stringContaining("institutionId is required"),
    });
  });

  it("fails locally if institutionId is whitespace only", async () => {
    await expect(
      tenantApiClient("/some-tenant-route", "   "),
    ).rejects.toMatchObject({
      name: "Error",
      message: expect.stringContaining("institutionId is required"),
    });
  });

  it("does not send X-Institution-Id: undefined", async () => {
    await tenantApiClient("/some-tenant-route", "inst-aaa");

    const [, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    const headers = options.headers as Record<string, string>;
    expect(headers["X-Institution-Id"]).not.toBe("undefined");
    expect(headers["X-Institution-Id"]).not.toBe("");
  });

  it("switches institution ID on subsequent calls", async () => {
    await tenantApiClient("/route", "inst-aaa");
    await tenantApiClient("/route", "inst-bbb");

    const firstHeaders = mockFetch.mock.calls[0]?.[1]?.headers as Record<string, string>;
    const secondHeaders = mockFetch.mock.calls[1]?.[1]?.headers as Record<string, string>;

    expect(firstHeaders["X-Institution-Id"]).toBe("inst-aaa");
    expect(secondHeaders["X-Institution-Id"]).toBe("inst-bbb");
  });

  it("supports POST method with body", async () => {
    await tenantApiClient("/some-route", "inst-aaa", {
      method: "POST",
      body: { name: "test" },
    });

    const [, options] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(options.method).toBe("POST");
    expect(options.body).toBe(JSON.stringify({ name: "test" }));
  });
});
