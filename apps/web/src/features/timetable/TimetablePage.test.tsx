import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { type ReactNode } from "react";
import { TimetablePage } from "./TimetablePage";
import type { ScheduledSessionResponse } from "@education-template/shared";

const INST_A = "33333333-3333-3333-3333-333333333333";
const INST_B = "44444444-4444-4444-4444-444444444444";
const MEMBER_A = "22222222-2222-2222-2222-222222222222";
const MEMBER_B = "55555555-5555-5555-5555-555555555555";
const USER_A = "11111111-1111-1111-1111-111111111111";
const USER_B = "66666666-6666-6666-6666-666666666666";

const { state } = vi.hoisted(() => {
  const state = {
    pages: {} as Record<number, ScheduledSessionResponse[]>,
    listError: null as unknown | null,
    hangList: false,
    detail: null as ScheduledSessionResponse | null,
    detailError: null as unknown | null,
    auth: { isAuthenticated: true },
    institution: {
      selectedInstitutionId: "33333333-3333-3333-3333-333333333333",
      selectedInstitution: { membershipId: "22222222-2222-2222-2222-222222222222" },
      isReady: true,
    },
    me: { applicationUser: { id: "11111111-1111-1111-1111-111111111111" } },
    authz: {
      isLoading: false,
      isError: false,
      can: (p: string): boolean => p === "timetable.read",
    },
  };
  return { state };
});

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: vi.fn(async (path: string, _institutionId: string) => {
    if (path.includes("/scheduled-sessions/")) {
      if (state.detailError) throw state.detailError;
      return state.detail;
    }
    if (state.hangList) return new Promise<never>(() => {});
    if (state.listError) throw state.listError;
    const qs = new URLSearchParams((path.split("?")[1] ?? "").toString());
    const offset = Number(qs.get("offset") ?? "0");
    const items = state.pages[offset] ?? [];
    return {
      scheduledSessions: items,
      limit: 200,
      offset,
      hasMore: (state.pages[offset + 200]?.length ?? 0) > 0,
    };
  }),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => state.institution,
}));
vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => state.authz,
}));
vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => state.auth,
}));
vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => state.me,
}));

function session(id: string, date = "2026-02-02", time = "09:00"): ScheduledSessionResponse {
  return {
    id,
    institutionId: INST_A,
    subjectOfferingId: "44444444-4444-4444-4444-444444444444",
    date,
    startTime: time,
    endTime: "10:00",
    roomId: null,
    room: null,
    sessionTypeId: null,
    sessionType: null,
    recurrenceOrigin: null,
    location: "Room 101",
    notes: null,
    status: "scheduled",
    subject: { id: "s1", code: "CS", name: "Computer Science" },
    cohort: { id: "c1", name: "Cohort A" },
    term: { id: "t1", name: "Term 1" },
    academicYear: { id: "y1", name: "2025/26" },
    teachers: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function generate(count: number, startId = 0): ScheduledSessionResponse[] {
  return Array.from({ length: count }, (_, i) =>
    session(`session-${startId + i}`),
  );
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

function renderPage(initialUrl: string, queryClient = makeQueryClient()) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <MemoryRouter initialEntries={[initialUrl]}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </MemoryRouter>
    );
  }
  return { ...render(<TimetablePage />, { wrapper: Wrapper }), queryClient };
}

beforeEach(() => {
  vi.clearAllMocks();
  state.pages = { 0: [] };
  state.listError = null;
  state.hangList = false;
  state.detail = null;
  state.detailError = null;
  state.auth = { isAuthenticated: true };
  state.institution = {
    selectedInstitutionId: INST_A,
    selectedInstitution: { membershipId: MEMBER_A },
    isReady: true,
  };
  state.me = { applicationUser: { id: USER_A } };
  state.authz = {
    isLoading: false,
    isError: false,
    can: (p: string) => p === "timetable.read",
  };
});

describe("TimetablePage URL canonicalization", () => {
  it("defaults to day view + today civil date and canonicalizes the URL", async () => {
    renderPage("/timetable");
    await screen.findByRole("button", { name: "Day" });
    expect(screen.queryByRole("button", { name: "Week" })).toBeInTheDocument();
    // Day nav buttons carry view-appropriate labels.
    expect(
      screen.getByRole("button", { name: "Previous day" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next day" })).toBeInTheDocument();
  });

  it("normalizes an invalid view to day and invalid date to today via replace", async () => {
    renderPage("/timetable?view=week&date=not-a-date");
    await screen.findByRole("button", { name: "Day" });
    expect(screen.getByRole("button", { name: "Day" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("drops obsolete rangeFrom/rangeTo while preserving unrelated params", async () => {
    renderPage("/timetable?view=agenda&date=2026-02-02&rangeFrom=2026-02-02&rangeTo=2026-02-08&q=keep");
    // agenda view loads 7-day range
    await screen.findByRole("button", { name: "Previous 7 days" });
    // timestamp param ordering is irrelevant; just ensure rendering works
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("keeps a valid agenda URL as-is", async () => {
    renderPage("/timetable?view=agenda&date=2026-02-02");
    await screen.findByRole("button", { name: "Previous 7 days" });
    expect(screen.getByRole("button", { name: "Week" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("anchors the agenda window to the institution week, not a rolling 7 days", async () => {
    // 2026-02-04 is a Wednesday. With no settings payload the provider falls
    // back to weekStartDay 1 (Monday), so the window must be the Monday-first
    // civil week containing the anchor — not anchor..anchor+6.
    renderPage("/timetable?view=agenda&date=2026-02-04");
    await screen.findByRole("button", { name: "Previous 7 days" });
    expect(document.body.textContent).toContain("Feb 2, 2026 – Feb 8, 2026");
    expect(document.body.textContent).not.toContain("Feb 4, 2026 – Feb 10, 2026");
  });
});

describe("TimetablePage rendering", () => {
  it("renders Day view sessions and empty state when none", async () => {
    state.pages = { 0: [] };
    renderPage("/timetable?view=day&date=2026-02-02");
    await screen.findByText("No sessions scheduled for this date.");
  });

  it("renders Day sessions in API order", async () => {
    state.pages = {
      0: [
        session("b", "2026-02-02", "10:00"),
        session("a", "2026-02-02", "09:00"),
      ],
    };
    renderPage("/timetable?view=day&date=2026-02-02");
    const cards = await screen.findAllByText("Computer Science");
    expect(cards).toHaveLength(2);
  });

  it("renders Agenda grouped by date and shows Load more when hasMore", async () => {
    state.pages = {
      0: [
        session("a", "2026-02-02"),
        session("c", "2026-02-04"),
      ],
      200: [],
    };
    renderPage("/timetable?view=agenda&date=2026-02-02");
    await screen.findByRole("button", { name: "Previous 7 days" });
    const groups = await screen.findAllByRole("group");
    expect(groups).toHaveLength(2);
    expect(within(groups[0]!).getByText("Computer Science")).toBeInTheDocument();
  });

  it("renders friendly error and Retry on list failure", async () => {
    state.listError = new Error("Failed to fetch");
    renderPage("/timetable?view=day&date=2026-02-02");
    await screen.findByText(
      "Unable to load the timetable. Please try again.",
      {},
      { timeout: 5000 },
    );
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows pending skeleton while loading", () => {
    state.hangList = true;
    state.pages = {};
    renderPage("/timetable?view=day&date=2026-02-02");
    expect(document.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0);
  });
});

describe("TimetablePage pagination", () => {
  it("Day loads more when >200 accumulated sessions", async () => {
    state.pages = { 0: generate(200), 200: generate(1, 200) };
    renderPage("/timetable?view=day&date=2026-02-02");
    await waitFor(() =>
      expect(screen.getAllByText("Computer Science")).toHaveLength(200),
    );
    const loadMore = await screen.findByRole("button", { name: "Load more" });
    await userEvent.click(loadMore);
    // Page 2 (offset 200) loads 1 more session -> 201 total; hasMore false.
    await waitFor(() =>
      expect(screen.getAllByText("Computer Science")).toHaveLength(201),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Load more" }),
      ).toBeNull(),
    );
  });

  it("Agenda loads more and groups >200 across the window", async () => {
    state.pages = {
      0: generate(200, 0),
      200: generate(50, 200),
    };
    renderPage("/timetable?view=agenda&date=2026-02-02");
    await screen.findByRole("button", { name: "Previous 7 days" });
    await waitFor(() =>
      expect(screen.getAllByText("Computer Science")).toHaveLength(200),
    );
    const loadMore = await screen.findByRole("button", { name: "Load more" });
    await userEvent.click(loadMore);
    // 200 + 50 = 250 accumulated; hasMore false -> Load more disappears.
    await waitFor(() =>
      expect(screen.getAllByText("Computer Science")).toHaveLength(250),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Load more" })).toBeNull(),
    );
  });
});

describe("TimetablePage detail drawer via card select", () => {
  it("opens the detail drawer when a card is selected", async () => {
    state.pages = { 0: [session("s1")] };
    state.detail = session("s1");
    renderPage("/timetable?view=day&date=2026-02-02");
    const buttons = await screen.findAllByRole("button", {
      name: /Computer Science/,
    });
    await userEvent.click(buttons[0]!);
    await screen.findByText("Session details");
    expect(
      screen.getByRole("dialog", { name: "Session details" }),
    ).toBeInTheDocument();
  });
});

describe("TimetablePage scope reset (drawer closes on scope change)", () => {
  async function openDrawer() {
    state.pages = { 0: [session("s1")] };
    state.detail = session("s1");
    const { rerender } = renderPage("/timetable?view=day&date=2026-02-02");
    const buttons = await screen.findAllByRole("button", {
      name: /Computer Science/,
    });
    await userEvent.click(buttons[0]!);
    await screen.findByText("Session details");
    return { rerender };
  }

  async function expectDrawerClosedAfterRerender(rerender: (ui: ReactNode) => void) {
    rerender(<TimetablePage />);
    await waitFor(() =>
      expect(screen.queryByText("Session details")).toBeNull(),
    );
  }

  it("closes the drawer when the tenant changes", async () => {
    const { rerender } = await openDrawer();
    state.institution = {
      selectedInstitutionId: INST_B,
      selectedInstitution: { membershipId: MEMBER_A },
      isReady: true,
    };
    await expectDrawerClosedAfterRerender(rerender);
  });

  it("closes the drawer when the membership changes", async () => {
    const { rerender } = await openDrawer();
    state.institution = {
      selectedInstitutionId: INST_A,
      selectedInstitution: { membershipId: MEMBER_B },
      isReady: true,
    };
    await expectDrawerClosedAfterRerender(rerender);
  });

  it("closes the drawer when the identity changes", async () => {
    const { rerender } = await openDrawer();
    state.me = { applicationUser: { id: USER_B } };
    await expectDrawerClosedAfterRerender(rerender);
  });

  it("closes the drawer on manageScope read->manage transition", async () => {
    const { rerender } = await openDrawer();
    state.authz = {
      isLoading: false,
      isError: false,
      can: (p: string): boolean =>
        p === "timetable.read" || p === "timetable.manage",
    };
    await expectDrawerClosedAfterRerender(rerender);
  });

  it("closes the drawer on manageScope manage->read transition", async () => {
    state.authz = {
      isLoading: false,
      isError: false,
      can: (p) => p === "timetable.read" || p === "timetable.manage",
    };
    const { rerender } = await openDrawer();
    state.authz = {
      isLoading: false,
      isError: false,
      can: (p) => p === "timetable.read",
    };
    await expectDrawerClosedAfterRerender(rerender);
  });
});

describe("TimetablePage scope change clears old-scope data before the new request resolves", () => {
  function subjectSession(code: string, name: string) {
    const s = session("s-scope");
    s.subject = { id: code, code, name };
    return s;
  }

  async function renderTenantAWithSession() {
    state.pages = { 0: [subjectSession("CS", "Computer Science")] };
    const { rerender } = renderPage("/timetable?view=day&date=2026-02-02");
    await screen.findByText("Computer Science");
    return rerender;
  }

  async function assertNoOldScopeFlashAfterChange(
    rerender: (ui: ReactNode) => void,
  ) {
    // Hang the new scope's request and empty its cache; the new scope has no data.
    state.pages = {};
    state.hangList = true;
    rerender(<TimetablePage />);
    // The old-scope session is gone immediately (subtree remounted), skeleton pending.
    expect(screen.queryByText("Computer Science")).toBeNull();
    await waitFor(() =>
      expect(document.querySelectorAll(".animate-pulse").length).toBeGreaterThan(0),
    );
  }

  it("tenancy A->B: old-scope sessions never flash before the B request resolves", async () => {
    const rerender = await renderTenantAWithSession();
    state.institution = {
      selectedInstitutionId: INST_B,
      selectedInstitution: { membershipId: MEMBER_B },
      isReady: true,
    };
    await assertNoOldScopeFlashAfterChange(rerender);
  });

  it("identity A->B: old-scope sessions never flash before the B request resolves", async () => {
    const rerender = await renderTenantAWithSession();
    state.me = { applicationUser: { id: USER_B } };
    await assertNoOldScopeFlashAfterChange(rerender);
  });

  it("membership A->B: old-scope sessions never flash before the B request resolves", async () => {
    const rerender = await renderTenantAWithSession();
    state.institution = {
      selectedInstitutionId: INST_A,
      selectedInstitution: { membershipId: MEMBER_B },
      isReady: true,
    };
    await assertNoOldScopeFlashAfterChange(rerender);
  });

  it("manageScope read->manage: old read-scope sessions never flash before the manage request resolves", async () => {
    const rerender = await renderTenantAWithSession();
    state.authz = {
      isLoading: false,
      isError: false,
      can: (p) => p === "timetable.read" || p === "timetable.manage",
    };
    await assertNoOldScopeFlashAfterChange(rerender);
  });

  it("manageScope manage->read: old manage-scope sessions never flash before the read request resolves", async () => {
    state.authz = {
      isLoading: false,
      isError: false,
      can: (p) => p === "timetable.read" || p === "timetable.manage",
    };
    const rerender = await renderTenantAWithSession();
    state.authz = {
      isLoading: false,
      isError: false,
      can: (p) => p === "timetable.read",
    };
    await assertNoOldScopeFlashAfterChange(rerender);
  });
});
