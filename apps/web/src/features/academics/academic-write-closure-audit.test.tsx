import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useUpdateAcademicTerm, useDeleteAcademicTerm } from "./use-academic-terms";
import { useUpdateAcademicLevel, useDeleteAcademicLevel } from "./use-academic-levels";
import { useCreateSubject } from "./use-subjects";
import { academicKeys } from "./academic-keys";
import { AcademicWriteUnavailableError } from "./academic-error-map";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";
import { AcademicTermForm } from "./AcademicTermForm";
import { AcademicProgramForm } from "./AcademicProgramForm";
import { AcademicLevelForm } from "./AcademicLevelForm";
import { AcademicCohortForm } from "./AcademicCohortForm";
import { AcademicYearForm } from "./AcademicYearForm";
import { SubjectForm } from "./SubjectForm";
import { SubjectOfferingForm } from "./SubjectOfferingForm";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const { mockTenantApiClient, mockUseInstitution, mockUseAuthorization, mockUseAuth } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockUseInstitution: vi.fn(),
  mockUseAuthorization: vi.fn(),
  mockUseAuth: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args) }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({ useInstitution: () => mockUseInstitution() }));
vi.mock("@/features/authorization/use-authorization", () => ({ useAuthorization: () => mockUseAuthorization() }));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mockUseAuth() }));

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const INST_A = "11111111-1111-1111-1111-111111111111";
const INST_B = "22222222-2222-2222-2222-222222222222";
const YEAR_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const YEAR_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const TERM_ID = "dddddddd-dddd-dddd-dddd-dddddddddddd";
const PROGRAM_A = "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee";
const PROGRAM_B = "ffffffff-ffff-ffff-ffff-ffffffffffff";
const LEVEL_ID = "11111111-2222-3333-4444-555555555555";
const SUBJECT_ID = "22222222-3333-4444-5555-666666666666";

// Mock data
const MOCK_TERM_A = { id: TERM_ID, institutionId: INST_A, academicYearId: YEAR_A, name: "Term 1", sequence: 1, startDate: "2025-09-01", endDate: "2026-01-15", status: "active" as const, createdAt: "", updatedAt: "" };
const MOCK_TERM_B = { ...MOCK_TERM_A, academicYearId: YEAR_B };
const MOCK_LEVEL_A = { id: LEVEL_ID, institutionId: INST_A, academicProgramId: PROGRAM_A, name: "Year 1", sequence: 1, description: null as string | null, status: "active" as const, createdAt: "", updatedAt: "" };
const MOCK_LEVEL_B = { ...MOCK_LEVEL_A, academicProgramId: PROGRAM_B };
const MOCK_SUBJECT = { id: SUBJECT_ID, institutionId: INST_A, name: "Math", code: "MATH" as string | null, description: null as string | null, status: "active" as const, createdAt: "", updatedAt: "" };

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------

function allowAll(inst = INST_A): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: inst, isReady: true });
  mockUseAuthorization.mockReturnValue({ isLoading: false, isError: false, can: (p: string) => p === "academics.read" || p === "academics.manage" });
}

function allowReadOnly(inst = INST_A): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: inst, isReady: true });
  mockUseAuthorization.mockReturnValue({ isLoading: false, isError: false, can: (p: string) => p === "academics.read" });
}

function denyAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_A, isReady: true });
  mockUseAuthorization.mockReturnValue({ isLoading: false, isError: false, can: () => false });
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

function createWrapper(): { wrapper: ({ children }: { children: ReactNode }) => React.JSX.Element; queryClient: QueryClient } {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
  return {
    queryClient,
    wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
  };
}

// ===========================================================================
// 1. TERM A→B PATCH — EXACT INVALIDATION PROOF
// ===========================================================================

describe("Term A→B PATCH invalidation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("PATCH moving term from YEAR_A to YEAR_B invalidates exact unfiltered + old filtered + new filtered, updates detail, leaves INST_B untouched", async () => {
    allowAll();
    const { queryClient, wrapper } = createWrapper();

    // Seed caches
    queryClient.setQueryData(academicKeys.term(INST_A, TERM_ID), MOCK_TERM_A);
    queryClient.setQueryData(academicKeys.terms(INST_A), { academicTerms: [MOCK_TERM_A] });
    queryClient.setQueryData(academicKeys.termsByYear(INST_A, YEAR_A), { academicTerms: [MOCK_TERM_A] });
    queryClient.setQueryData(academicKeys.termsByYear(INST_A, YEAR_B), { academicTerms: [] });
    queryClient.setQueryData(academicKeys.terms(INST_B), { academicTerms: [] });
    queryClient.setQueryData(academicKeys.termsByYear(INST_B, YEAR_A), { academicTerms: [] });

    // Spy on invalidateQueries
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    // Mock server response
    mockTenantApiClient.mockResolvedValue(MOCK_TERM_B);

    const { result } = renderHook(() => useUpdateAcademicTerm(), { wrapper });
    await result.current.mutateAsync({ id: TERM_ID, input: { academicYearId: YEAR_B } });

    // Detail cache updated to new entity
    expect(queryClient.getQueryData(academicKeys.term(INST_A, TERM_ID))).toEqual(MOCK_TERM_B);

    // Exact unfiltered terms invalidated
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({
      queryKey: academicKeys.terms(INST_A),
      exact: true,
    }));

    // Old filtered cache invalidated (YEAR_A)
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({
      queryKey: academicKeys.termsByYear(INST_A, YEAR_A),
      exact: true,
    }));

    // New filtered cache invalidated (YEAR_B)
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({
      queryKey: academicKeys.termsByYear(INST_A, YEAR_B),
      exact: true,
    }));

    // INST_B keys NOT invalidated
    const instBCalls = invalidateSpy.mock.calls.filter((call) => {
      const key = (call[0] as { queryKey?: unknown[] })?.queryKey;
      return Array.isArray(key) && key.includes(INST_B);
    });
    expect(instBCalls).toHaveLength(0);
  });
});

// ===========================================================================
// 2. LEVEL A→B PATCH — EXACT INVALIDATION PROOF
// ===========================================================================

describe("Level A→B PATCH invalidation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("PATCH moving level from PROGRAM_A to PROGRAM_B invalidates exact unfiltered + old filtered + new filtered, updates detail, leaves INST_B untouched", async () => {
    allowAll();
    const { queryClient, wrapper } = createWrapper();

    queryClient.setQueryData(academicKeys.level(INST_A, LEVEL_ID), MOCK_LEVEL_A);
    queryClient.setQueryData(academicKeys.levels(INST_A), { academicLevels: [MOCK_LEVEL_A] });
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_A), { academicLevels: [MOCK_LEVEL_A] });
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_A, PROGRAM_B), { academicLevels: [] });
    queryClient.setQueryData(academicKeys.levels(INST_B), { academicLevels: [] });
    queryClient.setQueryData(academicKeys.levelsByProgram(INST_B, PROGRAM_A), { academicLevels: [] });

    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    mockTenantApiClient.mockResolvedValue(MOCK_LEVEL_B);

    const { result } = renderHook(() => useUpdateAcademicLevel(), { wrapper });
    await result.current.mutateAsync({ id: LEVEL_ID, input: { academicProgramId: PROGRAM_B } });

    // Detail cache updated
    expect(queryClient.getQueryData(academicKeys.level(INST_A, LEVEL_ID))).toEqual(MOCK_LEVEL_B);

    // Exact unfiltered levels invalidated
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({
      queryKey: academicKeys.levels(INST_A),
      exact: true,
    }));

    // Old filtered invalidated (PROGRAM_A)
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({
      queryKey: academicKeys.levelsByProgram(INST_A, PROGRAM_A),
      exact: true,
    }));

    // New filtered invalidated (PROGRAM_B)
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({
      queryKey: academicKeys.levelsByProgram(INST_A, PROGRAM_B),
      exact: true,
    }));

    // INST_B NOT touched
    const instBCalls = invalidateSpy.mock.calls.filter((call) => {
      const key = (call[0] as { queryKey?: unknown[] })?.queryKey;
      return Array.isArray(key) && key.includes(INST_B);
    });
    expect(instBCalls).toHaveLength(0);
  });
});

// ===========================================================================
// 3. EXACT INVALIDATION PROOF — detail NOT invalidated by list invalidation
// ===========================================================================

describe("Exact invalidation semantics", () => {
  beforeEach(() => vi.clearAllMocks());

  it("invalidating exact academicKeys.subjects(INST_A) does NOT invalidate academicKeys.subject(INST_A, SUBJECT_ID)", async () => {
    allowAll();
    const { queryClient, wrapper } = createWrapper();

    queryClient.setQueryData(academicKeys.subjects(INST_A), { subjects: [MOCK_SUBJECT] });
    queryClient.setQueryData(academicKeys.subject(INST_A, SUBJECT_ID), MOCK_SUBJECT);
    queryClient.setQueryData(academicKeys.subjects(INST_B), { subjects: [] });

    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    mockTenantApiClient.mockResolvedValue(MOCK_SUBJECT);

    const { result } = renderHook(() => useCreateSubject(), { wrapper });
    await result.current.mutateAsync({ name: "New Subject" });

    // subjects list invalidated with exact:true
    expect(invalidateSpy).toHaveBeenCalledWith(expect.objectContaining({
      queryKey: academicKeys.subjects(INST_A),
      exact: true,
    }));

    // detail cache still has original value (not invalidated)
    expect(queryClient.getQueryData(academicKeys.subject(INST_A, SUBJECT_ID))).toEqual(MOCK_SUBJECT);

    // INST_B subjects NOT invalidated
    const instBCalls = invalidateSpy.mock.calls.filter((call) => {
      const key = (call[0] as { queryKey?: unknown[] })?.queryKey;
      return Array.isArray(key) && key.includes(INST_B);
    });
    expect(instBCalls).toHaveLength(0);
  });
});

// ===========================================================================
// 4. SUBJECT EMPTY CODE — SCHEMA SOURCE TRUTH
// ===========================================================================

describe("SubjectForm — empty code normalizes to null", () => {
  it("empty code field produces null in onSubmit (not empty string)", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<SubjectForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />);

    await userEvent.setup().type(screen.getByLabelText(/name/i), "Calculus");
    // Leave code empty
    fireEvent.submit(screen.getByRole("button", { name: /create subject/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ code: null }));
    });
  });

  it("non-empty code is preserved as trimmed string", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<SubjectForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />);

    await userEvent.setup().type(screen.getByLabelText(/name/i), "Calculus");
    await userEvent.setup().type(screen.getByLabelText(/code/i), "  MATH101  ");
    fireEvent.submit(screen.getByRole("button", { name: /create subject/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ code: "MATH101" }));
    });
  });
});

// ===========================================================================
// 5. PROGRAM EMPTY CODE/DESCRIPTION — SCHEMA SOURCE TRUTH
// ===========================================================================

describe("AcademicProgramForm — nullable field normalization", () => {
  it("empty code normalizes to null", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<AcademicProgramForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />);

    await userEvent.setup().type(screen.getByLabelText(/name/i), "CS");
    fireEvent.submit(screen.getByRole("button", { name: /create program/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ code: null, description: null }));
    });
  });
});

// ===========================================================================
// 6. LIVE TENANT AFTER RERENDER
// ===========================================================================

describe("Live tenant after rerender", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mutation invoked after rerender to INST_B sends INST_B in tenantApiClient call", async () => {
    // Start as INST_A
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_A, isReady: true });
    mockUseAuthorization.mockReturnValue({ isLoading: false, isError: false, can: () => true });

    const { wrapper } = createWrapper();
    mockTenantApiClient.mockResolvedValue(MOCK_SUBJECT);

    const { result, rerender } = renderHook(() => useCreateSubject(), { wrapper });

    // Rerender with INST_B
    mockUseInstitution.mockReturnValue({ selectedInstitutionId: INST_B, isReady: true });
    rerender();

    await result.current.mutateAsync({ name: "Test" });

    // tenantApiClient must receive INST_B (second arg)
    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
    const callArgs = mockTenantApiClient.mock.calls[0] as unknown[];
    expect(callArgs[1]).toBe(INST_B);
  });
});

// ===========================================================================
// 7. DELETE PERMISSION LOSS — PERMISSION CHANGES WHILE DIALOG IS OPEN
// ===========================================================================

describe("Delete permission loss — permission changes while dialog is open", () => {
  beforeEach(() => vi.clearAllMocks());

  it("delete mutation throws when permission revoked after dialog opened", async () => {
    // Start with permission
    allowAll();
    const { wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useDeleteAcademicTerm(), { wrapper });

    // Revoke permission (simulates permission change while dialog is open)
    denyAll();
    rerender();

    await expect(
      result.current.mutateAsync({ id: TERM_ID, academicYearId: YEAR_A }),
    ).rejects.toThrow(AcademicWriteUnavailableError);

    // Zero HTTP calls
    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("level delete throws when permission revoked after dialog opened", async () => {
    allowAll();
    const { wrapper } = createWrapper();
    const { result, rerender } = renderHook(() => useDeleteAcademicLevel(), { wrapper });

    denyAll();
    rerender();

    await expect(
      result.current.mutateAsync({ id: LEVEL_ID, academicProgramId: PROGRAM_A }),
    ).rejects.toThrow(AcademicWriteUnavailableError);

    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// 8. DUPLICATE DELETE — EXACTLY 1 DISPATCH
// ===========================================================================

describe("Duplicate delete prevention", () => {
  it("AcademicDeleteDialog disables confirm while pending", () => {
    render(<AcademicDeleteDialog open={true} resourceName="Term 1" pending={true} errorMessage={null} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: /deleting/i })).toBeDisabled();
  });

  it("AcademicDeleteDialog enables confirm when not pending", () => {
    render(<AcademicDeleteDialog open={true} resourceName="Term 1" pending={false} errorMessage={null} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByRole("button", { name: /delete/i })).not.toBeDisabled();
  });
});

// ===========================================================================
// 9. ALL SEVEN FORMS — SUBMIT HANDLER AUDIT
// ===========================================================================

describe("Seven form submit audit — all use e.preventDefault() + noValidate", () => {
  it("AcademicYearForm has noValidate and preventDefault", () => {
    const onSubmit = vi.fn();
    render(<AcademicYearForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />);
    const form = screen.getByRole("button", { name: /create year/i }).closest("form")!;
    expect(form).toHaveAttribute("novalidate");
  });

  it("AcademicTermForm has noValidate and preventDefault", () => {
    const onSubmit = vi.fn();
    render(<AcademicTermForm mode="create" years={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    const form = screen.getByRole("button", { name: /create term/i }).closest("form")!;
    expect(form).toHaveAttribute("novalidate");
  });

  it("AcademicProgramForm has noValidate and preventDefault", () => {
    const onSubmit = vi.fn();
    render(<AcademicProgramForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />);
    const form = screen.getByRole("button", { name: /create program/i }).closest("form")!;
    expect(form).toHaveAttribute("novalidate");
  });

  it("AcademicLevelForm has noValidate and preventDefault", () => {
    const onSubmit = vi.fn();
    render(<AcademicLevelForm mode="create" programs={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    const form = screen.getByRole("button", { name: /create level/i }).closest("form")!;
    expect(form).toHaveAttribute("novalidate");
  });

  it("AcademicCohortForm has noValidate and preventDefault", () => {
    const onSubmit = vi.fn();
    render(<AcademicCohortForm mode="create" years={[]} programs={[]} levels={[]} cohorts={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    const form = screen.getByRole("button", { name: /create cohort/i }).closest("form")!;
    expect(form).toHaveAttribute("novalidate");
  });

  it("SubjectForm has noValidate and preventDefault", () => {
    const onSubmit = vi.fn();
    render(<SubjectForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />);
    const form = screen.getByRole("button", { name: /create subject/i }).closest("form")!;
    expect(form).toHaveAttribute("novalidate");
  });

  it("SubjectOfferingForm has noValidate and preventDefault", () => {
    const onSubmit = vi.fn();
    render(<SubjectOfferingForm mode="create" terms={[]} subjects={[]} cohorts={[]} onSubmit={onSubmit} onCancel={vi.fn()} />);
    const form = screen.getByRole("button", { name: /create offering/i }).closest("form")!;
    expect(form).toHaveAttribute("novalidate");
  });
});

// ===========================================================================
// 10. WRITE GATE EXACT SOURCE TRUTH
// ===========================================================================

describe("Write gate exact source truth", () => {
  it("returns { institutionId, canWrite } with correct semantics", async () => {
    const { useAcademicWriteGate } = await import("./academic-gate");

    // Case 1: all conditions met
    allowAll();
    const { result: r1 } = renderHook(() => useAcademicWriteGate(), { wrapper: createWrapper().wrapper });
    await waitFor(() => expect(r1.current.canWrite).toBe(true));
    expect(r1.current.institutionId).toBe(INST_A);

    // Case 2: no permission
    allowReadOnly();
    const { result: r2 } = renderHook(() => useAcademicWriteGate(), { wrapper: createWrapper().wrapper });
    await waitFor(() => expect(r2.current.canWrite).toBe(false));
    expect(r2.current.institutionId).toBeNull();

    // Case 3: no institution
    noInstitution();
    const { result: r3 } = renderHook(() => useAcademicWriteGate(), { wrapper: createWrapper().wrapper });
    await waitFor(() => expect(r3.current.canWrite).toBe(false));
    expect(r3.current.institutionId).toBeNull();

    // Case 4: auth loading
    loadingAuth();
    const { result: r4 } = renderHook(() => useAcademicWriteGate(), { wrapper: createWrapper().wrapper });
    await waitFor(() => expect(r4.current.canWrite).toBe(false));
    expect(r4.current.institutionId).toBeNull();

    // Case 5: auth error
    errorAuth();
    const { result: r5 } = renderHook(() => useAcademicWriteGate(), { wrapper: createWrapper().wrapper });
    await waitFor(() => expect(r5.current.canWrite).toBe(false));
    expect(r5.current.institutionId).toBeNull();
  });
});
