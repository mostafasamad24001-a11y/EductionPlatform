import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessDenied, PermissionGuard } from "@/features/authorization";
import { AssignmentManagementPage } from "./AssignmentManagementPage";
import { CreateAssignmentPage } from "./CreateAssignmentPage";
import { StudentAssignmentDetailPage } from "./StudentAssignmentDetailPage";

const mocks = vi.hoisted(() => ({ api: vi.fn(), auth: vi.fn(), institution: vi.fn(), me: vi.fn(), authorization: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mocks.auth() }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({ useInstitution: () => mocks.institution() }));
vi.mock("@/features/auth/useMeBootstrap", () => ({ useMeBootstrap: () => mocks.me() }));
vi.mock("@/features/authorization/use-authorization", () => ({ useAuthorization: () => mocks.authorization() }));

const institutionId = "11111111-1111-4111-8111-111111111111";
const membershipId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const assignmentId = "44444444-4444-4444-8444-444444444444";
const offeringId = "55555555-5555-4555-8555-555555555555";
const now = "2026-09-01T00:00:00.000Z";
const offering = { id: offeringId,
  subject: { id: offeringId, name: "Mathematics", code: "MATH" }, cohort: { id: offeringId, name: "A" },
  term: { id: offeringId, name: "Term" }, academicYear: { id: offeringId, name: "Year" } };
const studentDetail = { assignment: { id: assignmentId, subjectOffering: offering, title: "Essay", instructions: "Write it",
  status: "published", opensAt: null, dueAt: null, closesAt: null, availability: "open", canSubmit: true,
  createdAt: now, updatedAt: now }, ownSubmission: null, institutionTimezone: "Asia/Baghdad" };

function setPermissions(keys: string[]) {
  const can = (permission: string) => keys.includes(permission);
  mocks.auth.mockReturnValue({ isAuthenticated: true });
  mocks.institution.mockReturnValue({ selectedInstitutionId: institutionId,
    selectedInstitution: { membershipId }, isReady: true });
  mocks.me.mockReturnValue({ applicationUser: { id: userId } });
  mocks.authorization.mockReturnValue({ isLoading: false, isError: false, can,
    canAll: (values: string[]) => values.every(can), canAny: (values: string[]) => values.some(can) });
}
function client() { return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }); }
function renderAt(path: string, element: React.ReactNode) {
  const queryClient = client();
  return { queryClient, ...render(<MemoryRouter initialEntries={[path]}><QueryClientProvider client={queryClient}>
    {element}</QueryClientProvider></MemoryRouter>) };
}

beforeEach(() => {
  vi.clearAllMocks(); setPermissions(["assignments.read", "assignments.submit", "assignments.manage"]);
  mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
    if (path.startsWith("/assignments?") && !init?.method) return { assignments: [], institutionTimezone: "Asia/Baghdad", limit: 50, offset: 0, hasMore: false };
    if (path.startsWith("/assignments/discovery/offerings?") && !init?.method) return { offerings: [offering], institutionTimezone: "Asia/Baghdad", limit: 100, offset: 0, hasMore: false };
    if (path === `/me/assignments/${assignmentId}` && !init?.method) return studentDetail;
    if (path === "/assignments" && init?.method === "POST") return { assignment: { ...studentDetail.assignment,
      status: "draft", availability: "draft", createdBy: { membershipId, displayName: "Teacher", avatarUrl: null },
      updatedBy: { membershipId, displayName: "Teacher", avatarUrl: null } }, institutionTimezone: "Asia/Baghdad" };
    if (path.endsWith("/submission") && init?.method === "PUT") return { submission: { id: assignmentId,
      textContent: "Answer", submittedAt: now, createdAt: now, updatedAt: now, isLate: false } };
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
  });
});

describe("assignment rendered security behavior", () => {
  it("runs teacher-scoped management with assignment permissions and zero academic API traffic", async () => {
    setPermissions(["assignments.read", "assignments.manage"]);
    renderAt("/assignments/manage", <PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}>
      <AssignmentManagementPage /></PermissionGuard>);
    expect(await screen.findByRole("heading", { name: "Manage assignments" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.api).toHaveBeenCalled());
    expect(mocks.api.mock.calls.every(([path]) => String(path).startsWith("/assignments"))).toBe(true);
    expect(mocks.api.mock.calls.some(([path]) => /academic|participation|teaching-assignments/.test(String(path)))).toBe(false);
  });

  it("announces when the assignment management list is empty", async () => {
    setPermissions(["assignments.read", "assignments.manage"]);
    renderAt("/assignments/manage", <PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}>
      <AssignmentManagementPage /></PermissionGuard>);
    expect(await screen.findByRole("status")).toHaveTextContent("No assignments to display.");
  });

  it("fails the management route closed for assignments.read-only with zero manager network", async () => {
    setPermissions(["assignments.read"]);
    renderAt("/assignments/manage", <Routes><Route path="/assignments/manage" element={
      <PermissionGuard permission="assignments.manage" fallback={<AccessDenied />}><AssignmentManagementPage /></PermissionGuard>
    } /></Routes>);
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New assignment" })).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.api).not.toHaveBeenCalled();
  });

  it("rechecks management permission from an open create form and sends zero writes after loss", async () => {
    const user = userEvent.setup();
    const view = renderAt("/assignments/manage/new", <CreateAssignmentPage />);
    expect(await screen.findByRole("heading", { name: "New assignment" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Title"), "Permission loss");
    mocks.api.mockClear(); setPermissions(["assignments.read"]);
    view.rerender(<MemoryRouter initialEntries={["/assignments/manage/new"]}><QueryClientProvider client={view.queryClient}>
      <CreateAssignmentPage /></QueryClientProvider></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: "Save assignment" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(mocks.api.mock.calls.some(([, , init]) => (init as { method?: string } | undefined)?.method === "POST")).toBe(false);
  });

  it("rechecks submit permission from an open editor and sends zero writes after loss", async () => {
    const user = userEvent.setup();
    const view = renderAt(`/assignments/${assignmentId}`, <Routes><Route path="/assignments/:assignmentId"
      element={<StudentAssignmentDetailPage />} /></Routes>);
    expect(await screen.findByRole("heading", { name: "Essay" })).toBeInTheDocument();
    await user.type(screen.getByLabelText("Your submission"), "Answer");
    mocks.api.mockClear(); setPermissions(["assignments.read"]);
    view.rerender(<MemoryRouter initialEntries={[`/assignments/${assignmentId}`]}><QueryClientProvider client={view.queryClient}>
      <Routes><Route path="/assignments/:assignmentId" element={<StudentAssignmentDetailPage />} /></Routes>
    </QueryClientProvider></MemoryRouter>);
    await user.click(screen.getByRole("button", { name: "Submit" }));
    await waitFor(() => expect(screen.getByRole("alert")).toBeInTheDocument());
    expect(mocks.api.mock.calls.some(([, , init]) => (init as { method?: string } | undefined)?.method === "PUT")).toBe(false);
  });

  it("resets a dirty create editor when membership and tenant scope change", async () => {
    const user = userEvent.setup();
    const view = renderAt("/assignments/manage/new", <CreateAssignmentPage />);
    const title = await screen.findByLabelText("Title");
    await user.type(title, "Tenant A draft");
    expect(title).toHaveValue("Tenant A draft");
    mocks.institution.mockReturnValue({ selectedInstitutionId: "66666666-6666-4666-8666-666666666666",
      selectedInstitution: { membershipId: "77777777-7777-4777-8777-777777777777" }, isReady: true });
    view.rerender(<MemoryRouter initialEntries={["/assignments/manage/new"]}><QueryClientProvider client={view.queryClient}>
      <CreateAssignmentPage /></QueryClientProvider></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "New assignment" })).toBeInTheDocument();
    expect(screen.getByLabelText("Title")).toHaveValue("");
  });
});
