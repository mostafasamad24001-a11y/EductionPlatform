import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import type { ReactNode } from "react";
import { TimetablePage } from "./TimetablePage";
import type { ScheduledSessionResponse } from "@education-template/shared";

const INST_A = "10000000-0000-4000-8000-000000000001";
const INST_B = "10000000-0000-4000-8000-000000000002";
const IM_A = "20000000-0000-4000-8000-000000000001";
const IM_B = "20000000-0000-4000-8000-000000000002";
const USER_A = "30000000-0000-4000-8000-000000000001";
const USER_B = "30000000-0000-4000-8000-000000000002";
const OFFERING = "40000000-0000-4000-8000-000000000001";
const TEACHER = "50000000-0000-4000-8000-000000000001";
const SESSION_ID = "60000000-0000-4000-8000-000000000001";

const state = vi.hoisted(() => ({
  institutionId: "10000000-0000-4000-8000-000000000001",
  membershipId: "20000000-0000-4000-8000-000000000001",
  userId: "30000000-0000-4000-8000-000000000001",
  permissions: ["timetable.read", "timetable.manage"] as string[],
  tenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => state.tenantApiClient(...args),
}));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => ({ isAuthenticated: true }) }));
vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({ applicationUser: { id: state.userId } }),
}));
vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: state.institutionId,
    selectedInstitution: { membershipId: state.membershipId },
    isReady: true,
  }),
}));
vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    isLoading: false,
    isError: false,
    can: (permission: string) => state.permissions.includes(permission),
  }),
}));

const session: ScheduledSessionResponse = {
  id: SESSION_ID,
  institutionId: INST_A,
  subjectOfferingId: OFFERING,
  date: "2026-09-01",
  startTime: "09:00",
    endTime: "10:00",
    roomId: null,
    room: null,
    sessionTypeId: null,
    sessionType: null,
    recurrenceOrigin: null,
  location: null,
  notes: null,
  status: "scheduled",
  subject: { id: "70000000-0000-4000-8000-000000000001", code: "M", name: "Math" },
  cohort: { id: "80000000-0000-4000-8000-000000000001", name: "Cohort A" },
  term: { id: "90000000-0000-4000-8000-000000000001", name: "Term 1" },
  academicYear: { id: "a0000000-0000-4000-8000-000000000001", name: "2026" },
  teachers: [],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function apiResponse(path: string) {
  if (path.includes("/discovery/offerings?") && !path.includes("/teachers")) {
    return {
      offerings: [{
        subjectOfferingId: OFFERING,
        subject: session.subject,
        cohort: session.cohort,
        term: session.term,
        academicYear: session.academicYear,
      }],
      limit: 100,
      offset: 0,
      hasMore: false,
    };
  }
  if (path.includes("/teachers?")) {
    return {
      teachers: [{ membershipId: TEACHER, displayName: "Grace", avatarUrl: null }],
      limit: 100,
      offset: 0,
      hasMore: false,
    };
  }
  if (path === `/scheduled-sessions/${SESSION_ID}`) return session;
  return { scheduledSessions: [session], limit: 200, offset: 0, hasMore: false };
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={["/timetable?view=day&date=2026-09-01"]}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </MemoryRouter>
    );
  }
  return render(<TimetablePage />, { wrapper: Wrapper });
}

async function openPopulatedCreateForm() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: /new session/i }));
  const dialog = await screen.findByRole("dialog", { name: /new session/i });
  await user.click(await within(dialog).findByRole("option", { name: /Math/ }));
  await user.click(await within(dialog).findByRole("checkbox", { name: "Grace" }));
  expect(within(dialog).getByText(/Selected: Math/)).toBeInTheDocument();
  expect(within(dialog).getAllByText("Grace")).toHaveLength(2);
}

describe("TimetablePage open management scope reset", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.institutionId = INST_A;
    state.membershipId = IM_A;
    state.userId = USER_A;
    state.permissions = ["timetable.read", "timetable.manage"];
    state.tenantApiClient.mockImplementation((path: string) => Promise.resolve(apiResponse(path)));
  });

  it.each([
    ["manage permission loss", () => { state.permissions = ["timetable.read"]; }],
    ["tenant switch", () => { state.institutionId = INST_B; state.membershipId = IM_B; }],
    ["identity switch", () => { state.userId = USER_B; }],
    ["membership switch", () => { state.membershipId = IM_B; }],
  ])("%s closes and clears an open form before old IDs can submit", async (_name, transition) => {
    const view = renderPage();
    await openPopulatedCreateForm();
    transition();
    view.rerender(<TimetablePage />);

    await waitFor(() => expect(screen.queryByRole("dialog", { name: /new session/i })).toBeNull());
    expect(screen.queryByText(/Selected: Math/)).toBeNull();
    expect(screen.queryByText("Grace")).toBeNull();
    const writes = state.tenantApiClient.mock.calls.filter(
      (call) => ["POST", "PATCH", "DELETE"].includes(call[2]?.method),
    );
    expect(writes).toHaveLength(0);
  });

  it("manage loss clears an open confirmation dialog and its selected session", async () => {
    const view = renderPage();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: /Math.*9:00 AM/i }));
    await user.click(await screen.findByRole("button", { name: /cancel session/i }));
    expect(screen.getByRole("dialog", { name: /cancel session/i })).toBeInTheDocument();

    state.permissions = ["timetable.read"];
    view.rerender(<TimetablePage />);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /cancel session/i })).toBeNull());
    expect(screen.queryByRole("dialog", { name: /session details/i })).toBeNull();
  });
});
