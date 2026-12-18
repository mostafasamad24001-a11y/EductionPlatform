import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { gradeKeys } from "./grade-keys";
import { useStudentGrades } from "./use-student-grades";
import { useManagerGradebook } from "./use-grade-management";

const mocks = vi.hoisted(() => ({ api: vi.fn(), gate: vi.fn(), assert: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("./grade-gate", () => ({ useGradeGate: () => mocks.gate(),
  assertGradeWriteReady: (...args: unknown[]) => mocks.assert(...args) }));

const gate = { applicationUserId: "11111111-1111-4111-8111-111111111111",
  institutionMembershipId: "22222222-2222-4222-8222-222222222222",
  institutionId: "33333333-3333-4333-8333-333333333333", canReadOwn: true,
  canReadAuthorized: true, canManage: true, broadManageScope: false, scopeReady: true };
const offeringId = "44444444-4444-4444-8444-444444444444";
const studentQuery = { limit: 20, offset: 0 };
const managerRosterQuery = { limit: 50, offset: 0 };
const summary = { subjectOfferingId: offeringId, subjectName: "Math", enrollmentStatus: "active",
  academicYear: { id: "55555555-5555-4555-8555-555555555555", name: "2025–26" },
  term: { id: "66666666-6666-4666-8666-666666666666", name: "Term 1" }, overall: null };
const gradebook = { subjectOfferingId: offeringId, subjectName: "Math", termName: "T1", offeringStatus: "active",
  items: [], roster: { rows: [], limit: 50, offset: 0, hasMore: false } };

function client() { return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); }
function wrapper(queryClient: QueryClient) { return ({ children }: { children: ReactNode }) =>
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>; }

beforeEach(() => {
  vi.clearAllMocks();
  mocks.gate.mockReturnValue(gate);
  mocks.api.mockImplementation(async (path: string) => {
    if (path === "/me/grades?limit=20&offset=0") return { offerings: [summary], limit: 20, offset: 0, hasMore: false };
    if (path === `/grades/offerings/${offeringId}?limit=50&offset=0`) return gradebook;
    throw new Error(`Unexpected request ${path}`);
  });
});

describe("grade cache security", () => {
  it("separates identity, membership, tenant, and broad-management scope keys", () => {
    const base = gradeKeys.manageList(gate, { limit: 50, offset: 0 });
    expect(gradeKeys.manageList({ ...gate, applicationUserId: crypto.randomUUID() }, { limit: 50, offset: 0 })).not.toEqual(base);
    expect(gradeKeys.manageList({ ...gate, institutionMembershipId: crypto.randomUUID() }, { limit: 50, offset: 0 })).not.toEqual(base);
    expect(gradeKeys.manageList({ ...gate, institutionId: crypto.randomUUID() }, { limit: 50, offset: 0 })).not.toEqual(base);
    expect(gradeKeys.manageList({ ...gate, broadManageScope: true }, { limit: 50, offset: 0 })).not.toEqual(base);
  });

  it("separates student list and detail keys across identity and tenant", () => {
    const listKey = gradeKeys.studentList(gate, studentQuery);
    expect(gradeKeys.studentList({ ...gate, applicationUserId: crypto.randomUUID() }, studentQuery)).not.toEqual(listKey);
    expect(gradeKeys.studentList({ ...gate, institutionId: crypto.randomUUID() }, studentQuery)).not.toEqual(listKey);
    const detailKey = gradeKeys.studentDetail(gate, offeringId);
    expect(gradeKeys.studentDetail({ ...gate, institutionId: crypto.randomUUID() }, offeringId)).not.toEqual(detailKey);
  });

  it("caches student list separately per tenant without cross-tenant reuse", async () => {
    const queryClient = client();
    const otherTenant = { ...gate, institutionId: crypto.randomUUID() };
    mocks.api.mockImplementation(async (path: string) => {
      if (path === "/me/grades?limit=20&offset=0") return { offerings: [summary], limit: 20, offset: 0, hasMore: false };
      throw new Error(`Unexpected ${path}`);
    });
    const view = renderHook(() => useStudentGrades(studentQuery), { wrapper: wrapper(queryClient) });
    await waitFor(() => expect(view.result.current.isSuccess).toBe(true));

    const theirData = queryClient.getQueryData(gradeKeys.studentList(gate, studentQuery));
    const theirOtherTenant = queryClient.getQueryData(gradeKeys.studentList(otherTenant, studentQuery));
    mocks.gate.mockReturnValue(otherTenant);
    renderHook(() => useStudentGrades(studentQuery), { wrapper: wrapper(queryClient) });
    expect(theirData).toEqual({ offerings: [summary], limit: 20, offset: 0, hasMore: false });
    expect(theirOtherTenant).toBeUndefined();
  });

  it("manager gradebook keys differ by broad-manage scope and tenant", async () => {
    const base = gradeKeys.gradebook(gate, offeringId, managerRosterQuery);
    expect(gradeKeys.gradebook({ ...gate, broadManageScope: true }, offeringId, managerRosterQuery)).not.toEqual(base);
    expect(gradeKeys.gradebook({ ...gate, institutionId: crypto.randomUUID() }, offeringId, managerRosterQuery)).not.toEqual(base);
  });

  it("does not retry queries when management permission is revoked (fail closed)", async () => {
    const queryClient = client();
    mocks.gate.mockReturnValue({ ...gate, canReadAuthorized: false, canManage: false });
    renderHook(() => useManagerGradebook(offeringId, managerRosterQuery), { wrapper: wrapper(queryClient) });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.api).not.toHaveBeenCalled();
    void act;
  });
});