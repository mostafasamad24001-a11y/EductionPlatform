import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { useSessionTypes } from "./use-session-types";
import { useSessionTypeMutations } from "./use-session-type-mutations";
import { sessionTypeKeys } from "./session-type-keys";
import { timetableKeys } from "../timetable-keys";
import { recurrenceKeys } from "../recurrences/recurrence-keys";

const state = vi.hoisted(() => ({ ready: true, tenantApiClient: vi.fn() }));
vi.mock("../timetable-manage-gate", () => ({ useTimetableManageGate: () => ({ ready: state.ready, canManage: state.ready, enabled: true, manageScope: state.ready, applicationUserId: "user", institutionMembershipId: "member", institutionId: "institution" }) }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => state.tenantApiClient(...args) }));

function client() { return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); }
function wrapper(queryClient = client()) { return ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>; }

describe("session type behavioral security", () => {
  beforeEach(() => { vi.clearAllMocks(); state.ready = true; state.tenantApiClient.mockResolvedValue({ sessionTypes: [], limit: 50, offset: 0, hasMore: false }); });
  it("uses only the timetable-owned session type endpoint without academics", async () => {
    const { result } = renderHook(() => useSessionTypes({ limit: 50, offset: 0 }), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(state.tenantApiClient).toHaveBeenCalledWith("/session-types?limit=50&offset=0", "institution", expect.objectContaining({ method: "GET", signal: expect.any(AbortSignal) }));
    expect(state.tenantApiClient.mock.calls.some(([path]) => String(path).includes("academic"))).toBe(false);
  });
  it("read-only/permission-lost state makes zero management requests", async () => {
    state.ready = false;
    renderHook(() => useSessionTypes({ limit: 50, offset: 0 }), { wrapper: wrapper() });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(state.tenantApiClient).not.toHaveBeenCalled();
  });
  it("mutation execution rechecks permission and sends zero writes after loss", async () => {
    const { result, rerender } = renderHook(() => useSessionTypeMutations(), { wrapper: wrapper() });
    state.ready = false; rerender();
    await expect(result.current.create.mutateAsync({ name: "Lecture" })).rejects.toBeDefined();
    expect(state.tenantApiClient).not.toHaveBeenCalled();
  });
  it("invalidates only session-type caches for the current identity, membership, and tenant", async () => {
    state.tenantApiClient.mockResolvedValue({ id: "type" }); const queryClient = client();
    const gate = { applicationUserId: "user", institutionMembershipId: "member", institutionId: "institution",
      manageScope: true, enabled: true, canManage: true, ready: true };
    const current = sessionTypeKeys.list(gate, { limit: 50, offset: 0 });
    const other = sessionTypeKeys.list({ ...gate, institutionId: "other" }, { limit: 50, offset: 0 });
    queryClient.setQueryData(current, {}); queryClient.setQueryData(other, {});
    const { result } = renderHook(() => useSessionTypeMutations(), { wrapper: wrapper(queryClient) });
    await act(async () => { await result.current.create.mutateAsync({ name: "Lecture" }); });
    await waitFor(() => expect(queryClient.getQueryState(current)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
  });
  it("invalidates both timetable scopes and recurrence history after a type write", async () => {
    state.tenantApiClient.mockResolvedValue({ id: "type" }); const queryClient = client();
    const filters = { dateFrom: "2026-09-01", dateTo: "2026-09-02", limit: 200 as const };
    const manage = timetableKeys.list("user", "member", "institution", true, filters);
    const read = timetableKeys.list("user", "member", "institution", false, filters);
    const recurrence = recurrenceKeys.list({ applicationUserId: "user", institutionMembershipId: "member", institutionId: "institution",
      manageScope: true, enabled: true, canManage: true, ready: true }, 50, 0);
    queryClient.setQueryData(manage, {}); queryClient.setQueryData(read, {}); queryClient.setQueryData(recurrence, {});
    const { result } = renderHook(() => useSessionTypeMutations(), { wrapper: wrapper(queryClient) });
    await act(async () => { await result.current.update.mutateAsync({ id: "type", input: { status: "archived" } }); });
    await waitFor(() => expect(queryClient.getQueryState(manage)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(read)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(recurrence)?.isInvalidated).toBe(true);
  });
});
