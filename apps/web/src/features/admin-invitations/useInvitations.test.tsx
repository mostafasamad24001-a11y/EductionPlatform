import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const mocks = vi.hoisted(() => ({
  tenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: mocks.tenantApiClient,
}));

import { useInvitations } from "./useInvitations";
import { invitationKeys } from "./invitation-keys";

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

interface CapturedCall {
  path: string;
  institutionId: string;
  options: { signal?: AbortSignal };
}

function captured(): CapturedCall {
  const call = mocks.tenantApiClient.mock.calls.at(-1);
  if (!call) throw new Error("tenantApiClient was never called");
  return { path: call[0], institutionId: call[1], options: call[2] ?? {} };
}

describe("useInvitations — AbortSignal forwarding (Prompt 8)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    // Never-resolving fetch keeps the query in flight for cancellation checks.
    mocks.tenantApiClient.mockReturnValue(new Promise(() => {}));
  });

  it("passes a live AbortSignal from TanStack into the request", async () => {
    renderHook(() => useInvitations("inst-a"), { wrapper });

    await waitFor(() => {
      expect(mocks.tenantApiClient).toHaveBeenCalledTimes(1);
    });

    const call = captured();
    expect(call.path).toBe("/invitations");
    expect(call.institutionId).toBe("inst-a");
    expect(call.options.signal).toBeInstanceOf(AbortSignal);
    expect(call.options.signal?.aborted).toBe(false);
  });

  it("uses the invitationKeys factory (tenant-scoped canonical key)", async () => {
    const { result } = renderHook(() => useInvitations("inst-a"), { wrapper });

    await waitFor(() => {
      expect(mocks.tenantApiClient).toHaveBeenCalledTimes(1);
    });

    expect(result.current.fetchStatus).toBe("fetching");
    const cached = queryClient.getQueryData(invitationKeys.list("inst-a"));
    expect(cached).toBeUndefined(); // still in flight — key exists in cache, data pending
    expect(
      queryClient.getQueryCache().find({ queryKey: invitationKeys.list("inst-a") }),
    ).toBeDefined();
  });

  it("aborting the query cancels the in-flight request signal", async () => {
    renderHook(() => useInvitations("inst-a"), { wrapper });

    await waitFor(() => {
      expect(mocks.tenantApiClient).toHaveBeenCalledTimes(1);
    });
    const signal = captured().options.signal;
    expect(signal?.aborted).toBe(false);

    await act(async () => {
      await queryClient.cancelQueries({ queryKey: invitationKeys.list("inst-a") });
    });

    expect(signal?.aborted).toBe(true);
  });

  it("disabled without an institution — zero requests (enabled gate)", async () => {
    renderHook(() => useInvitations(null), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(mocks.tenantApiClient).not.toHaveBeenCalled();
  });
});
