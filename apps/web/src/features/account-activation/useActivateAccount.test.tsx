import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useActivateAccount } from "./useActivateAccount";
import type { ActivateAccountResponse } from "@education-template/shared";

// ---------------------------------------------------------------------------
// Mock apiClient — module-level, NO per-test restore
// ---------------------------------------------------------------------------

const { mockApiClient } = vi.hoisted(() => ({
  mockApiClient: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: (...args: unknown[]) => mockApiClient(...args),
}));

// ---------------------------------------------------------------------------
// createDeferred helper — deterministic, no setTimeout, no fake timers
// ---------------------------------------------------------------------------

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;

  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return {
    promise,
    resolve,
    reject,
  };
}

// ---------------------------------------------------------------------------
// Fresh QueryClient per test — no shared cache, no global reuse
// ---------------------------------------------------------------------------

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
      mutations: {
        retry: false,
        gcTime: 0,
      },
    },
  });

  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

// No afterEach — module mocks stay mocked for the entire test module.
// vi.clearAllMocks in beforeEach is sufficient.

describe("useActivateAccount", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    // intentionally empty — vi.restoreAllMocks() was causing
    // result.current to become null between tests by
    // deregistering module-level mock spies.
  });

  // -------------------------------------------------------------------------
  // cALLS POST /account/activate WITH TOKEN
  // -------------------------------------------------------------------------

  it("calls POST /account/activate with token", async () => {
    mockApiClient.mockResolvedValue({
      user: { id: "u1", email: "a@b.com", status: "active" },
      membership: { id: "m1", status: "active" },
    });

    const { result } = renderHook(() => useActivateAccount(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({ token: "test-token-123" });
    });

    expect(mockApiClient).toHaveBeenCalledWith("/account/activate", {
      method: "POST",
      body: { token: "test-token-123" },
    });
  });

  // -------------------------------------------------------------------------
  // RETURNS SUCCESS RESULT ON 200
  // -------------------------------------------------------------------------

  it("returns success result on 200", async () => {
    const responseData = {
      user: { id: "u1", email: "a@b.com", status: "active" },
      membership: { id: "m1", status: "active" },
    };
    mockApiClient.mockResolvedValue(responseData);

    const { result } = renderHook(() => useActivateAccount(), {
      wrapper: createWrapper(),
    });

    let response;
    await act(async () => {
      response = await result.current.mutateAsync({ token: "tok" });
    });

    expect(response).toEqual({ status: "success", data: responseData });
  });

  // -------------------------------------------------------------------------
  // RETURNS ERROR RESULT ON ApiClientError
  // -------------------------------------------------------------------------

  it("returns error result on ApiClientError", async () => {
    const error = {
      code: "INVITATION_EXPIRED",
      message: "Expired",
      status: 400,
    };
    mockApiClient.mockRejectedValue(error);

    const { result } = renderHook(() => useActivateAccount(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ token: "tok" }),
      ).rejects.toMatchObject({
        code: "INVITATION_EXPIRED",
        message: "Expired",
      });
    });
  });

  // -------------------------------------------------------------------------
  // RE-THROWS NON-ApiClientError
  // -------------------------------------------------------------------------

  it("re-throws non-ApiClientError", async () => {
    mockApiClient.mockRejectedValue(new Error("Network failure"));

    const { result } = renderHook(() => useActivateAccount(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await expect(
        result.current.mutateAsync({ token: "tok" }),
      ).rejects.toMatchObject({
        name: "Error",
        message: "Network failure",
      });
    });
  });

  // -------------------------------------------------------------------------
  // FIX isPending — using mutate() + deferred promise (NOT mutateAsync)
  // -------------------------------------------------------------------------

  it("sets isPending to true while mutation is in flight", async () => {
    const deferred = createDeferred<ActivateAccountResponse>();

    mockApiClient.mockReturnValue(deferred.promise);

    const { result } = renderHook(() => useActivateAccount(), {
      wrapper: createWrapper(),
    });

    act(() => {
      result.current.mutate({ token: "tok" });
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(true);
    });

    // Resolve the deferred promise to complete the mutation
    await act(async () => {
      deferred.resolve({
        user: {
          id: "550e8400-e29b-41d4-a716-446655440000",
          email: "a@b.com",
          status: "active",
        },
        membership: {
          id: "660e8400-e29b-41d4-a716-446655440001",
          status: "active",
        },
      });
      await deferred.promise;
    });

    await waitFor(() => {
      expect(result.current.isPending).toBe(false);
      expect(result.current.isSuccess).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // FIX isSuccess — using mutate() with resolved mock
  // -------------------------------------------------------------------------

  it("sets isSuccess after successful mutation", async () => {
    const responseData = {
      user: { id: "u1", email: "a@b.com", status: "active" },
      membership: { id: "m1", status: "active" },
    };
    mockApiClient.mockResolvedValue(responseData);

    const { result } = renderHook(() => useActivateAccount(), {
      wrapper: createWrapper(),
    });

    act(() => {
      result.current.mutate({ token: "tok" });
    });

    await waitFor(() => {
      expect(result.current.isSuccess).toBe(true);
    });

    // After success, pending should be false and error null
    expect(result.current.isPending).toBe(false);
    expect(result.current.error).toBeNull();
  });

  // -------------------------------------------------------------------------
  // FIX isError — using mutate() with rejected mock (no unhandled rejection)
  // -------------------------------------------------------------------------

  it("sets isError after failed mutation", async () => {
    const error = {
      code: "INVITATION_REVOKED",
      message: "Revoked",
      status: 403,
    };
    mockApiClient.mockRejectedValue(error);

    const { result } = renderHook(() => useActivateAccount(), {
      wrapper: createWrapper(),
    });

    act(() => {
      result.current.mutate({ token: "tok" });
    });

    await waitFor(() => {
      expect(result.current.isError).toBe(true);
    });

    // After error, pending should be false and error present
    expect(result.current.isPending).toBe(false);
    expect(result.current.error).toBeTruthy();
  });
});