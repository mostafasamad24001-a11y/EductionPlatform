import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { TimetableHeader } from "./TimetableHeader";
import { ScheduledSessionDetailDrawer } from "./ScheduledSessionDetailDrawer";
import {
  useOfferingDiscovery,
  useTeacherBrowse,
  useTeacherEligibility,
} from "./use-timetable-discovery";
import { useScheduledSessionMutations } from "./use-scheduled-session-mutations";
import type { ScheduledSessionResponse } from "@education-template/shared";

const AU = "10000000-0000-4000-8000-000000000001";
const IM = "20000000-0000-4000-8000-000000000002";
const INST = "30000000-0000-4000-8000-000000000003";
const OFFERING = "40000000-0000-4000-8000-000000000004";
const TEACHER = "50000000-0000-4000-8000-000000000005";
const SESSION_ID = "60000000-0000-4000-8000-000000000006";

const state = vi.hoisted(() => ({
  permissions: ["timetable.read", "timetable.manage"] as string[],
  tenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => state.tenantApiClient(...args),
}));
vi.mock("@/lib/auth-adapter", () => ({ useAuth: () => ({ isAuthenticated: true }) }));
vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({ applicationUser: { id: AU } }),
}));
vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: INST,
    selectedInstitution: { membershipId: IM },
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
  institutionId: INST,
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
  subject: { id: "70000000-0000-4000-8000-000000000007", code: "M", name: "Math" },
  cohort: { id: "80000000-0000-4000-8000-000000000008", name: "Cohort A" },
  term: { id: "90000000-0000-4000-8000-000000000009", name: "Term 1" },
  academicYear: { id: "a0000000-0000-4000-8000-00000000000a", name: "2026" },
  teachers: [{ membershipId: TEACHER, displayName: "Ada", avatarUrl: null }],
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <MemoryRouter><QueryClientProvider client={client}>{children}</QueryClientProvider></MemoryRouter>
  );
}

function responseFor(path: string, options?: { method?: string }) {
  if (options?.method === "DELETE") return undefined;
  if (options?.method === "POST" || options?.method === "PATCH") return session;
  if (path.includes("/discovery/offerings?") && !path.includes("/teachers")) {
    return { offerings: [], limit: 100, offset: 0, hasMore: false };
  }
  if (path.includes("membershipIds=")) {
    return { teachers: [{ membershipId: TEACHER, displayName: "Ada", avatarUrl: null }] };
  }
  if (path.includes("/discovery/") && path.includes("/teachers")) {
    return {
      teachers: [{ membershipId: TEACHER, displayName: "Ada", avatarUrl: null }],
      limit: 100,
      offset: 0,
      hasMore: false,
    };
  }
  return session;
}

describe("timetable management network permissions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["timetable.read", "timetable.manage"];
    state.tenantApiClient.mockImplementation(
      (path: string, _institutionId: string, options?: { method?: string }) =>
        Promise.resolve(responseFor(path, options)),
    );
  });

  it("without academics permissions behaviorally uses only timetable discovery and write endpoints", async () => {
    const wrapper = makeWrapper();
    const hooks = renderHook(() => ({
      offerings: useOfferingDiscovery(""),
      browse: useTeacherBrowse(OFFERING, ""),
      eligibility: useTeacherEligibility(OFFERING, [TEACHER]),
      mutations: useScheduledSessionMutations(),
    }), { wrapper });

    await waitFor(() => expect(state.tenantApiClient).toHaveBeenCalledTimes(3));
    await hooks.result.current.mutations.createSession.mutateAsync({
      subjectOfferingId: OFFERING,
      date: "2026-09-01",
      startTime: "09:00",
      endTime: "10:00",
    });
    await hooks.result.current.mutations.updateSession.mutateAsync({
      id: SESSION_ID,
      input: { notes: "updated" },
    });
    await hooks.result.current.mutations.deleteSession.mutateAsync(SESSION_ID);

    const calls = state.tenantApiClient.mock.calls as Array<[string, string, { method?: string }?]>;
    const paths = calls.map(([path]) => path);
    expect(paths.some((path) => path.includes("/discovery/offerings?"))).toBe(true);
    expect(paths.some((path) => path.includes("/teachers?limit=100"))).toBe(true);
    expect(paths.some((path) => path.includes("membershipIds="))).toBe(true);
    expect(calls.some(([path, , options]) => path === "/scheduled-sessions" && options?.method === "POST")).toBe(true);
    expect(calls.some(([path, , options]) => path.endsWith(SESSION_ID) && options?.method === "PATCH")).toBe(true);
    expect(calls.some(([path, , options]) => path.endsWith(SESSION_ID) && options?.method === "DELETE")).toBe(true);
    expect(paths.some((path) => /subject-offerings|memberships\/(resolve|candidates)/.test(path))).toBe(false);
  });

  it("read-only UI exposes no management actions and makes zero discovery/write requests", async () => {
    state.permissions = ["timetable.read"];
    const Wrapper = makeWrapper();
    render(
      <>
        <TimetableHeader
          view="day"
          date="2026-09-01"
          onViewChange={vi.fn()}
          onPrevious={vi.fn()}
          onNext={vi.fn()}
          onToday={vi.fn()}
          canManage={false}
        />
        <ScheduledSessionDetailDrawer sessionId={SESSION_ID} onClose={vi.fn()} />
      </>,
      { wrapper: Wrapper },
    );

    await screen.findByText("Math");
    for (const name of [/new session/i, /^edit$/i, /cancel session/i, /reactivate/i, /^delete$/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    const calls = state.tenantApiClient.mock.calls as Array<[string, string, { method?: string }?]>;
    expect(calls).toHaveLength(1);
    expect(calls[0]?.[0]).toBe(`/scheduled-sessions/${SESSION_ID}`);
    expect(calls[0]?.[2]?.method ?? "GET").toBe("GET");
  });
});
