import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api-client";
import { useCreateInstitution } from "./use-create-institution";
import { platformAdminKeys } from "./platform-admin-keys";

// ---------------------------------------------------------------------------
// Identities + fixtures
// ---------------------------------------------------------------------------

const APP_USER = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const INST_ID = "11111111-1111-1111-1111-111111111111";

const INSTITUTION = {
  id: INST_ID,
  name: "Test Academy",
  slug: "test-academy",
  status: "active",
  defaultLanguage: "en",
  timezone: "UTC",
  createdAt: "2026-01-15T10:30:00.000Z",
  updatedAt: "2026-01-15T10:30:00.000Z",
  configReady: true,
};

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

const { mockApiClient } = vi.hoisted(() => ({ mockApiClient: vi.fn() }));

vi.mock("@/lib/api-client", () => ({
  apiClient: mockApiClient,
  ApiClientError: class ApiClientError extends Error {
    code: string;
    status: number;
    constructor(status: number, body: { code: string; message: string }) {
      super(body.message);
      this.name = "ApiClientError";
      this.code = body.code;
      this.status = status;
    }
  },
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    supabaseUser: { id: "user-1" },
    isInitializing: false,
    isPasswordRecovery: false,
  }),
}));

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({
    applicationUser: {
      id: APP_USER,
      email: "caller@test.example",
      displayName: "Caller",
      preferredLanguage: "en",
      status: "active",
    },
    isLoading: false,
    isBlocked: false,
    blockedState: null,
    refetch: vi.fn(),
  }),
}));

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  vi.clearAllMocks();
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 1–3: useCreateInstitution
// ═══════════════════════════════════════════════════════════════════════════
describe("useCreateInstitution", () => {
  it("1. success invalidates exactly the institutions root for the caller's identity", async () => {
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useCreateInstitution(), { wrapper });

    await result.current.mutateAsync({
      name: "Test Academy",
      slug: "test-academy",
    });

    expect(invalidateSpy).toHaveBeenCalledTimes(1);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: platformAdminKeys.institutionsRoot(APP_USER),
    });
  });

  it("2. posts the parsed payload with default language and timezone applied", async () => {
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    const { result } = renderHook(() => useCreateInstitution(), { wrapper });

    await result.current.mutateAsync({
      name: "  Test Academy  ",
      slug: " test-academy ",
    });

    expect(mockApiClient).toHaveBeenCalledTimes(1);
    expect(mockApiClient).toHaveBeenCalledWith("/platform/institutions", {
      method: "POST",
      body: {
        name: "Test Academy",
        slug: "test-academy",
        defaultLanguage: "en",
        timezone: "UTC",
      },
    });
  });

  it("3. rejected create surfaces the API error code and skips invalidation", async () => {
    mockApiClient.mockRejectedValue(
      new ApiClientError(409, {
        code: "INSTITUTION_SLUG_CONFLICT",
        message: "duplicate slug",
      }),
    );
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useCreateInstitution(), { wrapper });

    await expect(
      result.current.mutateAsync({
        name: "Test Academy",
        slug: "test-academy",
      }),
    ).rejects.toMatchObject({ code: "INSTITUTION_SLUG_CONFLICT" });

    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});
