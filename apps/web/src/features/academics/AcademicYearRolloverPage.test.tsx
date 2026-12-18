import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AcademicYearRolloverPage } from "./AcademicYearRolloverPage";

const INST = "11111111-1111-1111-1111-111111111111";
const SOURCE_ID = "22222222-2222-2222-2222-222222222222";
const DESTINATION_ID = "33333333-3333-3333-3333-333333333333";
const SOURCE_COHORT_ID = "44444444-4444-4444-4444-444444444444";

const SOURCE_YEAR = {
  id: SOURCE_ID,
  institutionId: INST,
  name: "2025/26",
  startDate: "2025-08-01",
  endDate: "2026-06-30",
  status: "active",
  createdAt: "2025-01-01T00:00:00.000Z",
  updatedAt: "2025-01-01T00:00:00.000Z",
} as const;

const DESTINATION_YEAR = {
  ...SOURCE_YEAR,
  id: DESTINATION_ID,
  name: "2026/27",
  startDate: "2026-08-01",
  endDate: "2027-06-30",
} as const;

const PREVIEW = {
  sourceYear: {
    id: SOURCE_ID,
    name: "2025/26",
    lifecycleStatus: "current",
    startDate: SOURCE_YEAR.startDate,
    endDate: SOURCE_YEAR.endDate,
  },
  destinationYear: {
    id: DESTINATION_ID,
    name: "2026/27",
    lifecycleStatus: "upcoming",
    startDate: DESTINATION_YEAR.startDate,
    endDate: DESTINATION_YEAR.endDate,
  },
  cohortProgressions: [{
    sourceCohortId: SOURCE_COHORT_ID,
    sourceCohortName: "Cohort A",
    sourceLevelName: "Level 1",
    sourceLevelSequence: 1,
    destinationAction: "progress",
    destinationLevelName: "Level 2",
    destinationLevelSequence: 2,
  }],
  offeringCarryForwards: [
    {
      sourceOfferingId: "55555555-5555-5555-5555-555555555555",
      sourceSubjectName: "Mathematics",
      sourceTermSequence: 1,
      sourceCohortName: "Cohort A",
      action: "create",
      destinationTermSequence: 1,
      destinationCohortName: "Cohort A",
    },
    {
      sourceOfferingId: "66666666-6666-6666-6666-666666666666",
      sourceSubjectName: "Science",
      sourceTermSequence: 1,
      sourceCohortName: "Cohort A",
      action: "reuse",
      destinationTermSequence: 1,
      destinationCohortName: "Cohort A",
    },
  ],
  termMappings: [{
    sourceTermId: "77777777-7777-7777-7777-777777777777",
    sourceTermName: "Term 1",
    sourceTermSequence: 1,
    destinationTermId: "88888888-8888-8888-8888-888888888888",
    destinationTermName: "Term 1",
    destinationTermSequence: 1,
    missing: false,
  }],
  // The current backend's cohort summary is not reliable; the UI should count
  // the complete, canonical cohort preview rows rather than display this value.
  summary: {
    cohortsToProgress: 47,
    cohortsToGraduate: 0,
    offeringsToCreate: 1,
    offeringsToReuse: 1,
  },
  warnings: [],
  blockers: [],
  previewHash: "server-preview-hash",
} as const;

const { mockTenantApiClient, mockState } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockState: { permissions: ["academics.read", "academics.manage"] as string[] },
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
    selectedInstitutionId: INST,
    isReady: true,
  }),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    isLoading: false,
    isError: false,
    can: (permission: string) => mockState.permissions.includes(permission),
  }),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: mockTenantApiClient,
}));

const calls: Array<{ path: string; options?: { method?: string; body?: unknown } }> = [];

mockTenantApiClient.mockImplementation(async (
  path: string,
  _institutionId: string,
  options?: { method?: string; body?: unknown },
) => {
  calls.push({ path, options });
  if (path === "/academic-years") return { academicYears: [DESTINATION_YEAR, SOURCE_YEAR] };
  if (path === "/academic-years/current") return SOURCE_YEAR;
  if (path === "/academic-years/rollover/history") return { history: [] };
  if (path === "/academic-years/rollover/preview") return PREVIEW;
  if (path === "/academic-years/rollover") {
    return {
      rolloverId: "99999999-9999-9999-9999-999999999999",
      status: "completed",
      summary: { cohortsProgressed: 1, cohortsGraduated: 0, offeringsCreated: 1, offeringsReused: 1 },
    };
  }
  throw new Error(`Unexpected tenant request: ${path}`);
});

function renderPage(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/academic/years/rollover"]}>
        <AcademicYearRolloverPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  mockState.permissions = ["academics.read", "academics.manage"];
});

describe("AcademicYearRolloverPage", () => {
  it("requires a server preview and explicit confirmation before execution", async () => {
    renderPage();
    const previewButton = await screen.findByRole("button", { name: "Preview rollover" });
    fireEvent.click(previewButton);

    await screen.findByRole("heading", { name: "Review the proposed changes" });
    expect(calls.some((call) =>
      call.path === "/academic-years/rollover/preview" &&
      call.options?.method === "POST" &&
      JSON.stringify(call.options.body) === JSON.stringify({
        sourceAcademicYearId: SOURCE_ID,
        destinationAcademicYearId: DESTINATION_ID,
      }),
    )).toBe(true);

    const summary = document.querySelector(".rollover-summary-grid");
    expect(summary).not.toBeNull();
    expect(within(summary as HTMLElement).getAllByText("1", { exact: true })).toHaveLength(3);
    expect(within(summary as HTMLElement).queryByText("47", { exact: true })).toBeNull();

    const executeButton = screen.getByRole("button", { name: "Confirm and execute rollover" });
    expect(executeButton).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", {
      name: /I confirm rollover from 2025\/26 to 2026\/27/,
    }));
    fireEvent.click(executeButton);

    await screen.findByRole("heading", { name: "Academic year rollover completed" });
    await waitFor(() => {
      const execution = calls.find((call) => call.path === "/academic-years/rollover");
      expect(execution?.options?.method).toBe("POST");
      expect(execution?.options?.body).toEqual({
        sourceAcademicYearId: SOURCE_ID,
        destinationAcademicYearId: DESTINATION_ID,
        previewHash: "server-preview-hash",
      });
    });
  });
});
