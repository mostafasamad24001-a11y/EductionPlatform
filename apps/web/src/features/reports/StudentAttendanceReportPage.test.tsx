import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { StudentAttendanceReportPage } from "./StudentAttendanceReportPage";

const mocks = vi.hoisted(() => ({
  reportData: undefined as unknown,
  offerings: vi.fn(),
  report: vi.fn(),
}));

vi.mock("./report-gate", () => ({
  useReportGate: () => ({
    applicationUserId: "student-1",
    institutionMembershipId: "membership-1",
    institutionId: "institution-1",
    persona: "student",
    ownAttendanceRead: true,
  }),
}));

vi.mock("./use-reports", () => ({
  useOwnAttendanceOfferings: mocks.offerings,
  useOwnAttendanceReport: mocks.report,
}));

vi.mock("./ReportExportButton", () => ({
  ReportExportButton: () => <button type="button">Download CSV</button>,
}));

const offering = {
  subjectOfferingId: "offering-1",
  subjectName: "Mathematics",
  termName: "Spring term",
  academicYearName: "2026/27",
  offeringStatus: "active",
};

function reportData(calculationState: "VALID" | "INCOMPLETE_DATA" | "NO_COUNTABLE_SESSIONS") {
  return {
    reportKey: "attendance-own",
    effectiveContext: {
      academicYear: {
        id: "year-1",
        name: "2026/27",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        isInstitutionDefault: true,
      },
      term: { id: "term-1", name: "Spring term", startDate: "2026-02-01", endDate: "2026-06-30" },
      timezone: "Asia/Baghdad",
    },
    appliedFilters: { subjectOfferingId: offering.subjectOfferingId, dateRange: {} },
    generatedAt: "2026-02-01T00:00:00.000Z",
    pagination: { limit: 20, offset: 0, hasMore: false },
    subjectOffering: { subjectName: offering.subjectName, termName: offering.termName },
    summary: {
      countableSessions: calculationState === "NO_COUNTABLE_SESSIONS" ? 0 : 12,
      recordedSessions: 11,
      presentCount: 8,
      absentCount: 2,
      lateCount: 1,
      excusedCount: 0,
      missingCount: calculationState === "INCOMPLETE_DATA" ? 1 : 0,
      attendanceRate: calculationState === "NO_COUNTABLE_SESSIONS" ? null : 72.2567890123,
      absenceRate: 18.2,
      calculationState,
      currentRiskState: "safe",
      currentRiskEvaluatedAt: "2026-02-01T00:00:00.000Z",
    },
    items: [],
    limit: 20,
    offset: 0,
    hasMore: false,
  };
}

function renderPage() {
  return render(<MemoryRouter><StudentAttendanceReportPage /></MemoryRouter>);
}

beforeEach(() => {
  mocks.reportData = reportData("INCOMPLETE_DATA");
  mocks.offerings.mockReturnValue({
    data: { offerings: [offering], limit: 50, offset: 0, hasMore: false },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  });
  mocks.report.mockImplementation((query: { subjectOfferingId: string }) => ({
    data: query.subjectOfferingId ? mocks.reportData : undefined,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }));
});

describe("Student attendance report focus and calculation notices", () => {
  it("collapses the offering picker after selection and keeps the selected subject and term in focus", () => {
    renderPage();
    expect(screen.getByPlaceholderText("Search your offerings")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /Mathematics/ }));

    const picker = document.getElementById("own-report-offering-picker");
    expect(picker).toHaveAttribute("hidden");
    expect(screen.getByText("Mathematics", { selector: "strong" })).toBeInTheDocument();
    expect(within(document.querySelector(".own-report-selected") as HTMLElement).getByText(/Spring term · 2026\/27/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change offering" })).toHaveAttribute("aria-expanded", "false");

    fireEvent.click(screen.getByRole("button", { name: "Change offering" }));
    expect(picker).not.toHaveAttribute("hidden");
    expect(screen.getByPlaceholderText("Search your offerings")).toBeVisible();
  });

  it("puts date filters after the primary values and announces missing records without marking them absent", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Mathematics/ }));

    expect(screen.getByText("72.2567890123%")).toBeInTheDocument();
    const notice = screen.getByText("Some sessions lack attendance records. Those sessions are not marked absent.");
    expect(notice).toHaveAttribute("role", "status");
    expect(screen.getByRole("button", { name: "Download CSV" })).toBeInTheDocument();
    const dateRange = document.querySelector("details.own-report-date-filter");
    expect(dateRange).not.toHaveAttribute("open");
    expect(notice.compareDocumentPosition(dateRange!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("states clearly when a rate cannot be calculated for zero countable sessions", () => {
    mocks.reportData = reportData("NO_COUNTABLE_SESSIONS");
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Mathematics/ }));
    expect(screen.getByText("Not available")).toBeInTheDocument();
    expect(screen.getByText("No rate can be calculated because there are no countable sessions.")).toBeInTheDocument();
  });

  it("renders the same source session in the desktop table and mobile card", () => {
    mocks.reportData = {
      ...reportData("VALID"),
      items: [{
        sessionDate: "2026-03-11",
        startTime: "09:30:00",
        sessionStatus: "scheduled",
        status: "present",
        subjectName: "Mathematics",
        subjectCode: "MATH",
        sessionTypeName: "Lecture",
      }],
    };
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Mathematics/ }));

    expect(document.querySelectorAll(".own-report-table tbody tr")).toHaveLength(1);
    expect(document.querySelectorAll(".own-report-mobile-list li")).toHaveLength(1);
    const mobileCard = within(document.querySelector(".own-report-mobile-list li") as HTMLElement);
    expect(mobileCard.getByText("2026-03-11")).toBeInTheDocument();
    expect(mobileCard.getByText("Mathematics (MATH)")).toBeInTheDocument();
    expect(mobileCard.getByText("Lecture")).toBeInTheDocument();
    expect(mobileCard.getByText("Present")).toBeInTheDocument();
    expect(mobileCard.getByText("Scheduled")).toBeInTheDocument();
  });
});
