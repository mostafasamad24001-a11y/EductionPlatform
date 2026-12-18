import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useRoomMutations } from "./use-room-mutations";
import { useRooms } from "./use-rooms";
import { roomKeys } from "./room-keys";
import { timetableKeys } from "../timetable-keys";

const mocks = vi.hoisted(() => ({ api: vi.fn(), auth: vi.fn(), institution: vi.fn(), me: vi.fn(), authorization: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mocks.auth() }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({ useInstitution: () => mocks.institution() }));
vi.mock("@/features/auth/useMeBootstrap", () => ({ useMeBootstrap: () => mocks.me() }));
vi.mock("@/features/authorization/use-authorization", () => ({ useAuthorization: () => mocks.authorization() }));

const userId = "11111111-1111-4111-8111-111111111111";
const membershipId = "22222222-2222-4222-8222-222222222222";
const institutionId = "33333333-3333-4333-8333-333333333333";
const roomId = "44444444-4444-4444-8444-444444444444";
const gate = { applicationUserId: userId, institutionMembershipId: membershipId, institutionId,
  manageScope: true, enabled: true, ready: true, canManage: true };

function setAccess(manage: boolean) {
  mocks.auth.mockReturnValue({ isAuthenticated: true });
  mocks.institution.mockReturnValue({ selectedInstitutionId: institutionId, selectedInstitution: { membershipId }, isReady: true });
  mocks.me.mockReturnValue({ applicationUser: { id: userId } });
  mocks.authorization.mockReturnValue({ isLoading: false, isError: false,
    can: (permission: string) => permission === "timetable.read" || (manage && permission === "timetable.manage") });
}
function client() { return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); }
function wrapper(queryClient: QueryClient) { return ({ children }: { children: ReactNode }) =>
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>; }

beforeEach(() => { vi.clearAllMocks(); setAccess(true); });

describe("room hooks security and cache behavior", () => {
  it("does not issue room discovery for a timetable.read-only caller", async () => {
    setAccess(false); const queryClient = client(); renderHook(() => useRooms({ limit: 50, offset: 0 }), { wrapper: wrapper(queryClient) });
    await new Promise((resolve) => setTimeout(resolve, 0)); expect(mocks.api).not.toHaveBeenCalled();
  });

  it("rechecks manage permission at mutation execution and performs zero writes after permission loss", async () => {
    const queryClient = client(); const { result, rerender } = renderHook(() => useRoomMutations(), { wrapper: wrapper(queryClient) });
    setAccess(false); rerender();
    await expect(result.current.update.mutateAsync({ id: roomId, input: { status: "archived" } })).rejects.toThrow();
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("invalidates only room caches for the same identity, membership, and tenant", async () => {
    mocks.api.mockResolvedValue({ id: roomId }); const queryClient = client();
    const current = roomKeys.list(gate, { limit: 50, offset: 0 });
    const otherTenant = roomKeys.list({ ...gate, institutionId: "55555555-5555-4555-8555-555555555555" }, { limit: 50, offset: 0 });
    queryClient.setQueryData(current, { rooms: [] }); queryClient.setQueryData(otherTenant, { rooms: [] });
    const { result } = renderHook(() => useRoomMutations(), { wrapper: wrapper(queryClient) });
    await act(async () => { await result.current.create.mutateAsync({ name: "Lab" }); });
    await waitFor(() => expect(queryClient.getQueryState(current)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(otherTenant)?.isInvalidated).toBe(false);
  });

  it("invalidates both manage and read timetable cache scopes after a room write", async () => {
    mocks.api.mockResolvedValue({ id: roomId }); const queryClient = client();
    const filters = { dateFrom: "2026-09-01", dateTo: "2026-09-02", limit: 200 as const };
    const manageKey = timetableKeys.list(userId, membershipId, institutionId, true, filters);
    const readKey = timetableKeys.list(userId, membershipId, institutionId, false, filters);
    queryClient.setQueryData(manageKey, {}); queryClient.setQueryData(readKey, {});
    const { result } = renderHook(() => useRoomMutations(), { wrapper: wrapper(queryClient) });
    await act(async () => { await result.current.update.mutateAsync({ id: roomId, input: { name: "Lab 2" } }); });
    await waitFor(() => expect(queryClient.getQueryState(manageKey)?.isInvalidated).toBe(true));
    expect(queryClient.getQueryState(readKey)?.isInvalidated).toBe(true);
  });
});
