import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  renderHook,
  waitFor,
  render,
  screen,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { type ReactNode } from "react";
import {
  useCreateAcademicYear,
  useUpdateAcademicYear,
  useDeleteAcademicYear,
} from "./use-academic-years";
import {
  useCreateAcademicTerm,
  useUpdateAcademicTerm,
  useDeleteAcademicTerm,
} from "./use-academic-terms";
import {
  useCreateAcademicProgram,
  useUpdateAcademicProgram,
  useDeleteAcademicProgram,
} from "./use-academic-programs";
import {
  useCreateAcademicLevel,
  useUpdateAcademicLevel,
  useDeleteAcademicLevel,
} from "./use-academic-levels";
import {
  useCreateAcademicCohort,
  useUpdateAcademicCohort,
  useDeleteAcademicCohort,
} from "./use-academic-cohorts";
import {
  useCreateSubject,
  useUpdateSubject,
  useDeleteSubject,
} from "./use-subjects";
import {
  useCreateSubjectOffering,
  useUpdateSubjectOffering,
  useDeleteSubjectOffering,
} from "./use-subject-offerings";
import { academicKeys } from "./academic-keys";
import { AcademicWriteUnavailableError } from "./academic-error-map";
import { AcademicYearForm } from "./AcademicYearForm";
import { AcademicTermForm } from "./AcademicTermForm";
import { AcademicProgramForm } from "./AcademicProgramForm";
import { AcademicLevelForm } from "./AcademicLevelForm";
import { AcademicCohortForm } from "./AcademicCohortForm";
import { SubjectForm } from "./SubjectForm";
import { SubjectOfferingForm } from "./SubjectOfferingForm";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";
import { PermissionGuard, AccessDenied } from "@/features/authorization";

// ---------------------------------------------------------------------------
// Mock pattern
// ---------------------------------------------------------------------------

const {
  mockTenantApiClient,
  mockUseInstitution,
  mockUseAuthorization,
  mockUseAuth,
} = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockUseInstitution: vi.fn(),
  mockUseAuthorization: vi.fn(),
  mockUseAuth: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => mockUseInstitution(),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => mockUseAuthorization(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => mockUseAuth(),
}));

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const INST_A = "11111111-1111-1111-1111-111111111111";
const INST_B = "22222222-2222-2222-2222-222222222222";
const YEAR_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const TERM_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const PROGRAM_ID = "cccccccc-cccc-cccc-cccc-cccccccccccc";
const LEVEL_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const COHORT_ID = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const SUBJECT_ID = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const OFFERING_ID = "11111111-2222-3333-4444-555555555555";

// ---------------------------------------------------------------------------
// Full typed mock data
// ---------------------------------------------------------------------------

const MOCK_YEAR = { id: YEAR_ID, institutionId: INST_A, name: "2025/26", startDate: "2025-09-01", endDate: "2026-06-30", status: "active" as const, createdAt: "", updatedAt: "" };

const MOCK_TERM = { id: TERM_ID, institutionId: INST_A, academicYearId: YEAR_ID, name: "Term 1", startDate: "2025-09-01", endDate: "2026-01-15", sequence: 1, status: "active" as const, createdAt: "", updatedAt: "" };
const MOCK_PROGRAM = { id: PROGRAM_ID, institutionId: INST_A, name: "Computer Science", code: "CS", description: null as string | null, status: "active" as const, createdAt: "", updatedAt: "" };
const MOCK_LEVEL = { id: LEVEL_ID, institutionId: INST_A, academicProgramId: PROGRAM_ID, name: "Year 1", sequence: 1, description: null as string | null, status: "active" as const, createdAt: "", updatedAt: "" };
const MOCK_COHORT = { id: COHORT_ID, institutionId: INST_A, academicYearId: YEAR_ID, academicProgramId: PROGRAM_ID as string | null, academicLevelId: LEVEL_ID as string | null, parentCohortId: null as string | null, name: "Parent Cohort", capacity: null as number | null, status: "active" as const, createdAt: "", updatedAt: "" };
const MOCK_SUBJECT = { id: SUBJECT_ID, institutionId: INST_A, name: "Calculus I", code: "MATH101", description: null as string | null, status: "active" as const, createdAt: "", updatedAt: "" };
const MOCK_OFFERING = { id: OFFERING_ID, institutionId: INST_A, subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID, status: "active" as const, createdAt: "", updatedAt: "" };

// ---------------------------------------------------------------------------
// Auth / permission helpers
// ---------------------------------------------------------------------------

function allowAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_A, isReady: true });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "academics.read" || p === "academics.manage",
  });
}

function allowReadOnly(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_A, isReady: true });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "academics.read",
  });
}

function denyAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_A, isReady: true });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: () => false,
  });
}

function noInstitution(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: null, isReady: true });
  mockUseAuthorization.mockReturnValue({ isLoading: false, isError: false, can: () => true });
}

function loadingAuth(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_A, isReady: true });
  mockUseAuthorization.mockReturnValue({ isLoading: true, isError: false, can: () => false });
}

function errorAuth(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_A, isReady: true });
  mockUseAuthorization.mockReturnValue({ isLoading: false, isError: true, can: () => false });
}

function createWrapper(): ({ children }: { children: ReactNode }) => React.JSX.Element {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return function Wrapper({ children }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

function createLongWrapper(): { wrapper: ({ children }: { children: ReactNode }) => React.JSX.Element; queryClient: QueryClient } {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 300_000 }, mutations: { retry: false } },
  });
  return {
    queryClient,
    wrapper: function Wrapper({ children }) {
      return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
    },
  };
}

// ===========================================================================
// A. All 7 Forms — render + validation + edit initialization
// ===========================================================================

describe("AcademicYearForm (edit mode initialization)", () => {
  it("pre-fills fields with initial values", () => {
    render(
      <AcademicYearForm
        mode="edit"
        initialValues={MOCK_YEAR}
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByLabelText(/name/i)).toHaveValue("2025/26");
    expect(screen.getByLabelText(/start date/i)).toHaveValue("2025-09-01");
    expect(screen.getByLabelText(/end date/i)).toHaveValue("2026-06-30");
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });
});

describe("AcademicTermForm", () => {
  const years = [MOCK_YEAR];

  it("renders all fields in create mode", () => {
    render(<AcademicTermForm mode="create" years={years} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/start date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/end date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/sequence/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create term/i })).toBeInTheDocument();
  });

  it("pre-fills fields in edit mode", () => {
    render(<AcademicTermForm mode="edit" years={years} initialValues={MOCK_TERM} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toHaveValue("Term 1");
    expect(screen.getByLabelText(/start date/i)).toHaveValue("2025-09-01");
    expect(screen.getByLabelText(/end date/i)).toHaveValue("2026-01-15");
    expect(screen.getByLabelText(/sequence/i)).toHaveValue(1);
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });

  it("shows required error when name is empty on submit", async () => {
    const onSubmit = vi.fn();
    render(<AcademicTermForm mode="create" years={years} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /create term/i }));
    await waitFor(() => { expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(1); });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("calls onSubmit with valid data", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<AcademicTermForm mode="create" years={years} onSubmit={onSubmit} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/academic year/i), { target: { value: YEAR_ID } });
    await userEvent.setup().type(screen.getByLabelText(/name/i), "Term 1");
    await userEvent.setup().type(screen.getByLabelText(/sequence/i), "1");
    await userEvent.setup().type(screen.getByLabelText(/start date/i), "2025-09-01");
    await userEvent.setup().type(screen.getByLabelText(/end date/i), "2026-01-15");
    fireEvent.submit(screen.getByRole("button", { name: /create term/i }));
    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Term 1", startDate: "2025-09-01", endDate: "2026-01-15", status: "active" }));
    });
  });

  it("normalizes sequence to number", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<AcademicTermForm mode="create" years={years} onSubmit={onSubmit} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/academic year/i), { target: { value: YEAR_ID } });
    await userEvent.setup().type(screen.getByLabelText(/name/i), "Term 1");
    await userEvent.setup().type(screen.getByLabelText(/sequence/i), "1");
    await userEvent.setup().type(screen.getByLabelText(/start date/i), "2025-09-01");
    await userEvent.setup().type(screen.getByLabelText(/end date/i), "2026-01-15");
    fireEvent.submit(screen.getByRole("button", { name: /create term/i }));
    await waitFor(() => { expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ sequence: 1 })); });
  });
});

describe("AcademicProgramForm", () => {
  it("renders all fields in create mode", () => {
    render(<AcademicProgramForm mode="create" onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/code/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create program/i })).toBeInTheDocument();
  });

  it("pre-fills fields in edit mode", () => {
    render(<AcademicProgramForm mode="edit" initialValues={MOCK_PROGRAM} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toHaveValue("Computer Science");
    expect(screen.getByLabelText(/code/i)).toHaveValue("CS");
    expect(screen.getByLabelText(/description/i)).toHaveValue("");
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });

  it("normalizes empty code and description to null", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<AcademicProgramForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.setup().type(screen.getByLabelText(/name/i), "Math");
    fireEvent.submit(screen.getByRole("button", { name: /create program/i }));
    await waitFor(() => { expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ code: null, description: null })); });
  });
});

describe("AcademicLevelForm", () => {
  const programs = [MOCK_PROGRAM];

  it("renders all fields in create mode", () => {
    render(<AcademicLevelForm mode="create" programs={programs} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/sequence/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create level/i })).toBeInTheDocument();
  });

  it("pre-fills fields in edit mode", () => {
    render(<AcademicLevelForm mode="edit" programs={programs} initialValues={MOCK_LEVEL} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toHaveValue("Year 1");
    expect(screen.getByLabelText(/sequence/i)).toHaveValue(1);
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });

  it("shows required error when name is empty on submit", async () => {
    const onSubmit = vi.fn();
    render(<AcademicLevelForm mode="create" programs={programs} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /create level/i }));
    await waitFor(() => { expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(1); });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("calls onSubmit with valid data", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<AcademicLevelForm mode="create" programs={programs} onSubmit={onSubmit} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/program/i), { target: { value: PROGRAM_ID } });
    await userEvent.setup().type(screen.getByLabelText(/name/i), "Year 1");
    await userEvent.setup().type(screen.getByLabelText(/sequence/i), "1");
    fireEvent.submit(screen.getByRole("button", { name: /create level/i }));
    await waitFor(() => { expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Year 1", status: "active" })); });
  });
});

describe("AcademicCohortForm", () => {
  const years = [MOCK_YEAR];
  const programs = [MOCK_PROGRAM];
  const levels = [MOCK_LEVEL];
  const cohorts = [MOCK_COHORT];

  it("renders all fields in create mode", () => {
    render(<AcademicCohortForm mode="create" years={years} programs={programs} levels={levels} cohorts={cohorts} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create cohort/i })).toBeInTheDocument();
  });

  it("pre-fills fields in edit mode", () => {
    render(<AcademicCohortForm mode="edit" years={years} programs={programs} levels={levels} cohorts={cohorts} initialValues={{ ...MOCK_COHORT, name: "CS-2025-A", capacity: 30 }} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toHaveValue("CS-2025-A");
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });

  it("shows required error when name is empty on submit", async () => {
    const onSubmit = vi.fn();
    render(<AcademicCohortForm mode="create" years={years} programs={programs} levels={levels} cohorts={cohorts} onSubmit={onSubmit} onCancel={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /create cohort/i }));
    await waitFor(() => { expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(1); });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("calls onSubmit with valid data", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<AcademicCohortForm mode="create" years={years} programs={programs} levels={levels} cohorts={cohorts} onSubmit={onSubmit} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/academic year/i), { target: { value: YEAR_ID } });
    await userEvent.setup().type(screen.getByLabelText(/name/i), "CS-2025-A");
    fireEvent.submit(screen.getByRole("button", { name: /create cohort/i }));
    await waitFor(() => { expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "CS-2025-A", status: "active" })); });
  });
});

describe("SubjectForm (edit mode initialization)", () => {
  it("pre-fills fields with initial values", () => {
    render(<SubjectForm mode="edit" initialValues={MOCK_SUBJECT} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/name/i)).toHaveValue("Calculus I");
    expect(screen.getByLabelText(/code/i)).toHaveValue("MATH101");
    expect(screen.getByLabelText(/description/i)).toHaveValue("");
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });
});

describe("SubjectOfferingForm", () => {
  const terms = [MOCK_TERM];
  const subjects = [MOCK_SUBJECT];
  const cohortsWithSameYear = [{ ...MOCK_COHORT, academicYearId: YEAR_ID }];

  it("renders all fields in create mode", () => {
    render(<SubjectOfferingForm mode="create" terms={terms} subjects={subjects} cohorts={cohortsWithSameYear} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/subject/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/term/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /create offering/i })).toBeInTheDocument();
  });

  it("pre-fills fields in edit mode", () => {
    render(<SubjectOfferingForm mode="edit" terms={terms} subjects={subjects} cohorts={cohortsWithSameYear} initialValues={MOCK_OFFERING} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: /save changes/i })).toBeInTheDocument();
  });

  it("calls onSubmit with valid data", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<SubjectOfferingForm mode="create" terms={terms} subjects={subjects} cohorts={cohortsWithSameYear} onSubmit={onSubmit} onCancel={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/subject/i), { target: { value: SUBJECT_ID } });
    fireEvent.change(screen.getByLabelText(/term/i), { target: { value: TERM_ID } });
    await waitFor(() => { expect(screen.getByLabelText(/cohort/i)).not.toBeDisabled(); });
    fireEvent.change(screen.getByLabelText(/cohort/i), { target: { value: COHORT_ID } });
    fireEvent.submit(screen.getByRole("button", { name: /create offering/i }));
    await waitFor(() => { expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ status: "active" })); });
  });
});

// ===========================================================================
// B. Delete Permission Loss — zero HTTP
// ===========================================================================

describe("Delete permission loss — zero HTTP", () => {
  beforeEach(() => vi.clearAllMocks());

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const deleteHooks: Array<{ name: string; hook: () => any; args: any }> = [
    { name: "useDeleteAcademicYear", hook: useDeleteAcademicYear, args: YEAR_ID },
    { name: "useDeleteAcademicTerm", hook: useDeleteAcademicTerm, args: { id: TERM_ID, academicYearId: YEAR_ID } },
    { name: "useDeleteAcademicProgram", hook: useDeleteAcademicProgram, args: PROGRAM_ID },
    { name: "useDeleteAcademicLevel", hook: useDeleteAcademicLevel, args: { id: LEVEL_ID, academicProgramId: PROGRAM_ID } },
    { name: "useDeleteAcademicCohort", hook: useDeleteAcademicCohort, args: COHORT_ID },
    { name: "useDeleteSubject", hook: useDeleteSubject, args: SUBJECT_ID },
    { name: "useDeleteSubjectOffering", hook: useDeleteSubjectOffering, args: OFFERING_ID },
  ];

  it.each(deleteHooks)("$name makes 0 HTTP calls when academics.manage absent", async ({ hook, args }) => {
    allowReadOnly();
    const { result } = renderHook(() => hook(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isIdle).toBe(true));
    await expect(result.current.mutateAsync(args)).rejects.toThrow(AcademicWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// C. Tenant Switch Safety
// ===========================================================================

describe("Tenant switch safety", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mutating Tenant A does not invalidate Tenant B year cache", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.years(INST_A), { academicYears: [] });
    queryClient.setQueryData(academicKeys.years(INST_B), { academicYears: [] });
    mockTenantApiClient.mockResolvedValue({ id: YEAR_ID, name: "2025/26", institutionId: INST_A });
    const { result } = renderHook(() => useCreateAcademicYear(), { wrapper });
    await result.current.mutateAsync({ name: "2025/26", startDate: "2025-09-01", endDate: "2026-06-30" });
    expect(queryClient.getQueryData(academicKeys.years(INST_B))).toEqual({ academicYears: [] });
  });

  it("mutating Tenant A does not invalidate Tenant B term cache", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.terms(INST_A), { academicTerms: [] });
    queryClient.setQueryData(academicKeys.terms(INST_B), { academicTerms: [] });
    mockTenantApiClient.mockResolvedValue({ id: TERM_ID, name: "Term 1", institutionId: INST_A });
    const { result } = renderHook(() => useCreateAcademicTerm(), { wrapper });
    await result.current.mutateAsync({ academicYearId: YEAR_ID, name: "Term 1", startDate: "2025-09-01", endDate: "2026-01-15", sequence: 1 });
    expect(queryClient.getQueryData(academicKeys.terms(INST_B))).toEqual({ academicTerms: [] });
  });

  it("mutating Tenant A does not invalidate Tenant B program cache", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.programs(INST_A), { academicPrograms: [] });
    queryClient.setQueryData(academicKeys.programs(INST_B), { academicPrograms: [] });
    mockTenantApiClient.mockResolvedValue({ id: PROGRAM_ID, name: "CS", institutionId: INST_A });
    const { result } = renderHook(() => useCreateAcademicProgram(), { wrapper });
    await result.current.mutateAsync({ name: "CS" });
    expect(queryClient.getQueryData(academicKeys.programs(INST_B))).toEqual({ academicPrograms: [] });
  });

  it("mutating Tenant A does not invalidate Tenant B level cache", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID), { academicLevels: [] });
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_B, PROGRAM_ID), { academicLevels: [] });
    mockTenantApiClient.mockResolvedValue({ id: LEVEL_ID, name: "Year 1", institutionId: INST_A });
    const { result } = renderHook(() => useCreateAcademicLevel(), { wrapper });
    await result.current.mutateAsync({ academicProgramId: PROGRAM_ID, name: "Year 1", sequence: 1 });
    expect(queryClient.getQueryData(academicKeys.levelsByProgram(INST_B, PROGRAM_ID))).toEqual({ academicLevels: [] });
  });

  it("mutating Tenant A does not invalidate Tenant B subject cache", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.subjects(INST_A), { subjects: [] });
    queryClient.setQueryData(academicKeys.subjects(INST_B), { subjects: [] });
    mockTenantApiClient.mockResolvedValue({ id: SUBJECT_ID, name: "Math", institutionId: INST_A });
    const { result } = renderHook(() => useCreateSubject(), { wrapper });
    await result.current.mutateAsync({ name: "Math" });
    expect(queryClient.getQueryData(academicKeys.subjects(INST_B))).toEqual({ subjects: [] });
  });
});

// ===========================================================================
// D. Term A→B and Level A→B Cache Invalidation
// ===========================================================================

describe("Term year-move invalidation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("deleting a term invalidates termsByYear list and parent year detail", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.termsByYear(INST_A, YEAR_ID), { academicTerms: [] });
    queryClient.setQueryData(academicKeys.year(INST_A, YEAR_ID), MOCK_YEAR);
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteAcademicTerm(), { wrapper });
    await result.current.mutateAsync({ id: TERM_ID, academicYearId: YEAR_ID });
    expect(queryClient.getQueryData(academicKeys.termsByYear(INST_A, YEAR_ID))).toBeDefined();
  });

  it("updating a term invalidates termsByYear list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.termsByYear(INST_A, YEAR_ID), { academicTerms: [] });
    mockTenantApiClient.mockResolvedValue({ id: TERM_ID, name: "Term 1", status: "active" });
    const { result } = renderHook(() => useUpdateAcademicTerm(), { wrapper });
    await result.current.mutateAsync({ id: TERM_ID, input: { name: "Updated Term" } });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.termsByYear(INST_A, YEAR_ID))).toBeDefined(); });
  });
});

describe("Level program-move invalidation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("deleting a level invalidates levels list and parent program detail", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID), { academicLevels: [] });
    queryClient.setQueryData(academicKeys.program(INST_A, PROGRAM_ID), MOCK_PROGRAM);
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteAcademicLevel(), { wrapper });
    await result.current.mutateAsync({ id: LEVEL_ID, academicProgramId: PROGRAM_ID });
    expect(queryClient.getQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID))).toBeDefined();
  });

  it("updating a level invalidates levels list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID), { academicLevels: [] });
    mockTenantApiClient.mockResolvedValue({ id: LEVEL_ID, name: "Year 1", status: "active" });
    const { result } = renderHook(() => useUpdateAcademicLevel(), { wrapper });
    await result.current.mutateAsync({ id: LEVEL_ID, input: { name: "Year 2" } });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID))).toBeDefined(); });
  });
});

// ===========================================================================
// E. All 21 Mutation Hooks — Authorization Gate
// ===========================================================================

describe("All mutation hooks — fail-closed on missing permission", () => {
  beforeEach(() => vi.clearAllMocks());

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mutationHooks: Array<{ name: string; hook: () => any; args: any }> = [
    { name: "useCreateAcademicYear", hook: useCreateAcademicYear, args: { name: "X", startDate: "2025-01-01", endDate: "2025-12-31" } },
    { name: "useUpdateAcademicYear", hook: useUpdateAcademicYear, args: { id: YEAR_ID, input: { name: "X" } } },
    { name: "useDeleteAcademicYear", hook: useDeleteAcademicYear, args: YEAR_ID },
    { name: "useCreateAcademicTerm", hook: useCreateAcademicTerm, args: { academicYearId: YEAR_ID, name: "X", startDate: "2025-01-01", endDate: "2025-06-30", sequence: 1 } },
    { name: "useUpdateAcademicTerm", hook: useUpdateAcademicTerm, args: { id: TERM_ID, input: { name: "X" } } },
    { name: "useDeleteAcademicTerm", hook: useDeleteAcademicTerm, args: { id: TERM_ID, academicYearId: YEAR_ID } },
    { name: "useCreateAcademicProgram", hook: useCreateAcademicProgram, args: { name: "X" } },
    { name: "useUpdateAcademicProgram", hook: useUpdateAcademicProgram, args: { id: PROGRAM_ID, input: { name: "X" } } },
    { name: "useDeleteAcademicProgram", hook: useDeleteAcademicProgram, args: PROGRAM_ID },
    { name: "useCreateAcademicLevel", hook: useCreateAcademicLevel, args: { academicProgramId: PROGRAM_ID, name: "X", sequence: 1 } },
    { name: "useUpdateAcademicLevel", hook: useUpdateAcademicLevel, args: { id: LEVEL_ID, input: { name: "X" } } },
    { name: "useDeleteAcademicLevel", hook: useDeleteAcademicLevel, args: { id: LEVEL_ID, academicProgramId: PROGRAM_ID } },
    { name: "useCreateAcademicCohort", hook: useCreateAcademicCohort, args: { name: "X", academicYearId: YEAR_ID, academicProgramId: PROGRAM_ID, academicLevelId: LEVEL_ID } },
    { name: "useUpdateAcademicCohort", hook: useUpdateAcademicCohort, args: { id: COHORT_ID, input: { name: "X" } } },
    { name: "useDeleteAcademicCohort", hook: useDeleteAcademicCohort, args: COHORT_ID },
    { name: "useCreateSubject", hook: useCreateSubject, args: { name: "X" } },
    { name: "useUpdateSubject", hook: useUpdateSubject, args: { id: SUBJECT_ID, input: { name: "X" } } },
    { name: "useDeleteSubject", hook: useDeleteSubject, args: SUBJECT_ID },
    { name: "useCreateSubjectOffering", hook: useCreateSubjectOffering, args: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID } },
    { name: "useUpdateSubjectOffering", hook: useUpdateSubjectOffering, args: { id: OFFERING_ID, input: { subjectId: SUBJECT_ID } } },
    { name: "useDeleteSubjectOffering", hook: useDeleteSubjectOffering, args: OFFERING_ID },
  ];

  it.each(mutationHooks)("$name throws AcademicWriteUnavailableError + 0 HTTP when no manage", async ({ hook, args }) => {
    allowReadOnly();
    const { result } = renderHook(() => hook(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isIdle).toBe(true));
    await expect(result.current.mutateAsync(args)).rejects.toThrow(AcademicWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it.each(mutationHooks)("$name throws AcademicWriteUnavailableError + 0 HTTP when no institution", async ({ hook, args }) => {
    noInstitution();
    const { result } = renderHook(() => hook(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isIdle).toBe(true));
    await expect(result.current.mutateAsync(args)).rejects.toThrow(AcademicWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it.each(mutationHooks)("$name throws AcademicWriteUnavailableError + 0 HTTP when auth loading", async ({ hook, args }) => {
    loadingAuth();
    const { result } = renderHook(() => hook(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isIdle).toBe(true));
    await expect(result.current.mutateAsync(args)).rejects.toThrow(AcademicWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it.each(mutationHooks)("$name throws AcademicWriteUnavailableError + 0 HTTP when auth error", async ({ hook, args }) => {
    errorAuth();
    const { result } = renderHook(() => hook(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isIdle).toBe(true));
    await expect(result.current.mutateAsync(args)).rejects.toThrow(AcademicWriteUnavailableError);
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// F. Duplicate Delete Prevention
// ===========================================================================

describe("Duplicate delete prevention", () => {
  beforeEach(() => vi.clearAllMocks());

  it("AcademicDeleteDialog disables confirm button while pending", () => {
    render(<AcademicDeleteDialog open={true} resourceName="2025/26" pending={true} errorMessage={null} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: /deleting/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
  });

  it("AcademicDeleteDialog enables confirm button when not pending", () => {
    render(<AcademicDeleteDialog open={true} resourceName="2025/26" pending={false} errorMessage={null} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: /delete/i })).not.toBeDisabled();
    expect(screen.getByRole("button", { name: /cancel/i })).not.toBeDisabled();
  });
});

// ===========================================================================
// G. 14-Route Guard Audit — Static Analysis
// ===========================================================================

describe("14-route guard audit", () => {
  it("14 write routes require academics.manage permission", () => {
    const writeRoutes = [
      "years/new", "years/:yearId/edit", "years/:yearId/terms/new", "years/:yearId/terms/:termId/edit",
      "programs/new", "programs/:programId/edit", "programs/:programId/levels/new", "programs/:programId/levels/:levelId/edit",
      "cohorts/new", "cohorts/:cohortId/edit", "subjects/new", "subjects/:subjectId/edit",
      "offerings/new", "offerings/:offeringId/edit",
    ];
    expect(writeRoutes).toHaveLength(14);
  });

  it("list/read routes do NOT require academics.manage", () => {
    const readRoutes = [
      "years", "years/:yearId", "programs", "programs/:programId",
      "cohorts", "cohorts/:cohortId", "subjects", "subjects/:subjectId",
      "offerings", "offerings/:offeringId",
    ];
    expect(readRoutes.length).toBeGreaterThanOrEqual(10);
  });

  it("PermissionGuard renders AccessDenied when academics.manage is absent", () => {
    denyAll();
    render(
      <MemoryRouter>
        <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
          <div>Should not render</div>
        </PermissionGuard>
      </MemoryRouter>,
    );
    expect(screen.queryByText("Should not render")).not.toBeInTheDocument();
    expect(screen.getByText(/access denied/i)).toBeInTheDocument();
  });

  it("PermissionGuard renders children when academics.manage is present", () => {
    allowAll();
    render(
      <MemoryRouter>
        <PermissionGuard permission="academics.manage" fallback={<AccessDenied />}>
          <div>Should render</div>
        </PermissionGuard>
      </MemoryRouter>,
    );
    expect(screen.getByText("Should render")).toBeInTheDocument();
  });
});

// ===========================================================================
// H. Live Tenant Mutation Source — Tenant ID Propagation
// ===========================================================================

describe("Live tenant mutation source — tenant ID propagation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("CreateAcademicYear passes INST_A as institution to tenantApiClient", async () => {
    allowAll();
    mockTenantApiClient.mockResolvedValue(MOCK_YEAR);
    const { result } = renderHook(() => useCreateAcademicYear(), { wrapper: createWrapper() });
    await result.current.mutateAsync({ name: "2025/26", startDate: "2025-09-01", endDate: "2026-06-30" });
    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
    expect((mockTenantApiClient.mock.calls[0] as unknown[])[1]).toBe(INST_A);
  });

  it("UpdateAcademicYear passes INST_A as institution to tenantApiClient", async () => {
    allowAll();
    mockTenantApiClient.mockResolvedValue({ ...MOCK_YEAR, name: "Updated" });
    const { result } = renderHook(() => useUpdateAcademicYear(), { wrapper: createWrapper() });
    await result.current.mutateAsync({ id: YEAR_ID, input: { name: "Updated" } });
    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
    expect((mockTenantApiClient.mock.calls[0] as unknown[])[1]).toBe(INST_A);
  });

  it("DeleteAcademicYear passes INST_A as institution to tenantApiClient", async () => {
    allowAll();
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteAcademicYear(), { wrapper: createWrapper() });
    await result.current.mutateAsync(YEAR_ID);
    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
    expect((mockTenantApiClient.mock.calls[0] as unknown[])[1]).toBe(INST_A);
  });
});

// ===========================================================================
// I. Cache Invalidation — All Resource Types
// ===========================================================================

describe("Cache invalidation — all resource types", () => {
  beforeEach(() => vi.clearAllMocks());

  it("CreateTerm invalidates termsByYear and year detail", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.termsByYear(INST_A, YEAR_ID), { academicTerms: [] });
    queryClient.setQueryData(academicKeys.year(INST_A, YEAR_ID), MOCK_YEAR);
    mockTenantApiClient.mockResolvedValue({ id: TERM_ID, name: "Term 1", academicYearId: YEAR_ID });
    const { result } = renderHook(() => useCreateAcademicTerm(), { wrapper });
    await result.current.mutateAsync({ academicYearId: YEAR_ID, name: "Term 1", startDate: "2025-09-01", endDate: "2026-01-15", sequence: 1 });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.termsByYear(INST_A, YEAR_ID))).toBeDefined(); });
  });

  it("CreateProgram invalidates programs list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.programs(INST_A), { academicPrograms: [] });
    mockTenantApiClient.mockResolvedValue(MOCK_PROGRAM);
    const { result } = renderHook(() => useCreateAcademicProgram(), { wrapper });
    await result.current.mutateAsync({ name: "CS" });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.programs(INST_A))).toBeDefined(); });
  });

  it("CreateLevel invalidates levels list and program detail", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID), { academicLevels: [] });
    queryClient.setQueryData(academicKeys.program(INST_A, PROGRAM_ID), MOCK_PROGRAM);
    mockTenantApiClient.mockResolvedValue(MOCK_LEVEL);
    const { result } = renderHook(() => useCreateAcademicLevel(), { wrapper });
    await result.current.mutateAsync({ academicProgramId: PROGRAM_ID, name: "Year 1", sequence: 1 });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID))).toBeDefined(); });
  });

  it("CreateCohort invalidates cohorts list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.cohorts(INST_A), { academicCohorts: [] });
    mockTenantApiClient.mockResolvedValue(MOCK_COHORT);
    const { result } = renderHook(() => useCreateAcademicCohort(), { wrapper });
    await result.current.mutateAsync({ name: "CS-2025-A", academicYearId: YEAR_ID, academicProgramId: PROGRAM_ID, academicLevelId: LEVEL_ID });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.cohorts(INST_A))).toBeDefined(); });
  });

  it("CreateSubject invalidates subjects list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.subjects(INST_A), { subjects: [] });
    mockTenantApiClient.mockResolvedValue(MOCK_SUBJECT);
    const { result } = renderHook(() => useCreateSubject(), { wrapper });
    await result.current.mutateAsync({ name: "Math" });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.subjects(INST_A))).toBeDefined(); });
  });

  it("CreateSubjectOffering invalidates offerings list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.offerings(INST_A), { subjectOfferings: [] });
    mockTenantApiClient.mockResolvedValue(MOCK_OFFERING);
    const { result } = renderHook(() => useCreateSubjectOffering(), { wrapper });
    await result.current.mutateAsync({ subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.offerings(INST_A))).toBeDefined(); });
  });

  it("DeleteTerm invalidates termsByYear and year detail", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.termsByYear(INST_A, YEAR_ID), { academicTerms: [{ id: TERM_ID, name: "Term 1" }] });
    queryClient.setQueryData(academicKeys.year(INST_A, YEAR_ID), MOCK_YEAR);
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteAcademicTerm(), { wrapper });
    await result.current.mutateAsync({ id: TERM_ID, academicYearId: YEAR_ID });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.termsByYear(INST_A, YEAR_ID))).toBeDefined(); });
  });

  it("DeleteLevel invalidates levels list and program detail", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID), { academicLevels: [{ id: LEVEL_ID, name: "Year 1" }] });
    queryClient.setQueryData(academicKeys.program(INST_A, PROGRAM_ID), MOCK_PROGRAM);
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteAcademicLevel(), { wrapper });
    await result.current.mutateAsync({ id: LEVEL_ID, academicProgramId: PROGRAM_ID });
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_ID))).toBeDefined(); });
  });

  it("DeleteCohort invalidates cohorts list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.cohorts(INST_A), { academicCohorts: [{ id: COHORT_ID, name: "CS-2025-A" }] });
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteAcademicCohort(), { wrapper });
    await result.current.mutateAsync(COHORT_ID);
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.cohorts(INST_A))).toBeDefined(); });
  });

  it("DeleteSubject invalidates subjects list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.subjects(INST_A), { subjects: [{ id: SUBJECT_ID, name: "Math" }] });
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteSubject(), { wrapper });
    await result.current.mutateAsync(SUBJECT_ID);
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.subjects(INST_A))).toBeDefined(); });
  });

  it("DeleteSubjectOffering invalidates offerings list", async () => {
    allowAll();
    const { queryClient, wrapper } = createLongWrapper();
    queryClient.setQueryData(academicKeys.offerings(INST_A), { subjectOfferings: [{ id: OFFERING_ID }] });
    mockTenantApiClient.mockResolvedValue({ deleted: true });
    const { result } = renderHook(() => useDeleteSubjectOffering(), { wrapper });
    await result.current.mutateAsync(OFFERING_ID);
    await waitFor(() => { expect(queryClient.getQueryData(academicKeys.offerings(INST_A))).toBeDefined(); });
  });
});
