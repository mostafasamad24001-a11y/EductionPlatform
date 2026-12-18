import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useCreateInvitation } from "./useCreateInvitation";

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

describe("useCreateInvitation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls POST /invitations with correct body and institution", async () => {
    const responseData = {
      user: {
        id: "u1",
        email: "new@test.com",
        displayName: "New User",
        status: "invited",
      },
      membership: { id: "m1", status: "invited" },
      invitation: {
        id: "inv-1",
        expiresAt: "2026-01-01T00:00:00Z",
        token: "raw-token-123",
      },
    };
    mockTenantApiClient.mockResolvedValue(responseData);

    const { result } = renderHook(() => useCreateInvitation("inst-1"), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        email: "new@test.com",
        displayName: "New User",
        roleKeys: ["student"],
      });
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/invitations",
      "inst-1",
      {
        method: "POST",
        body: {
          email: "new@test.com",
          displayName: "New User",
          roleKeys: ["student"],
        },
      },
    );
  });

  it("does not include institutionId in request body", async () => {
    mockTenantApiClient.mockResolvedValue({
      user: { id: "u1", email: "a@b.com", displayName: null, status: "invited" },
      membership: { id: "m1", status: "invited" },
      invitation: { id: "inv-1", expiresAt: "2026-01-01T00:00:00Z", token: "tok" },
    });

    const { result } = renderHook(() => useCreateInvitation("inst-1"), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        email: "a@b.com",
        roleKeys: ["teacher"],
      });
    });

    const callArgs = mockTenantApiClient.mock.calls[0] as unknown[];
    const body = (callArgs[2] as Record<string, unknown>)?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty("institutionId");
    expect(body).not.toHaveProperty("applicationUserId");
    expect(body).not.toHaveProperty("membershipId");
  });
});
