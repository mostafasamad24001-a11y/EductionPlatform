import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useRevokeInvitation } from "./useRevokeInvitation";

const { mockTenantApiClient } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useRevokeInvitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls DELETE /invitations/:id with correct institution", async () => {
    mockTenantApiClient.mockResolvedValue({ revoked: true });

    const { result } = renderHook(() => useRevokeInvitation("inst-1"), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync("inv-123");
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/invitations/inv-123",
      "inst-1",
      { method: "DELETE" },
    );
  });
});
