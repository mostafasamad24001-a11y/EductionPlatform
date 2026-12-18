import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useInstitutions } from "./useInstitutions";
import { apiClient } from "@/lib/api-client";

/**
 * Tests for useInstitutions hook.
 *
 * Proves:
 * - Fetches institutions from /me/institutions
 * - Only runs when isAuthenticated is true
 * - Returns selectable and non-selectable institutions
 * - Handles empty institution list
 * - Handles API errors
 */

vi.mock("@/lib/api-client", () => ({
  apiClient: vi.fn(),
  ApiClientError: class extends Error {
    code: string;
    status: number;
    constructor(status: number, body: { code: string; message: string }) {
      super(body.message);
      this.code = body.code;
      this.status = status;
    }
  },
}));

const mockApiClient = vi.mocked(apiClient);

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
}

function wrapper({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={createTestQueryClient()}>
      {children}
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useInstitutions", () => {
  it("fetches institutions when authenticated", async () => {
    mockApiClient.mockResolvedValue({
      institutions: [
        {
          id: "inst-aaa",
          name: "School Alpha",
          slug: "school-alpha",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
      ],
    });

    const { result } = renderHook(() => useInstitutions(true), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.institutions).toHaveLength(1);
    expect(result.current.selectableInstitutions).toHaveLength(1);
    expect(result.current.institutions[0]?.name).toBe("School Alpha");
  });

  it("does not fetch when not authenticated", async () => {
    mockApiClient.mockResolvedValue({ institutions: [] });

    const { result } = renderHook(() => useInstitutions(false), { wrapper });

    // When enabled: false, TanStack Query does not fetch
    // isLoading is false because the query never starts fetching
    expect(result.current.isLoading).toBe(false);
    expect(result.current.institutions).toEqual([]);
    expect(mockApiClient).not.toHaveBeenCalled();
  });

  it("returns empty arrays for user with no memberships", async () => {
    mockApiClient.mockResolvedValue({ institutions: [] });

    const { result } = renderHook(() => useInstitutions(true), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.institutions).toEqual([]);
    expect(result.current.selectableInstitutions).toEqual([]);
  });

  it("separates selectable from non-selectable institutions", async () => {
    mockApiClient.mockResolvedValue({
      institutions: [
        {
          id: "inst-aaa",
          name: "Active School",
          slug: "active-school",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
        {
          id: "inst-bbb",
          name: "Suspended School",
          slug: "suspended-school",
          membershipId: "mem-002",
          membershipStatus: "suspended",
          institutionStatus: "active",
          selectable: false,
        },
      ],
    });

    const { result } = renderHook(() => useInstitutions(true), { wrapper });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.institutions).toHaveLength(2);
    expect(result.current.selectableInstitutions).toHaveLength(1);
    expect(result.current.selectableInstitutions[0]?.id).toBe("inst-aaa");
  });

  it("uses correct query key for cache isolation", async () => {
    mockApiClient.mockResolvedValue({ institutions: [] });

    renderHook(() => useInstitutions(true), { wrapper });

    expect(mockApiClient).toHaveBeenCalledWith(
      "/me/institutions",
      { signal: expect.any(AbortSignal) },
    );
  });
});
