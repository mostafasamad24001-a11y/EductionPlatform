import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useInstitutionLifecycle } from "./use-institution-lifecycle";
import { platformAdminKeys } from "./platform-admin-keys";

// ---------------------------------------------------------------------------
// Identities + fixtures
// ---------------------------------------------------------------------------

const APP_USER = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const INST_ID = "11111111-1111-1111-1111-111111111111";

const INSTITUTION = {
  id: INST_ID,
  name: "Alpha Academy",
  slug: "alpha",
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
// 1–3: useInstitutionLifecycle
// ═══════════════════════════════════════════════════════════════════════════
describe("useInstitutionLifecycle", () => {
  it("1. suspend posts to the suspend action and invalidates institutions root + detail", async () => {
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useInstitutionLifecycle(), { wrapper });

    await result.current.mutateAsync({
      institutionId: INST_ID,
      action: "suspend",
      reason: "  Routine suspension  ",
    });

    expect(mockApiClient).toHaveBeenCalledTimes(1);
    expect(mockApiClient).toHaveBeenCalledWith(
      `/platform/institutions/${INST_ID}/suspend`,
      { method: "POST", body: { reason: "Routine suspension" } },
    );
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: platformAdminKeys.institutionsRoot(APP_USER),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: platformAdminKeys.institutionDetail(APP_USER, INST_ID),
    });
  });

  it("2. reactivate posts to the reactivate action and invalidates institutions root + detail", async () => {
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useInstitutionLifecycle(), { wrapper });

    await result.current.mutateAsync({
      institutionId: INST_ID,
      action: "reactivate",
      reason: "Dues settled",
    });

    expect(mockApiClient).toHaveBeenCalledWith(
      `/platform/institutions/${INST_ID}/reactivate`,
      { method: "POST", body: { reason: "Dues settled" } },
    );
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: platformAdminKeys.institutionsRoot(APP_USER),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: platformAdminKeys.institutionDetail(APP_USER, INST_ID),
    });
  });

  it("3. archive posts to the archive action and invalidates institutions root + detail", async () => {
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    const { result } = renderHook(() => useInstitutionLifecycle(), { wrapper });

    await result.current.mutateAsync({
      institutionId: INST_ID,
      action: "archive",
      reason: "Closing permanently",
    });

    expect(mockApiClient).toHaveBeenCalledWith(
      `/platform/institutions/${INST_ID}/archive`,
      { method: "POST", body: { reason: "Closing permanently" } },
    );
    expect(invalidateSpy).toHaveBeenCalledTimes(2);
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: platformAdminKeys.institutionsRoot(APP_USER),
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: platformAdminKeys.institutionDetail(APP_USER, INST_ID),
    });
  });
});
