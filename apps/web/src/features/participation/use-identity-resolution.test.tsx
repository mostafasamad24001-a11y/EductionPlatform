import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useIdentityResolution } from "./use-identity-resolution";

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

describe("useIdentityResolution", () => {
  it("should use tenantApiClient with institutionId from useInstitution", async () => {
    mockTenantApiClient.mockResolvedValue({
      identities: [
        { membershipId: "m1", displayName: "Alice", avatarUrl: null },
      ],
    });

    const { result } = renderHook(
      () => useIdentityResolution(["m1"]),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/memberships/resolve",
      "550e8400-e29b-41d4-a716-446655440000",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("should fire 0 HTTP when no institution", async () => {
    mockSelectedInstitutionId = null;

    const { result } = renderHook(
      () => useIdentityResolution(["m1"]),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should fire 0 HTTP when authorization loading", async () => {
    mockAuthLoading = true;

    const { result } = renderHook(
      () => useIdentityResolution(["m1"]),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should fire 0 HTTP when authorization error", async () => {
    mockAuthError = true;

    const { result } = renderHook(
      () => useIdentityResolution(["m1"]),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should fire 0 HTTP when no academics.read permission", async () => {
    mockCan = (p: string) => p !== "academics.read";

    const { result } = renderHook(
      () => useIdentityResolution(["m1"]),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should fire 0 HTTP when empty IDs", async () => {
    const { result } = renderHook(
      () => useIdentityResolution([]),
      { wrapper: createWrapper() },
    );

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("should normalize membership IDs for consistent cache keys", async () => {
    mockTenantApiClient.mockResolvedValue({ identities: [] });

    renderHook(
      () => useIdentityResolution(["m2", "m1"]),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(mockTenantApiClient).toHaveBeenCalled();
    });

    const callBody = mockTenantApiClient.mock.calls[0]![2] as { body: { membershipIds: string[] } };
    expect(callBody.body.membershipIds).toEqual(["m1", "m2"]);
  });

  it("Tenant A → Tenant B rerender uses Tenant B", async () => {
    mockTenantApiClient.mockResolvedValue({ identities: [] });

    const { rerender } = renderHook(
      () => useIdentityResolution(["m1"]),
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
      "/memberships/resolve",
      "new-inst-id",
      expect.anything(),
    );
  });

  it("should not allow component to inject institutionId", async () => {
    mockTenantApiClient.mockResolvedValue({ identities: [] });

    const { result } = renderHook(
      () => useIdentityResolution(["m1"]),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // The hook signature is (membershipIds: string[]) — no institutionId parameter
    expect(useIdentityResolution.length).toBe(1);
  });
});
