import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import {
  discoveryKeys,
  normalizeMembershipIds,
  useOfferingDiscovery,
  useTeacherBrowse,
  useTeacherEligibility,
  DISCOVERY_PAGE_SIZE,
} from "./use-timetable-discovery";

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
const OFFERING = "b0000000-0000-0000-0000-000000000001";
const T1 = "c0000000-0000-0000-0000-000000000001";
const T2 = "c0000000-0000-0000-0000-000000000002";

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

function makeWrapper(): {
  wrapper: ({ children }: { children: ReactNode }) => React.JSX.Element;
} {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  };
}

describe("discoveryKeys (cache partitioning)", () => {
  it("every discovery key contains all four scope dimensions", () => {
    expect(discoveryKeys.offerings(AU, IM, INST, true, "", 100)).toEqual([
      "timetable", "discovery", "offerings", AU, IM, INST, true, "", 100,
    ]);
    expect(discoveryKeys.teacherBrowse(AU, IM, INST, true, OFFERING, "a", 100)).toEqual([
      "timetable", "discovery", "teachers", "browse", AU, IM, INST, true, OFFERING, "a", 100,
    ]);
    const elig = discoveryKeys.teacherEligibility(AU, IM, INST, true, OFFERING, [T2, T1]);
    expect(elig).toEqual([
      "timetable", "discovery", "teachers", "eligibility", AU, IM, INST, true, OFFERING, [T2, T1],
    ]);
  });

  it("eligibility key differs by manageScope (never cross-scope)", () => {
    expect(
      discoveryKeys.teacherEligibility(AU, IM, INST, true, OFFERING, [T1]),
    ).not.toEqual(
      discoveryKeys.teacherEligibility(AU, IM, INST, false, OFFERING, [T1]),
    );
  });
});

describe("normalizeMembershipIds", () => {
  it("dedupes + sorts for deterministic eligibility cache keys", () => {
    expect(normalizeMembershipIds([T2, T1, T2, T1])).toEqual([T1, T2]);
  });
});

describe("useOfferingDiscovery", () => {
  beforeEach(() => vi.clearAllMocks());

  it("disabled (not ready) issues ZERO discovery requests", async () => {
    allowReadOnly();
    const { wrapper } = makeWrapper();
    renderHook(() => useOfferingDiscovery(""), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("first page uses limit=100 (page size) with offset as page state", async () => {
    allowManage();
    const { wrapper } = makeWrapper();
    mockTenantApiClient.mockResolvedValue({
      offerings: [],
      limit: DISCOVERY_PAGE_SIZE,
      offset: 0,
      hasMore: false,
    });
    renderHook(() => useOfferingDiscovery(""), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const path = mockTenantApiClient.mock.calls[0]![0]! as string;
    expect(path).toContain("limit=100");
    expect(path).toContain("offset=0");
    expect(mockTenantApiClient.mock.calls[0]![1]!).toBe(INST);
  });

  it("includes trimmed q when provided", async () => {
    allowManage();
    const { wrapper } = makeWrapper();
    mockTenantApiClient.mockResolvedValue({
      offerings: [],
      limit: DISCOVERY_PAGE_SIZE,
      offset: 0,
      hasMore: false,
    });
    renderHook(() => useOfferingDiscovery("  math  "), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const path = mockTenantApiClient.mock.calls[0]![0]! as string;
    expect(path).toContain("q=math");
  });
});

describe("useTeacherEligibility serializer", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends REPEATED membershipIds params (not JSON)", async () => {
    allowManage();
    const { wrapper } = makeWrapper();
    mockTenantApiClient.mockResolvedValue({
      teachers: [{ membershipId: T1, displayName: "A", avatarUrl: null }],
    });
    renderHook(() => useTeacherEligibility(OFFERING, [T2, T1]), { wrapper });
    await waitFor(() => expect(mockTenantApiClient).toHaveBeenCalled());
    const path = mockTenantApiClient.mock.calls[0]![0]! as string;
    expect(path).toContain(
      `/scheduled-sessions/discovery/offerings/${OFFERING}/teachers?membershipIds=${T1}&membershipIds=${T2}`,
    );
    expect(path).not.toContain("[");
  });

  it("disabled when no eligible ids present", async () => {
    allowManage();
    const { wrapper } = makeWrapper();
    renderHook(() => useTeacherEligibility(OFFERING, []), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });
});

describe("useTeacherBrowse", () => {
  beforeEach(() => vi.clearAllMocks());

  it("read-only caller issues zero browse requests", async () => {
    allowReadOnly();
    const { wrapper } = makeWrapper();
    renderHook(() => useTeacherBrowse(OFFERING, ""), { wrapper });
    await new Promise((r) => setTimeout(r, 50));
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });
});

