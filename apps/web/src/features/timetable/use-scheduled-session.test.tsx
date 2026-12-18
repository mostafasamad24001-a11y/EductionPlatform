import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useScheduledSession } from "./use-scheduled-session";
import type { ScheduledSessionResponse } from "@education-template/shared";

const {
  mockTenantApiClient,
  mockUseInstitution,
  mockUseAuthorization,
  mockUseAuth,
  mockUseMeBootstrap,
} = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockUseInstitution: vi.fn(),
  mockUseAuthorization: vi.fn(),
  mockUseAuth: vi.fn(),
  mockUseMeBootstrap: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));
vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => mockUseInstitution(),
}));
vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => mockUseAuthorization(),
}));
vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => mockUseAuth(),
}));
vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => mockUseMeBootstrap(),
}));

const USER = "11111111-1111-1111-1111-111111111111";
const MEMBER = "22222222-2222-2222-2222-222222222222";
const INST = "33333333-3333-3333-3333-333333333333";
const SESSION = "55555555-5555-5555-5555-555555555555";

function ws(id: string): ScheduledSessionResponse {
  return {
    id,
    institutionId: INST,
    subjectOfferingId: "44444444-4444-4444-4444-444444444444",
    date: "2026-02-02",
    startTime: "09:00",
    endTime: "10:00",
    roomId: null,
    room: null,
    sessionTypeId: null,
    sessionType: null,
    recurrenceOrigin: null,
    location: null,
    notes: null,
    status: "scheduled",
    subject: { id: "s1", code: "CS", name: "Computer Science" },
    cohort: { id: "c1", name: "Cohort A" },
    term: { id: "t1", name: "Term 1" },
    academicYear: { id: "y1", name: "2025/26" },
    teachers: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function allowAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST,
    selectedInstitution: { membershipId: MEMBER },
    isReady: true,
  });
  mockUseMeBootstrap.mockReturnValue({ applicationUser: { id: USER } });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "timetable.read",
  });
}

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

describe("useScheduledSession", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("fetches /scheduled-sessions/:id through tenantApiClient with institution", async () => {
    mockTenantApiClient.mockResolvedValue(ws(SESSION));
    const { result } = renderHook(() => useScheduledSession(SESSION), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/scheduled-sessions/${SESSION}`,
      INST,
      { signal: expect.any(AbortSignal) },
    );
    expect(result.current.data?.id).toBe(SESSION);
  });

  it("does not fire without session id", () => {
    const { result } = renderHook(() => useScheduledSession(null), {
      wrapper: createWrapper(),
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire without timetable.read (fail closed)", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: () => false,
    });
    const { result } = renderHook(() => useScheduledSession(SESSION), {
      wrapper: createWrapper(),
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("isError true when detail request fails", async () => {
    mockTenantApiClient.mockRejectedValue(new Error("not found"));
    const { result } = renderHook(() => useScheduledSession(SESSION), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isError).toBe(true), {
      timeout: 5000,
    });
  });

  it("dedupes repeated queries of the same session id", async () => {
    mockTenantApiClient.mockResolvedValue(ws(SESSION));
    const wrapper = createWrapper();
    const { result } = renderHook(() => useScheduledSession(SESSION), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const { result: second } = renderHook(() => useScheduledSession(SESSION), {
      wrapper,
    });
    await waitFor(() => expect(second.current.isSuccess).toBe(true));
    // Same id + same scope + shared cache -> single tenantApiClient call.
    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
  });

  it("refetches when session id changes", async () => {
    mockTenantApiClient.mockImplementation(async (path: string) => ws(path.split("/").pop()!));
    const { result, rerender } = renderHook(
      ({ id }: { id: string | null }) => useScheduledSession(id),
      { initialProps: { id: SESSION }, wrapper: createWrapper() },
    );
    await waitFor(() => expect(result.current.data?.id).toBe(SESSION));
    rerender({ id: "99999999-9999-9999-9999-999999999999" });
    await waitFor(() =>
      expect(result.current.data?.id).toBe("99999999-9999-9999-9999-999999999999"),
    );
    expect(mockTenantApiClient).toHaveBeenCalledTimes(2);
  });
});
