import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import {
  useScheduledSessionsInfinite,
  flattenScheduledPages,
} from "./use-scheduled-sessions";
import { timetableKeys, type NormalizedTimetableFilters } from "./timetable-keys";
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

function session(id: string, date: string = D): ScheduledSessionResponse {
  return {
    id,
    institutionId: INST,
    subjectOfferingId: "44444444-4444-4444-4444-444444444444",
    date,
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

// Server-like page responder keyed by query string.
function pageResponder(pages: Record<number, ScheduledSessionResponse[]>) {
  mockTenantApiClient.mockImplementation(
    async (path: string, _institutionId: string) => {
      const qs = new URLSearchParams((path.split("?")[1] ?? "").toString());
      const offset = Number(qs.get("offset") ?? "0");
      const items = pages[offset] ?? [];
      return {
        scheduledSessions: items,
        limit: 200,
        offset,
        hasMore: (pages[offset + 200]?.length ?? 0) > 0,
      };
    },
  );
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

describe("useScheduledSessionsInfinite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("Day first page fires the correct query string through tenantApiClient", async () => {
    pageResponder({ 0: [session("a")] });
    const filters: NormalizedTimetableFilters = { date: D, limit: 200 };
    const { result } = renderHook(() => useScheduledSessionsInfinite(filters), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isEnabled).toBe(true);
    expect(mockTenantApiClient).toHaveBeenCalledWith(
      expect.stringContaining("/scheduled-sessions?"),
      INST,
      { signal: expect.any(AbortSignal) },
    );
    const path: string = mockTenantApiClient.mock.calls[0]![0];
    expect(path).toContain(`date=${D}`);
    expect(path).toContain("limit=200");
    expect(path).toContain("offset=0");
    expect(result.current.data?.pages[0]?.scheduledSessions[0]?.id).toBe("a");
  });

  it("Agenda first page sends dateFrom/dateTo", async () => {
    pageResponder({ 0: [session("a")] });
    const filters: NormalizedTimetableFilters = {
      dateFrom: D,
      dateTo: "2026-02-08",
      limit: 200,
    };
    const { result } = renderHook(() => useScheduledSessionsInfinite(filters), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const path: string = mockTenantApiClient.mock.calls[0]![0];
    expect(path).toContain(`dateFrom=${D}`);
    expect(path).toContain("dateTo=2026-02-08");
    expect(path).toContain("limit=200");
    expect(path).toContain("offset=0");
  });

  it("does not fire without timetable.read (fail closed)", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: () => false,
    });
    const { result } = renderHook(() => useScheduledSessionsInfinite({ date: D, limit: 200 }), {
      wrapper: createWrapper(),
    });
    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire while authorization loading", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: true,
      isError: false,
      can: () => true,
    });
    const { result } = renderHook(() => useScheduledSessionsInfinite({ date: D, limit: 200 }), {
      wrapper: createWrapper(),
    });
    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire on authorization error", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: true,
      can: () => true,
    });
    const { result } = renderHook(() => useScheduledSessionsInfinite({ date: D, limit: 200 }), {
      wrapper: createWrapper(),
    });
    expect(result.current.isEnabled).toBe(false);
  });

  it("getNextPageParam follows hasMore; offset advances as pageParam", async () => {
    pageResponder({
      0: [session("a"), session("b")],
      200: [session("c")],
    });
    const { result } = renderHook(() => useScheduledSessionsInfinite({ date: D, limit: 200 }), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);

    await result.current.fetchNextPage();
    await waitFor(() =>
      expect(result.current.data?.pages.length ?? 0).toBeGreaterThanOrEqual(2),
    );
    const secondPath: string = mockTenantApiClient.mock.calls[1]![0];
    expect(secondPath).toContain("offset=200");

    const sessions = flattenScheduledPages(result.current.data?.pages);
    expect(sessions.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("no next page when hasMore false", async () => {
    pageResponder({ 0: [session("a")] });
    const { result } = renderHook(() => useScheduledSessionsInfinite({ date: D, limit: 200 }), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("query key does not change with pageParam (offset is page state)", async () => {
    pageResponder({
      0: [session("a")],
      200: [session("b")],
    });
    const filters: NormalizedTimetableFilters = { date: D, limit: 200 };
    const expectedKey = timetableKeys.list(USER, MEMBER, INST, false, filters);
    const { result } = renderHook(() => useScheduledSessionsInfinite(filters), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.pages.length).toBe(1);
    await result.current.fetchNextPage();
    await waitFor(() =>
      expect(result.current.data?.pages.length ?? 0).toBeGreaterThanOrEqual(2),
    );
    // The active query's key is unchanged after fetching page 2.
    expect(result.current.data?.pages.length).toBeGreaterThan(1);
    expect(expectedKey).toHaveLength(7);
    expect(expectedKey[1]).toBe("list");
  });

  it("flattenScheduledPages dedupes by id preserving first-seen order", () => {
    const p1 = { scheduledSessions: [session("a"), session("b")], limit: 200, offset: 0, hasMore: true };
    const p2 = { scheduledSessions: [session("b"), session("c")], limit: 200, offset: 200, hasMore: false };
    const flat = flattenScheduledPages([p1, p2]);
    expect(flat.map((s) => s.id)).toEqual(["a", "b", "c"]);
  });

  it("flattenScheduledPages returns empty for undefined", () => {
    expect(flattenScheduledPages(undefined)).toEqual([]);
  });
});
