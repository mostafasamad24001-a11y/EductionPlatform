import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import {
  useScheduledSessionsForDate,
} from "@/features/timetable/use-scheduled-sessions-for-date";
import { timetableKeys } from "@/features/timetable/timetable-keys";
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
const D = "2026-02-02";

function session(id: string): ScheduledSessionResponse {
  return {
    id,
    institutionId: INST,
    subjectOfferingId: "44444444-4444-4444-4444-444444444444",
    date: D,
    startTime: "2026-02-02T09:00:00",
    endTime: "2026-02-02T10:00:00",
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

function allowAll(manage = false): void {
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
    can: (p: string) =>
      p === "timetable.read" || (manage && p === "timetable.manage"),
  });
}

function createHarness() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { wrapper, queryClient };
}

function findTimetableQuery(queryClient: QueryClient) {
  return queryClient
    .getQueryCache()
    .findAll()
    .find((query) => query.queryKey[0] === "timetable");
}

const LIMIT_5_FILTERS = { date: D, limit: 5 as number as 200 };

beforeEach(() => {
  vi.clearAllMocks();
  allowAll(false);
  mockTenantApiClient.mockResolvedValue({
    scheduledSessions: [session("a")],
    limit: 5,
    offset: 0,
    hasMore: false,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useScheduledSessionsForDate", () => {
  it("is a non-infinite useQuery (no pagination surface)", async () => {
    const { wrapper } = createHarness();
    const { result } = renderHook(() => useScheduledSessionsForDate(D), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const current = result.current as unknown as {
      hasNextPage?: unknown;
      fetchNextPage?: unknown;
      getNextPageParam?: unknown;
      data?: unknown;
    };
    expect(current.hasNextPage).toBeUndefined();
    expect(current.fetchNextPage).toBeUndefined();
    expect(current.getNextPageParam).toBeUndefined();
    expect(current.data).toBeDefined();
  });

  it("defaults limit to 5 and preserves the supplied civil date in the request", async () => {
    const { wrapper } = createHarness();
    renderHook(() => useScheduledSessionsForDate(D), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const path: string = mockTenantApiClient.mock.calls[0]![0];
    expect(path).toContain("/scheduled-sessions?");
    expect(path).toContain(`date=${D}`);
    expect(path).toContain("limit=5");
    expect(path).not.toContain("offset=");
  });

  it("fires exactly one request for the initial query", async () => {
    const { wrapper } = createHarness();
    renderHook(() => useScheduledSessionsForDate(D), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const sessionCalls = mockTenantApiClient.mock.calls.filter(
      (call) => String(call[0]).startsWith("/scheduled-sessions"),
    );
    expect(sessionCalls).toHaveLength(1);
    expect(mockTenantApiClient.mock.calls[0]![1]).toBe(INST);
  });

  it("uses the canonical timetableKeys.list namespace with full identity scope and manageScope=false", async () => {
    const { wrapper, queryClient } = createHarness();
    renderHook(() => useScheduledSessionsForDate(D), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const expectedKey = timetableKeys.list(
      USER,
      MEMBER,
      INST,
      false,
      LIMIT_5_FILTERS,
    );
    const query = findTimetableQuery(queryClient);
    expect(query).toBeDefined();
    expect(query!.queryKey).toEqual(expectedKey);
    expect(query!.queryKey[0]).toBe("timetable");
    expect(query!.queryKey[5]).toBe(false);
  });

  it("reflects manageScope=true in the query key when timetable.manage is granted", async () => {
    allowAll(true);
    const { wrapper, queryClient } = createHarness();
    renderHook(() => useScheduledSessionsForDate(D), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const expectedKey = timetableKeys.list(
      USER,
      MEMBER,
      INST,
      true,
      LIMIT_5_FILTERS,
    );
    const query = findTimetableQuery(queryClient);
    expect(query).toBeDefined();
    expect(query!.queryKey).toEqual(expectedKey);
    expect(query!.queryKey[5]).toBe(true);
  });

  it("owns NO Dashboard-specific cache namespace", async () => {
    const { wrapper, queryClient } = createHarness();
    renderHook(() => useScheduledSessionsForDate(D), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const allKeys = queryClient.getQueryCache().findAll().map((q) => q.queryKey);
    expect(allKeys.some((key) => key[0] === "dashboard")).toBe(false);
    expect(allKeys.some((key) => key[0] === "timetable" && key[1] === "list")).toBe(true);
  });

  it("applies staleTime 30_000 and no polling", async () => {
    const { wrapper, queryClient } = createHarness();
    renderHook(() => useScheduledSessionsForDate(D), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const query = findTimetableQuery(queryClient);
    const qo = query!.options as unknown as {
      staleTime?: number;
      refetchInterval?: number;
      refetchIntervalInBackground?: boolean;
    };
    expect(qo.staleTime).toBe(30_000);
    expect(qo.refetchInterval).toBeUndefined();
    expect(qo.refetchIntervalInBackground).toBeUndefined();
  });

  it("returns the canonical ScheduledSessionListResponse shape", async () => {
    mockTenantApiClient.mockResolvedValue({
      scheduledSessions: [session("a"), session("b")],
      limit: 5,
      offset: 0,
      hasMore: false,
    });
    const { wrapper } = createHarness();
    const { result } = renderHook(() => useScheduledSessionsForDate(D), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toMatchObject({
      scheduledSessions: [{ id: "a" }, { id: "b" }],
      limit: 5,
      offset: 0,
      hasMore: false,
    });
  });

  it("gates the timestamp request behind the civil date string (no UTC ISO slicing)", async () => {
    const { wrapper } = createHarness();
    renderHook(() => useScheduledSessionsForDate("2026-12-31"), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const path: string = mockTenantApiClient.mock.calls[0]![0];
    expect(path).toContain("date=2026-12-31");
    expect(path).not.toContain("toISOString");
    expect(path).not.toMatch(/date=2\d{3}-\d{2}-\d{2}T/);
  });

  it("does not fire without timetable.read (fail closed)", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: () => false,
    });
    const { wrapper } = createHarness();
    const { result } = renderHook(() => useScheduledSessionsForDate(D), {
      wrapper,
    });
    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire while authorization is loading (fail closed)", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: true,
      isError: false,
      can: () => true,
    });
    const { wrapper } = createHarness();
    const { result } = renderHook(() => useScheduledSessionsForDate(D), {
      wrapper,
    });
    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire on authorization error (fail closed)", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: true,
      can: () => true,
    });
    const { wrapper } = createHarness();
    const { result } = renderHook(() => useScheduledSessionsForDate(D), {
      wrapper,
    });
    expect(result.current.isEnabled).toBe(false);
  });

  it("does not fire without identity scope (fail closed)", () => {
    mockUseMeBootstrap.mockReturnValue({ applicationUser: null });
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: null,
      selectedInstitution: null,
      isReady: true,
    });
    const { wrapper } = createHarness();
    const { result } = renderHook(() => useScheduledSessionsForDate(D), {
      wrapper,
    });
    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });
});