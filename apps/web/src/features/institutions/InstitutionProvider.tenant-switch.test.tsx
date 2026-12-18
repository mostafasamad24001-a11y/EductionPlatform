import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { meKeys } from "@/features/auth/me-keys";
import { restoreSelectedInstitution } from "@/lib/institution-storage";
import { notifyInstitutionLifecycle } from "@/lib/tenant-lifecycle";

const INST_A = "33333333-3333-4333-8333-333333333333";
const INST_B = "44444444-4444-4444-8444-444444444444";
const INST_C = "55555555-5555-4555-8555-555555555555";

const mocks = vi.hoisted(() => ({
  memberships: [] as Array<{
    id: string;
    name: string;
    selectable: boolean;
    institutionStatus?: "active" | "suspended" | "archived";
  }>,
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    supabaseUser: { id: "user-1" },
    isInitializing: false,
    isPasswordRecovery: false,
  }),
}));

vi.mock("./useInstitutions", () => ({
  useInstitutions: () => ({
    institutions: mocks.memberships,
    selectableInstitutions: mocks.memberships.filter((m) => m.selectable),
    isLoading: false,
    error: null,
  }),
}));

import { InstitutionProvider, useInstitution } from "./InstitutionProvider";

let queryClient: QueryClient;

function spyOnCancel(client: QueryClient) {
  return vi.spyOn(client, "cancelQueries");
}

function spyOnInvalidate(client: QueryClient) {
  return vi.spyOn(client, "invalidateQueries");
}

let cancelSpy: ReturnType<typeof spyOnCancel>;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <InstitutionProvider>{children}</InstitutionProvider>
    </QueryClientProvider>
  );
}

type CancelFilters = {
  predicate: (q: { queryKey: readonly unknown[] }) => boolean;
};

function lastCancelFilters(): CancelFilters {
  const call = cancelSpy.mock.calls.at(-1);
  if (!call) throw new Error("cancelQueries was never called");
  return call[0] as CancelFilters;
}

describe("InstitutionProvider — tenant-switch read cancellation (Prompt 8)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    mocks.memberships = [
      { id: INST_A, name: "Alpha", selectable: true },
      { id: INST_B, name: "Beta", selectable: true },
    ];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    cancelSpy = spyOnCancel(queryClient);
  });

  afterEach(() => {
    cancelSpy.mockRestore();
    queryClient.clear();
  });

  it("cancels in-flight reads for the outgoing tenant on switch", async () => {
    const { result } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution(INST_A);
    });
    expect(result.current.selectedInstitutionId).toBe(INST_A);
    expect(cancelSpy).not.toHaveBeenCalled();

    await act(async () => {
      result.current.selectInstitution(INST_B);
    });
    expect(result.current.selectedInstitutionId).toBe(INST_B);
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    const { predicate } = lastCancelFilters();
    // Matches outgoing-tenant keys only…
    expect(predicate({ queryKey: ["timetable", "user-1", "m-1", INST_A] })).toBe(true);
    expect(predicate({ queryKey: ["authorization", "user-1", INST_A] })).toBe(true);
    // …and never the incoming tenant's keys.
    expect(predicate({ queryKey: ["timetable", "user-1", "m-1", INST_B] })).toBe(false);
    expect(predicate({ queryKey: ["authorization", "user-1", INST_B] })).toBe(false);
    // Non-array keys are ignored.
    expect(predicate({ queryKey: "not-an-array" as unknown as readonly unknown[] })).toBe(false);
  });

  it("does not cancel when re-selecting the same institution", async () => {
    const { result } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution(INST_A);
    });
    await act(async () => {
      result.current.selectInstitution(INST_A);
    });

    expect(cancelSpy).not.toHaveBeenCalled();
  });

  it("clearSelection cancels the current tenant's reads too", async () => {
    const { result } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution(INST_B);
    });
    await act(async () => {
      result.current.clearSelection();
    });

    expect(result.current.selectedInstitutionId).toBeNull();
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    const { predicate } = lastCancelFilters();
    expect(predicate({ queryKey: ["rooms", INST_B] })).toBe(true);
    expect(predicate({ queryKey: ["rooms", INST_A] })).toBe(false);
  });

  it("ignores selection of an unknown institution", async () => {
    const { result } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution("not-a-member");
    });

    expect(result.current.selectedInstitutionId).toBeNull();
    expect(cancelSpy).not.toHaveBeenCalled();
  });
});

describe("InstitutionProvider — stale selection (Phase 3 — Prompt 3)", () => {
  let invalidateSpy: ReturnType<typeof spyOnInvalidate>;

  beforeEach(() => {
    window.localStorage.clear();
    mocks.memberships = [
      { id: INST_A, name: "Alpha", selectable: true, institutionStatus: "active" },
      { id: INST_B, name: "Beta", selectable: true, institutionStatus: "active" },
      { id: INST_C, name: "Gamma", selectable: true, institutionStatus: "active" },
    ];
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    cancelSpy = spyOnCancel(queryClient);
    invalidateSpy = spyOnInvalidate(queryClient);
  });

  afterEach(() => {
    cancelSpy.mockRestore();
    invalidateSpy.mockRestore();
    queryClient.clear();
  });

  function seedTenantCaches(institutionId: string): void {
    queryClient.setQueryData(["timetable", "user-1", "m-1", institutionId], {
      rows: [institutionId],
    });
    queryClient.setQueryData(["authorization", "user-1", institutionId], {
      allowed: true,
    });
  }

  it("drops tenant caches and clears the selection when the selected institution disappears from memberships", async () => {
    const { result, rerender } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution(INST_A);
    });
    expect(result.current.selectedInstitutionId).toBe(INST_A);
    expect(restoreSelectedInstitution("user-1")).toBe(INST_A);

    seedTenantCaches(INST_A);
    seedTenantCaches(INST_B);

    mocks.memberships = mocks.memberships.filter((m) => m.id !== INST_A);
    await act(async () => {
      rerender();
    });

    expect(result.current.selectedInstitutionId).toBeNull();
    expect(result.current.selectedInstitution).toBeNull();
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_A]),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(["timetable", "user-1", "m-1", INST_A]),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_B]),
    ).toBeDefined();
    expect(
      queryClient.getQueryData(["timetable", "user-1", "m-1", INST_B]),
    ).toBeDefined();
    expect(restoreSelectedInstitution("user-1")).toBeNull();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("drops tenant caches and clears the selection when the selected institution is archived by the platform", async () => {
    const { result, rerender } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution(INST_A);
    });
    expect(restoreSelectedInstitution("user-1")).toBe(INST_A);

    seedTenantCaches(INST_A);
    seedTenantCaches(INST_B);

    mocks.memberships = mocks.memberships.map((m) =>
      m.id === INST_A
        ? { ...m, selectable: false, institutionStatus: "archived" as const }
        : m,
    );
    await act(async () => {
      rerender();
    });

    expect(result.current.institutions.map((i) => i.id)).toContain(INST_A);
    expect(result.current.selectableInstitutions.map((i) => i.id)).not.toContain(
      INST_A,
    );
    expect(result.current.selectedInstitutionId).toBeNull();
    expect(result.current.selectedInstitution).toBeNull();
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_A]),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_B]),
    ).toBeDefined();
    expect(restoreSelectedInstitution("user-1")).toBeNull();
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("lifecycle event for the selected institution clears the selection, drops its caches, and invalidates me.institutions", async () => {
    const { result } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution(INST_A);
    });
    seedTenantCaches(INST_A);
    seedTenantCaches(INST_B);

    act(() => {
      notifyInstitutionLifecycle(INST_A, "INSTITUTION_ARCHIVED");
    });

    expect(result.current.selectedInstitutionId).toBeNull();
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_A]),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(["timetable", "user-1", "m-1", INST_A]),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_B]),
    ).toBeDefined();
    expect(restoreSelectedInstitution("user-1")).toBeNull();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: meKeys.institutions });
  });

  it("lifecycle event for a non-selected institution drops only that tenant's caches and keeps the selection", async () => {
    const { result } = renderHook(() => useInstitution(), { wrapper });

    await act(async () => {
      result.current.selectInstitution(INST_A);
    });
    seedTenantCaches(INST_A);
    seedTenantCaches(INST_C);

    act(() => {
      notifyInstitutionLifecycle(INST_C, "INSTITUTION_SUSPENDED");
    });

    expect(result.current.selectedInstitutionId).toBe(INST_A);
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_C]),
    ).toBeUndefined();
    expect(
      queryClient.getQueryData(["authorization", "user-1", INST_A]),
    ).toBeDefined();
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: meKeys.institutions });
  });
});
