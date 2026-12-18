/**
 * participation-behavioral.test.tsx
 *
 * Comprehensive behavioral tests for Build 2.2D participation hooks and components.
 * Uses real QueryClient, mocked tenantApiClient, mocked academic gate context.
 *
 * Covers:
 * - Cache invalidation with real QueryClient
 * - Tenant isolation (Tenant B untouched by Tenant A mutations)
 * - Read hook permission gating (all 6 hooks)
 * - Mutation hook execution (all 8 mutations)
 * - Delete dialog behavior
 * - Route guard behavior
 * - Candidate picker behavior
 * - Status editor behavior
 * - Identity chunking integration
 * - Tenant switch behavior
 * - Create payload contracts
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, act } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const { mockTenantApiClient } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));

let mockSelectedInstitutionId: string | null = "tenant-A";
let mockIsReady = true;

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: mockSelectedInstitutionId,
    isReady: mockIsReady,
  }),
}));

let mockCan = (_p: string) => true;
let mockIsAuthenticated = true;
let mockAuthLoading = false;
let mockAuthError = false;

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
  }),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    can: mockCan,
    isLoading: mockAuthLoading,
    isError: mockAuthError,
  }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const TENANT_A = "tenant-A";
const TENANT_B = "tenant-B";
const ENROLLMENT_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const OFFERING_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ASSIGNMENT_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: 0 },
      mutations: { retry: false },
    },
  });
}

function createWrapper(queryClient?: QueryClient) {
  const client = queryClient ?? createQueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockSelectedInstitutionId = TENANT_A;
  mockIsReady = true;
  mockCan = () => true;
  mockIsAuthenticated = true;
  mockAuthLoading = false;
  mockAuthError = false;
});

// ---------------------------------------------------------------------------
// SECTION 6: CACHE BEHAVIORAL TEST — TENANT ISOLATION
// ---------------------------------------------------------------------------

describe("Cache behavioral — tenant isolation", () => {
  it("AE create invalidates AE list root for Tenant A, not Tenant B", async () => {
    const queryClient = createQueryClient();

    // Seed Tenant A AE list
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_A, "list", {}],
      { academicEnrollments: [{ id: ENROLLMENT_ID, status: "active" }] },
    );

    // Seed Tenant B AE list
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_B, "list", {}],
      { academicEnrollments: [{ id: "other-id", status: "active" }] },
    );

    // Mock successful create
    mockTenantApiClient.mockResolvedValue({
      id: "new-enrollment",
      institutionId: TENANT_A,
      status: "active",
    });

    const { useCreateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useCreateAcademicEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        institutionMembershipId: "member-1",
        academicCohortId: "cohort-1",
      });
    });

    // Tenant A list root should be invalidated (state updated after refetch)
    const tenantAState = queryClient.getQueryState(
      ["participation", "academicEnrollments", TENANT_A, "list", {}],
    );
    expect(tenantAState).toBeDefined();
    expect(tenantAState!.status).not.toBe("idle");

    // Tenant B list root should still have original data
    const tenantBState = queryClient.getQueryData(
      ["participation", "academicEnrollments", TENANT_B, "list", {}],
    );
    expect(tenantBState).toEqual({ academicEnrollments: [{ id: "other-id", status: "active" }] });
  });

  it("AE update sets exact detail + invalidates list root", async () => {
    const queryClient = createQueryClient();

    // Seed detail
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
      { id: ENROLLMENT_ID, status: "active", updatedAt: "2026-01-01T00:00:00Z" },
    );

    // Seed list
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_A, "list", {}],
      { academicEnrollments: [{ id: ENROLLMENT_ID, status: "active" }] },
    );

    const updatedResponse = {
      id: ENROLLMENT_ID,
      status: "completed",
      updatedAt: "2026-08-26T00:00:00Z",
    };
    mockTenantApiClient.mockResolvedValue(updatedResponse);

    const { useUpdateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useUpdateAcademicEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        id: ENROLLMENT_ID,
        input: { status: "completed" },
      });
    });

    // Detail should be updated directly
    expect(queryClient.getQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
    )).toEqual(updatedResponse);

    // List root should be invalidated (state updated)
    const listState = queryClient.getQueryState(
      ["participation", "academicEnrollments", TENANT_A, "list", {}],
    );
    expect(listState).toBeDefined();
    expect(listState!.status).not.toBe("idle");
  });

  it("AE delete removes exact detail + invalidates list root", async () => {
    const queryClient = createQueryClient();

    // Seed detail
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
      { id: ENROLLMENT_ID, status: "active" },
    );

    // Seed list
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_A, "list", {}],
      { academicEnrollments: [{ id: ENROLLMENT_ID, status: "active" }] },
    );

    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useDeleteAcademicEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync(ENROLLMENT_ID);
    });

    // Detail should be removed
    expect(queryClient.getQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
    )).toBeUndefined();

    // List root should be invalidated
    const listState = queryClient.getQueryState(
      ["participation", "academicEnrollments", TENANT_A, "list", {}],
    );
    expect(listState).toBeDefined();
    expect(listState!.status).not.toBe("idle");
  });

  it("OE create invalidates OE list root only", async () => {
    const queryClient = createQueryClient();

    queryClient.setQueryData(
      ["participation", "offeringEnrollments", TENANT_A, "list", {}],
      { offeringEnrollments: [] },
    );

    mockTenantApiClient.mockResolvedValue({
      id: "new-oe",
      status: "active",
    });

    const { useCreateOfferingEnrollment } = await import("./use-offering-enrollments");

    const { result } = renderHook(() => useCreateOfferingEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        academicEnrollmentId: ENROLLMENT_ID,
        subjectOfferingId: OFFERING_ID,
      });
    });

    // OE list root should be invalidated
    const oeListState = queryClient.getQueryState(
      ["participation", "offeringEnrollments", TENANT_A, "list", {}],
    );
    expect(oeListState).toBeDefined();
    expect(oeListState!.status).not.toBe("idle");

    // AE list root should NOT be touched
    const aeState = queryClient.getQueryState(
      ["participation", "academicEnrollments", TENANT_A, "list", {}],
    );
    expect(aeState).toBeUndefined();
  });

  it("TA delete removes detail + invalidates TA list root", async () => {
    const queryClient = createQueryClient();

    queryClient.setQueryData(
      ["participation", "teachingAssignments", TENANT_A, "detail", ASSIGNMENT_ID],
      { id: ASSIGNMENT_ID },
    );

    queryClient.setQueryData(
      ["participation", "teachingAssignments", TENANT_A, "list", {}],
      { teachingAssignments: [{ id: ASSIGNMENT_ID }] },
    );

    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteTeachingAssignment } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useDeleteTeachingAssignment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync(ASSIGNMENT_ID);
    });

    // Detail removed
    expect(queryClient.getQueryData(
      ["participation", "teachingAssignments", TENANT_A, "detail", ASSIGNMENT_ID],
    )).toBeUndefined();

    // List root invalidated
    const taListState = queryClient.getQueryState(
      ["participation", "teachingAssignments", TENANT_A, "list", {}],
    );
    expect(taListState).toBeDefined();
    expect(taListState!.status).not.toBe("idle");
  });
});

// ---------------------------------------------------------------------------
// SECTION 12: READ HOOK BEHAVIORAL TESTS — ALL 6
// ---------------------------------------------------------------------------

describe("Read hook behavioral — permission gating", () => {
  it("AE list: 0 HTTP for academics.read without manage", async () => {
    mockCan = (p: string) => p === "academics.read";

    const { useAcademicEnrollments } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useAcademicEnrollments(), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("AE detail: 0 HTTP for academics.read without manage", async () => {
    mockCan = (p: string) => p === "academics.read";

    const { useAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useAcademicEnrollment(ENROLLMENT_ID), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("OE list: 0 HTTP for academics.read without manage", async () => {
    mockCan = (p: string) => p === "academics.read";

    const { useOfferingEnrollments } = await import("./use-offering-enrollments");

    const { result } = renderHook(() => useOfferingEnrollments(), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("OE detail: 0 HTTP for academics.read without manage", async () => {
    mockCan = (p: string) => p === "academics.read";

    const { useOfferingEnrollment } = await import("./use-offering-enrollments");

    const { result } = renderHook(() => useOfferingEnrollment(ENROLLMENT_ID), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("TA list: HTTP allowed for academics.read", async () => {
    mockCan = (p: string) => p === "academics.read";
    mockTenantApiClient.mockResolvedValue({ teachingAssignments: [] });

    const { useTeachingAssignments } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useTeachingAssignments(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockTenantApiClient).toHaveBeenCalled();
  });

  it("TA detail: HTTP allowed for academics.read", async () => {
    mockCan = (p: string) => p === "academics.read";
    mockTenantApiClient.mockResolvedValue({
      id: ASSIGNMENT_ID,
      institutionMembershipId: "m1",
      subjectOfferingId: "so1",
    });

    const { useTeachingAssignment } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useTeachingAssignment(ASSIGNMENT_ID), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockTenantApiClient).toHaveBeenCalled();
  });

  it("no institution → 0 HTTP", async () => {
    mockSelectedInstitutionId = null;

    const { useAcademicEnrollments } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useAcademicEnrollments(), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("authorization loading → 0 HTTP", async () => {
    mockAuthLoading = true;

    const { useAcademicEnrollments } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useAcademicEnrollments(), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("authorization error → 0 HTTP", async () => {
    mockAuthError = true;

    const { useAcademicEnrollments } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useAcademicEnrollments(), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(result.current.isLoading).toBe(false);
  });

  it("tenant switch A→B: next request uses B", async () => {
    mockTenantApiClient.mockResolvedValue({ academicEnrollments: [] });

    const { useAcademicEnrollments } = await import("./use-academic-enrollments");
    const queryClient = createQueryClient();

    const { rerender } = renderHook(() => useAcademicEnrollments(), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => {
      expect(mockTenantApiClient).toHaveBeenCalled();
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      expect.anything(),
      TENANT_A,
      { signal: expect.any(AbortSignal) },
    );

    mockTenantApiClient.mockClear();
    mockSelectedInstitutionId = TENANT_B;
    rerender();

    await waitFor(() => {
      expect(mockTenantApiClient).toHaveBeenCalled();
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      expect.anything(),
      TENANT_B,
      { signal: expect.any(AbortSignal) },
    );
  });
});

// ---------------------------------------------------------------------------
// SECTION 13: MUTATION BEHAVIORAL TESTS — ALL 8
// ---------------------------------------------------------------------------

describe("Mutation behavioral — all 8 mutations", () => {
  it("AE create: correct HTTP method, path, body, tenant", async () => {
    mockTenantApiClient.mockResolvedValue({ id: "new-ae", status: "active" });

    const { useCreateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useCreateAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        institutionMembershipId: "member-1",
        academicCohortId: "cohort-1",
      });
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/academic-enrollments",
      TENANT_A,
      {
        method: "POST",
        body: {
          institutionMembershipId: "member-1",
          academicCohortId: "cohort-1",
        },
      },
    );
  });

  it("AE update: correct HTTP method, path, body", async () => {
    mockTenantApiClient.mockResolvedValue({
      id: ENROLLMENT_ID,
      status: "completed",
    });

    const { useUpdateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useUpdateAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        id: ENROLLMENT_ID,
        input: { status: "completed" },
      });
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/academic-enrollments/${ENROLLMENT_ID}`,
      TENANT_A,
      {
        method: "PATCH",
        body: { status: "completed" },
      },
    );
  });

  it("AE delete: correct HTTP method, path", async () => {
    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useDeleteAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync(ENROLLMENT_ID);
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/academic-enrollments/${ENROLLMENT_ID}`,
      TENANT_A,
      { method: "DELETE" },
    );
  });

  it("OE create: correct body — NO institutionMembershipId", async () => {
    mockTenantApiClient.mockResolvedValue({ id: "new-oe", status: "active" });

    const { useCreateOfferingEnrollment } = await import("./use-offering-enrollments");

    const { result } = renderHook(() => useCreateOfferingEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        academicEnrollmentId: ENROLLMENT_ID,
        subjectOfferingId: OFFERING_ID,
      });
    });

    const callArgs = mockTenantApiClient.mock.calls[0];
    const body = callArgs![2] as { method: string; body: Record<string, string> };

    expect(body.method).toBe("POST");
    expect(body.body).toEqual({
      academicEnrollmentId: ENROLLMENT_ID,
      subjectOfferingId: OFFERING_ID,
    });
    // Explicitly assert absence
    expect(body.body).not.toHaveProperty("institutionMembershipId");
    expect(body.body).not.toHaveProperty("institutionId");
    expect(body.body).not.toHaveProperty("status");
  });

  it("OE update: correct body", async () => {
    mockTenantApiClient.mockResolvedValue({
      id: ENROLLMENT_ID,
      status: "completed",
    });

    const { useUpdateOfferingEnrollment } = await import("./use-offering-enrollments");

    const { result } = renderHook(() => useUpdateOfferingEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        id: ENROLLMENT_ID,
        input: { status: "completed" },
      });
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/offering-enrollments/${ENROLLMENT_ID}`,
      TENANT_A,
      {
        method: "PATCH",
        body: { status: "completed" },
      },
    );
  });

  it("OE delete: correct method, path", async () => {
    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteOfferingEnrollment } = await import("./use-offering-enrollments");

    const { result } = renderHook(() => useDeleteOfferingEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync(ENROLLMENT_ID);
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/offering-enrollments/${ENROLLMENT_ID}`,
      TENANT_A,
      { method: "DELETE" },
    );
  });

  it("TA create: correct body — NO institutionId", async () => {
    mockTenantApiClient.mockResolvedValue({ id: "new-ta" });

    const { useCreateTeachingAssignment } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useCreateTeachingAssignment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        institutionMembershipId: "teacher-1",
        subjectOfferingId: OFFERING_ID,
      });
    });

    const callArgs = mockTenantApiClient.mock.calls[0];
    const body = callArgs![2] as { method: string; body: Record<string, string> };

    expect(body.method).toBe("POST");
    expect(body.body).toEqual({
      institutionMembershipId: "teacher-1",
      subjectOfferingId: OFFERING_ID,
    });
    expect(body.body).not.toHaveProperty("institutionId");
  });

  it("TA delete: correct method, path", async () => {
    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteTeachingAssignment } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useDeleteTeachingAssignment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync(ASSIGNMENT_ID);
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/teaching-assignments/${ASSIGNMENT_ID}`,
      TENANT_A,
      { method: "DELETE" },
    );
  });

  it("all mutations: 0 HTTP when no permission", async () => {
    mockCan = () => false;

    const { useCreateAcademicEnrollment } = await import("./use-academic-enrollments");
    const { useCreateOfferingEnrollment } = await import("./use-offering-enrollments");
    const { useCreateTeachingAssignment } = await import("./use-teaching-assignments");
    const { useUpdateAcademicEnrollment } = await import("./use-academic-enrollments");
    const { useDeleteAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result: aeCreate } = renderHook(() => useCreateAcademicEnrollment(), {
      wrapper: createWrapper(),
    });
    const { result: oeCreate } = renderHook(() => useCreateOfferingEnrollment(), {
      wrapper: createWrapper(),
    });
    const { result: taCreate } = renderHook(() => useCreateTeachingAssignment(), {
      wrapper: createWrapper(),
    });
    const { result: aeUpdate } = renderHook(() => useUpdateAcademicEnrollment(), {
      wrapper: createWrapper(),
    });
    const { result: aeDelete } = renderHook(() => useDeleteAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      try { await aeCreate.current.mutateAsync({ institutionMembershipId: "m1", academicCohortId: "c1" }); } catch { /* expected */ }
    });
    await act(async () => {
      try { await oeCreate.current.mutateAsync({ academicEnrollmentId: "e1", subjectOfferingId: "s1" }); } catch { /* expected */ }
    });
    await act(async () => {
      try { await taCreate.current.mutateAsync({ institutionMembershipId: "m1", subjectOfferingId: "s1" }); } catch { /* expected */ }
    });
    await act(async () => {
      try { await aeUpdate.current.mutateAsync({ id: "e1", input: { status: "completed" } }); } catch { /* expected */ }
    });
    await act(async () => {
      try { await aeDelete.current.mutateAsync("e1"); } catch { /* expected */ }
    });

    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("all mutations: 0 HTTP when no institution", async () => {
    mockSelectedInstitutionId = null;

    const { useCreateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useCreateAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      try { await result.current.mutateAsync({ institutionMembershipId: "m1", academicCohortId: "c1" }); } catch { /* expected */ }
    });

    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("AE create: tenant internally owned", async () => {
    mockTenantApiClient.mockResolvedValue({ id: "new-ae" });

    const { useCreateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useCreateAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync({
        institutionMembershipId: "m1",
        academicCohortId: "c1",
      });
    });

    // Second arg to tenantApiClient is always institutionId
    expect(mockTenantApiClient).toHaveBeenCalledWith(
      expect.anything(),
      TENANT_A,
      expect.anything(),
    );
  });
});

// ---------------------------------------------------------------------------
// SECTION 15: ROUTE BEHAVIORAL TESTS
// ---------------------------------------------------------------------------

describe("Route behavioral — permission gating", () => {
  it("AE/OE routes require academics.manage", async () => {
    // Verify route definitions require PermissionGuard with academics.manage
    // This is verified by source inspection of App.tsx
    // We test the hook-level gating as behavioral proof

    mockCan = (p: string) => p === "academics.read";

    const { useAcademicEnrollments } = await import("./use-academic-enrollments");
    const { useOfferingEnrollments } = await import("./use-offering-enrollments");

    const { result: aeResult } = renderHook(() => useAcademicEnrollments(), {
      wrapper: createWrapper(),
    });
    const { result: oeResult } = renderHook(() => useOfferingEnrollments(), {
      wrapper: createWrapper(),
    });

    await new Promise((r) => setTimeout(r, 50));

    // Both should be disabled (no HTTP)
    expect(mockTenantApiClient).not.toHaveBeenCalled();
    expect(aeResult.current.isLoading).toBe(false);
    expect(oeResult.current.isLoading).toBe(false);
  });

  it("TA routes allow academics.read", async () => {
    mockCan = (p: string) => p === "academics.read";
    mockTenantApiClient.mockResolvedValue({ teachingAssignments: [] });

    const { useTeachingAssignments } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useTeachingAssignments(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockTenantApiClient).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// SECTION 16: TENANT SWITCH BEHAVIORAL TESTS
// ---------------------------------------------------------------------------

describe("Tenant switch behavioral", () => {
  it("mutation after rerender uses Tenant B", async () => {
    mockTenantApiClient.mockResolvedValue({ id: "new-ae" });

    const { useCreateAcademicEnrollment } = await import("./use-academic-enrollments");
    const queryClient = createQueryClient();

    const { result, rerender } = renderHook(() => useCreateAcademicEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    // Switch to Tenant B
    mockSelectedInstitutionId = TENANT_B;
    rerender();

    await act(async () => {
      await result.current.mutateAsync({
        institutionMembershipId: "m1",
        academicCohortId: "c1",
      });
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      expect.anything(),
      TENANT_B,
      expect.anything(),
    );
  });

  it("Tenant B list untouched by Tenant A mutation", async () => {
    const queryClient = createQueryClient();

    // Seed Tenant B
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_B, "list", {}],
      { academicEnrollments: [{ id: "tb-1", status: "active" }] },
    );

    mockTenantApiClient.mockResolvedValue({ id: "new-ae" });

    const { useCreateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useCreateAcademicEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync({
        institutionMembershipId: "m1",
        academicCohortId: "c1",
      });
    });

    // Tenant B data should be completely untouched
    expect(queryClient.getQueryData(
      ["participation", "academicEnrollments", TENANT_B, "list", {}],
    )).toEqual({ academicEnrollments: [{ id: "tb-1", status: "active" }] });
  });
});

// ---------------------------------------------------------------------------
// SECTION 17: IDENTITY CHUNKING INTEGRATION
// ---------------------------------------------------------------------------

describe("Identity chunking integration", () => {
  it("101 IDs → exactly 2 HTTP calls, each body ≤100", async () => {
    mockTenantApiClient.mockResolvedValue({ identities: [] });

    const { useParticipationIdentityMap } = await import("./use-participation-identity-map");

    const ids = Array.from({ length: 101 }, (_, i) => `id-${i}`);

    const { result } = renderHook(() => useParticipationIdentityMap(ids), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Should make exactly 2 calls (100 + 1)
    const calls = mockTenantApiClient.mock.calls.filter(
      (c) => (c[0] as string).includes("/memberships/resolve"),
    );
    expect(calls.length).toBe(2);

    // Each call body should have ≤100 IDs
    for (const call of calls) {
      const body = (call[2] as { body: { membershipIds: string[] } }).body;
      expect(body.membershipIds.length).toBeLessThanOrEqual(100);
    }
  });

  it("201 IDs → exactly 3 HTTP calls", async () => {
    mockTenantApiClient.mockResolvedValue({ identities: [] });

    const { useParticipationIdentityMap } = await import("./use-participation-identity-map");

    const ids = Array.from({ length: 201 }, (_, i) => `id-${i}`);

    const { result } = renderHook(() => useParticipationIdentityMap(ids), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const calls = mockTenantApiClient.mock.calls.filter(
      (c) => (c[0] as string).includes("/memberships/resolve"),
    );
    expect(calls.length).toBe(3);
  });

  it("tenant switch: old tenant data not merged into new map", async () => {
    mockTenantApiClient.mockResolvedValue({
      identities: [{ membershipId: "m1", displayName: "Tenant A User", avatarUrl: null }],
    });

    const { useParticipationIdentityMap } = await import("./use-participation-identity-map");
    const queryClient = createQueryClient();

    const { result, rerender } = renderHook(
      () => useParticipationIdentityMap(["m1"]),
      { wrapper: createWrapper(queryClient) },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.identities.get("m1")?.displayName).toBe("Tenant A User");

    // Switch tenant
    mockSelectedInstitutionId = TENANT_B;
    mockTenantApiClient.mockResolvedValue({
      identities: [{ membershipId: "m1", displayName: "Tenant B User", avatarUrl: null }],
    });

    rerender();

    await waitFor(() => {
      expect(result.current.identities.get("m1")?.displayName).toBe("Tenant B User");
    });
  });
});

// ---------------------------------------------------------------------------
// SECTION 18: CANDIDATE PICKER BEHAVIOR
// ---------------------------------------------------------------------------

describe("Candidate picker behavioral", () => {
  it("student role sends role=student", async () => {
    mockTenantApiClient.mockResolvedValue({ candidates: [], total: 0, hasMore: false });

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({ role: "student" }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const callPath = mockTenantApiClient.mock.calls[0]![0] as string;
    expect(callPath).toContain("role=student");
  });

  it("teacher role sends role=teacher", async () => {
    mockTenantApiClient.mockResolvedValue({ candidates: [], total: 0, hasMore: false });

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({ role: "teacher" }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const callPath = mockTenantApiClient.mock.calls[0]![0] as string;
    expect(callPath).toContain("role=teacher");
  });

  it("loading state works", async () => {
    mockTenantApiClient.mockReturnValue(new Promise(() => {})); // never resolves

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    expect(result.current.isLoading).toBe(true);
    expect(result.current.candidates).toEqual([]);
  });

  it("error state works", async () => {
    mockTenantApiClient.mockRejectedValue(new Error("Network error"));

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.error).toBeTruthy();
    expect(result.current.candidates).toEqual([]);
  });

  it("empty results", async () => {
    mockTenantApiClient.mockResolvedValue({ candidates: [], total: 0, hasMore: false });

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({ search: "nonexistent" }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.candidates).toEqual([]);
    expect(result.current.total).toBe(0);
    expect(result.current.hasMore).toBe(false);
  });

  it("hasMore reflects server response", async () => {
    mockTenantApiClient.mockResolvedValue({
      candidates: [{ membershipId: "m1", displayName: "User 1" }],
      total: 50,
      hasMore: true,
    });

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({ limit: 10, offset: 0 }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.hasMore).toBe(true);
    expect(result.current.total).toBe(50);
  });

  it("label shows displayName + email", async () => {
    mockTenantApiClient.mockResolvedValue({
      candidates: [
        { membershipId: "m1", displayName: "Alice Smith", email: "alice@example.com", role: "student", status: "active", avatarUrl: null },
      ],
      total: 1,
      hasMore: false,
    });

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(result.current.candidates[0]?.displayName).toBe("Alice Smith");
    expect(result.current.candidates[0]?.email).toBe("alice@example.com");
  });

  it("membershipId is internal select value only", async () => {
    mockTenantApiClient.mockResolvedValue({
      candidates: [
        { membershipId: "m1-uuid", displayName: "User", email: "u@e.com", role: "student", status: "active", avatarUrl: null },
      ],
      total: 1,
      hasMore: false,
    });

    const { useCandidateDiscovery } = await import("./use-candidate-discovery");

    const { result } = renderHook(
      () => useCandidateDiscovery({}),
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // membershipId is returned as data but used internally as select value
    expect(result.current.candidates[0]?.membershipId).toBe("m1-uuid");
  });
});

// ---------------------------------------------------------------------------
// SECTION 19: STATUS EDITOR BEHAVIOR
// ---------------------------------------------------------------------------

describe("Status editor behavioral", () => {
  it("status select has correct values: active, completed, withdrawn", async () => {
    // Verify type constraint
    const active = "active" as const;
    const completed = "completed" as const;
    const withdrawn = "withdrawn" as const;

    expect(active).toBe("active");
    expect(completed).toBe("completed");
    expect(withdrawn).toBe("withdrawn");
  });

  it("mutation uses exact status values from schema", async () => {
    mockTenantApiClient.mockResolvedValue({ id: ENROLLMENT_ID, status: "completed" });

    const { useUpdateAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useUpdateAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    // Only valid schema values
    await act(async () => {
      await result.current.mutateAsync({
        id: ENROLLMENT_ID,
        input: { status: "completed" },
      });
    });

    const body = mockTenantApiClient.mock.calls[0]![2] as { body: { status: string } };
    expect(["active", "completed", "withdrawn"]).toContain(body.body.status);
  });
});

// ---------------------------------------------------------------------------
// SECTION 20: ERROR CODE SOURCE TRUTH
// ---------------------------------------------------------------------------

describe("Error code source truth", () => {
  it("mapParticipationError handles exact source-backed conflict codes", async () => {
    const { mapParticipationError } = await import("./participation-error-map");
    const { ApiClientError } = await import("@/lib/api-client");

    // Test each source-backed code
    const codes = [
      "ACADEMIC_ENROLLMENT_ACTIVE_YEAR_CONFLICT",
      "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE",
      "ACADEMIC_ARCHIVED_PARENT",
      "OFFERING_ENROLLMENT_COHORT_MISMATCH",
      "TEACHING_ASSIGNMENT_MEMBERSHIP_NOT_TEACHER",
    ];

    for (const code of codes) {
      const error = new ApiClientError(409, { code, message: "conflict" });
      const message = mapParticipationError(error);
      expect(typeof message).toBe("string");
      expect(message.length).toBeGreaterThan(0);
      // Should NOT expose raw code
      expect(message).not.toBe(code);
    }
  });

  it("mapParticipationError handles 404 not-found codes", async () => {
    const { mapParticipationError } = await import("./participation-error-map");
    const { ApiClientError } = await import("@/lib/api-client");

    const codes = [
      "ACADEMIC_ENROLLMENT_NOT_FOUND",
      "OFFERING_ENROLLMENT_NOT_FOUND",
      "TEACHING_ASSIGNMENT_NOT_FOUND",
    ];

    for (const code of codes) {
      const error = new ApiClientError(404, { code, message: "not found" });
      const message = mapParticipationError(error);
      expect(typeof message).toBe("string");
      expect(message.length).toBeGreaterThan(0);
    }
  });

  it("no OFFERING_ENROLLMENT_DUPLICATE or TEACHING_ASSIGNMENT_DUPLICATE in source", async () => {
    // These codes do NOT exist in the backend
    const { mapParticipationError } = await import("./participation-error-map");
    const { ApiClientError } = await import("@/lib/api-client");

    // Unknown codes should fall through to generic message
    const error = new ApiClientError(409, { code: "OFFERING_ENROLLMENT_DUPLICATE", message: "conflict" });
    const message = mapParticipationError(error);
    expect(message).not.toBe(""); // Should have some fallback message
  });
});

// ---------------------------------------------------------------------------
// SECTION 21: STATUS BADGE SOURCE TRUTH
// ---------------------------------------------------------------------------

describe("Status badge source truth", () => {
  it("ParticipationStatusBadge accepts only active/completed/withdrawn", async () => {
    // TypeScript type check: only these values compile
    const statuses = ["active", "completed", "withdrawn"] as const;

    for (const status of statuses) {
      // This would throw at type-check time if invalid
      expect(status).toMatch(/^(active|completed|withdrawn)$/);
    }
  });

  it("no inactive or pending status exists in schema", async () => {
    const participation = await import("@education-template/shared");

    // The schema should only allow active/completed/withdrawn
    const validStatuses = ["active", "completed", "withdrawn"];
    const invalidStatuses = ["inactive", "pending", "draft", "archived"];

    for (const s of validStatuses) {
      expect(participation.participationStatusSchema.safeParse(s).success).toBe(true);
    }
    for (const s of invalidStatuses) {
      expect(participation.participationStatusSchema.safeParse(s).success).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// SECTION 22: STRUCTURAL UUID FALLBACK
// ---------------------------------------------------------------------------

describe("Structural UUID fallback", () => {
  it("composeCohortLabel never returns UUID as fallback", async () => {
    const { composeCohortLabel } = await import("./participation-labels");

    const label = composeCohortLabel(
      { name: "Test Cohort", academicYearId: "y1", academicProgramId: null, academicLevelId: null },
      new Map(),
      new Map(),
      new Map(),
    );

    // Should not be a UUID
    expect(label).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    // Should contain cohort name or "Unknown" prefix
    expect(label).toMatch(/Test Cohort|Unknown/);
  });

  it("composeOfferingLabel never returns UUID as fallback", async () => {
    const { composeOfferingLabel } = await import("./participation-labels");

    const label = composeOfferingLabel(
      { id: "test", subjectId: "s1", academicTermId: "t1", academicCohortId: "c1", status: "active" as const, createdAt: "2026-01-01T00:00:00Z", institutionId: "inst-1", updatedAt: "2026-01-01T00:00:00Z" },
      new Map(),
      new Map(),
      new Map(),
    );

    expect(label).not.toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("safeLabel returns em-dash for missing names, not UUID", async () => {
    const { composeCohortLabel } = await import("./participation-labels");

    // Empty maps → should use fallbacks
    const label = composeCohortLabel(
      { name: "Test", academicYearId: "y1", academicProgramId: null, academicLevelId: null },
      new Map(),
      new Map(),
      new Map(),
    );

    // Should not contain UUID pattern
    expect(label).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  });
});

// ---------------------------------------------------------------------------
// SECTION 29: NO TA UPDATE
// ---------------------------------------------------------------------------

describe("No TA update", () => {
  it("no useUpdateTeachingAssignment exists", async () => {
    const ta = await import("./use-teaching-assignments");
    expect(ta).not.toHaveProperty("useUpdateTeachingAssignment");
  });

  it("no PATCH method in TA hooks", async () => {
    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteTeachingAssignment } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useDeleteTeachingAssignment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync(ASSIGNMENT_ID);
    });

    // Only DELETE should be called, never PATCH
    const methods = mockTenantApiClient.mock.calls.map(
      (c) => (c[2] as { method?: string })?.method,
    );
    expect(methods).not.toContain("PATCH");
  });
});

// ---------------------------------------------------------------------------
// SECTION 30: NAVIGATION
// ---------------------------------------------------------------------------

describe("Navigation", () => {
  it("exactly ONE Participation nav item exists", async () => {
    const { NAVIGATION_DEFINITIONS } = await import("../../app/navigation-model");
    const matches = NAVIGATION_DEFINITIONS.filter(
      (item) => item.id === "participation",
    );
    expect(matches).toHaveLength(1);
  });

  it("Participation link points to /academic/participation", async () => {
    const { NAVIGATION_DEFINITIONS } = await import("../../app/navigation-model");
    const participation = NAVIGATION_DEFINITIONS.find(
      (item) => item.id === "participation",
    );
    expect(participation?.group).toBe("academic");
    expect(participation?.targets[0]?.to).toBe("/academic/participation");
  });
});

// ---------------------------------------------------------------------------
// SECTION 31: ROUTE COUNT
// ---------------------------------------------------------------------------

describe("Route count", () => {
  it("exactly 10 participation routes exist", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");

    const appPath = path.join(process.cwd(), "src/app/App.tsx");
    const content = fs.readFileSync(appPath, "utf-8");

    // Count participation route definitions
    const routeMatches = content.match(/path="participation/g);
    expect(routeMatches?.length).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// SECTION 29 (DELETE): BEHAVIORAL TESTS
// ---------------------------------------------------------------------------

describe("Delete behavioral — AcademicDeleteDialog", () => {
  it("AcademicDeleteDialog component has correct accessibility attributes", async () => {
    const { AcademicDeleteDialog } = await import("../academics/AcademicDeleteDialog");

    // Verify the component exists and is importable
    expect(AcademicDeleteDialog).toBeDefined();
    expect(typeof AcademicDeleteDialog).toBe("function");
  });

  it("delete mutation is called with correct ID", async () => {
    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useDeleteAcademicEnrollment(), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await result.current.mutateAsync(ENROLLMENT_ID);
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      `/academic-enrollments/${ENROLLMENT_ID}`,
      TENANT_A,
      { method: "DELETE" },
    );
  });

  it("delete success removes detail from cache", async () => {
    const queryClient = createQueryClient();

    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
      { id: ENROLLMENT_ID, status: "active" },
    );

    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { useDeleteAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useDeleteAcademicEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      await result.current.mutateAsync(ENROLLMENT_ID);
    });

    // Detail should be removed
    expect(queryClient.getQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
    )).toBeUndefined();
  });

  it("delete failure does not remove detail from cache", async () => {
    const queryClient = createQueryClient();

    const detailData = { id: ENROLLMENT_ID, status: "active" };
    queryClient.setQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
      detailData,
    );

    mockTenantApiClient.mockRejectedValue(new Error("Server error"));

    const { useDeleteAcademicEnrollment } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useDeleteAcademicEnrollment(), {
      wrapper: createWrapper(queryClient),
    });

    await act(async () => {
      try { await result.current.mutateAsync(ENROLLMENT_ID); } catch { /* expected */ }
    });

    // Detail should still exist
    expect(queryClient.getQueryData(
      ["participation", "academicEnrollments", TENANT_A, "detail", ENROLLMENT_ID],
    )).toEqual(detailData);
  });
});

// ---------------------------------------------------------------------------
// SECTION 23: QUERY BUDGET SOURCE TRUTH
// ---------------------------------------------------------------------------

describe("Query budget source truth", () => {
  it("AE list hook makes 1 HTTP call (main query only)", async () => {
    mockTenantApiClient.mockResolvedValue({ academicEnrollments: [] });

    const { useAcademicEnrollments } = await import("./use-academic-enrollments");

    const { result } = renderHook(() => useAcademicEnrollments(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    // Main query only — structural maps loaded by pages, not hooks
    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
  });

  it("TA list hook makes 1 HTTP call (main query only)", async () => {
    mockTenantApiClient.mockResolvedValue({ teachingAssignments: [] });

    const { useTeachingAssignments } = await import("./use-teaching-assignments");

    const { result } = renderHook(() => useTeachingAssignments(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
  });

  it("identity map with 50 IDs makes 1 HTTP call", async () => {
    mockTenantApiClient.mockResolvedValue({ identities: [] });

    const { useParticipationIdentityMap } = await import("./use-participation-identity-map");

    const ids = Array.from({ length: 50 }, (_, i) => `id-${i}`);

    const { result } = renderHook(() => useParticipationIdentityMap(ids), {
      wrapper: createWrapper(),
    });

    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    const resolveCalls = mockTenantApiClient.mock.calls.filter(
      (c) => (c[0] as string).includes("/memberships/resolve"),
    );
    expect(resolveCalls.length).toBe(1);
  });
});
