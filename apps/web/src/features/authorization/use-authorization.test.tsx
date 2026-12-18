import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useAuthorization } from "./use-authorization";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const { mockTenantApiClient } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
  ApiClientError: class MockApiClientError extends Error {
    code: string;
    status: number;
    constructor(status: number, body: { code: string; message: string }) {
      super(body.message);
      this.code = body.code;
      this.status = status;
      this.name = "ApiClientError";
    }
  },
}));

let mockIsAuthenticated = true;
let mockIsPasswordRecovery = false;
let mockSupabaseUser: { id: string } | null = { id: "user-1" };

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    isPasswordRecovery: mockIsPasswordRecovery,
    supabaseUser: mockSupabaseUser,
  }),
}));

let mockSelectedInstitutionId: string | null = "550e8400-e29b-41d4-a716-446655440000";
let mockIsReady = true;

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: mockSelectedInstitutionId,
    isReady: mockIsReady,
  }),
}));

let mockApplicationUser: { id: string } | null = { id: "user-1" };
let mockMeIsLoading = false;

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({
    applicationUser: mockApplicationUser,
    isLoading: mockMeIsLoading,
  }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, retryDelay: 0, gcTime: 0 },
    },
  });
}

function createWrapper() {
  const queryClient = createTestQueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

const STUDENT_AUTH_RESPONSE = {
  institutionId: "550e8400-e29b-41d4-a716-446655440000",
  membershipId: "660e8400-e29b-41d4-a716-446655440001",
  roles: ["student"],
  permissions: [
    "users.read",
    "assignments.read",
    "assignments.submit",
    "assessments.read",
    "assessments.take",
    "grades.read_own",
    "content.read",
    "timetable.read",
    "notifications.read",
  ],
};

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("useAuthorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAuthenticated = true;
    mockIsPasswordRecovery = false;
    mockSupabaseUser = { id: "user-1" };
    mockSelectedInstitutionId = "550e8400-e29b-41d4-a716-446655440000";
    mockIsReady = true;
    mockApplicationUser = { id: "user-1" };
    mockMeIsLoading = false;
    mockTenantApiClient.mockResolvedValue(STUDENT_AUTH_RESPONSE);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // ---- Enable/disable conditions ----

  it("does not fetch when not authenticated", () => {
    mockIsAuthenticated = false;
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    expect(result.current.isLoading).toBe(false);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("does not fetch when no applicationUserId", () => {
    mockApplicationUser = null;
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    expect(result.current.isLoading).toBe(false);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("does not fetch when no selectedInstitutionId", () => {
    mockSelectedInstitutionId = null;
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    expect(result.current.isLoading).toBe(false);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("does not fetch when institution not ready", () => {
    mockIsReady = false;
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    expect(result.current.isLoading).toBe(false);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("does not fetch during password recovery", () => {
    mockIsPasswordRecovery = true;
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    expect(result.current.isLoading).toBe(false);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  // ---- Success cases ----

  it("fetches authorization context when all conditions met", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/me/authorization",
      "550e8400-e29b-41d4-a716-446655440000",
      { signal: expect.any(AbortSignal) },
    );
    expect(result.current.authorization).toEqual(STUDENT_AUTH_RESPONSE);
    expect(result.current.roles).toEqual(["student"]);
    expect(result.current.permissions.size).toBe(9);
  });

  // ---- can() ----

  it("can(present) returns true", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.can("users.read")).toBe(true);
  });

  it("can(absent) returns false", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.can("users.manage")).toBe(false);
  });

  it("can during loading returns false", () => {
    mockTenantApiClient.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.can("users.read")).toBe(false);
  });

  // ---- canAny() ----

  it("canAny with present permission returns true", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.canAny(["users.read", "users.manage"])).toBe(true);
  });

  it("canAny with all absent returns false", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.canAny(["users.manage", "memberships.manage"])).toBe(
      false,
    );
  });

  it("canAny with empty array returns false", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.canAny([])).toBe(false);
  });

  // ---- canAll() ----

  it("canAll with all present returns true", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(
      result.current.canAll(["users.read", "content.read", "timetable.read"]),
    ).toBe(true);
  });

  it("canAll with one missing returns false", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(
      result.current.canAll(["users.read", "users.manage"]),
    ).toBe(false);
  });

  it("canAll with empty array returns false (fail-closed)", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(result.current.canAll([])).toBe(false);
  });

  // ---- Error/fail-closed ----

  it("can/canAny/canAll return false on error", async () => {
    mockTenantApiClient.mockRejectedValue(
      Object.assign(new Error("Forbidden"), {
        code: "PERMISSION_DENIED",
        status: 403,
      }),
    );

    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });

    await waitFor(
      () => {
        expect(result.current.isError).toBe(true);
      },
      { timeout: 3000 },
    );

    expect(result.current.can("users.read")).toBe(false);
    expect(result.current.canAny(["users.read"])).toBe(false);
    expect(result.current.canAll(["users.read"])).toBe(false);
  });

  // ---- Runtime Zod schema rejection ----

  it("rejects response with unknown permission key via Zod parse", async () => {
    const INVALID_PAYLOAD = {
      institutionId: "550e8400-e29b-41d4-a716-446655440000",
      membershipId: "660e8400-e29b-41d4-a716-446655440001",
      roles: ["student"],
      permissions: ["made.up.permission"],
    };
    mockTenantApiClient.mockResolvedValue(INVALID_PAYLOAD);

    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });

    await waitFor(
      () => {
        expect(result.current.isError).toBe(true);
      },
      { timeout: 3000 },
    );

    expect(result.current.authorization).toBeUndefined();
    expect(result.current.permissions.size).toBe(0);
    expect(result.current.can("users.read")).toBe(false);
    expect(result.current.canAny(["users.read"])).toBe(false);
    expect(result.current.canAll(["users.read"])).toBe(false);
  });

  it("rejects response with invalid institutionId UUID via Zod parse", async () => {
    const INVALID_UUID_PAYLOAD = {
      institutionId: "not-a-uuid",
      membershipId: "660e8400-e29b-41d4-a716-446655440001",
      roles: ["student"],
      permissions: ["users.read"],
    };
    mockTenantApiClient.mockResolvedValue(INVALID_UUID_PAYLOAD);

    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });

    await waitFor(
      () => {
        expect(result.current.isError).toBe(true);
      },
      { timeout: 3000 },
    );

    expect(result.current.authorization).toBeUndefined();
    expect(result.current.permissions.size).toBe(0);
    expect(result.current.can("users.read")).toBe(false);
    expect(result.current.canAny(["users.read"])).toBe(false);
    expect(result.current.canAll(["users.read"])).toBe(false);
  });

  // ---- Query key isolation ----

  it("query key includes both userId and institutionId", async () => {
    const { result } = renderHook(() => useAuthorization(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });
    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/me/authorization",
      "550e8400-e29b-41d4-a716-446655440000",
      { signal: expect.any(AbortSignal) },
    );
  });
});
