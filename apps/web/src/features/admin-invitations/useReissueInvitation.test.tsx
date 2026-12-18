import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useReissueInvitation } from "./useReissueInvitation";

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

describe("useReissueInvitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls POST /invitations/:id/reissue with correct institution", async () => {
    const responseData = {
      invitation: {
        id: "inv-new",
        token: "new-token-456",
        expiresAt: "2026-01-01T00:00:00Z",
      },
    };
    mockTenantApiClient.mockResolvedValue(responseData);

    const { result } = renderHook(() => useReissueInvitation("inst-1"), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync("inv-123");
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/invitations/inv-123/reissue",
      "inst-1",
      { method: "POST" },
    );
  });

  it("returns new raw token in response", async () => {
    mockTenantApiClient.mockResolvedValue({
      invitation: {
        id: "inv-new",
        token: "new-token-789",
        expiresAt: "2026-01-01T00:00:00Z",
      },
    });

    const { result } = renderHook(() => useReissueInvitation("inst-1"), {
      wrapper: createWrapper(),
    });

    let response: Awaited<ReturnType<typeof result.current.mutateAsync>>;
    await act(async () => {
      response = await result.current.mutateAsync("inv-123");
    });

    expect(response!.invitation.token).toBe("new-token-789");
  });
});
