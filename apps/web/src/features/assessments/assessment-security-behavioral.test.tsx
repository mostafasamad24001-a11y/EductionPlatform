import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessDenied, PermissionGuard } from "@/features/authorization";
import { AssessmentsPage } from "./AssessmentsPage";
import { AssessmentManagementPage } from "./AssessmentManagementPage";
import { StudentAssessmentDetailPage } from "./StudentAssessmentDetailPage";

const mocks = vi.hoisted(() => ({ api: vi.fn(), auth: vi.fn(), institution: vi.fn(), me: vi.fn(), authorization: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mocks.auth() }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({ useInstitution: () => mocks.institution() }));
vi.mock("@/features/auth/useMeBootstrap", () => ({ useMeBootstrap: () => mocks.me() }));
vi.mock("@/features/authorization/use-authorization", () => ({ useAuthorization: () => mocks.authorization() }));

const institutionId = "11111111-1111-4111-8111-111111111111";
const membershipId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const assessmentId = "44444444-4444-4444-8444-444444444444";
const now = "2026-09-01T00:00:00.000Z";
const offering = { id: assessmentId, subject: { id: assessmentId, name: "Mathematics", code: "MATH" }, cohort: { id: assessmentId, name: "A" },
  term: { id: assessmentId, name: "Term" }, academicYear: { id: assessmentId, name: "Year" } };
const studentSummary = { id: assessmentId, subjectOffering: offering, title: "Quiz", status: "published", availability: "open",
  opensAt: null, dueAt: null, closesAt: null, timeLimitMinutes: null, maxAttempts: 1,
  attemptsUsed: 0, attemptsRemaining: 1, canStart: true, hasInProgressAttempt: false, createdAt: now, updatedAt: now };
const managerSummary = { id: assessmentId, subjectOffering: offering, title: "Quiz", status: "draft", availability: "draft",
  opensAt: null, dueAt: null, closesAt: null, timeLimitMinutes: null, maxAttempts: 1,
  shuffleQuestions: false, attemptCount: 0, createdAt: now, updatedAt: now };
const managerListRow = { id: assessmentId, title: "Quiz", status: "draft", subject_name: "Mathematics",
  cohort_name: "A", term_name: "Term", attempt_count: 0, time_limit_minutes: null };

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
  vi.clearAllMocks(); setPermissions(["assessments.read", "assessments.manage"]);
  mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
    if (String(path).startsWith("/me/assessments") && !init?.method) return { assessments: [studentSummary], institutionTimezone: "Asia/Baghdad", limit: 20, offset: 0, hasMore: false };
    if (String(path).startsWith("/assessments") && !init?.method && !String(path).includes("/questions")) return { rows: [managerListRow], hasMore: false };
    if (String(path).startsWith("/me/assessments/") && String(path).endsWith("/attempts") && init?.method === "POST") return { attempt: { id: assessmentId, attemptNumber: 1, status: "in_progress", startedAt: now, expiresAt: null }, questions: [], currentAnswers: [] };
    if (path === `/assessments/${assessmentId}` && !init?.method) return { assessment: { ...managerSummary, instructions: null, createdBy: { membershipId, displayName: "Teacher", avatarUrl: null }, updatedBy: { membershipId, displayName: "Teacher", avatarUrl: null } }, institutionTimezone: "Asia/Baghdad" };
    if (path === `/assessments/${assessmentId}/questions` && !init?.method) return { questions: [], choices: [] };
    throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
  });
});

describe("assessment rendered security behavior", () => {
  it("runs student-scoped read with assessment permissions and zero academic API traffic", async () => {
    setPermissions(["assessments.read"]);
    renderAt("/assessments", <PermissionGuard permission="assessments.read" fallback={<AccessDenied />}>
      <AssessmentsPage /></PermissionGuard>);
    expect(await screen.findByText(/Quiz/)).toBeInTheDocument();
    await waitFor(() => expect(mocks.api).toHaveBeenCalled());
    expect(mocks.api.mock.calls.every(([path]) => String(path).startsWith("/assessments") || String(path).startsWith("/me/assessments"))).toBe(true);
    expect(mocks.api.mock.calls.some(([path]) => /academic|participation|teaching-assignments/.test(String(path)))).toBe(false);
  });

  it("runs teacher-scoped management with assessment permissions", async () => {
    setPermissions(["assessments.manage"]);
    renderAt("/assessments/manage", <PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}>
      <AssessmentManagementPage /></PermissionGuard>);
    expect(await screen.findByText(/Quiz/)).toBeInTheDocument();
    await waitFor(() => expect(mocks.api).toHaveBeenCalled());
  });

  it("announces when the assessment management list is empty", async () => {
    setPermissions(["assessments.manage"]);
    mocks.api.mockResolvedValueOnce({ rows: [], hasMore: false });
    renderAt("/assessments/manage", <PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}>
      <AssessmentManagementPage /></PermissionGuard>);
    expect(await screen.findByRole("status")).toHaveTextContent("No assessments to display.");
  });

  it("shows an inline error instead of crashing when the management list has no recognized rows", async () => {
    setPermissions(["assessments.manage"]);
    mocks.api.mockResolvedValueOnce({});
    renderAt("/assessments/manage", <PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}>
      <AssessmentManagementPage /></PermissionGuard>);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.queryByText("حدث خطأ ما")).not.toBeInTheDocument();
  });

  it("fails the management route closed for assessments.read-only", async () => {
    setPermissions(["assessments.read"]);
    renderAt("/assessments/manage", <Routes><Route path="/assessments/manage" element={
      <PermissionGuard permission="assessments.manage" fallback={<AccessDenied />}><AssessmentManagementPage /></PermissionGuard>
    } /></Routes>);
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
  });

  it("hides management buttons for read-only students", async () => {
    setPermissions(["assessments.read"]);
    renderAt("/assessments", <PermissionGuard permission="assessments.read" fallback={<AccessDenied />}>
      <AssessmentsPage /></PermissionGuard>);
    await screen.findByText(/Quiz/);
    expect(screen.queryByRole("link", { name: /manage/i })).not.toBeInTheDocument();
  });

  it("shows student assessment detail with read permission", async () => {
    setPermissions(["assessments.read"]);
    mocks.api.mockImplementation(async (path: string) => {
      if (path === `/me/assessments/${assessmentId}`) return { assessment: { ...studentSummary, instructions: "Do this", ownInProgressAttemptId: null }, ownSubmittedAttempts: [], institutionTimezone: "Asia/Baghdad" };
      throw new Error(`Unexpected GET ${path}`);
    });
    renderAt(`/assessments/${assessmentId}`, <Routes><Route path="/assessments/:assessmentId" element={
      <PermissionGuard permission="assessments.read" fallback={<AccessDenied />}><StudentAssessmentDetailPage /></PermissionGuard>
    } /></Routes>);
    expect(await screen.findByText("Quiz")).toBeInTheDocument();
  });

  it("reconciles an uncertain start to the canonical existing attempt without another POST", async () => {
    setPermissions(["assessments.read", "assessments.take"]);
    const existingAttemptId = "55555555-5555-4555-8555-555555555555";
    let detailReads = 0;
    mocks.api.mockImplementation(async (path: string, _institution: string, init?: { method?: string }) => {
      if (path === `/me/assessments/${assessmentId}` && !init?.method) {
        detailReads += 1;
        return {
          assessment: {
            ...studentSummary,
            instructions: null,
            ownInProgressAttemptId: detailReads === 1 ? null : existingAttemptId,
          },
          ownSubmittedAttempts: [],
          institutionTimezone: "Asia/Baghdad",
        };
      }
      if (path === `/me/assessments/${assessmentId}/attempts` && !init?.method) {
        return { assessmentId, attempts: [] };
      }
      if (path === `/me/assessments/${assessmentId}/attempts` && init?.method === "POST") {
        throw new Error("response lost after server commit");
      }
      throw new Error(`Unexpected request ${init?.method ?? "GET"} ${path}`);
    });

    renderAt(`/assessments/${assessmentId}`, <Routes>
      <Route path="/assessments/:assessmentId" element={<StudentAssessmentDetailPage />} />
      <Route path="/assessments/:assessmentId/attempt/:attemptId" element={<p>Canonical attempt opened</p>} />
    </Routes>);

    const startButton = await screen.findByRole("button", { name: "Start Attempt" });
    fireEvent.click(startButton);
    fireEvent.click(startButton);

    expect(await screen.findByText("Canonical attempt opened")).toBeInTheDocument();
    expect(
      mocks.api.mock.calls.filter(
        ([path, , init]) =>
          path === `/me/assessments/${assessmentId}/attempts` &&
          (init as { method?: string } | undefined)?.method === "POST",
      ),
    ).toHaveLength(1);
  });
});
