import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { useTimetableManageGate } from "./timetable-manage-gate";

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

const INST = "33333333-3333-3333-3333-333333333333";
const MEM = "11111111-1111-1111-1111-111111111111";

function base(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST,
    selectedInstitution: { membershipId: MEM },
    isReady: true,
  });
  mockUseMeBootstrap.mockReturnValue({
    applicationUser: { id: MEM },
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "timetable.read" || p === "timetable.manage",
  });
}

function setCan(fn: (p: string) => boolean): void {
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: fn,
  });
}

describe("useTimetableManageGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    base();
  });

  it("ready only when read gate enabled AND timetable.manage granted", () => {
    const { result } = renderHook(() => useTimetableManageGate());
    expect(result.current.enabled).toBe(true);
    expect(result.current.manageScope).toBe(true);
    expect(result.current.canManage).toBe(true);
    expect(result.current.ready).toBe(true);
  });

  it("read-only caller: enabled true but canManage false, ready false", () => {
    setCan((p) => p === "timetable.read");
    const { result } = renderHook(() => useTimetableManageGate());
    expect(result.current.enabled).toBe(true);
    expect(result.current.manageScope).toBe(false);
    expect(result.current.canManage).toBe(false);
    expect(result.current.ready).toBe(false);
  });

  it("no permissions: ready false", () => {
    setCan(() => false);
    const { result } = renderHook(() => useTimetableManageGate());
    expect(result.current.enabled).toBe(false);
    expect(result.current.ready).toBe(false);
  });

  it("authorization loading: ready false", () => {
    mockUseAuthorization.mockReturnValue({
      isLoading: true,
      isError: false,
      can: () => true,
    });
    const { result } = renderHook(() => useTimetableManageGate());
    expect(result.current.ready).toBe(false);
  });

  it("exposes scope identifiers for cache partitioning", () => {
    const { result } = renderHook(() => useTimetableManageGate());
    expect(result.current.institutionId).toBe(INST);
    expect(result.current.institutionMembershipId).toBe(MEM);
    expect(result.current.applicationUserId).toBe(MEM);
  });
});
