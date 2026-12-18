import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useTimetableReadGate } from "./timetable-gate";

const {
  mockUseAuth,
  mockUseInstitution,
  mockUseMeBootstrap,
  mockUseAuthorization,
} = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUseInstitution: vi.fn(),
  mockUseMeBootstrap: vi.fn(),
  mockUseAuthorization: vi.fn(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => mockUseInstitution(),
}));

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => mockUseMeBootstrap(),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => mockUseAuthorization(),
}));

function allowAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: "33333333-3333-3333-3333-333333333333",
    selectedInstitution: { membershipId: "11111111-1111-1111-1111-111111111111" },
    isReady: true,
  });
  mockUseMeBootstrap.mockReturnValue({
    applicationUser: { id: "11111111-1111-1111-1111-111111111111" },
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "timetable.read",
  });
}

describe("useTimetableReadGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("enabled when all dimensions present and timetable.read granted", () => {
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(true);
    expect(result.current.institutionId).toBe(
      "33333333-3333-3333-3333-333333333333",
    );
    expect(result.current.institutionMembershipId).toBe(
      "11111111-1111-1111-1111-111111111111",
    );
    expect(result.current.applicationUserId).toBe(
      "11111111-1111-1111-1111-111111111111",
    );
    expect(result.current.manageScope).toBe(false);
  });

  it("disabled when not authenticated", () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
  });

  it("disabled when institution context not ready", () => {
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: "33333333-3333-3333-3333-333333333333",
      selectedInstitution: { membershipId: "11111111-1111-1111-1111-111111111111" },
      isReady: false,
    });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
  });

  it("disabled when no selected institution", () => {
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: null,
      selectedInstitution: null,
      isReady: true,
    });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
    expect(result.current.institutionId).toBeNull();
  });

  it("disabled when no application user", () => {
    mockUseMeBootstrap.mockReturnValue({ applicationUser: null });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
  });

  it("disabled when no institution membership", () => {
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: "33333333-3333-3333-3333-333333333333",
      selectedInstitution: null,
      isReady: true,
    });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
    expect(result.current.institutionMembershipId).toBeNull();
  });

  it("disabled while authorization loading", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: true,
      isError: false,
      can: () => true,
    });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
  });

  it("disabled on authorization error", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: true,
      can: () => true,
    });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
  });

  it("disabled without timetable.read", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: () => false,
    });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
  });

  it("manageScope true only when read gate enabled and timetable.manage granted", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: (p: string) =>
        p === "timetable.read" || p === "timetable.manage",
    });
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(true);
    expect(result.current.manageScope).toBe(true);
  });

  it("manageScope false when read gate disabled", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: (p: string) => p === "timetable.manage",
    });
    // no timetable.read -> enabled false -> manageScope false
    const { result } = renderHook(() => useTimetableReadGate());
    expect(result.current.enabled).toBe(false);
    expect(result.current.manageScope).toBe(false);
  });
});
