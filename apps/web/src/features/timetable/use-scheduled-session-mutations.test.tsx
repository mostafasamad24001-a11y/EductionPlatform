import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  useScheduledSessionMutations,
  invalidateTimetableAfterWrite,
  TimetableWriteUnavailableError,
} from "./use-scheduled-session-mutations";
import { useScheduledSessionsInfinite } from "./use-scheduled-sessions";
import { timetableKeys } from "./timetable-keys";

const { mockTenantApiClient, mockUseAuth, mockUseInstitution, mockUseMeBootstrap, mockUseAuthorization } =
  vi.hoisted(() => ({
    mockTenantApiClient: vi.fn(),
    mockUseAuth: vi.fn(),
    mockUseInstitution: vi.fn(),
    mockUseMeBootstrap: vi.fn(),
    mockUseAuthorization: vi.fn(),
  }));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mockUseAuth() }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => mockUseInstitution(),
}));
vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => mockUseMeBootstrap(),
}));
vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => mockUseAuthorization(),
}));

const AU = "a0000000-0000-0000-0000-000000000001";
const IM = "a0000000-0000-0000-0000-000000000002";
const INST = "a0000000-0000-0000-0000-000000000003";
const OTHER_INST = "a0000000-0000-0000-0000-000000000009";
const OTHER_IM = "a0000000-0000-0000-0000-000000000008";
const SESSION = "b0000000-0000-0000-0000-000000000001";
const OFFERING = "c0000000-0000-0000-0000-000000000001";

function allowManage(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST,
    selectedInstitution: { membershipId: IM },
    isReady: true,
  });
  mockUseMeBootstrap.mockReturnValue({ applicationUser: { id: AU } });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "timetable.read" || p === "timetable.manage",
  });
}

function allowReadOnly(): void {
  allowManage();
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "timetable.read",
  });
}

function noInstitution(): void {
  allowManage();
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: null,
    selectedInstitution: null,
    isReady: true,
  });
}

function makeClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
}

function makeWrapper(queryClient: QueryClient): {
  wrapper: ({ children }: { children: ReactNode }) => React.JSX.Element;
} {
  return {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  };
}

const SESSION_RESPONSE = {
  id: SESSION,
  institutionId: INST,
  subjectOfferingId: OFFERING,
  date: "2026-09-01",
  startTime: "09:00",
  endTime: "10:30",
  location: null,
  notes: null,
  status: "scheduled",
  subject: { id: "s1", code: "MATH", name: "Mathematics" },
  cohort: { id: "c1", name: "Cohort A" },
  term: { id: "t1", name: "Term 1" },
  academicYear: { id: "y1", name: "2026" },
  teachers: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
} as const;

// ---------------------------------------------------------------------------
// FAIL-CLOSED GUARD — 0 NETWORK when the manage gate is not ready
// ---------------------------------------------------------------------------
describe("Fail-closed write guard", () => {
  beforeEach(() => vi.clearAllMocks());

  it("create throws locally with ZERO network calls when read-only", async () => {
    allowReadOnly();
    const queryClient = makeClient();
    const { wrapper } = makeWrapper(queryClient);
    const { result } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await expect(
      result.current.createSession.mutateAsync({
        subjectOfferingId: OFFERING,
        date: "2026-09-01",
        startTime: "09:00",
        endTime: "10:30",
      }),
    ).rejects.toThrow(TimetableWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("update throws locally with ZERO network calls when read-only", async () => {
    allowReadOnly();
    const queryClient = makeClient();
    const { wrapper } = makeWrapper(queryClient);
    const { result } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await expect(
      result.current.updateSession.mutateAsync({
        id: SESSION,
        input: { date: "2026-09-02" },
      }),
    ).rejects.toThrow(TimetableWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("cancel/reactivate/delete throw locally with ZERO network calls when read-only", async () => {
    allowReadOnly();
    const queryClient = makeClient();
    const { wrapper } = makeWrapper(queryClient);
    const { result } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await expect(result.current.cancelSession.mutateAsync(SESSION)).rejects.toThrow(
      TimetableWriteUnavailableError,
    );
    await expect(result.current.reactivateSession.mutateAsync(SESSION)).rejects.toThrow(
      TimetableWriteUnavailableError,
    );
    await expect(result.current.deleteSession.mutateAsync(SESSION)).rejects.toThrow(
      TimetableWriteUnavailableError,
    );
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("delete mutation resolves a 204 no-content via tenantApiClient", async () => {
    allowManage();
    const queryClient = makeClient();
    mockTenantApiClient.mockResolvedValue(undefined);
    const { wrapper } = makeWrapper(queryClient);
    const { result } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await result.current.deleteSession.mutateAsync(SESSION);
    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
    const [path, inst, opts] = mockTenantApiClient.mock.calls[0] as [string, string, { method: string }];
    expect(path).toBe(`/scheduled-sessions/${SESSION}`);
    expect(inst).toBe(INST);
    expect(opts.method).toBe("DELETE");
  });

  it("manage initially ready then revoked before mutateAsync makes ZERO network calls", async () => {
    allowManage();
    const queryClient = makeClient();
    const { wrapper } = makeWrapper(queryClient);
    const { result, rerender } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    allowReadOnly();
    rerender();

    await expect(
      result.current.updateSession.mutateAsync({ id: SESSION, input: { notes: "blocked" } }),
    ).rejects.toThrow(TimetableWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("manage initially ready then tenant scope disappears before mutateAsync makes ZERO network calls", async () => {
    allowManage();
    const queryClient = makeClient();
    const { wrapper } = makeWrapper(queryClient);
    const { result, rerender } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    noInstitution();
    rerender();

    await expect(result.current.deleteSession.mutateAsync(SESSION)).rejects.toThrow(
      TimetableWriteUnavailableError,
    );
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// CACHE INVALIDATION — both manageScope list variants, details, no discovery
// ---------------------------------------------------------------------------
describe("invalidateTimetableAfterWrite", () => {
  beforeEach(() => vi.clearAllMocks());

  it("invalidates same-caller list and detail scope variants but not other identity, membership, tenant, or discovery", () => {
    const queryClient = makeClient();
    const gate = {
      institutionId: INST,
      institutionMembershipId: IM,
      applicationUserId: AU,
      manageScope: true,
      enabled: true,
      canManage: true,
      ready: true,
    };

    const listManage = ["timetable", "list", AU, IM, INST, true, { limit: 200 }];
    const listRead = ["timetable", "list", AU, IM, INST, false, { limit: 200 }];
    const listOtherInst = ["timetable", "list", AU, IM, OTHER_INST, true, { limit: 200 }];
    const listOtherCaller = ["timetable", "list", "x", IM, INST, true, { limit: 200 }];
    const listOtherMembership = ["timetable", "list", AU, OTHER_IM, INST, true, { limit: 200 }];
    const detailManage = ["timetable", "detail", AU, IM, INST, true, SESSION];
    const detailRead = ["timetable", "detail", AU, IM, INST, false, SESSION];
    const discoveryOfferings = ["timetable", "discovery", "offerings", AU, IM, INST, true, "", 100];
    const discoveryBrowse = ["timetable", "discovery", "teachers", "browse", AU, IM, INST, true, OFFERING, "", 100];

    for (const key of [listManage, listRead, listOtherInst, listOtherCaller, listOtherMembership, detailManage, detailRead, discoveryOfferings, discoveryBrowse]) {
      queryClient.setQueryData(key, {});
    }

    invalidateTimetableAfterWrite(queryClient, gate);

    // Same-caller list both scopes invalidated.
    expect(queryClient.getQueryState(listManage)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(listRead)?.isInvalidated).toBe(true);
    // Both detail variants invalidated.
    expect(queryClient.getQueryState(detailManage)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(detailRead)?.isInvalidated).toBe(true);
    // Other caller + other institution NOT touched.
    expect(queryClient.getQueryState(listOtherInst)?.isInvalidated ?? false).toBe(false);
    expect(queryClient.getQueryState(listOtherCaller)?.isInvalidated ?? false).toBe(false);
    expect(queryClient.getQueryState(listOtherMembership)?.isInvalidated ?? false).toBe(false);
    // Discovery caches are NEVER invalidated by a session write.
    expect(queryClient.getQueryState(discoveryOfferings)?.isInvalidated ?? false).toBe(false);
    expect(queryClient.getQueryState(discoveryBrowse)?.isInvalidated ?? false).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// SUCCESS PATH — create issues POST to the tenant endpoint
// ---------------------------------------------------------------------------
describe("create success path", () => {
  beforeEach(() => vi.clearAllMocks());

  it("createSession POSTs the payload to /scheduled-sessions", async () => {
    allowManage();
    const queryClient = makeClient();
    mockTenantApiClient.mockResolvedValue(SESSION_RESPONSE);
    const { wrapper } = makeWrapper(queryClient);
    const { result } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await result.current.createSession.mutateAsync({
      subjectOfferingId: OFFERING,
      date: "2026-09-01",
      startTime: "09:00",
      endTime: "10:30",
    });
    const [path, inst, opts] = mockTenantApiClient.mock.calls[0] as [string, string, { method: string; body: unknown }];
    expect(path).toBe("/scheduled-sessions");
    expect(inst).toBe(INST);
    expect(opts.method).toBe("POST");
    expect((opts.body as { subjectOfferingId: string }).subjectOfferingId).toBe(OFFERING);
  });

  it("updateSession PATCHes /scheduled-sessions/:id and invalidates lists", async () => {
    allowManage();
    const queryClient = makeClient();
    mockTenantApiClient.mockResolvedValue(SESSION_RESPONSE);
    const { wrapper } = makeWrapper(queryClient);
    const listManage = ["timetable", "list", AU, IM, INST, true, { limit: 200 }];
    queryClient.setQueryData(listManage, { scheduledSessions: [] });
    const { result } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await result.current.updateSession.mutateAsync({
      id: SESSION,
      input: { date: "2026-09-02" },
    });
    await waitFor(() =>
      expect(queryClient.getQueryState(listManage)?.isInvalidated).toBe(true),
    );
    const [path, , opts] = mockTenantApiClient.mock.calls[0] as [string, string, { method: string }];
    expect(path).toBe(`/scheduled-sessions/${SESSION}`);
    expect(opts.method).toBe("PATCH");
  });

  it("a successful manage write invalidates both list/detail scopes and leaves other identity, membership, tenant, and discovery untouched", async () => {
    allowManage();
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: Infinity },
        mutations: { retry: false },
      },
    });
    mockTenantApiClient.mockResolvedValue(SESSION_RESPONSE);
    const { wrapper } = makeWrapper(queryClient);
    const keys = {
      listManage: ["timetable", "list", AU, IM, INST, true, { limit: 200 }],
      listRead: ["timetable", "list", AU, IM, INST, false, { limit: 200 }],
      detailManage: ["timetable", "detail", AU, IM, INST, true, SESSION],
      detailRead: ["timetable", "detail", AU, IM, INST, false, SESSION],
      otherIdentity: ["timetable", "list", "other-user", IM, INST, false, { limit: 200 }],
      otherMembership: ["timetable", "list", AU, OTHER_IM, INST, false, { limit: 200 }],
      otherTenant: ["timetable", "list", AU, IM, OTHER_INST, false, { limit: 200 }],
      discovery: ["timetable", "discovery", "offerings", AU, IM, INST, true, "", 100],
    };
    for (const key of Object.values(keys)) queryClient.setQueryData(key, { seeded: true });

    const { result } = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await result.current.updateSession.mutateAsync({ id: SESSION, input: { notes: "updated" } });
    await waitFor(() => expect(queryClient.getQueryState(keys.listRead)?.isInvalidated).toBe(true));

    expect(queryClient.getQueryState(keys.listManage)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keys.detailManage)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keys.detailRead)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(keys.otherIdentity)?.isInvalidated ?? false).toBe(false);
    expect(queryClient.getQueryState(keys.otherMembership)?.isInvalidated ?? false).toBe(false);
    expect(queryClient.getQueryState(keys.otherTenant)?.isInvalidated ?? false).toBe(false);
    expect(queryClient.getQueryState(keys.discovery)?.isInvalidated ?? false).toBe(false);
  });

  it("read cache -> gain manage -> successful write -> lose manage refetches the invalidated read key", async () => {
    const queryClient = makeClient();
    const filters = { date: "2026-09-01", limit: 200 as const };
    const readKey = timetableKeys.list(AU, IM, INST, false, filters);
    queryClient.setQueryData(readKey, {
      pages: [{ scheduledSessions: [{ ...SESSION_RESPONSE, notes: "stale" }], limit: 200, offset: 0, hasMore: false }],
      pageParams: [0],
    });

    allowManage();
    mockTenantApiClient.mockResolvedValueOnce(SESSION_RESPONSE);
    const { wrapper } = makeWrapper(queryClient);
    const mutation = renderHook(() => useScheduledSessionMutations(), { wrapper });
    await mutation.result.current.createSession.mutateAsync({
      subjectOfferingId: OFFERING,
      date: "2026-09-01",
      startTime: "09:00",
      endTime: "10:30",
    });
    expect(queryClient.getQueryState(readKey)?.isInvalidated).toBe(true);

    allowReadOnly();
    mockTenantApiClient.mockResolvedValueOnce({
      scheduledSessions: [{ ...SESSION_RESPONSE, notes: "fresh" }],
      limit: 200,
      offset: 0,
      hasMore: false,
    });
    const read = renderHook(() => useScheduledSessionsInfinite(filters), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(read.result.current.data?.pages[0]?.scheduledSessions[0]?.notes).toBe("fresh"));
  });
});
