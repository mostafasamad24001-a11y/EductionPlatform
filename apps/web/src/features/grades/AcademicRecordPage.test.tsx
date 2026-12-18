import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AcademicRecordPage } from "./AcademicRecordPage";

const mocks = vi.hoisted(() => ({ grades: vi.fn() }));
vi.mock("./use-student-grades", () => ({ useStudentGrades: mocks.grades }));

const records = [
  {
    subjectOfferingId: "offering-current",
    subjectName: "Mathematics",
    enrollmentStatus: "active",
    academicYear: { id: "year-current", name: "2025–26" },
    term: { id: "term-current", name: "Term 1" },
    overall: { earnedPoints: 84, maxPoints: 100, percentage: 84 },
  },
  {
    subjectOfferingId: "offering-history",
    subjectName: "History",
    enrollmentStatus: "completed",
    academicYear: { id: "year-previous", name: "2024–25" },
    term: { id: "term-previous", name: "Term 2" },
    overall: { earnedPoints: 18, maxPoints: 20, percentage: 90 },
  },
];
const initialResponse = { offerings: records, limit: 50, offset: 0, hasMore: false };
const initialResponseWithMore = { offerings: records, limit: 50, offset: 0, hasMore: true };
const emptyResponse = { offerings: [], limit: 50, offset: 50, hasMore: false };

function renderPage() {
  return render(<MemoryRouter><AcademicRecordPage /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.grades.mockImplementation(({ offset }: { offset: number }) => ({
    data: offset === 0 ? initialResponse : emptyResponse,
    isPending: false,
    isFetching: false,
    isError: false,
    refetch: vi.fn(),
  }));
});

describe("AcademicRecordPage", () => {
  it("shows only released numeric results with their real year and term", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "Academic record" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Your academic record" });
    expect(within(table).getByText("Mathematics")).toBeInTheDocument();
    expect(within(table).getByText("2025–26")).toBeInTheDocument();
    expect(within(table).getByText("Term 1")).toBeInTheDocument();
    expect(table).toHaveTextContent("84 / 100");
    expect(screen.queryByText(/\bGPA\b|\bA\+\b|\bB\+\b/)).not.toBeInTheDocument();
  });

  it("filters own results by academic year and term", async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByRole("table", { name: "Your academic record" });
    await user.selectOptions(screen.getByRole("combobox", { name: "Academic year" }), "year-previous");
    const historyRow = within(screen.getByRole("table")).getByRole("link", { name: "History" });
    expect(historyRow).toHaveAttribute("href", "/grades/offering-history");
    expect(within(screen.getByRole("table")).queryByRole("link", { name: "Mathematics" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole("combobox", { name: "Term" }), "term-previous");
    expect(within(screen.getByRole("table")).getByText("18 / 20")).toBeInTheDocument();
  });

  it("loads another bounded page when the canonical list has more", async () => {
    const user = userEvent.setup();
    const olderResponse = {
      offerings: [{
        subjectOfferingId: "offering-older",
        subjectName: "Science",
        enrollmentStatus: "completed",
        academicYear: { id: "year-older", name: "2023–24" },
        term: { id: "term-older", name: "Term 1" },
        overall: null,
      }],
      limit: 50,
      offset: 50,
      hasMore: false,
    };
    mocks.grades.mockImplementation(({ offset }: { offset: number }) => ({
      data: offset === 0 ? initialResponseWithMore : olderResponse,
      isPending: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }));

    renderPage();
    await screen.findByRole("table", { name: "Your academic record" });
    await user.click(screen.getByRole("button", { name: "Load more results" }));

    expect(await within(screen.getByRole("table")).findByText("Science")).toBeInTheDocument();
    await waitFor(() => expect(mocks.grades).toHaveBeenLastCalledWith({ limit: 50, offset: 50 }));
    expect(within(screen.getByRole("table")).getByText("No released result")).toBeInTheDocument();
  });
});
