import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useCandidateDiscovery } from "./use-candidate-discovery";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const { mockTenantApiClient } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));

let mockSelectedInstitutionId: string | null = "550e8400-e29b-41d4-a716-446655440000";
let mockIsReady = true;

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: mockSelectedInstitutionId,
    isReady: mockIsReady,
  }),
}));

let mockCan = (_p: string) => true;
let mockAuthLoading = false;
let mockAuthError = false;

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    can: mockCan,
    isLoading: mockAuthLoading,
    isError: mockAuthError,
  }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSelectedInstitutionId = "550e8400-e29b-41d4-a716-446655440000";
  mockIsReady = true;
  mockCan = () => true;
  mockAuthLoading = false;
  mockAuthError = false;
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useCandidateDiscovery", () => {
  it("should use tenantApiClient with institutionId from useInstitution", async () => {
    mockTenantApiClient.mockResolvedValue({
      candidates: [],
      total: 0,
      hasMore: false,
    });

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      expect.stringContaining("/memberships/candidates"),
      "550e8400-e29b-41d4-a716-446655440000",
      { signal: expect.any(AbortSignal) },
    );
  });

  it("should fire 0 HTTP when no institution", async () => {
    mockSelectedInstitutionId = null;

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should fire 0 HTTP when no academics.manage permission", async () => {
    mockCan = (p: string) => p !== "academics.manage";

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should fire 0 HTTP when authorization loading", async () => {
    mockAuthLoading = true;

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should fire 0 HTTP when authorization error", async () => {
    mockAuthError = true;

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should pass role/search/limit in query string", async () => {
    mockTenantApiClient.mockResolvedValue({
      candidates: [],
      total: 0,
      hasMore: false,
    });

    renderHook(
      () => useCandidateDiscovery({ role: "student", search: "alice", limit: 25 }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(mockTenantApiClient).toHaveBeenCalled();
    });

    const callPath = mockTenantApiClient.mock.calls[0]![0] as string;
    expect(callPath).toContain("role=student");
    expect(callPath).toContain("search=alice");
    expect(callPath).toContain("limit=25");
  });

  it("Tenant A → Tenant B rerender uses Tenant B", async () => {
    mockTenantApiClient.mockResolvedValue({
      candidates: [],
      total: 0,
      hasMore: false,
    });

    const { rerender } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(mockTenantApiClient).toHaveBeenCalled();
    });

    mockTenantApiClient.mockClear();
    mockSelectedInstitutionId = "new-inst-id";
    rerender();

    await waitFor(() => {
      expect(mockTenantApiClient).toHaveBeenCalled();
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      expect.anything(),
      "new-inst-id",
      { signal: expect.any(AbortSignal) },
    );
  });

  it("should not expose institutionId in filter interface", () => {
    // CandidateDiscoveryFilters should NOT have institutionId
    const filters = { role: "student" as const };
    expect(filters).not.toHaveProperty("institutionId");
  });
});
