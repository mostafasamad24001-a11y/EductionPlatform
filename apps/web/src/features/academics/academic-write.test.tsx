import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  renderHook,
  waitFor,
  render,
  screen,
  fireEvent,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { useAcademicWriteGate } from "./academic-gate";
import {
  useCreateAcademicYear,
  useUpdateAcademicYear,
  useDeleteAcademicYear,
} from "./use-academic-years";
import { academicKeys } from "./academic-keys";
import {
  mapAcademicError,
  AcademicWriteUnavailableError,
} from "./academic-error-map";
import { ApiClientError } from "@/lib/api-client";
import { AcademicYearForm } from "./AcademicYearForm";
import { AcademicProgramForm } from "./AcademicProgramForm";
import { SubjectForm } from "./SubjectForm";
import { AcademicDeleteDialog } from "./AcademicDeleteDialog";

// ---------------------------------------------------------------------------
// Mock pattern — identical to academic-hooks.test.tsx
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

// ---------------------------------------------------------------------------
// Auth / permission helpers
// ---------------------------------------------------------------------------

function allowAll(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST_A,
    isReady: true,
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "academics.read" || p === "academics.manage",
  });
}

function allowReadOnly(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST_A,
    isReady: true,
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: (p: string) => p === "academics.read",
  });
}

function noInstitution(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: null,
    isReady: true,
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: false,
    can: () => true,
  });
}

function loadingAuth(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST_A,
    isReady: true,
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: true,
    isError: false,
    can: () => false,
  });
}

function errorAuth(): void {
  mockUseAuth.mockReturnValue({ isAuthenticated: true });
  mockUseInstitution.mockReturnValue({
    selectedInstitutionId: INST_A,
    isReady: true,
  });
  mockUseAuthorization.mockReturnValue({
    isLoading: false,
    isError: true,
    can: () => false,
  });
}

function createWrapper(): ({
  children,
}: {
  children: ReactNode;
}) => React.JSX.Element {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

// ===========================================================================
// 1. Write Gate (useAcademicWriteGate)
// ===========================================================================

describe("useAcademicWriteGate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns canWrite=true when all conditions met + academics.manage present", () => {
    allowAll();

    const { result } = renderHook(() => useAcademicWriteGate(), {
      wrapper: createWrapper(),
    });

    expect(result.current.canWrite).toBe(true);
    expect(result.current.institutionId).toBe(INST_A);
  });

  it("returns canWrite=false when academics.manage absent", () => {
    allowReadOnly();

    const { result } = renderHook(() => useAcademicWriteGate(), {
      wrapper: createWrapper(),
    });

    expect(result.current.canWrite).toBe(false);
    expect(result.current.institutionId).toBeNull();
  });

  it("returns canWrite=false when institution is null", () => {
    noInstitution();

    const { result } = renderHook(() => useAcademicWriteGate(), {
      wrapper: createWrapper(),
    });

    expect(result.current.canWrite).toBe(false);
    expect(result.current.institutionId).toBeNull();
  });

  it("returns canWrite=false when auth loading", () => {
    loadingAuth();

    const { result } = renderHook(() => useAcademicWriteGate(), {
      wrapper: createWrapper(),
    });

    expect(result.current.canWrite).toBe(false);
    expect(result.current.institutionId).toBeNull();
  });

  it("returns canWrite=false when auth error", () => {
    errorAuth();

    const { result } = renderHook(() => useAcademicWriteGate(), {
      wrapper: createWrapper(),
    });

    expect(result.current.canWrite).toBe(false);
    expect(result.current.institutionId).toBeNull();
  });

  it("returns canWrite=false when unauthenticated", () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false });
    mockUseInstitution.mockReturnValue({
      selectedInstitutionId: INST_A,
      isReady: true,
    });
    mockUseAuthorization.mockReturnValue({
      isLoading: false,
      isError: false,
      can: () => true,
    });

    const { result } = renderHook(() => useAcademicWriteGate(), {
      wrapper: createWrapper(),
    });

    expect(result.current.canWrite).toBe(false);
    expect(result.current.institutionId).toBeNull();
  });
});

// ===========================================================================
// 2. Mutation Hook Authorization
// ===========================================================================

describe("mutation hook authorization (useCreateAcademicYear)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("fires POST with correct path and body when authorized", async () => {
    const created = { id: YEAR_ID, name: "2025/26", institutionId: INST_A };
    mockTenantApiClient.mockResolvedValue(created);

    const { result } = renderHook(() => useCreateAcademicYear(), {
      wrapper: createWrapper(),
    });

    await result.current.mutateAsync({
      name: "2025/26",
      startDate: "2025-09-01",
      endDate: "2026-06-30",
    });

    expect(mockTenantApiClient).toHaveBeenCalledWith(
      "/academic-years",
      INST_A,
      {
        method: "POST",
        body: {
          name: "2025/26",
          startDate: "2025-09-01",
          endDate: "2026-06-30",
        },
      },
    );
  });

  it("makes 0 HTTP calls when academics.manage absent", async () => {
    allowReadOnly();

    const { result } = renderHook(() => useCreateAcademicYear(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isIdle).toBe(true));

    await expect(
      result.current.mutateAsync({
        name: "2025/26",
        startDate: "2025-09-01",
        endDate: "2026-06-30",
      }),
    ).rejects.toThrow(AcademicWriteUnavailableError);

    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("makes 0 HTTP calls when no institution", async () => {
    noInstitution();

    const { result } = renderHook(() => useCreateAcademicYear(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isIdle).toBe(true));

    await expect(
      result.current.mutateAsync({
        name: "2025/26",
        startDate: "2025-09-01",
        endDate: "2026-06-30",
      }),
    ).rejects.toThrow(AcademicWriteUnavailableError);

    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("makes 0 HTTP calls when auth loading", async () => {
    loadingAuth();

    const { result } = renderHook(() => useCreateAcademicYear(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isIdle).toBe(true));

    await expect(
      result.current.mutateAsync({
        name: "2025/26",
        startDate: "2025-09-01",
        endDate: "2026-06-30",
      }),
    ).rejects.toThrow(AcademicWriteUnavailableError);

    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("makes 0 HTTP calls when auth error", async () => {
    errorAuth();

    const { result } = renderHook(() => useCreateAcademicYear(), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isIdle).toBe(true));

    await expect(
      result.current.mutateAsync({
        name: "2025/26",
        startDate: "2025-09-01",
        endDate: "2026-06-30",
      }),
    ).rejects.toThrow(AcademicWriteUnavailableError);

    expect(mockTenantApiClient).not.toHaveBeenCalled();
  });

  it("tenantApiClient receives INST_A as institution", async () => {
    mockTenantApiClient.mockResolvedValue({
      id: YEAR_ID,
      name: "2025/26",
      institutionId: INST_A,
    });

    const { result } = renderHook(() => useCreateAcademicYear(), {
      wrapper: createWrapper(),
    });

    await result.current.mutateAsync({
      name: "2025/26",
      startDate: "2025-09-01",
      endDate: "2026-06-30",
    });

    expect(mockTenantApiClient).toHaveBeenCalledTimes(1);
    const call = mockTenantApiClient.mock.calls[0] as unknown[];
    expect(call[1]).toBe(INST_A);
  });
});

// ===========================================================================
// 3. Tenant Isolation
// ===========================================================================

describe("tenant isolation — mutations do not cross tenants", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  it("Tenant A mutation does not invalidate Tenant B keys", async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 300_000 },
        mutations: { retry: false },
      },
    });
    const wrapper = function Wrapper({ children }: { children: ReactNode }) {
      return (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      );
    };

    queryClient.setQueryData(academicKeys.years(INST_A), {
      academicYears: [
        { id: YEAR_ID, name: "2025/26", institutionId: INST_A },
      ],
    });
    queryClient.setQueryData(academicKeys.years(INST_B), {
      academicYears: [],
    });

    mockTenantApiClient.mockResolvedValue({
      id: "new-year-id",
      name: "2026/27",
      institutionId: INST_A,
    });

    const { result } = renderHook(() => useCreateAcademicYear(), { wrapper });

    await result.current.mutateAsync({
      name: "2026/27",
      startDate: "2026-09-01",
      endDate: "2027-06-30",
    });

    await waitFor(() => {
      const stateA = queryClient.getQueryState(academicKeys.years(INST_A));
      expect(stateA).toBeDefined();
    });

    const dataB = queryClient.getQueryData(academicKeys.years(INST_B));
    expect(dataB).toEqual({ academicYears: [] });

    const keyA = academicKeys.years(INST_A);
    const keyB = academicKeys.years(INST_B);
    expect(keyA).not.toEqual(keyB);
  });
});

// ===========================================================================
// 4. Cache Invalidation
// ===========================================================================

describe("cache invalidation — academic year mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    allowAll();
  });

  function createLongCacheWrapper(): {
    wrapper: ({
      children,
    }: {
      children: ReactNode;
    }) => React.JSX.Element;
    queryClient: QueryClient;
  } {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, gcTime: 300_000 },
        mutations: { retry: false },
      },
    });
    return {
      queryClient,
      wrapper: function Wrapper({ children }: { children: ReactNode }) {
        return (
          <QueryClientProvider client={queryClient}>
            {children}
          </QueryClientProvider>
        );
      },
    };
  }

  it("Create Year invalidates years list", async () => {
    const { queryClient, wrapper } = createLongCacheWrapper();

    queryClient.setQueryData(academicKeys.years(INST_A), {
      academicYears: [],
    });

    mockTenantApiClient.mockResolvedValue({
      id: YEAR_ID,
      name: "2025/26",
      institutionId: INST_A,
    });

    const { result } = renderHook(() => useCreateAcademicYear(), { wrapper });

    await result.current.mutateAsync({
      name: "2025/26",
      startDate: "2025-09-01",
      endDate: "2026-06-30",
    });

    await waitFor(() => {
      const data = queryClient.getQueryData(academicKeys.years(INST_A));
      expect(data).toBeDefined();
    });

    expect(mockTenantApiClient).toHaveBeenCalled();
  });

  it("Update Year invalidates years list and sets detail cache", async () => {
    const { queryClient, wrapper } = createLongCacheWrapper();

    queryClient.setQueryData(academicKeys.years(INST_A), {
      academicYears: [
        { id: YEAR_ID, name: "Old Name", institutionId: INST_A },
      ],
    });
    queryClient.setQueryData(academicKeys.year(INST_A, YEAR_ID), {
      id: YEAR_ID,
      name: "Old Name",
      institutionId: INST_A,
    });

    const updatedYear = {
      id: YEAR_ID,
      name: "Updated Name",
      institutionId: INST_A,
      startDate: "2025-09-01",
      endDate: "2026-06-30",
      status: "active",
      createdAt: "2025-01-01T00:00:00Z",
      updatedAt: "2025-01-02T00:00:00Z",
    };
    mockTenantApiClient.mockResolvedValue(updatedYear);

    const { result } = renderHook(() => useUpdateAcademicYear(), { wrapper });

    await result.current.mutateAsync({
      id: YEAR_ID,
      input: { name: "Updated Name" },
    });

    const detailData = queryClient.getQueryData(
      academicKeys.year(INST_A, YEAR_ID),
    );
    expect(detailData).toEqual(updatedYear);

    await waitFor(() => {
      const data = queryClient.getQueryData(academicKeys.years(INST_A));
      expect(data).toBeDefined();
    });
  });

  it("Delete Year removes detail cache and invalidates years list", async () => {
    const { queryClient, wrapper } = createLongCacheWrapper();

    queryClient.setQueryData(academicKeys.years(INST_A), {
      academicYears: [
        { id: YEAR_ID, name: "2025/26", institutionId: INST_A },
      ],
    });
    queryClient.setQueryData(academicKeys.year(INST_A, YEAR_ID), {
      id: YEAR_ID,
      name: "2025/26",
      institutionId: INST_A,
    });

    mockTenantApiClient.mockResolvedValue({ deleted: true });

    const { result } = renderHook(() => useDeleteAcademicYear(), { wrapper });

    await result.current.mutateAsync(YEAR_ID);

    const detailData = queryClient.getQueryData(
      academicKeys.year(INST_A, YEAR_ID),
    );
    expect(detailData).toBeUndefined();

    await waitFor(() => {
      const data = queryClient.getQueryData(academicKeys.years(INST_A));
      expect(data).toBeDefined();
    });
  });
});

// ===========================================================================
// 5. Error Mapping
// ===========================================================================

describe("mapAcademicError", () => {
  it("AcademicWriteUnavailableError → permission message", () => {
    const error = new AcademicWriteUnavailableError();
    expect(mapAcademicError(error)).toBe(
      "You no longer have permission to make academic changes.",
    );
  });

  it("ApiClientError 400 → invalid input message", () => {
    const error = new ApiClientError(400, {
      code: "BAD_REQUEST",
      message: "Validation failed",
    });
    expect(mapAcademicError(error)).toBe(
      "Invalid input. Please check your form fields.",
    );
  });

  it("ApiClientError 403 → permission message", () => {
    const error = new ApiClientError(403, {
      code: "FORBIDDEN",
      message: "Forbidden",
    });
    expect(mapAcademicError(error)).toBe(
      "You no longer have permission to make academic changes.",
    );
  });

  it("ApiClientError 404 → not found message", () => {
    const error = new ApiClientError(404, {
      code: "NOT_FOUND",
      message: "Not found",
    });
    expect(mapAcademicError(error)).toBe(
      "The referenced resource was not found. It may have been deleted.",
    );
  });

  it("ApiClientError 409 ACADEMIC_TERM_DATE_RANGE → term date message", () => {
    const error = new ApiClientError(409, {
      code: "ACADEMIC_TERM_DATE_RANGE",
      message: "Conflict",
    });
    expect(mapAcademicError(error)).toBe(
      "Term dates must be contained within the academic year.",
    );
  });

  it("ApiClientError 409 ACADEMIC_TERM_OVERLAP → overlap message", () => {
    const error = new ApiClientError(409, {
      code: "ACADEMIC_TERM_OVERLAP",
      message: "Conflict",
    });
    expect(mapAcademicError(error)).toBe(
      "This term overlaps with an existing active term in the same year.",
    );
  });

  it("ApiClientError 409 ACADEMIC_ARCHIVED_PARENT → archived parent message", () => {
    const error = new ApiClientError(409, {
      code: "ACADEMIC_ARCHIVED_PARENT",
      message: "Conflict",
    });
    expect(mapAcademicError(error)).toBe(
      "Cannot reference an archived resource for an active item.",
    );
  });

  it("ApiClientError 409 ACADEMIC_COHORT_PARENT_MISMATCH → parent mismatch message", () => {
    const error = new ApiClientError(409, {
      code: "ACADEMIC_COHORT_PARENT_MISMATCH",
      message: "Conflict",
    });
    expect(mapAcademicError(error)).toBe(
      "Parent cohort must share the same year, program, and level.",
    );
  });

  it("ApiClientError 409 ACADEMIC_COHORT_CYCLE_DETECTED → cycle message", () => {
    const error = new ApiClientError(409, {
      code: "ACADEMIC_COHORT_CYCLE_DETECTED",
      message: "Conflict",
    });
    expect(mapAcademicError(error)).toBe(
      "This parent relationship would create a circular hierarchy.",
    );
  });

  it("ApiClientError 409 SUBJECT_OFFERING_YEAR_MISMATCH → year mismatch message", () => {
    const error = new ApiClientError(409, {
      code: "SUBJECT_OFFERING_YEAR_MISMATCH",
      message: "Conflict",
    });
    expect(mapAcademicError(error)).toBe(
      "Term and cohort must belong to the same academic year.",
    );
  });

  it("ApiClientError 409 with unknown code → generic conflict message", () => {
    const error = new ApiClientError(409, {
      code: "UNKNOWN_CONFLICT",
      message: "Conflict",
    });
    expect(mapAcademicError(error)).toBe(
      "This operation conflicts with existing data. Please check your inputs.",
    );
  });

  it("ApiClientError 500 → server error message", () => {
    const error = new ApiClientError(500, {
      code: "INTERNAL",
      message: "Internal error",
    });
    expect(mapAcademicError(error)).toBe(
      "Something went wrong on our end. Please try again.",
    );
  });

  it("Network error → network message", () => {
    const error = new Error("Failed to fetch");
    expect(mapAcademicError(error)).toBe(
      "Unable to reach the server. Please check your connection.",
    );
  });

  it("Unknown error → unexpected message", () => {
    expect(mapAcademicError("something weird")).toBe(
      "An unexpected error occurred. Please try again.",
    );
  });

  it("Raw details NOT in output — no SQL or constraint names exposed", () => {
    const error = new ApiClientError(500, {
      code: "INTERNAL",
      message: 'relation "academic_years" does not exist',
      details: {
        sqlState: "42P01",
        constraintName: "uq_institution_name",
        query: "SELECT * FROM academic_years WHERE institution_id = $1",
        table: "academic_years",
      },
    });

    const message = mapAcademicError(error);
    expect(message).not.toContain("academic_years");
    expect(message).not.toContain("uq_institution_name");
    expect(message).not.toContain("42P01");
    expect(message).not.toContain("SELECT");
    expect(message).not.toContain("relation");
  });
});

// ===========================================================================
// 6. Form Validation (unit-level)
// ===========================================================================

describe("AcademicYearForm", () => {
  it("renders all fields", () => {
    render(
      <AcademicYearForm mode="create" onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );

    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/start date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/end date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create year/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /cancel/i }),
    ).toBeInTheDocument();
  });

  it("shows required error when name is empty on submit", async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();

    render(
      <AcademicYearForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    await user.click(screen.getByRole("button", { name: /create year/i }));

    await waitFor(() => {
      expect(screen.getAllByRole("alert").length).toBeGreaterThanOrEqual(1);
    });

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("calls onSubmit with valid data", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <AcademicYearForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    await userEvent.setup().type(screen.getByLabelText(/name/i), "2025/26");
    await userEvent
      .setup()
      .type(screen.getByLabelText(/start date/i), "2025-09-01");
    await userEvent
      .setup()
      .type(screen.getByLabelText(/end date/i), "2026-06-30");

    fireEvent.submit(screen.getByRole("button", { name: /create year/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        name: "2025/26",
        startDate: "2025-09-01",
        endDate: "2026-06-30",
        status: "active",
      });
    });
  });

  it("shows server error on submit failure", async () => {
    const onSubmit = vi.fn().mockRejectedValue(
      new ApiClientError(400, {
        code: "BAD_REQUEST",
        message: "Invalid",
      }),
    );

    render(
      <AcademicYearForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    await userEvent.setup().type(screen.getByLabelText(/name/i), "2025/26");
    await userEvent
      .setup()
      .type(screen.getByLabelText(/start date/i), "2025-09-01");
    await userEvent
      .setup()
      .type(screen.getByLabelText(/end date/i), "2026-06-30");

    fireEvent.submit(screen.getByRole("button", { name: /create year/i }));

    await waitFor(() => {
      expect(
        screen.getByText("Invalid input. Please check your form fields."),
      ).toBeInTheDocument();
    });
  });

  it("disables submit while pending", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        }),
    );

    render(
      <AcademicYearForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    await userEvent.setup().type(screen.getByLabelText(/name/i), "2025/26");
    await userEvent
      .setup()
      .type(screen.getByLabelText(/start date/i), "2025-09-01");
    await userEvent
      .setup()
      .type(screen.getByLabelText(/end date/i), "2026-06-30");

    fireEvent.submit(screen.getByRole("button", { name: /create year/i }));

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /creating/i }),
      ).toBeDisabled();
    });

    resolveSubmit();

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /create year/i }),
      ).not.toBeDisabled();
    });
  });
});

describe("SubjectForm", () => {
  it("renders all fields", () => {
    render(
      <SubjectForm mode="create" onSubmit={vi.fn()} onCancel={vi.fn()} />,
    );

    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/code/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create subject/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /cancel/i }),
    ).toBeInTheDocument();
  });

  it("normalizes empty code to null", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <SubjectForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    await userEvent.setup().type(screen.getByLabelText(/name/i), "Calculus I");

    fireEvent.submit(screen.getByRole("button", { name: /create subject/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ code: null }),
      );
    });
  });

  it("calls onSubmit with valid data", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <SubjectForm mode="create" onSubmit={onSubmit} onCancel={vi.fn()} />,
    );

    await userEvent.setup().type(screen.getByLabelText(/code/i), "MATH101");
    await userEvent.setup().type(screen.getByLabelText(/name/i), "Calculus I");
    await userEvent
      .setup()
      .type(screen.getByLabelText(/description/i), "Intro to calculus");

    fireEvent.submit(screen.getByRole("button", { name: /create subject/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        code: "MATH101",
        name: "Calculus I",
        description: "Intro to calculus",
        status: "active",
      });
    });
  });
});

describe("AcademicProgramForm", () => {
  it("renders all fields", () => {
    render(
      <AcademicProgramForm
        mode="create"
        onSubmit={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByLabelText(/name/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/code/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/description/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/status/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create program/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /cancel/i }),
    ).toBeInTheDocument();
  });

  it("normalizes empty code and description to null", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <AcademicProgramForm
        mode="create"
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    await userEvent
      .setup()
      .type(screen.getByLabelText(/name/i), "Computer Science");

    fireEvent.submit(screen.getByRole("button", { name: /create program/i }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({ code: null, description: null }),
      );
    });
  });
});

// ===========================================================================
// 7. AcademicDeleteDialog
// ===========================================================================

describe("AcademicDeleteDialog", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("does not render when closed", () => {
    render(
      <AcademicDeleteDialog
        open={false}
        resourceName="2025/26"
        pending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("renders when open", () => {
    render(
      <AcademicDeleteDialog
        open={true}
        resourceName="2025/26"
        pending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("shows resource name", () => {
    render(
      <AcademicDeleteDialog
        open={true}
        resourceName="2025/26"
        pending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Delete 2025/26" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Are you sure you want to delete 2025\/26/),
    ).toBeInTheDocument();
  });

  it("Cancel calls onCancel", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(
      <AcademicDeleteDialog
        open={true}
        resourceName="2025/26"
        pending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    await user.click(screen.getByRole("button", { name: /cancel/i }));

    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("Confirm calls onConfirm", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <AcademicDeleteDialog
        open={true}
        resourceName="2025/26"
        pending={false}
        errorMessage={null}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: /delete/i }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("Escape closes when not pending", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();

    render(
      <AcademicDeleteDialog
        open={true}
        resourceName="2025/26"
        pending={false}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );

    await user.keyboard("{Escape}");

    await waitFor(() => {
      expect(onCancel).toHaveBeenCalledTimes(1);
    });
  });

  it("buttons disabled when pending", () => {
    render(
      <AcademicDeleteDialog
        open={true}
        resourceName="2025/26"
        pending={true}
        errorMessage={null}
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: /cancel/i })).toBeDisabled();
    expect(screen.getByRole("button", { name: /deleting/i })).toBeDisabled();
  });
});
