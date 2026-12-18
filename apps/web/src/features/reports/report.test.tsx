import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReportsPage } from "./ReportsPage";
import {
  useReportCatalog,
  useReportOfferings,
  useReportAttendance,
  useReportGrades,
  useReportAssignments,
  useReportAssessments,
} from "./use-reports";
import { useReportGate } from "./report-gate";
import { reportKeys } from "./report-keys";
import { ToastProvider } from "@/app/toast-system";

vi.mock("./use-reports", () => ({
  useReportCatalog: vi.fn(),
  useReportOfferings: vi.fn(),
  useReportAttendance: vi.fn(),
  useReportGrades: vi.fn(),
  useReportAssignments: vi.fn(),
  useReportAssessments: vi.fn(),
}));

vi.mock("./report-gate", () => ({
  useReportGate: vi.fn(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({ applicationUser: { id: "user-1" } }),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: "inst-1",
    selectedInstitution: { membershipId: "mem-1" },
    isReady: true,
  }),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "reports.read",
  }),
}));

const mockUseReportCatalog = vi.mocked(useReportCatalog);
const mockUseReportOfferings = vi.mocked(useReportOfferings);
const mockUseReportAttendance = vi.mocked(useReportAttendance);
const mockUseReportGrades = vi.mocked(useReportGrades);
const mockUseReportAssignments = vi.mocked(useReportAssignments);
const mockUseReportAssessments = vi.mocked(useReportAssessments);
const mockUseReportGate = vi.mocked(useReportGate);

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ToastProvider>
      <MemoryRouter initialEntries={["/reports"]}>
        <QueryClientProvider client={queryClient}>
          <ReportsPage />
        </QueryClientProvider>
      </MemoryRouter>
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseReportCatalog.mockReturnValue({
    data: {
      reports: [
        { key: "attendance", labelKey: "reports.attendance", domain: "attendance", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "dateRange", "search"], supportsSummary: true, supportsDetails: true, supportsPagination: true },
        { key: "grades", labelKey: "reports.grades", domain: "grades", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "search"], supportsSummary: false, supportsDetails: true, supportsPagination: true },
        { key: "assignments", labelKey: "reports.assignments", domain: "assignments", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "search"], supportsSummary: true, supportsDetails: true, supportsPagination: true },
        { key: "assessments", labelKey: "reports.assessments", domain: "assessments", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "search", "attemptStatus"], supportsSummary: true, supportsDetails: true, supportsPagination: true },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useReportCatalog>);
  mockUseReportGate.mockReturnValue({
    applicationUserId: "user-1",
    institutionMembershipId: "mem-1",
    institutionId: "inst-1",
    persona: "teacher",
    reportsRead: true,
    ownAttendanceRead: false,
    featureEnabled: true,
    scopeReady: true,
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ReportsPage", () => {
  it("1. renders page heading", () => {
    mockUseReportOfferings.mockReturnValue({ data: undefined, isLoading: true, isError: false } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    expect(screen.getByText("Reports")).toBeInTheDocument();
  });

  it("2. shows loading state for offerings", () => {
    mockUseReportOfferings.mockReturnValue({ data: undefined, isLoading: true, isError: false } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
      expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("3. shows empty state when no offerings", () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [], limit: 50, offset: 0, hasMore: false },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    expect(screen.getByText("No offerings found")).toBeInTheDocument();
  });

  it("4. renders offering list", () => {
    mockUseReportOfferings.mockReturnValue({
      data: {
        offerings: [
          { subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" },
        ],
        limit: 50,
        offset: 0,
        hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    expect(screen.getByText("Math")).toBeInTheDocument();
    expect(screen.getByText("(Fall 2026)")).toBeInTheDocument();
  });

  it("5. shows attendance tab by default when offering selected", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: {
        offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
        limit: 50, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({ data: undefined, isLoading: true, isError: false } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    const offering = screen.getByText("Math");
    await userEvent.click(offering);
    await waitFor(() => {
      expect(screen.getByText("Attendance")).toBeInTheDocument();
    });
  });

  it("6. renders attendance data with correct counts", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: {
        offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
        limit: 50, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        effectiveContext: {
          timezone: "Asia/Baghdad",
          academicYear: { name: "2026/27" },
          term: { name: "Fall 2026", startDate: "2026-09-01", endDate: "2026-12-31" },
        },
        summary: {
          countableOfferingSessionCount: 10,
          eligibleStudentSessions: 10,
          attendanceRate: 80,
          absenceRate: 10,
          eligibleStudentCount: 1,
          recordedStudentSessions: 10,
          statusCounts: { present: 8, absent: 1, late: 1, excused: 0, missing: 0 },
          currentRisk: { atRisk: 0, safe: 1, notEvaluable: 0, evaluatedAt: "2026-10-24T10:00:00.000Z" },
        },
        items: [
          { rowId: "oe-1", studentName: "Alice", presentCount: 8, absentCount: 1, lateCount: 1, excusedCount: 0, totalRecorded: 10, countableSessions: 10, recordedSessions: 10, missingCount: 0, attendanceRate: 80, absenceRate: 10, calculationState: "VALID", currentRiskState: "safe" },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => {
      expect(screen.getByText("Countable sessions")).toBeInTheDocument();
      expect(screen.getByText("Alice")).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { name: "Recorded attendance statuses" }),
      ).toBeInTheDocument();
      expect(
        screen.getByRole("img", { name: "Present: 80%" }),
      ).toBeInTheDocument();
    });
  });

  it("7. switches to grades tab", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: {
        offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
        limit: 50, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => { expect(screen.getByText("No grade data")).toBeInTheDocument(); });
  });

  it.each([
    { direction: "ltr", key: "ArrowRight" },
    { direction: "rtl", key: "ArrowLeft" },
  ])("moves through report tabs with $key in $direction", async ({ direction, key }) => {
    const originalDirection = document.documentElement.dir;
    document.documentElement.dir = direction;
    try {
      mockUseReportOfferings.mockReturnValue({
        data: {
          offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
          limit: 50, offset: 0, hasMore: false,
        },
        isLoading: false, isError: false,
      } as unknown as ReturnType<typeof useReportOfferings>);
      mockUseReportAttendance.mockReturnValue({
        data: undefined, isLoading: true, isError: false,
      } as unknown as ReturnType<typeof useReportAttendance>);
      mockUseReportGrades.mockReturnValue({
        data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, items: [], limit: 20, offset: 0, hasMore: false },
        isLoading: false, isError: false,
      } as unknown as ReturnType<typeof useReportGrades>);

      renderPage();
      await userEvent.click(screen.getByText("Math"));
      const attendanceTab = screen.getByRole("tab", { name: "Attendance" });
      const gradesTab = screen.getByRole("tab", { name: "Grades" });
      attendanceTab.focus();

      fireEvent.keyDown(attendanceTab, { key });

      expect(gradesTab).toHaveAttribute("aria-selected", "true");
      expect(gradesTab).toHaveAttribute("tabindex", "0");
      expect(attendanceTab).toHaveAttribute("tabindex", "-1");
      expect(gradesTab).toHaveFocus();
    } finally {
      document.documentElement.dir = originalDirection;
    }
  });

  it("shows the assignment report's persisted submission facts", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: {
        offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
        limit: 50, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAssignments.mockReturnValue({
      data: {
        effectiveContext: { timezone: "UTC", academicYear: { name: "2026" }, term: { name: "Fall 2026" } },
        summary: { assignmentsRepresented: 1, assignmentStudentRows: 1, submissionRecords: 0 },
        items: [{
          rowId: "assignment-1:enrollment-1",
          assignmentId: "assignment-1",
          assignmentTitle: "Homework 1",
          assignmentStatus: "published",
          dueAt: "2026-10-24T10:00:00.000Z",
          offeringEnrollmentId: "enrollment-1",
          studentName: "Alice",
          submissionRecorded: false,
          submittedAt: null,
          isLate: null,
        }],
        hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAssignments>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await userEvent.click(screen.getByRole("tab", { name: "Assignments" }));
    expect(screen.getByRole("table", { name: "Assignments report" })).toBeInTheDocument();
    expect(screen.getByText("No submission record")).toBeInTheDocument();
    expect(screen.getByText("Homework 1")).toBeInTheDocument();
  });

  it("shows all assessment attempts and their stored score without release metadata", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: {
        offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
        limit: 50, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAssessments.mockReturnValue({
      data: {
        effectiveContext: { timezone: "UTC", academicYear: { name: "2026" }, term: { name: "Fall 2026" } },
        summary: { assessments: 1, attempts: 1, attemptStatuses: { inProgress: 0, submitted: 1 } },
        items: [{
          rowId: "attempt-1",
          assessmentId: "assessment-1",
          assessmentTitle: "Quiz 1",
          assessmentStatus: "published",
          offeringEnrollmentId: "enrollment-1",
          studentName: "Alice",
          attemptNumber: 1,
          status: "submitted",
          startedAt: "2026-10-24T09:00:00.000Z",
          expiresAt: "2026-10-24T10:00:00.000Z",
          submittedAt: "2026-10-24T09:30:00.000Z",
          score: 8,
          maxScore: 10,
          percentage: 80,
        }],
        hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAssessments>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await userEvent.click(screen.getByRole("tab", { name: "Assessments" }));
    expect(screen.getByRole("table", { name: "Assessments report" })).toBeInTheDocument();
    expect(screen.getByText("Quiz 1")).toBeInTheDocument();
    expect(
      screen.getByRole("cell", { name: "Submitted" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/8(\.00)?\/10(\.00)?/)).toBeInTheDocument();
  });

  it("8. renders grade data with overall percentage", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        items: [{
          rowId: "oe-1", studentName: "Alice",
          gradeItems: [{ gradeItemId: "gi-1", gradeItemName: "Midterm", maxPoints: "100.00", points: "85.00", percentage: 85 }],
          overall: { earnedPoints: 85, maxPoints: 100, percentage: 85 },
        }],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => {
      expect(screen.getByText("Alice")).toBeInTheDocument();
      expect(screen.getAllByText("85/100").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("85%").length).toBeGreaterThanOrEqual(1);
    });
  });

  it("9. offering selector supports search", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    const searchInput = screen.getByPlaceholderText("Search offerings...");
    await userEvent.type(searchInput, "math");
    expect(searchInput).toHaveValue("math");
  });

  it("10. offering selector supports pagination", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    expect(screen.getByText("Prev")).toBeDisabled();
    expect(screen.getByText("Next")).toBeDisabled();
  });

  it("11. renders archived offering status", () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "archived" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    expect(screen.getByText("Archived")).toBeInTheDocument();
  });

  it("12. renders active offering status", () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    expect(screen.getByText("Active")).toBeInTheDocument();
  });

  it("13. shows attendance loading state after offering selected", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({ data: undefined, isLoading: true, isError: false } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
      await waitFor(() => { expect(screen.getByText("Loading attendance report…")).toBeInTheDocument(); });
  });

  it("14. shows attendance empty state", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("No attendance data")).toBeInTheDocument(); });
  });

  it("shows a clearable no-results state when attendance filters return no rows", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: {
        offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
        limit: 50,
        offset: 0,
        hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        scheduledSessionCount: 0,
        items: [],
        limit: 20,
        offset: 0,
        hasMore: false,
      },
      isLoading: false,
      isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));

    fireEvent.change(screen.getByLabelText(/from/i), {
      target: { value: "2026-10-15" },
    });
    await userEvent.click(screen.getByRole("button", { name: /apply/i }));

    expect(
      await screen.findByText(
        "No attendance rows match the selected filters.",
      ),
    ).toBeInTheDocument();
    await userEvent.click(
      within(screen.getByTestId("empty-state")).getByRole("button", {
        name: /reset/i,
      }),
    );
    expect(await screen.findByText("No attendance data")).toBeInTheDocument();
  });

  it("15. shows grades empty state", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => { expect(screen.getByText("No grade data")).toBeInTheDocument(); });
  });

  it("16. renders multiple grade items per student", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        items: [{
          rowId: "oe-1", studentName: "Alice",
          gradeItems: [
            { gradeItemId: "gi-1", gradeItemName: "Midterm", maxPoints: "100.00", points: "85.00", percentage: 85 },
            { gradeItemId: "gi-2", gradeItemName: "Final", maxPoints: "200.00", points: "180.00", percentage: 90 },
          ],
          overall: { earnedPoints: 265, maxPoints: 300, percentage: 88.33 },
        }],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => {
      expect(screen.getByText("Midterm")).toBeInTheDocument();
      expect(screen.getByText("Final")).toBeInTheDocument();
      expect(screen.getAllByText("88.33%").length).toBeGreaterThanOrEqual(1);
    });
  });

  it("renders a real zero score and preserves Gradebook precision", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        items: [{
          rowId: "oe-1", studentName: "Alice",
          gradeItems: [{ gradeItemId: "gi-1", gradeItemName: "Quiz", maxPoints: "7.50", points: "0.00", percentage: 0 }],
          overall: { earnedPoints: 0, maxPoints: 7.5, percentage: 0 },
        }],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => {
      expect(screen.getAllByText("0/7.5")).toHaveLength(2);
      expect(screen.getAllByText("0%")).toHaveLength(2);
      expect(screen.getByText(/Live Gradebook calculation over released items only/)).toBeInTheDocument();
    });
  });

  it("17. renders null overall as dash", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        items: [{
          rowId: "oe-1", studentName: "Bob",
          gradeItems: [],
          overall: null,
        }],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => { expect(screen.getByText("Bob")).toBeInTheDocument(); });
  });

  it("18. attendance search input exists", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByLabelText("Search student")).toBeInTheDocument(); });
  });

  it("19. attendance date inputs exist", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => {
      expect(screen.getAllByRole("textbox").length).toBeGreaterThanOrEqual(1);
    });
    const dateInputs = document.querySelectorAll('input[type="date"]');
    expect(dateInputs.length).toBe(2);
  });

  it("20. grade search input exists", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => { expect(screen.getByLabelText("Search student")).toBeInTheDocument(); });
  });

  it("21. attendance pagination controls exist", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => {
      expect(screen.getAllByText("Prev").length).toBeGreaterThanOrEqual(2);
      expect(screen.getAllByText("Next").length).toBeGreaterThanOrEqual(2);
    });
  });

  it("22. offering selector with hasMore enables Next", () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: true },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    renderPage();
    expect(screen.getByText("Next")).not.toBeDisabled();
  });

  it("23. attendance renders multiple students", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        scheduledSessionCount: 5,
        items: [
          { rowId: "oe-1", studentName: "Alice", presentCount: 3, absentCount: 1, lateCount: 1, excusedCount: 0, totalRecorded: 5 },
          { rowId: "oe-2", studentName: "Bob", presentCount: 4, absentCount: 0, lateCount: 0, excusedCount: 1, totalRecorded: 5 },
        ],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => {
      expect(screen.getByText("Alice")).toBeInTheDocument();
      expect(screen.getByText("Bob")).toBeInTheDocument();
    });
  });

  it("24. attendance table has correct column headers", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        scheduledSessionCount: 5,
        items: [{ rowId: "oe-1", studentName: "Alice", presentCount: 3, absentCount: 1, lateCount: 1, excusedCount: 0, totalRecorded: 5 }],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => {
      expect(screen.getByText("Student")).toBeInTheDocument();
      expect(screen.getByText("Recorded")).toBeInTheDocument();
    });
  });

  it("25. grades table has correct headers", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    mockUseReportGrades.mockReturnValue({
      data: {
        subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
        items: [{ rowId: "oe-1", studentName: "Alice", gradeItems: [{ gradeItemId: "gi-1", gradeItemName: "Midterm", maxPoints: "100.00", points: "85.00", percentage: 85 }], overall: { earnedPoints: 85, maxPoints: 100, percentage: 85 } }],
        limit: 20, offset: 0, hasMore: false,
      },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportGrades>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    await waitFor(() => { expect(screen.getByText("Grades")).toBeInTheDocument(); });
    await userEvent.click(screen.getByText("Grades"));
    await waitFor(() => {
      expect(screen.getByText("Student")).toBeInTheDocument();
      expect(screen.getByText("Overall (released items)")).toBeInTheDocument();
    });
  });

  it("26. applies attendance filters only after submission", async () => {
    mockUseReportOfferings.mockReturnValue({
      data: { offerings: [{ subjectOfferingId: "off-1", subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }], limit: 50, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportOfferings>);
    mockUseReportAttendance.mockReturnValue({
      data: { subjectOffering: { subjectName: "Math", termName: "Fall 2026" }, scheduledSessionCount: 0, items: [], limit: 20, offset: 0, hasMore: false },
      isLoading: false, isError: false,
    } as unknown as ReturnType<typeof useReportAttendance>);
    renderPage();
    await userEvent.click(screen.getByText("Math"));
    const search = screen.getByLabelText("Search student");
    await userEvent.type(search, "Alice");
    expect(mockUseReportAttendance).toHaveBeenLastCalledWith(
      "off-1",
      expect.objectContaining({ search: "" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(mockUseReportAttendance).toHaveBeenLastCalledWith(
      "off-1",
      expect.objectContaining({ search: "Alice", offset: 0 }),
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// Cache key isolation tests (outside component rendering)
// ═════════════════════════════════════════════════════════════════════════════

describe("Report query key isolation", () => {
  it("26. cache: changing membershipId produces distinct key", () => {
    const gateA = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const gateB = { applicationUserId: "u1", institutionMembershipId: "mem-2", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const q = { dateFrom: undefined, dateTo: undefined, search: "", limit: 20, offset: 0 };
    expect(reportKeys.attendance(gateA, "off-1", q)).not.toEqual(reportKeys.attendance(gateB, "off-1", q));
  });

  it("27. cache: changing institutionId produces distinct key", () => {
    const gateA = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const gateB = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i2", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const q = { search: "", limit: 20, offset: 0 };
    expect(reportKeys.grades(gateA, "off-1", q)).not.toEqual(reportKeys.grades(gateB, "off-1", q));
  });

  it("28. cache: changing applicationUserId produces distinct key", () => {
    const gateA = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const gateB = { applicationUserId: "u2", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const q = { search: "", limit: 50, offset: 0 };
    expect(reportKeys.offerings(gateA, q)).not.toEqual(reportKeys.offerings(gateB, q));
  });

  it("29. cache: attendance filter change produces distinct key", () => {
    const gate = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const q1 = { dateFrom: "2026-09-01" as string | undefined, dateTo: "2026-09-30" as string | undefined, search: "", limit: 20, offset: 0 };
    const q2 = { dateFrom: "2026-10-01" as string | undefined, dateTo: "2026-10-31" as string | undefined, search: "", limit: 20, offset: 0 };
    expect(reportKeys.attendance(gate, "off-1", q1)).not.toEqual(reportKeys.attendance(gate, "off-1", q2));
  });

  it("30. cache: grade offering change produces distinct key", () => {
    const gate = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const q = { search: "", limit: 20, offset: 0 };
    expect(reportKeys.grades(gate, "off-1", q)).not.toEqual(reportKeys.grades(gate, "off-2", q));
  });

  it("31. cache: changing persona produces distinct keys", () => {
    const teacher = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const administrator = { ...teacher, persona: "admin" };
    expect(reportKeys.catalog(teacher)).not.toEqual(reportKeys.catalog(administrator));
  });

  it("32. cache: assignment report identity includes tenant and offering", () => {
    const gateA = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const gateB = { ...gateA, institutionId: "i2" };
    const query = { search: "", limit: 20, offset: 0 };
    expect(reportKeys.assignments(gateA, "off-1", query)).not.toEqual(
      reportKeys.assignments(gateB, "off-1", query),
    );
    expect(reportKeys.assignments(gateA, "off-1", query)).not.toEqual(
      reportKeys.assignments(gateA, "off-2", query),
    );
  });

  it("33. cache: assessment attempt status changes produce distinct keys", () => {
    const gate = { applicationUserId: "u1", institutionMembershipId: "mem-1", institutionId: "i1", persona: "teacher", reportsRead: true, ownAttendanceRead: false, featureEnabled: true, scopeReady: true };
    const base = { search: "", limit: 20, offset: 0 };
    expect(reportKeys.assessments(gate, "off-1", { ...base, attemptStatus: undefined })).not.toEqual(
      reportKeys.assessments(gate, "off-1", { ...base, attemptStatus: "submitted" }),
    );
  });
});
