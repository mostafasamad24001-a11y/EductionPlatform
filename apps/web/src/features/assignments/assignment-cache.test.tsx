import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { assignmentKeys } from "./assignment-keys";

const mocks = vi.hoisted(() => ({ api: vi.fn(), gate: vi.fn(), assert: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("./assignment-gate", () => ({ useAssignmentGate: () => mocks.gate(),
  assertAssignmentWriteReady: (...args: unknown[]) => mocks.assert(...args) }));
const { useAssignmentMutations } = await import("./use-assignment-management");
const { useAssignmentSubmission } = await import("./use-assignment-submissions");

const assignmentId = "44444444-4444-4444-8444-444444444444";
const gate = { applicationUserId: "11111111-1111-4111-8111-111111111111",
  institutionMembershipId: "22222222-2222-4222-8222-222222222222",
  institutionId: "33333333-3333-4333-8333-333333333333", canRead: true, canSubmit: true,
  canManage: true, broadManageScope: false, scopeReady: true };
const managerQuery = { limit: 50, offset: 0 };
const studentQuery = { status: "published" as const, limit: 50, offset: 0 };
const rosterQuery = { limit: 50, offset: 0 };
function client() { return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); }
function wrapper(queryClient: QueryClient) { return ({ children }: { children: ReactNode }) =>
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>; }

beforeEach(() => {
  vi.clearAllMocks(); mocks.gate.mockReturnValue(gate);
  mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
    if (path === "/assignments" && init?.method === "POST") return { assignment: { id: assignmentId } };
    if (path.endsWith("/submission") && init?.method === "PUT") return { submission: { id: assignmentId } };
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
  });
});

describe("assignment cache security", () => {
  it("separates identity, membership, tenant, and broad-management scope keys", () => {
    const base = assignmentKeys.manageList(gate, managerQuery);
    expect(assignmentKeys.manageList({ ...gate, applicationUserId: crypto.randomUUID() }, managerQuery)).not.toEqual(base);
    expect(assignmentKeys.manageList({ ...gate, institutionMembershipId: crypto.randomUUID() }, managerQuery)).not.toEqual(base);
    expect(assignmentKeys.manageList({ ...gate, institutionId: crypto.randomUUID() }, managerQuery)).not.toEqual(base);
    expect(assignmentKeys.manageList({ ...gate, broadManageScope: true }, managerQuery)).not.toEqual(base);
  });

  it("invalidates both same-scope manager variants and student reads while leaving other security scopes untouched", async () => {
    const queryClient = client(); const broadGate = { ...gate, broadManageScope: true };
    const otherTenant = { ...gate, institutionId: crypto.randomUUID() };
    const sameKeys = [assignmentKeys.manageList(gate, managerQuery), assignmentKeys.manageList(broadGate, managerQuery),
      assignmentKeys.studentList(gate, studentQuery), assignmentKeys.manageDetail(gate, assignmentId)];
    const untouchedKeys = [assignmentKeys.discovery(gate, { limit: 50, offset: 0 }),
      assignmentKeys.manageList(otherTenant, managerQuery), assignmentKeys.manageDetail(gate, crypto.randomUUID())];
    [...sameKeys, ...untouchedKeys].forEach((key) => queryClient.setQueryData(key, { cached: true }));
    const view = renderHook(() => useAssignmentMutations(), { wrapper: wrapper(queryClient) });
    await act(() => view.result.current.create.mutateAsync({ subjectOfferingId: crypto.randomUUID(), title: "Cache" }));
    await waitFor(() => expect(view.result.current.create.isSuccess).toBe(true));
    sameKeys.forEach((key) => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
    untouchedKeys.forEach((key) => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false));
  });

  it("submission writes invalidate only same-identity student/detail/roster caches", async () => {
    const queryClient = client(); const otherIdentity = { ...gate, applicationUserId: crypto.randomUUID() };
    const sameKeys = [assignmentKeys.studentList(gate, studentQuery), assignmentKeys.studentDetail(gate, assignmentId),
      assignmentKeys.roster(gate, assignmentId, rosterQuery)];
    const untouchedKeys = [assignmentKeys.studentList(otherIdentity, studentQuery),
      assignmentKeys.roster(otherIdentity, assignmentId, rosterQuery)];
    [...sameKeys, ...untouchedKeys].forEach((key) => queryClient.setQueryData(key, { cached: true }));
    const view = renderHook(() => useAssignmentSubmission(assignmentId), { wrapper: wrapper(queryClient) });
    await act(() => view.result.current.mutateAsync({ textContent: "Answer" }));
    await waitFor(() => expect(view.result.current.isSuccess).toBe(true));
    sameKeys.forEach((key) => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true));
    untouchedKeys.forEach((key) => expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false));
  });
});
