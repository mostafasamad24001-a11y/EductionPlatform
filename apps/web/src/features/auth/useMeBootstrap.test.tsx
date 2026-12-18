import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useMeBootstrap } from "./useMeBootstrap";

// ---------------------------------------------------------------------------
// Mock apiClient
// ---------------------------------------------------------------------------

const { mockApiClient } = vi.hoisted(() => ({
  mockApiClient: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: (...args: unknown[]) => mockApiClient(...args),
  ApiClientError: class MockApiClientError extends Error {
    code: string;
    status: number;
    constructor(status: number, body: { code: string; message: string }) {
      super(body.message);
      this.code = body.code;
      this.status = status;
      this.name = "ApiClientError";
    }
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
    },
  });
}

function createWrapper() {
  const queryClient = createTestQueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useMeBootstrap", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not fetch when not authenticated", () => {
    const { result } = renderHook(() => useMeBootstrap(false), {
      wrapper: createWrapper(),
    });

    expect(result.current.isLoading).toBe(false);
    expect(result.current.applicationUser).toBeNull();
    expect(mockApiClient).not.toHaveBeenCalled();
  });

  it("fetches /me when authenticated and returns user data", async () => {
    mockApiClient.mockResolvedValue({
      user: {
        id: "user-1",
        email: "test@example.com",
        displayName: "Test User",
        preferredLanguage: "en",
        status: "active",
      },
    });

    const { result } = renderHook(() => useMeBootstrap(true), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.applicationUser).toEqual({
      id: "user-1",
      email: "test@example.com",
      displayName: "Test User",
      preferredLanguage: "en",
      status: "active",
    });
    expect(result.current.isBlocked).toBe(false);
    expect(result.current.blockedState).toBeNull();
  });

  it("handles ACCOUNT_NOT_LINKED as blocked state", async () => {
    mockApiClient.mockRejectedValue(
      Object.assign(new Error("Account not provisioned"), {
        code: "ACCOUNT_NOT_LINKED",
        status: 401,
      }),
    );

    const { result } = renderHook(() => useMeBootstrap(true), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isBlocked).toBe(true);
    expect(result.current.blockedState).toBe("not_linked");
    expect(result.current.applicationUser).toBeNull();
  });

  it("handles ACCOUNT_SUSPENDED as blocked state", async () => {
    mockApiClient.mockRejectedValue(
      Object.assign(new Error("Account suspended"), {
        code: "ACCOUNT_SUSPENDED",
        status: 403,
      }),
    );

    const { result } = renderHook(() => useMeBootstrap(true), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isBlocked).toBe(true);
    expect(result.current.blockedState).toBe("suspended");
  });

  it("handles ACCOUNT_DEACTIVATED as blocked state", async () => {
    mockApiClient.mockRejectedValue(
      Object.assign(new Error("Account deactivated"), {
        code: "ACCOUNT_DEACTIVATED",
        status: 403,
      }),
    );

    const { result } = renderHook(() => useMeBootstrap(true), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isBlocked).toBe(true);
    expect(result.current.blockedState).toBe("deactivated");
  });

  it("handles ACCOUNT_INVITED as blocked state", async () => {
    mockApiClient.mockRejectedValue(
      Object.assign(new Error("Account invited"), {
        code: "ACCOUNT_INVITED",
        status: 403,
      }),
    );

    const { result } = renderHook(() => useMeBootstrap(true), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.isBlocked).toBe(true);
    expect(result.current.blockedState).toBe("invited");
  });

  it("does not retry on permanent error states", async () => {
    mockApiClient.mockRejectedValue(
      Object.assign(new Error("Suspended"), {
        code: "ACCOUNT_SUSPENDED",
        status: 403,
      }),
    );

    renderHook(() => useMeBootstrap(true), {
      wrapper: createWrapper(),
    });

    // Wait for the query to settle
    await new Promise((r) => setTimeout(r, 100));

    // Should only be called once (no retries)
    expect(mockApiClient).toHaveBeenCalledTimes(1);
  });
});
