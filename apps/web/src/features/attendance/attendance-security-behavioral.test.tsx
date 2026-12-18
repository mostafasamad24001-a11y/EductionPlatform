import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessDenied, PermissionGuard } from "@/features/authorization";
import { AttendanceRosterPage } from "./AttendanceRosterPage";
import { MyAttendancePage } from "./MyAttendancePage";

const mocks = vi.hoisted(() => ({ api: vi.fn(), auth: vi.fn(), institution: vi.fn(), me: vi.fn(), authorization: vi.fn() }));
vi.mock("@/lib/tenant-request", () => ({ tenantApiClient: (...args: unknown[]) => mocks.api(...args) }));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => mocks.auth() }));
vi.mock("@/features/institutions/InstitutionProvider", () => ({ useInstitution: () => mocks.institution() }));
vi.mock("@/features/auth/useMeBootstrap", () => ({ useMeBootstrap: () => mocks.me() }));
vi.mock("@/features/authorization/use-authorization", () => ({ useAuthorization: () => mocks.authorization() }));

const institutionId = "11111111-1111-4111-8111-111111111111";
const membershipId = "22222222-2222-4222-8222-222222222222";
const userId = "33333333-3333-4333-8333-333333333333";
const sessionId = "44444444-4444-4444-8444-444444444444";
function permissions(keys: string[]) {
  const can = (permission: string) => keys.includes(permission);
  mocks.auth.mockReturnValue({ isAuthenticated: true });
  mocks.institution.mockReturnValue({ selectedInstitutionId: institutionId,
    selectedInstitution: { membershipId }, isReady: true });
  mocks.me.mockReturnValue({ applicationUser: { id: userId } });
  mocks.authorization.mockReturnValue({ isLoading: false, isError: false, roles: [], can,
    canAll: (values: string[]) => values.every(can), canAny: (values: string[]) => values.some(can) });
}
function renderRoute(path: string, permission: "attendance.read" | "attendance.record", page: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<MemoryRouter initialEntries={[path]}><QueryClientProvider client={client}><Routes><Route path={path.includes(":") ? path : path}
    element={<PermissionGuard permission={permission} fallback={<AccessDenied />}>{page}</PermissionGuard>} /></Routes></QueryClientProvider></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks(); permissions(["attendance.read", "attendance.record"]);
  mocks.api.mockImplementation(async (path: string) => {
    if (path.startsWith("/me/attendance?")) return { attendance: [], limit: 50, offset: 0, hasMore: false };
    if (path.startsWith(`/scheduled-sessions/${sessionId}/attendance?`)) return { session: { id: sessionId,
      date: "2026-09-01", startTime: "09:00", endTime: "10:00", status: "scheduled",
      subject: { id: sessionId, name: "Math", code: null }, cohort: { id: sessionId, name: "A" }, sessionType: null },
      entries: [], limit: 50, offset: 0, hasMore: false, canWrite: true };
    throw new Error(`Unexpected attendance request: ${path}`);
  });
});

describe("attendance rendered security behavior", () => {
  it("works with attendance permissions and no academics permissions or endpoints", async () => {
    renderRoute("/attendance", "attendance.read", <MyAttendancePage />);
    expect(await screen.findByRole("heading", { name: "My Attendance" })).toBeInTheDocument();
    await waitFor(() => expect(mocks.api).toHaveBeenCalled());
    expect(mocks.api.mock.calls.every(([path]) => String(path).startsWith("/me/attendance?"))).toBe(true);
  });

  it("opens the recorder surface using attendance.record without academics permissions", async () => {
    render(<MemoryRouter initialEntries={[`/timetable/sessions/${sessionId}/attendance`]}><QueryClientProvider client={new QueryClient()}>
      <Routes><Route path="/timetable/sessions/:sessionId/attendance" element={<PermissionGuard permission="attendance.record"
        fallback={<AccessDenied />}><AttendanceRosterPage /></PermissionGuard>} /></Routes></QueryClientProvider></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Attendance" })).toBeInTheDocument();
    expect(mocks.api.mock.calls.every(([path]) => String(path).startsWith("/scheduled-sessions/"))).toBe(true);
  });

  it("allows own history but denies recorder route with zero management network for read-only callers", async () => {
    permissions(["attendance.read"]);
    render(<MemoryRouter initialEntries={[`/timetable/sessions/${sessionId}/attendance`]}><QueryClientProvider client={new QueryClient()}>
      <Routes><Route path="/timetable/sessions/:sessionId/attendance" element={<PermissionGuard permission="attendance.record"
        fallback={<AccessDenied />}><AttendanceRosterPage /></PermissionGuard>} /></Routes></QueryClientProvider></MemoryRouter>);
    expect(screen.getByRole("heading", { name: "Access Denied" })).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 0)); expect(mocks.api).not.toHaveBeenCalled();
  });
});
