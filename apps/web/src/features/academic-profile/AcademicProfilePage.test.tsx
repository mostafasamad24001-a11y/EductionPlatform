import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AcademicProfilePage } from "./AcademicProfilePage";

const mocks = vi.hoisted(() => ({
  grades: vi.fn(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({
    applicationUser: {
      id: "student-01",
      email: "student@example.test",
      displayName: "Layla Hassan",
      preferredLanguage: "en",
      status: "active",
    },
    isLoading: false,
    isBlocked: false,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    isLoading: false,
    isError: false,
    roles: ["student"],
    can: (permission: string) => permission === "grades.read_own",
    invalidateAuthorization: vi.fn(),
  }),
}));

vi.mock("@/features/grades/grade-gate", () => ({
  useGradeGate: () => ({ canReadOwn: true }),
}));

vi.mock("@/features/grades/use-student-grades", () => ({
  useStudentGrades: mocks.grades,
}));

vi.mock("@/features/reports/report-gate", () => ({
  useReportGate: () => ({ ownAttendanceRead: false }),
}));

const offerings = [
  { subjectOfferingId: "offering-1", subjectName: "Literature", enrollmentStatus: "active", academicYear: { id: "year-1", name: "2025–26" }, term: { id: "term-1", name: "Term 1" }, overall: { earnedPoints: 0, maxPoints: 20, percentage: 0 } },
  { subjectOfferingId: "offering-2", subjectName: "Biology", enrollmentStatus: "active", academicYear: { id: "year-1", name: "2025–26" }, term: { id: "term-1", name: "Term 1" }, overall: null },
  { subjectOfferingId: "offering-3", subjectName: "History", enrollmentStatus: "completed", academicYear: { id: "year-1", name: "2025–26" }, term: { id: "term-2", name: "Term 2" }, overall: { earnedPoints: 18, maxPoints: 20, percentage: 90 } },
  { subjectOfferingId: "offering-4", subjectName: "Mathematics", enrollmentStatus: "active", academicYear: { id: "year-1", name: "2025–26" }, term: { id: "term-1", name: "Term 1" }, overall: null },
  { subjectOfferingId: "offering-5", subjectName: "Art", enrollmentStatus: "active", academicYear: { id: "year-1", name: "2025–26" }, term: { id: "term-1", name: "Term 1" }, overall: null },
];

beforeEach(() => {
  mocks.grades.mockReset();
  mocks.grades.mockReturnValue({
    data: { offerings, limit: 5, offset: 0, hasMore: false },
    isPending: false,
    isError: false,
    refetch: vi.fn(),
  });
});

describe("AcademicProfilePage", () => {
  it("shows actual own-grade summaries and keeps identity academic-only", () => {
    render(<MemoryRouter><AcademicProfilePage /></MemoryRouter>);

    expect(mocks.grades).toHaveBeenCalledWith({ limit: 5, offset: 0 });
    expect(screen.getByRole("heading", { name: "Layla Hassan" })).toBeInTheDocument();
    expect(screen.getByText("Student")).toBeInTheDocument();
    expect(screen.getByText("Literature")).toBeInTheDocument();
    expect(screen.getByText("0 / 20")).toBeInTheDocument();
    expect(screen.getByText("Biology")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByRole("link", { name: /all grades/i })).toHaveAttribute("href", "/grades");
    expect(screen.queryByText("student@example.test")).not.toBeInTheDocument();
    expect(screen.queryByText(/active account/i)).not.toBeInTheDocument();
  });

  it("does not invent program, GPA, certificate, project, or skill profile metrics", () => {
    render(<MemoryRouter><AcademicProfilePage /></MemoryRouter>);
    const content = document.body.textContent ?? "";
    for (const unsupported of ["GPA", "Program", "Certificates", "Projects", "Skills", "Completion"]) {
      expect(content).not.toContain(unsupported);
    }
  });
});
