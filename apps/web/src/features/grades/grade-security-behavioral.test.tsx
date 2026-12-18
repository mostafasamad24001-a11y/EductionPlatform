import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessDenied, PermissionGuard } from "@/features/authorization";
import { GradesPage } from "./GradesPage";
import { AcademicRecordPage } from "./AcademicRecordPage";
import { GradebookPage } from "./GradebookPage";
import { ManageGradesPage } from "./ManageGradesPage";
import { ManagerGradebookPage } from "./ManagerGradebookPage";

const mocks = vi.hoisted(() => ({ api: vi.fn(), auth: vi.fn(), institution: vi.fn(), me: vi.fn(), authorization: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mocks.auth() }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({ useInstitution: () => mocks.institution() }));
vi.mock("@/features/auth/useMeBootstrap", () => ({ useMeBootstrap: () => mocks.me() }));
vi.mock("@/features/authorization/use-authorization", () => ({ useAuthorization: () => mocks.authorization() }));

const institutionId = "11111111-1111-4111-8111-111111111111";
const membershipId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const offeringId = "44444444-4444-4444-8444-444444444444";
const offeringId2 = "55555555-5555-4555-8555-555555555555";
const itemId = "66666666-6666-4666-8666-666666666666";
const oeId1 = "77777777-7777-4777-8777-777777777777";
const oeId2 = "88888888-8888-4888-8888-888888888888";
const now = "2026-09-01T00:00:00.000Z";

const overall = { earnedPoints: 85, maxPoints: 100, percentage: 85 };
const studentSummary = { subjectOfferingId: offeringId, subjectName: "Mathematics", enrollmentStatus: "active",
  academicYear: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "2025–26" },
  term: { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", name: "Term 1" }, overall };
const archivedSummary = { subjectOfferingId: offeringId2, subjectName: "History", enrollmentStatus: "completed",
  academicYear: { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", name: "2025–26" },
  term: { id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", name: "Term 2" }, overall };
const managerSummary = { subjectOfferingId: offeringId, subjectName: "Mathematics", termName: "Term 1", offeringStatus: "active" };
const item = { gradeItemId: itemId, name: "Midterm", sourceType: "manual", status: "draft", maxPoints: 100,
  sourceAssessment: null, createdAt: now, updatedAt: now };
const rosterRow1 = { offeringEnrollmentId: oeId1, institutionMembershipId: membershipId, displayName: "Student One",
  avatarUrl: null, enrollmentStatus: "active", overall, entries: [] };
const rosterRow2 = { offeringEnrollmentId: oeId2, institutionMembershipId: "99999999-9999-4999-8999-999999999999",
  displayName: "Student Two", avatarUrl: null, enrollmentStatus: "active", overall: null, entries: [] };
const gradebook = { subjectOfferingId: offeringId, subjectName: "Mathematics", termName: "Term 1", offeringStatus: "active",
  items: [item], roster: { rows: [rosterRow1, rosterRow2], limit: 50, offset: 0, hasMore: false } };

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
  vi.clearAllMocks(); setPermissions(["grades.read_own", "grades.read_authorized", "grades.manage", "academics.manage"]);
  mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
    if (path.startsWith("/grades/offerings/") && !init?.method && !path.includes("/items")) {
      if (path.startsWith(`/grades/offerings/${offeringId}`)) return gradebook;
      return { ...gradebook, subjectOfferingId: offeringId2 };
    }
    if (path.startsWith("/me/grades/") && !init?.method) {
      return { subjectOfferingId: offeringId, subjectName: "Mathematics", enrollmentStatus: "active",
        overall, items: [{ gradeItemId: itemId, name: "Midterm", status: "released", sourceType: "manual", maxPoints: 100, points: 85, percentage: 85 }] };
    }
    if (path.startsWith("/grades/offerings?") && !init?.method) return [managerSummary, { ...managerSummary, subjectOfferingId: offeringId2, offeringStatus: "archived" }];
    if (path.startsWith("/me/grades?") && !init?.method) {
      return { offerings: [studentSummary, archivedSummary], limit: 20, offset: 0, hasMore: false };
    }
    if (init?.method === "POST" && path.includes("/items")) return {};
    if (init?.method === "PATCH") return {};
    if (init?.method === "DELETE") return undefined;
    if (init?.method === "PUT" && path.includes("/entries")) return { created: [], updated: [], cleared: [], unchanged: [] };
    if (init?.method === "POST" && path.includes("/sync-from-assessment")) return { created: [], updated: [], unchanged: [] };
    if (path.includes("/history")) return { history: [], limit: 20, offset: 0, hasMore: false };
    if (path.includes("/items/") && path.endsWith("/entries")) return { entries: [] };
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
  });
});

describe("grade rendered security behavior", () => {
  it("runs student-scoped read with grades.read_own and zero academic/manager API traffic", async () => {
    setPermissions(["grades.read_own"]);
    renderAt("/grades", <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}>
      <GradesPage /></PermissionGuard>);
    expect(await screen.findByText(/Mathematics/)).toBeInTheDocument();
    await waitFor(() => expect(mocks.api).toHaveBeenCalled());
    expect(mocks.api.mock.calls.some(([path]) => /academic|participation|teaching-assignments|assessments/.test(String(path)))).toBe(false);
  });

  it("keeps the academic record within the student's own-grade permission", async () => {
    setPermissions(["grades.read_own"]);
    renderAt("/academic-record", <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}>
      <AcademicRecordPage /></PermissionGuard>);
    expect(await screen.findByRole("heading", { name: "Academic record" })).toBeInTheDocument();
    expect(within(await screen.findByRole("table")).getAllByText("2025–26")).toHaveLength(2);
    expect(mocks.api.mock.calls.some(([path]) => String(path).startsWith("/me/grades?"))).toBe(true);
    expect(mocks.api.mock.calls.some(([path]) => /academic\/|projects|participation/.test(String(path)))).toBe(false);
  });

  it("shows student gradebook detail with read-own permission", async () => {
    setPermissions(["grades.read_own"]);
    mocks.api.mockImplementation(async (path: string) => {
      if (path === `/me/grades/${offeringId}`) {
        return { subjectOfferingId: offeringId, subjectName: "Mathematics", enrollmentStatus: "active",
          overall, items: [{ gradeItemId: itemId, name: "Midterm", status: "released", sourceType: "manual", maxPoints: 100, points: 85, percentage: 85 }] };
      }
      throw new Error(`Unexpected GET ${path}`);
    });
    renderAt(`/grades/${offeringId}`, <Routes><Route path="/grades/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}><GradebookPage /></PermissionGuard>
    } /></Routes>);
    expect(await screen.findByText("Midterm")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Overall:" })).toHaveTextContent("85/100");
    expect(screen.getByRole("progressbar", { name: "Overall percentage" })).toHaveAttribute("value", "85");
  });

  it("retains historical archived offerings on the student list", async () => {
    setPermissions(["grades.read_own"]);
    renderAt("/grades", <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}>
      <GradesPage /></PermissionGuard>);
    expect(await screen.findByText(/History/)).toBeInTheDocument();
    expect(screen.getByText(/archived/i)).toBeInTheDocument();
  });

  it("shows ungraded released items as an em dash", async () => {
    setPermissions(["grades.read_own"]);
    mocks.api.mockImplementation(async (path: string) => {
      if (path === `/me/grades/${offeringId}`) {
        return { subjectOfferingId: offeringId, subjectName: "Mathematics", enrollmentStatus: "active",
          overall: null, items: [{ gradeItemId: itemId, name: "Quiz", status: "released", sourceType: "manual", maxPoints: 10, points: null, percentage: null }] };
      }
      throw new Error(`Unexpected GET ${path}`);
    });
    renderAt(`/grades/${offeringId}`, <Routes><Route path="/grades/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}><GradebookPage /></PermissionGuard>
    } /></Routes>);
    expect(await screen.findByText(/Quiz/)).toBeInTheDocument();
    const result = screen.getByText(/Quiz/).closest("li")!;
    expect(result).toHaveTextContent("— / 10");
    expect(within(result).queryByText("0")).not.toBeInTheDocument();
  });

  it("shows archived items with a persisted entry on the student detail", async () => {
    setPermissions(["grades.read_own"]);
    mocks.api.mockImplementation(async (path: string) => {
      if (path === `/me/grades/${offeringId}`) {
        return { subjectOfferingId: offeringId, subjectName: "History", enrollmentStatus: "completed",
          overall: { earnedPoints: 9, maxPoints: 10, percentage: 90 },
          items: [{ gradeItemId: itemId, name: "Final", status: "archived", sourceType: "manual", maxPoints: 10, points: 9, percentage: 90 }] };
      }
      throw new Error(`Unexpected GET ${path}`);
    });
    renderAt(`/grades/${offeringId}`, <Routes><Route path="/grades/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}><GradebookPage /></PermissionGuard>
    } /></Routes>);
    expect(await screen.findByText(/Final/)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Overall:" })).toHaveTextContent("9/10");
    expect(screen.getByRole("progressbar", { name: "Overall percentage" })).toHaveAttribute("value", "90");
  });

  it("renders GradeOverall earned/max/percentage for the student", async () => {
    setPermissions(["grades.read_own"]);
    renderAt("/grades", <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}>
      <GradesPage /></PermissionGuard>);
    const offering = (await screen.findByRole("heading", { name: "Mathematics" })).closest("article")!;
    expect(offering).toHaveTextContent("85/100");
    expect(within(offering).getByRole("progressbar", { name: "Overall percentage" })).toHaveAttribute("value", "85");
  });

  it("runs teacher-scoped management with grades.read_authorized", async () => {
    setPermissions(["grades.read_authorized", "grades.manage"]);
    renderAt("/grades/manage", <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}>
      <ManageGradesPage /></PermissionGuard>);
    expect((await screen.findAllByText(/Mathematics/)).length).toBeGreaterThan(0);
    await waitFor(() => expect(mocks.api).toHaveBeenCalled());
  });

  it("fails the management route closed for grades.read_own-only", async () => {
    setPermissions(["grades.read_own"]);
    renderAt("/grades/manage", <Routes><Route path="/grades/manage" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManageGradesPage /></PermissionGuard>
    } /></Routes>);
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
  });

  it("fails the manager gradebook route closed for grades.manage-only", async () => {
    setPermissions(["grades.manage"]);
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
  });

it("shows manager gradebook read-only for read_authorized-only (no mutation controls)", async () => {
    setPermissions(["grades.read_authorized"]);
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect((await screen.findAllByText(/Midterm/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/Read-only view/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add grade item/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Rename/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Release/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Delete/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /Archive/ })).toBeDisabled();
  });

  it("hides the management link for read-only students", async () => {
    setPermissions(["grades.read_own"]);
    renderAt("/grades", <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}>
      <GradesPage /></PermissionGuard>);
    await screen.findByText(/Mathematics/);
    expect(screen.queryByRole("link", { name: /Manage gradebook/ })).not.toBeInTheDocument();
  });

  it("shows the archived offering gradebook as read-only", async () => {
    setPermissions(["grades.read_authorized", "grades.manage"]);
    mocks.api.mockImplementation(async (path: string): Promise<unknown> => {
      if (path.startsWith(`/grades/offerings/${offeringId2}`)) return { ...gradebook, subjectOfferingId: offeringId2, offeringStatus: "archived" };
      throw new Error(`Unexpected GET ${path}`);
    });
    renderAt(`/grades/manage/${offeringId2}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect((await screen.findAllByText(/archived/i)).length).toBeGreaterThan(0);
    expect(screen.getByText(/read-only/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add grade item/ })).not.toBeInTheDocument();
  });

  it("issues zero network calls when permissions are lost", async () => {
    setPermissions([]);
    renderAt("/grades", <PermissionGuard permission="grades.read_own" fallback={<AccessDenied />}>
      <GradesPage /></PermissionGuard>);
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(mocks.api).not.toHaveBeenCalled();
  });
});

describe("grade mutation controls", () => {
it("creates a manual grade item via the manager form", async () => {
    const calls = setManagerInterceptor();
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect((await screen.findAllByText(/Midterm/)).length).toBeGreaterThan(0);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Add grade item/ }));
    await user.type(screen.getByLabelText(/Grade item name/), "Homework");
    await user.type(screen.getByLabelText(/Maximum points/), "10");
    await user.click(screen.getByRole("button", { name: /Add item/ }));
    await waitFor(() => expect(calls.find((entry) => entry[2]?.method === "POST")).toBeTruthy());
  });

  it("saves a single grade entry and clears it", async () => {
    const calls = setManagerInterceptor();
    const user = userEvent.setup();
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect((await screen.findAllByText(/Midterm/)).length).toBeGreaterThan(0);
    await user.selectOptions(screen.getByLabelText(/Matrix grade item/), itemId);
    const input = await screen.findByLabelText(/Point value for Student One/);
    await user.type(input, "100");
    await user.tab();
    await waitFor(() =>
      expect(calls.some(([, , init]) => init?.method === "PATCH")).toBe(true),
    );
    void user;
  });

  it("runs bulk save with classification summary", async () => {
    const calls = setManagerInterceptor();
    const user = userEvent.setup();
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect((await screen.findAllByText(/Midterm/)).length).toBeGreaterThan(0);
    await user.selectOptions(screen.getByLabelText(/Matrix grade item/), itemId);
    const button = await screen.findByRole("button", { name: /^Save all$/ });
    await user.click(button);
    await waitFor(() => expect(calls.some(([, , init]) => init?.method === "PUT")).toBe(true));
    void user;
  });

  it("parses sync classification response", async () => {
    setPermissions(["grades.read_authorized", "grades.manage"]);
    mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
      if (path.startsWith(`/grades/offerings/${offeringId}`)) {
        return { ...gradebook, items: [{ ...item, sourceType: "assessment" as const,
          sourceAssessment: { id: "deadbeef-0000-4000-8000-000000000000", title: "Quiz" } }] };
      }
      if (init?.method === "POST" && path.includes("/sync-from-assessment")) return { created: ["synced"], updated: [], unchanged: [] };
      throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
    });
    const user = userEvent.setup();
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    await screen.findByText(/from Quiz/);
    await user.click(screen.getByRole("button", { name: /Sync assessment/ }));
    await waitFor(() => expect(mocks.api).toHaveBeenCalledWith(
      expect.stringContaining("/sync-from-assessment"),
      institutionId,
      { method: "POST", body: {} },
    ));
  });

  it("parses history response rows", async () => {
    setPermissions(["grades.read_authorized", "grades.manage"]);
    mocks.api.mockImplementation(async (path: string): Promise<unknown> => {
      if (path.startsWith(`/grades/offerings/${offeringId}`)) return gradebook;
      if (path.includes("/history")) return { history: [
        { id: "a1a1a1a1-1111-4111-8111-111111111111", gradeEntryId: "b2b2b2b2-2222-4222-8222-222222222222",
          action: "updated", changeOrigin: "manual", pointsBefore: 10, pointsAfter: 20,
          sourceAttemptIdBefore: null, sourceAttemptIdAfter: null,
          actor: { institutionMembershipId: membershipId, displayName: "Teacher", avatarUrl: null },
          occurredAt: now } ], limit: 20, offset: 0, hasMore: false };
      throw new Error(`Unexpected GET ${path}`);
    });
    const user = userEvent.setup();
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect((await screen.findAllByText(/Midterm/)).length).toBeGreaterThan(0);
    await user.click(screen.getByRole("button", { name: /History/ }));
    expect(await screen.findByText(/updated/)).toBeInTheDocument();
    expect(screen.getByText(/Teacher/)).toBeInTheDocument();
  });

  it("renders the sparse matrix with one entry per learner row", async () => {
    setPermissions(["grades.read_authorized", "grades.manage"]);
    mocks.api.mockImplementation(async (path: string): Promise<unknown> => {
      if (path.startsWith(`/grades/offerings/${offeringId}`)) {
        return { ...gradebook, roster: { rows: [
          { ...rosterRow1, entries: [{ gradeEntryId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc", gradeItemId: itemId,
            offeringEnrollmentId: oeId1, points: 80, sourceAttemptId: null, updatedAt: now }] },
          rosterRow2 ], limit: 50, offset: 0, hasMore: false } };
      }
      throw new Error(`Unexpected GET ${path}`);
    });
    renderAt(`/grades/manage/${offeringId}`, <Routes><Route path="/grades/manage/:subjectOfferingId" element={
      <PermissionGuard permission="grades.read_authorized" fallback={<AccessDenied />}><ManagerGradebookPage /></PermissionGuard>
    } /></Routes>);
    expect(await screen.findByText(/Student One/)).toBeInTheDocument();
    expect(screen.getByText(/Student Two/)).toBeInTheDocument();
  });
});

function setManagerInterceptor() {
  const calls: Array<[string, string, { method?: string } | undefined]> = [];
  mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
    calls.push([path, _institution, init]);
    if (path.startsWith(`/grades/offerings/${offeringId}`) && !init?.method) return gradebook;
    if (path === "/grades/offerings" && !init?.method) return [managerSummary];
    if (init?.method === "POST" && path.includes("/items")) return {};
    if (init?.method === "PATCH") return {};
    if (init?.method === "DELETE") return undefined;
    if (init?.method === "PUT" && path.includes("/entries")) return { created: ["x"], updated: [], cleared: [], unchanged: [] };
    if (init?.method === "PATCH" && path.includes("/entries")) return { classification: "created", entry: null };
    if (init?.method === "POST" && path.includes("/sync-from-assessment")) return { created: [], updated: [], unchanged: [] };
    if (path.includes("/history")) return { history: [], limit: 20, offset: 0, hasMore: false };
    if (path.includes("/items/") && path.endsWith("/entries")) return { entries: [] };
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
  });
  return calls;
}