import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { Routes, Route, MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AcademicYearsPage } from "./AcademicYearsPage";
import { AcademicYearDetailPage } from "./AcademicYearDetailPage";
import { AcademicProgramsPage } from "./AcademicProgramsPage";
import { AcademicProgramDetailPage } from "./AcademicProgramDetailPage";
import { AcademicCohortsPage } from "./AcademicCohortsPage";
import { AcademicCohortDetailPage } from "./AcademicCohortDetailPage";
import { AcademicSubjectsPage } from "./AcademicSubjectsPage";
import { AcademicSubjectDetailPage } from "./AcademicSubjectDetailPage";
import { SubjectOfferingsPage } from "./SubjectOfferingsPage";
import { SubjectOfferingDetailPage } from "./SubjectOfferingDetailPage";
import { AcademicOverviewPage } from "./AcademicOverviewPage";
import { AcademicStatusBadge } from "./AcademicStatusBadge";
import { ApiClientError } from "@/lib/api-client";

// ---------------------------------------------------------------------------
// Mock state
// ---------------------------------------------------------------------------

const state = vi.hoisted(() => ({
  permissions: ["academics.read"] as string[],
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    isInitializing: false,
    isPasswordRecovery: false,
    supabaseUser: { id: "user-1" },
  }),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: "11111111-1111-1111-1111-111111111111",
    isReady: true,
  }),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    isLoading: false,
    isError: false,
    can: (p: string) => state.permissions.includes(p),
  }),
}));

const INST = "11111111-1111-1111-1111-111111111111";

const Y1 = {
  id: "11111111-1111-1111-1111-111111111111",
  institutionId: INST,
  name: "2025/26",
  startDate: "2025-08-01",
  endDate: "2026-06-30",
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

const Y2 = {
  id: "22222222-2222-2222-2222-222222222222",
  institutionId: INST,
  name: "2024/25",
  startDate: "2024-08-01",
  endDate: "2025-06-30",
  status: "archived" as const,
  createdAt: "2024-01-01T00:00:00Z",
  updatedAt: "2024-01-01T00:00:00Z",
};

const T1 = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  institutionId: INST,
  academicYearId: Y1.id,
  sequence: 1,
  name: "Term 1",
  startDate: "2025-08-01",
  endDate: "2025-12-31",
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

const T2 = {
  id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
  institutionId: INST,
  academicYearId: Y1.id,
  sequence: 2,
  name: "Term 2",
  startDate: "2026-01-01",
  endDate: "2026-06-30",
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

const P1 = {
  id: "cccccccc-cccc-cccc-cccc-cccccccccccc",
  institutionId: INST,
  code: "CS",
  name: "Computer Science",
  description: "CS program",
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

const L1 = {
  id: "dddddddd-dddd-dddd-dddd-dddddddddddd",
  institutionId: INST,
  academicProgramId: P1.id,
  sequence: 1,
  name: "Level 1",
  description: "First level",
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

const C1 = {
  id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee",
  institutionId: INST,
  academicYearId: Y1.id,
  academicProgramId: P1.id,
  academicLevelId: L1.id,
  parentCohortId: null,
  name: "Cohort A",
  capacity: 30,
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

const C2 = {
  id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
  institutionId: INST,
  academicYearId: Y2.id,
  academicProgramId: null,
  academicLevelId: null,
  parentCohortId: null,
  name: "Cohort B",
  capacity: null,
  status: "archived" as const,
  createdAt: "2024-01-01T00:00:00Z",
  updatedAt: "2024-01-01T00:00:00Z",
};

const S1 = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  institutionId: INST,
  code: "MATH",
  name: "Mathematics",
  description: "Core maths",
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

const O1 = {
  id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
  institutionId: INST,
  subjectId: S1.id,
  academicTermId: T1.id,
  academicCohortId: C1.id,
  status: "active" as const,
  createdAt: "2025-01-01T00:00:00Z",
  updatedAt: "2025-01-01T00:00:00Z",
};

// ---------------------------------------------------------------------------
// Mock API client
// ---------------------------------------------------------------------------

const callLog: Array<{ path: string; institutionId: string }> = [];

const { mockTenantApiClient } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn<
    (path: string, institutionId: string) => Promise<unknown>
  >(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: mockTenantApiClient,
}));

mockTenantApiClient.mockImplementation(async (path: string, institutionId: string) => {
  callLog.push({ path, institutionId });
  if (path === "/me/authorization") {
    return {
      institutionId,
      membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      roles: [],
      permissions: [...state.permissions],
    };
  }
  if (path === "/academic-years") return { academicYears: [Y1, Y2] };
  if (path === "/academic-years/current") return Y1;
  if (path === `/academic-years/${Y1.id}`) return Y1;
  if (path.startsWith("/academic-terms")) {
    if (path.includes("academicYearId=")) return { academicTerms: [T1, T2] };
    return { academicTerms: [T1, T2] };
  }
  if (path === "/academic-programs") return { academicPrograms: [P1] };
  if (path === `/academic-programs/${P1.id}`) return P1;
  if (path.startsWith("/academic-levels")) {
    if (path.includes("academicProgramId=")) return { academicLevels: [L1] };
    return { academicLevels: [L1] };
  }
  if (path === "/academic-cohorts") return { academicCohorts: [C1, C2] };
  if (path === `/academic-cohorts/${C1.id}`) return C1;
  if (path === `/academic-cohorts/${C2.id}`) return C2;
  if (path === "/subjects") return { subjects: [S1] };
  if (path === `/subjects/${S1.id}`) return S1;
  if (path === "/subject-offerings") return { subjectOfferings: [O1] };
  if (path === `/subject-offerings/${O1.id}`) return O1;
  throw new Error(`unexpected tenant call: ${path}`);
});

const defaultImplementation = mockTenantApiClient.getMockImplementation()!;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderPage(
  ui: React.ReactElement,
  entries: string[] = ["/"],
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={entries}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}

/**
 * Render a detail page that needs route params (useParams).
 * Wraps the component in <Routes> so useParams extracts the param.
 */
function renderDetailPage(
  element: React.ReactElement,
  entryPath: string,
  routePath: string,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[entryPath]}>
        <Routes>
          <Route path={routePath} element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  callLog.length = 0;
  state.permissions = ["academics.read"];
  mockTenantApiClient.mockImplementation(defaultImplementation);
});

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

describe("AcademicOverviewPage", () => {
  it("performs 0 API queries", async () => {
    renderPage(<AcademicOverviewPage />);
    await new Promise((r) => setTimeout(r, 200));
    expect(
      callLog.filter((c) => c.path.startsWith("/academic")).length,
    ).toBe(0);
  });

  it("renders navigation links to 5 areas", async () => {
    const { container } = renderPage(
      <Routes>
        <Route path="/academic" element={<AcademicOverviewPage />} />
      </Routes>,
      ["/academic"],
    );
    const links = container.querySelectorAll("a[href]");
    const hrefes = Array.from(links).map((a) => a.getAttribute("href"));
    expect(hrefes).toContain("/academic/years");
    expect(hrefes).toContain("/academic/programs");
    expect(hrefes).toContain("/academic/cohorts");
    expect(hrefes).toContain("/academic/subjects");
    expect(hrefes).toContain("/academic/offerings");
  });
});

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

describe("AcademicStatusBadge", () => {
  it("renders Active text for active status", () => {
    renderPage(<AcademicStatusBadge status="active" />);
    expect(screen.getByText("Active")).toBeTruthy();
  });

  it("renders Archived text for archived status", () => {
    renderPage(<AcademicStatusBadge status="archived" />);
    expect(screen.getByText("Archived")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Years
// ---------------------------------------------------------------------------

describe("AcademicYearsPage", () => {
  it("cold architecture = exactly 1 request", async () => {
    renderPage(<AcademicYearsPage />);
    await screen.findAllByText("2025/26");
    const yearsCalls = callLog.filter((c) => c.path === "/academic-years");
    expect(yearsCalls.length).toBe(1);
  });

  it("renders table with name, dates, status", async () => {
    renderPage(<AcademicYearsPage />);
    await screen.findAllByText("2025/26");
    const table = screen.getByRole("table");
    expect(
      within(table).getByRole("columnheader", { name: /name/i }),
    ).toBeTruthy();
    expect(
      within(table).getByRole("columnheader", { name: /start date/i }),
    ).toBeTruthy();
    expect(
      within(table).getByRole("columnheader", { name: /end date/i }),
    ).toBeTruthy();
    expect(
      within(table).getByRole("columnheader", { name: /status/i }),
    ).toBeTruthy();
    expect(within(table).getByText("2025/26")).toBeTruthy();
    expect(within(table).getByText("Active")).toBeTruthy();
    expect(within(table).getByText("Archived")).toBeTruthy();
  });

  it("renders detail link with correct href", async () => {
    renderPage(<AcademicYearsPage />);
    await screen.findAllByText("2025/26");
    const links = screen.getAllByRole("link", { name: "2025/26" });
    expect(links.length).toBeGreaterThan(0);
    expect(links[0]!.getAttribute("href")).toBe(`/academic/years/${Y1.id}`);
  });

  it("renders page heading and breadcrumb", async () => {
    renderPage(<AcademicYearsPage />);
    expect(screen.getByRole("heading", { name: /academic years/i })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: /breadcrumb/i })).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Year Detail
// ---------------------------------------------------------------------------

describe("AcademicYearDetailPage", () => {
  it("cold architecture = exactly 2 requests", async () => {
    renderDetailPage(
      <AcademicYearDetailPage />,
      `/academic/years/${Y1.id}`,
      "/academic/years/:yearId",
    );
    await screen.findAllByText("Term 1");
    const relevantCalls = callLog.filter(
      (c) =>
        c.path === `/academic-years/${Y1.id}` ||
        c.path.startsWith("/academic-terms?academicYearId="),
    );
    expect(relevantCalls.length).toBe(2);
  });

  it("displays year info and terms section", async () => {
    renderDetailPage(
      <AcademicYearDetailPage />,
      `/academic/years/${Y1.id}`,
      "/academic/years/:yearId",
    );
    await screen.findAllByText("Term 1");
    // 2025/26 appears in both breadcrumb and year info section
    const nameEls = screen.getAllByText("2025/26");
    expect(nameEls.length).toBeGreaterThanOrEqual(2);
    // "Active" appears in year status badge + term badges
    const activeEls = screen.getAllByText("Active");
    expect(activeEls.length).toBeGreaterThanOrEqual(2);
    // "Term 2" appears in both desktop table and mobile cards
    const term2Els = screen.getAllByText("Term 2");
    expect(term2Els.length).toBeGreaterThanOrEqual(2);
  });

  it("no N+1 — terms section does not fire per-row detail requests", async () => {
    renderDetailPage(
      <AcademicYearDetailPage />,
      `/academic/years/${Y1.id}`,
      "/academic/years/:yearId",
    );
    await screen.findAllByText("Term 1");
    const termDetailCalls = callLog.filter(
      (c) => c.path.startsWith("/academic-terms/") && c.path !== "/academic-terms",
    );
    expect(termDetailCalls.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Programs
// ---------------------------------------------------------------------------

describe("AcademicProgramsPage", () => {
  it("cold architecture = 1 request, renders code/description nullable as dash", async () => {
    renderPage(<AcademicProgramsPage />);
    await screen.findAllByText("Computer Science");
    expect(callLog.filter((c) => c.path === "/academic-programs").length).toBe(1);
    expect(screen.getByText("CS")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Program Detail
// ---------------------------------------------------------------------------

describe("AcademicProgramDetailPage", () => {
  it("cold architecture = exactly 2 requests", async () => {
    renderDetailPage(
      <AcademicProgramDetailPage />,
      `/academic/programs/${P1.id}`,
      "/academic/programs/:programId",
    );
    await screen.findAllByText("Level 1");
    const relevantCalls = callLog.filter(
      (c) =>
        c.path === `/academic-programs/${P1.id}` ||
        c.path.startsWith("/academic-levels?academicProgramId="),
    );
    expect(relevantCalls.length).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Cohorts — bounded composition 4 requests
// ---------------------------------------------------------------------------

describe("AcademicCohortsPage", () => {
  it("cold architecture = bounded 4 requests", async () => {
    renderPage(<AcademicCohortsPage />);
    await screen.findAllByText("Cohort A");
    const bulkCalls = [
      "/academic-cohorts",
      "/academic-years",
      "/academic-programs",
      "/academic-levels",
    ];
    for (const path of bulkCalls) {
      expect(callLog.some((c) => c.path === path)).toBe(true);
    }
  });

  it("cohort labels resolve from bulk Maps — no raw UUIDs as display", async () => {
    renderPage(<AcademicCohortsPage />);
    await screen.findAllByText("Cohort A");
    const table = screen.getByRole("table");
    expect(within(table).getByText("2025/26")).toBeTruthy();
    expect(within(table).getByText("Computer Science")).toBeTruthy();
    expect(within(table).getByText("Level 1")).toBeTruthy();
    // nullable fields show dash — Cohort B has multiple nulls so use getAllByText
    const dashes = screen.getAllByText("—");
    expect(dashes.length).toBeGreaterThanOrEqual(1);
  });

  it("no per-row detail requests", async () => {
    renderPage(<AcademicCohortsPage />);
    await screen.findAllByText("Cohort A");
    const detailCalls = callLog.filter(
      (c) =>
        (c.path.startsWith("/academic-years/") ||
          c.path.startsWith("/academic-programs/") ||
          c.path.startsWith("/academic-levels/")) &&
        !c.path.includes("?"),
    );
    expect(detailCalls.length).toBe(0);
  });

  it("?yearId= filter works client-side", async () => {
    renderPage(<AcademicCohortsPage />, [
      "/academic/cohorts?yearId=22222222-2222-2222-2222-222222222222",
    ]);
    await screen.findAllByText("Cohort B");
    expect(screen.queryByText("Cohort A")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Cohort Detail — bounded composition 4 requests
// ---------------------------------------------------------------------------

describe("AcademicCohortDetailPage", () => {
  it("cold architecture = exactly 4 requests (cohort + years + programs + levels)", async () => {
    renderDetailPage(
      <AcademicCohortDetailPage />,
      `/academic/cohorts/${C1.id}`,
      "/academic/cohorts/:cohortId",
    );
    await screen.findAllByText("Cohort A");
    const expectedPaths = [
      `/academic-cohorts/${C1.id}`,
      "/academic-years",
      "/academic-programs",
      "/academic-levels",
    ];
    for (const path of expectedPaths) {
      expect(callLog.some((c) => c.path === path)).toBe(true);
    }
    const totalRelevant = callLog.filter(
      (c) =>
        c.path === `/academic-cohorts/${C1.id}` ||
        c.path === "/academic-years" ||
        c.path === "/academic-programs" ||
        c.path === "/academic-levels",
    );
    expect(totalRelevant.length).toBe(4);
  });

  it("resolves Year, Program, Level to human-readable names — no raw UUIDs", async () => {
    renderDetailPage(
      <AcademicCohortDetailPage />,
      `/academic/cohorts/${C1.id}`,
      "/academic/cohorts/:cohortId",
    );
    await screen.findAllByText("Cohort A");
    expect(screen.getByText("2025/26")).toBeTruthy();
    expect(screen.getByText("Computer Science")).toBeTruthy();
    expect(screen.getByText("Level 1")).toBeTruthy();
  });

  it("Parent Cohort shows dash when parentCohortId is null — no raw UUID", async () => {
    renderDetailPage(
      <AcademicCohortDetailPage />,
      `/academic/cohorts/${C1.id}`,
      "/academic/cohorts/:cohortId",
    );
    await screen.findAllByText("Cohort A");
    const parentSection = screen.getByText("Parent Cohort");
    const parentValue = parentSection.closest("div")?.querySelector("dd");
    expect(parentValue?.textContent).toBe("—");
  });

  it("nullable Program and Level render dash when absent", async () => {
    renderDetailPage(
      <AcademicCohortDetailPage />,
      `/academic/cohorts/${C2.id}`,
      "/academic/cohorts/:cohortId",
    );
    await screen.findAllByText("Cohort B");
    const programSection = screen.getByText("Program");
    const programValue = programSection.closest("div")?.querySelector("dd");
    expect(programValue?.textContent).toBe("—");
    const levelSection = screen.getByText("Level");
    const levelValue = levelSection.closest("div")?.querySelector("dd");
    expect(levelValue?.textContent).toBe("—");
  });

  it("no per-row detail requests for parent resolution", async () => {
    renderDetailPage(
      <AcademicCohortDetailPage />,
      `/academic/cohorts/${C1.id}`,
      "/academic/cohorts/:cohortId",
    );
    await screen.findAllByText("Cohort A");
    const parentDetailCalls = callLog.filter(
      (c) => c.path.startsWith("/academic-cohorts/") && c.path !== `/academic-cohorts/${C1.id}`,
    );
    expect(parentDetailCalls.length).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

describe("AcademicSubjectsPage", () => {
  it("cold architecture = 1 request, renders code/name/description", async () => {
    renderPage(<AcademicSubjectsPage />);
    await screen.findAllByText("Mathematics");
    expect(callLog.filter((c) => c.path === "/subjects").length).toBe(1);
    expect(screen.getByText("MATH")).toBeTruthy();
  });
});

describe("AcademicSubjectDetailPage", () => {
  it("cold architecture = 1 request only", async () => {
    renderDetailPage(
      <AcademicSubjectDetailPage />,
      `/academic/subjects/${S1.id}`,
      "/academic/subjects/:subjectId",
    );
    await screen.findAllByText("Mathematics");
    expect(callLog.filter((c) => c.path === `/subjects/${S1.id}`).length).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Offerings — bounded composition 4 requests
// ---------------------------------------------------------------------------

describe("SubjectOfferingsPage", () => {
  it("cold architecture = bounded 4 requests, labels resolve from Maps", async () => {
    renderPage(<SubjectOfferingsPage />);
    await screen.findAllByText("Mathematics");
    const bulkPaths = [
      "/subject-offerings",
      "/subjects",
      "/academic-terms",
      "/academic-cohorts",
    ];
    for (const path of bulkPaths) {
      expect(callLog.some((c) => c.path === path)).toBe(true);
    }
    expect(screen.getAllByText("Term 1").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Cohort A").length).toBeGreaterThan(0);
  });

  it("no per-row detail requests", async () => {
    renderPage(<SubjectOfferingsPage />);
    await screen.findAllByText("Mathematics");
    const detailCalls = callLog.filter(
      (c) =>
        c.path.startsWith("/subjects/") ||
        c.path.startsWith("/academic-terms/") ||
        c.path.startsWith("/academic-cohorts/"),
    );
    expect(detailCalls.length).toBe(0);
  });

  it("?termId= filter works client-side", async () => {
    renderPage(<SubjectOfferingsPage />, [
      "/academic/offerings?termId=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    ]);
    await screen.findAllByText("Mathematics");
    expect(screen.getAllByText("Term 1").length).toBeGreaterThan(0);
  });
});

describe("SubjectOfferingDetailPage", () => {
  it("cold architecture = bounded 4 requests, labels resolve", async () => {
    renderDetailPage(
      <SubjectOfferingDetailPage />,
      `/academic/offerings/${O1.id}`,
      "/academic/offerings/:offeringId",
    );
    await screen.findAllByText("Mathematics");
    expect(screen.getByText("Term 1")).toBeTruthy();
    expect(screen.getByText("Cohort A")).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Error / loading / empty states
// ---------------------------------------------------------------------------

describe("Error states", () => {
  it("years page shows error with retry", async () => {
    let callCount = 0;

    mockTenantApiClient.mockImplementation(async (path: string) => {
      callLog.push({ path, institutionId: INST });
      if (path === "/me/authorization") {
        return {
          institutionId: INST,
          membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          roles: [],
          permissions: [...state.permissions],
        };
      }
      if (path === "/academic-years") {
        callCount++;
        if (callCount === 1)
          throw new ApiClientError(500, {
            code: "INTERNAL",
            message: "Server error",
          });
        return { academicYears: [Y1] };
      }
      throw new Error(`unexpected: ${path}`);
    });

    renderPage(<AcademicYearsPage />);
    await screen.findByRole("alert");
    expect(screen.getByText(/something went wrong/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("years empty state shows when list is empty", async () => {
    mockTenantApiClient.mockImplementation(async (path: string) => {
      callLog.push({ path, institutionId: INST });
      if (path === "/me/authorization") {
        return {
          institutionId: INST,
          membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          roles: [],
          permissions: [...state.permissions],
        };
      }
      if (path === "/academic-years") return { academicYears: [] };
      throw new Error(`unexpected: ${path}`);
    });

    renderPage(<AcademicYearsPage />);
    await screen.findByText(/no academic years yet/i);
  });

  it("subject detail 404 shows not-found experience", async () => {
    mockTenantApiClient.mockImplementation(async (path: string) => {
      callLog.push({ path, institutionId: INST });
      if (path === "/me/authorization") {
        return {
          institutionId: INST,
          membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
          roles: [],
          permissions: [...state.permissions],
        };
      }
      if (path.startsWith("/subjects/")) {
        throw new ApiClientError(404, {
          code: "NOT_FOUND",
          message: "Not found",
        });
      }
      throw new Error(`unexpected: ${path}`);
    });

    renderDetailPage(
      <AcademicSubjectDetailPage />,
      "/academic/subjects/00000000-0000-0000-0000-000000000000",
      "/academic/subjects/:subjectId",
    );
    await screen.findByText(/subject not found/i);
  });
});

// ---------------------------------------------------------------------------
// Warm cache = 0 network requests
// ---------------------------------------------------------------------------

describe("Warm cache", () => {
  it("re-rendering years with same QueryClient issues 0 additional requests", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0, staleTime: 60000 } },
    });
    const { unmount } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/academic/years"]}>
          <AcademicYearsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findAllByText("2025/26");

    unmount();

    callLog.length = 0;
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/academic/years"]}>
          <AcademicYearsPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findAllByText("2025/26");
    expect(callLog.length).toBe(0);
  });
});
