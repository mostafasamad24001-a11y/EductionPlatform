import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import {
  useAcademicYears,
  useAcademicYear,
} from "./use-academic-years";
import { useAcademicTermsByYear } from "./use-academic-terms";
import {
  useCurrentAcademicTerm,
  useCurrentAcademicYear,
} from "./use-academic-context";
import { useSubjects } from "./use-subjects";
import { academicKeys } from "./academic-keys";
import { ApiClientError } from "@/lib/api-client";

const { mockTenantApiClient, mockUseInstitution, mockUseAuthorization, mockUseAuth } =
  vi.hoisted(() => ({
    mockTenantApiClient: vi.fn(),
    mockUseInstitution: vi.fn(),
    mockUseAuthorization: vi.fn(),
    mockUseAuth: vi.fn(),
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

function allowAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: "11111111-1111-1111-1111-111111111111",
    isReady: true,
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "academics.read",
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

describe("academic query authorization gating (fail closed)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("does not fire when user lacks academics.read (student → 0 academic requests)", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: () => false,
    });

    const { result } = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire while authorization is loading", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: true,
      isError: false,
      can: () => true,
    });

    const { result } = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire when authorization errored", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: true,
      can: () => true,
    });

    const { result } = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire when no institution is selected", () => {
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: null,
      isReady: true,
    });

    const { result } = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire when institution selection is not ready", () => {
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: null,
      isReady: false,
    });

    const { result } = renderHook(() => useSubjects(), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("does not fire when unauthenticated", () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false });

    const { result } = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("detail query does not fire when the required entity ID is absent", () => {
    const { result } = renderHook(() => useAcademicYear(undefined), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });

  it("filtered terms query does not fire when year ID is absent", () => {
    const { result } = renderHook(() => useAcademicTermsByYear(undefined), {
      wrapper: createWrapper(),
    });

    expect(result.current.isEnabled).toBe(false);
    expect(mockTenantApiClient).not.toBeCalled();
  });
});

describe("academic queries tenant flow", () => {
  const INST_A = "11111111-1111-1111-1111-111111111111";
  const INST_B = "22222222-2222-2222-2222-222222222222";
  const YEAR_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const TERM_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("tenantApiClient receives the selected institutionId", async () => {
    mockTenantApiClient.mockResolvedValue({ academicYears: [] });

    const { result } = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/academic-years",
      INST_A,
      { signal: expect.any(AbortSignal) },
    );
  });

  it("institution switch produces a request against the new tenant dimension", async () => {
    mockTenantApiClient.mockResolvedValue({ academicYears: [] });

    const first = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));

    // Switch institution context
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: INST_B,
      isReady: true,
    });

    const second = renderHook(() => useAcademicYears(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(second.result.current.isSuccess).toBe(true));

    const institutionsRequested = mockTenantApiClient.mock.calls.map(
      (call) => call[1],
    );
    expect(institutionsRequested).toContain(INST_A);
    expect(institutionsRequested).toContain(INST_B);

    // Keys differ per institution — no cross-tenant cache reuse;
    // TanStack Query v5 does not expose queryKey on the result, so verify
    // via the key factory that the two calls used distinct tenant-scoped keys.
    const keyA = academicKeys.years(INST_A);
    const keyB = academicKeys.years(INST_B);
    expect(keyA).not.toEqual(keyB);
    expect(keyB).toContain(INST_B);
  });

  it("detail query passes the entity ID in the path and institution in the header dimension", async () => {
    mockTenantApiClient.mockResolvedValue({
      id: YEAR_ID,
      name: "2025/26",
    });

    const { result } = renderHook(() => useAcademicYear(YEAR_ID), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/academic-years/${YEAR_ID}`,
      INST_A,
      { signal: expect.any(AbortSignal) },
    );
  });

  it("filtered terms query requests with academicYearId filter", async () => {
    mockTenantApiClient.mockResolvedValue({ academicTerms: [] });

    const { result } = renderHook(
      () => useAcademicTermsByYear(YEAR_ID),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/academic-terms?academicYearId=${YEAR_ID}`,
      INST_A,
      { signal: expect.any(AbortSignal) },
    );
  });

  it("current academic context reads are tenant-scoped and cancellable", async () => {
    mockTenantApiClient.mockResolvedValueOnce({ id: YEAR_ID, name: "2026/27" });
    const year = renderHook(() => useCurrentAcademicYear(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(year.result.current.isSuccess).toBe(true));
    expect(year.result.current.data?.id).toBe(YEAR_ID);

    mockTenantApiClient.mockResolvedValueOnce({ id: TERM_ID, name: "Autumn" });
    const term = renderHook(() => useCurrentAcademicTerm(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(term.result.current.isSuccess).toBe(true));
    expect(term.result.current.data?.id).toBe(TERM_ID);

    expect(mockTenantApiClient).toHaveBeenNthCalledWith(
      1,
      "/academic-years/current",
      INST_A,
      { signal: expect.any(AbortSignal) },
    );
    expect(mockTenantApiClient).toHaveBeenNthCalledWith(
      2,
      "/academic-terms/current",
      INST_A,
      { signal: expect.any(AbortSignal) },
    );
  });

  it("treats the explicit no-current-year response as an empty context", async () => {
    mockTenantApiClient.mockRejectedValueOnce(
      new ApiClientError(404, {
        code: "NO_CURRENT_YEAR",
        message: "No current academic year found",
      }),
    );
    const year = renderHook(() => useCurrentAcademicYear(), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(year.result.current.isSuccess).toBe(true));
    expect(year.result.current.data).toBeNull();
  });
});
