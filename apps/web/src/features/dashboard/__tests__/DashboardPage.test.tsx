import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { App } from "@/app/App";
import i18n from "@/features/localization/i18n";
import { timetableKeys } from "@/features/timetable/timetable-keys";
import { notificationKeys } from "@/features/notifications/notification-keys";
import { todayCivil } from "@/features/timetable/dates";
import type {
  StudentAssignmentSummary,
  ScheduledSessionResponse,
} from "@education-template/shared";

import commonAr from "@/features/localization/resources/ar/common.json";
import navigationAr from "@/features/localization/resources/ar/navigation.json";
import authAr from "@/features/localization/resources/ar/auth.json";
import dashboardAr from "@/features/localization/resources/ar/dashboard.json";

i18n.addResourceBundle("ar", "common", commonAr, true, true);
i18n.addResourceBundle("ar", "navigation", navigationAr, true, true);
i18n.addResourceBundle("ar", "auth", authAr, true, true);
i18n.addResourceBundle("ar", "dashboard", dashboardAr, true, true);

// ---------------------------------------------------------------------------
// Controlled mock state
// ---------------------------------------------------------------------------

const MEMBER = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const INST = "33333333-3333-3333-3333-333333333333";

const LIMIT_5 = 5 as number as 200;

const LEARNER_PERMS = [
  "assignments.read",
  "assignments.submit",
  "timetable.read",
  "notifications.read",
];

const state = vi.hoisted(() => ({
  isAuthenticated: true,
  permissions: [] as string[],
  roles: [] as string[],
  logout: vi.fn(),
  applicationUser: {
    id: "app-1",
    email: "teacher@test.example",
    displayName: "Test Teacher",
    preferredLanguage: "en",
    status: "active",
  },
  failAssignments: false,
  failSessions: false,
  failNotifications: false,
  hangAssignments: false,
  hangSessions: false,
  hangNotifications: false,
  failAuthorization: "none" as "none" | "error" | "loading",
  enabledFeatures: ["announcements", "reports", "content"] as string[],
  assignments: [] as StudentAssignmentSummary[],
  sessions: [] as ScheduledSessionResponse[],
  unread: 0,
  today: "2026-07-01",
}));

const config = vi.hoisted(() => ({
  institutions: [
    {
      id: "33333333-3333-3333-3333-333333333333",
      name: "Alpha Academy",
      slug: "alpha",
      membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      membershipStatus: "active",
      institutionStatus: "active",
      selectable: true,
    },
  ],
}));

const api = vi.hoisted(() => ({
  tenant: [] as Array<{ path: string; institutionId: string }>,
  api: [] as string[],
}));

vi.mock("@/lib/auth-adapter", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({
    session: null,
    supabaseUser: { id: "user-1" },
    isInitializing: false,
    isAuthenticated: state.isAuthenticated,
    isPasswordRecovery: false,
    login: vi.fn(),
    logout: state.logout,
  }),
}));

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    apiClient: async (path: string) => {
      api.api.push(path);
      if (path === "/me/institutions") {
        return { institutions: config.institutions };
      }
      if (path === "/me/platform-authorization") {
        return { isPlatformAdmin: false };
      }
      throw new Error(`unexpected apiClient call: ${path}`);
    },
  };
});

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: async (path: string, institutionId: string) => {
    api.tenant.push({ path, institutionId });
    const qs = (path.split("?")[1] ?? "").toString();
    const basePath = path.split("?")[0] ?? "";

    if (state.failAuthorization === "error") {
      throw new Error("authorization unavailable");
    }
    // Only /me/authorization hangs in the "loading" case: the authenticated
    // shell also reads the institution's effective settings, and hanging that
    // read too would block the boundary instead of exercising it.
    if (
      state.failAuthorization === "loading" &&
      basePath === "/me/authorization"
    ) {
      return new Promise<never>(() => {});
    }

    if (basePath === "/me/authorization") {
      return {
        institutionId,
        membershipId: MEMBER,
        roles: [...state.roles],
        permissions: [...state.permissions],
        enabledFeatures: [...state.enabledFeatures],
      };
    }
    if (basePath === "/invitations") return { invitations: [] };
    if (basePath === "/me/assignments") {
      if (state.hangAssignments) return new Promise<never>(() => {});
      if (state.failAssignments) throw new Error("assignments unavailable");
      return {
        assignments: state.assignments,
        institutionTimezone: "UTC",
        limit: 5,
        offset: 0,
        hasMore: false,
      };
    }
    if (basePath === "/scheduled-sessions") {
      if (state.hangSessions) return new Promise<never>(() => {});
      if (state.failSessions) throw new Error("sessions unavailable");
      void qs;
      return {
        scheduledSessions: state.sessions,
        limit: 5,
        offset: 0,
        hasMore: false,
      };
    }
    if (basePath === "/notifications/unread-count") {
      if (state.hangNotifications) return new Promise<never>(() => {});
      if (state.failNotifications) throw new Error("notifications unavailable");
      return { count: state.unread };
    }
    throw new Error(`unexpected tenant call: ${path}`);
  },
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeAssignment(id: string, title: string): StudentAssignmentSummary {
  return {
    id,
    subjectOffering: {
      id: "10101010-1010-1010-1010-101010101010",
      subject: { id: "s1", name: "Computer Science", code: "CS" },
      cohort: { id: "c1", name: "Cohort A" },
      term: { id: "t1", name: "Term 1" },
      academicYear: { id: "y1", name: "2025/26" },
    },
    title,
    status: "published",
    opensAt: null,
    dueAt: null,
    closesAt: null,
    availability: "open",
    canSubmit: true,
    ownSubmission: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function makeSession(
  id: string,
  opts: {
    status?: "scheduled" | "cancelled";
    subject?: string;
    startTime?: string;
  } = {},
): ScheduledSessionResponse {
  return {
    id,
    institutionId: INST,
    subjectOfferingId: "10101010-1010-1010-1010-101010101010",
    date: state.today,
    startTime: opts.startTime ?? `${state.today}T09:00:00`,
    endTime: `${state.today}T10:00:00`,
    roomId: null,
    room: null,
    sessionTypeId: null,
    sessionType: null,
    recurrenceOrigin: null,
    location: null,
    notes: null,
    status: opts.status ?? "scheduled",
    subject: { id: "s1", code: "CS", name: opts.subject ?? "Math" },
    cohort: { id: "c1", name: "Cohort A" },
    term: { id: "t1", name: "Term 1" },
    academicYear: { id: "y1", name: "2025/26" },
    teachers: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

// ---------------------------------------------------------------------------
// Render helpers
// ---------------------------------------------------------------------------

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

function renderDashboard(
  queryClient?: QueryClient,
  path = "/",
): QueryClient {
  const client = queryClient ?? createQueryClient();
  client.setQueryData(["me"], { user: { ...state.applicationUser } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

async function expectShell(): Promise<void> {
  await waitFor(
    () => expect(document.querySelector("aside")).not.toBeNull(),
    { timeout: 5000 },
  );
}

async function findCardHeading(name: string): Promise<HTMLElement> {
  return screen.findByRole("heading", { level: 3, name }, { timeout: 5000 });
}

function getCardHeading(name: string): HTMLElement {
  return screen.getByRole("heading", { level: 3, name });
}

function findLinkByHref(href: string): HTMLElement | undefined {
  return screen
    .getAllByRole("link")
    .find((link) => link.getAttribute("href") === href);
}

function linkPresent(href: string): boolean {
  return findLinkByHref(href) !== undefined;
}

async function waitForLink(href: string): Promise<HTMLElement> {
  let link: HTMLElement | undefined;
  await waitFor(() => {
    link = findLinkByHref(href);
    expect(link).toBeTruthy();
  }, { timeout: 5000 });
  return link!;
}

function domainPaths(): string[] {
  return api.tenant.map((call) => (call.path.split("?")[0] ?? "").toString());
}

function resetI18n(lng: "en" | "ar"): void {
  i18n.language = lng;
  i18n.resolvedLanguage = lng;
  i18n.languages =
    i18n.services?.languageUtils?.toResolveHierarchy?.(lng) ?? [lng];
  document.documentElement.lang = lng;
  document.documentElement.dir = lng === "ar" ? "rtl" : "ltr";
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.isAuthenticated = true;
  state.permissions = [...LEARNER_PERMS];
  state.roles = ["student"];
  state.failAssignments = false;
  state.failSessions = false;
  state.failNotifications = false;
  state.hangAssignments = false;
  state.hangSessions = false;
  state.hangNotifications = false;
  state.failAuthorization = "none";
  state.enabledFeatures = ["announcements", "reports", "content"];
  state.applicationUser = {
    id: "app-1",
    email: "teacher@test.example",
    displayName: "Test Teacher",
    preferredLanguage: "en",
    status: "active",
  };
  state.assignments = [
    makeAssignment("a1", "Assignment One"),
    makeAssignment("a2", "Assignment Two"),
  ];
  state.sessions = [makeSession("s1")];
  state.unread = 3;
  config.institutions = [
    {
      id: INST,
      name: "Alpha Academy",
      slug: "alpha",
      membershipId: MEMBER,
      membershipStatus: "active",
      institutionStatus: "active",
      selectable: true,
    },
  ];
  api.tenant = [];
  api.api = [];
  resetI18n("en");
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Routing contract
// ---------------------------------------------------------------------------

describe("Routing — Dashboard owns the root route", () => {
  it('renders Dashboard at "/" inside the shared AppShell', async () => {
    renderDashboard();
    await expectShell();
    await screen.findByRole(
      "heading",
      { level: 1, name: "Dashboard" },
      { timeout: 5000 },
    );
  });

  it('has no "/home" alias — /home falls through to the catch-all 404', async () => {
    renderDashboard(undefined, "/home");
    expect(await screen.findByText("404", {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText("Page not found.")).toBeTruthy();
    expect(document.querySelector("aside")).toBeNull();
  });

  it("catch-all routing remains functional for unknown paths", async () => {
    renderDashboard(undefined, "/totally-unknown-route-xyz");
    expect(await screen.findByText("404", {}, { timeout: 5000 })).toBeTruthy();
    expect(document.querySelector("aside")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Authorization / card visibility
// ---------------------------------------------------------------------------

describe("Authorization — capability-gated card visibility", () => {
  it("Welcome renders for an authenticated user", async () => {
    renderDashboard();
    await expectShell();
    await screen.findByText(/welcome/i, {}, { timeout: 5000 });
    expect(screen.getByRole("heading", { level: 2, name: /welcome/i })).toBeTruthy();
  });

  it("renders My Assignments when assignments.submit AND assignments.read", async () => {
    state.permissions = LEARNER_PERMS;
    renderDashboard();
    await expectShell();
    await findCardHeading("My Assignments");
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
  });

  it("hides My Assignments with assignments.read only", async () => {
    state.permissions = ["assignments.read", "timetable.read", "notifications.read"];
    renderDashboard();
    await expectShell();
    await waitFor(() => expect(screen.queryByText("My Assignments")).toBeNull());
    expect(screen.queryByText("Assignment One")).toBeNull();
  });

  it("hides My Assignments with assignments.submit only", async () => {
    state.permissions = ["assignments.submit", "timetable.read", "notifications.read"];
    renderDashboard();
    await expectShell();
    await waitFor(() => expect(screen.queryByText("My Assignments")).toBeNull());
  });

  it("shows Today's Sessions when timetable.read is granted", async () => {
    state.permissions = ["timetable.read"];
    renderDashboard();
    await expectShell();
    await screen.findByText("Today's Sessions", {}, { timeout: 5000 });
  });

  it("hides Today's Sessions without timetable.read", async () => {
    state.permissions = ["notifications.read"];
    renderDashboard();
    await expectShell();
    await waitFor(
      () => expect(screen.queryByText("Today's Sessions")).toBeNull(),
      { timeout: 5000 },
    );
  });

  it("shows Notifications when notifications.read is granted", async () => {
    state.permissions = ["notifications.read"];
    renderDashboard();
    await expectShell();
    await screen.findByText("3 unread", {}, { timeout: 5000 });
  });

  it("hides Notifications without notifications.read", async () => {
    state.permissions = ["timetable.read"];
    renderDashboard();
    await expectShell();
    await waitFor(
      () => expect(screen.queryByText("3 unread")).toBeNull(),
      { timeout: 5000 },
    );
  });

  it("is fail-closed while authorization is loading — gated cards hidden", async () => {
    state.failAuthorization = "loading";
    renderDashboard();
    await expectShell();
    expect(screen.queryByText("My Assignments")).toBeNull();
    expect(screen.queryByText("Today's Sessions")).toBeNull();
    expect(screen.queryByText("3 unread")).toBeNull();
    await waitFor(
      () => expect(findLinkByHref("/timetable")).toBeUndefined(),
      { timeout: 5000 },
    );
    expect((await screen.findAllByText("Quick Links")).length).toBeGreaterThan(0);
  });

  it("is fail-closed on authorization error — gated cards hidden", async () => {
    state.failAuthorization = "error";
    renderDashboard();
    await expectShell();
    await waitFor(() => {
      expect(screen.queryByText("My Assignments")).toBeNull();
      expect(screen.queryByText("Today's Sessions")).toBeNull();
    }, { timeout: 5000 });
    expect(screen.queryByText("3 unread")).toBeNull();
    expect(findLinkByHref("/timetable")).toBeUndefined();
    expect(findLinkByHref("/academic")).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Welcome contract
// ---------------------------------------------------------------------------

describe("Welcome card", () => {
  it("displays the cached authenticated identity", async () => {
    renderDashboard();
    await expectShell();
    await screen.findByText("Welcome, Test Teacher", {}, { timeout: 5000 });
  });

  it("issues zero /me requests (reads the existing QueryClient cache)", async () => {
    renderDashboard();
    await expectShell();
    await screen.findByText("Welcome, Test Teacher", {}, { timeout: 5000 });
    await waitFor(() =>
      expect(api.api.includes("/me/institutions")).toBe(true),
      { timeout: 5000 },
    );
    expect(api.api.filter((p) => p === "/me")).toHaveLength(0);
    // The AppShell owns exactly one shell-level platform-authorization
    // request (plan §22 nav); the Welcome card itself issues none.
    expect(
      api.api.every(
        (p) =>
          p === "/me/institutions" || p === "/me/platform-authorization",
      ),
    ).toBe(true);
    expect(
      api.api.filter((p) => p === "/me/platform-authorization"),
    ).toHaveLength(1);
  });

  it("uses positive capabilities to present student, teaching, and institution context", async () => {
    state.permissions = [...LEARNER_PERMS];
    const student = renderDashboard();
    await screen.findByText("Your learning, in focus", {}, { timeout: 5000 });
    student.unmount();

    state.permissions = ["assignments.manage", "attendance.record"];
    const teacher = renderDashboard();
    await screen.findByText("Teaching workspace", {}, { timeout: 5000 });
    teacher.unmount();

    state.permissions = ["users.manage"];
    renderDashboard();
    await screen.findByText("Institution workspace", {}, { timeout: 5000 });
  });
});

// ---------------------------------------------------------------------------
// My Assignments card
// ---------------------------------------------------------------------------

describe("My Assignments card", () => {
  it("requests /me/assignments with status=published and limit=5 (offset documented)", async () => {
    renderDashboard();
    await expectShell();
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
    const call = api.tenant.find((c) =>
      (c.path.split("?")[0] ?? "").toString() === "/me/assignments",
    );
    expect(call).toBeTruthy();
    expect(call!.path).toContain("status=published");
    expect(call!.path).toContain("limit=5");
    expect(call!.path).toContain("offset=0");
  });

  it("renders published assignments preserving returned ordering", async () => {
    state.assignments = [
      makeAssignment("a1", "First Assignment"),
      makeAssignment("a2", "Second Assignment"),
      makeAssignment("a3", "Third Assignment"),
    ];
    renderDashboard();
    await expectShell();
    await screen.findByText("First Assignment", {}, { timeout: 5000 });
    const studentLinks = screen
      .getAllByRole("link")
      .filter((link) => (link.getAttribute("href") ?? "").startsWith("/assignments/"));
    expect(studentLinks.map((link) => link.textContent)).toEqual([
      "First Assignment",
      "Second Assignment",
      "Third Assignment",
    ]);
  });

  it("renders the empty state", async () => {
    state.assignments = [];
    renderDashboard();
    await expectShell();
    await screen.findByText("No published assignments.", {}, { timeout: 5000 });
  });

  it("renders the loading state without blocking other cards", async () => {
    state.hangAssignments = true;
    renderDashboard();
    await expectShell();
    const card = await findCardHeading("My Assignments");
    const cardRoot = card.closest("div")!;
    expect(within(cardRoot).getByText("Loading…")).toBeTruthy();
    await screen.findByText("3 unread", {}, { timeout: 5000 });
  });

  it("renders the error state", async () => {
    state.failAssignments = true;
    renderDashboard();
    await expectShell();
    const card = await findCardHeading("My Assignments");
    const cardRoot = card.closest("div")!;
    await waitFor(() =>
      expect(within(cardRoot).getByText("Something went wrong.")).toBeTruthy(),
    );
  });

  it("owns the canonical assignmentQuery student-list cache namespace", async () => {
    const client = renderDashboard();
    await expectShell();
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
    const key = client
      .getQueryCache()
      .findAll()
      .map((q) => q.queryKey)
      .find((k) => k[0] === "assignments" && k[1] === "student-list");
    expect(key).toBeDefined();
    expect(key![2]).toBe("app-1");
    expect(key![3]).toBe(MEMBER);
    expect(key![4]).toBe(INST);
    expect(key![key!.length - 1]).toEqual({
      status: "published",
      limit: 5,
      offset: 0,
    });
  });
});

// ---------------------------------------------------------------------------
// Today's Sessions card
// ---------------------------------------------------------------------------

describe("Today's Sessions card", () => {
  it("requests /scheduled-sessions for todayCivil() with limit=5 (civil date, no ISO slicing)", async () => {
    renderDashboard();
    await expectShell();
    expect(await screen.findByText(/09:00/)).toBeTruthy();
    const call = api.tenant.find((c) =>
      (c.path.split("?")[0] ?? "").toString() === "/scheduled-sessions",
    );
    expect(call).toBeTruthy();
    expect(call!.path).toContain(`date=${todayCivil()}`);
    expect(call!.path).toContain("limit=5");
    expect(call!.path).not.toContain("offset=");
    expect(call!.path).not.toMatch(/T\d{2}:\d{2}/);
    expect(call!.path).not.toContain("%3A");
  });

  it("renders sessions with local start time and subject", async () => {
    state.sessions = [
      makeSession("s1", { startTime: `${state.today}T09:00:00`, subject: "Math" }),
      makeSession("s2", { startTime: `${state.today}T11:00:00`, subject: "Science" }),
    ];
    renderDashboard();
    await expectShell();
    expect(await screen.findByText(/09:00/)).toBeTruthy();
    expect(screen.getByText(/Math/)).toBeTruthy();
    expect(screen.getByText(/11:00/)).toBeTruthy();
  });

  it("renders the empty state", async () => {
    state.sessions = [];
    renderDashboard();
    await expectShell();
    await screen.findByText("No sessions today.", {}, { timeout: 5000 });
  });

  it("renders the loading state", async () => {
    state.hangSessions = true;
    renderDashboard();
    await expectShell();
    const card = await findCardHeading("Today's Sessions");
    const cardRoot = card.closest("div")!;
    expect(within(cardRoot).getByText("Loading…")).toBeTruthy();
  });

  it("renders the error state", async () => {
    state.failSessions = true;
    renderDashboard();
    await expectShell();
    const card = await findCardHeading("Today's Sessions");
    const cardRoot = card.closest("div")!;
    await waitFor(
      () =>
        expect(within(cardRoot).getByText("Something went wrong.")).toBeTruthy(),
      { timeout: 3000 },
    );
  });

  it("presents cancelled sessions with the cancelled label", async () => {
    state.sessions = [
      makeSession("s1", { startTime: `${state.today}T09:00:00`, status: "cancelled" }),
    ];
    renderDashboard();
    await expectShell();
    await screen.findByText("Cancelled", {}, { timeout: 5000 });
  });

  it("owns the canonical timetable list cache key (identity scope + manageScope=false)", async () => {
    const client = renderDashboard();
    await expectShell();
    expect(await screen.findByText(/09:00/)).toBeTruthy();
    const key = client
      .getQueryCache()
      .findAll()
      .map((q) => q.queryKey)
      .find((k) => k[0] === "timetable" && k[1] === "list");
    expect(key).toBeDefined();
    const expected = timetableKeys.list("app-1", MEMBER, INST, false, {
      date: todayCivil(),
      limit: LIMIT_5,
    });
    expect(key).toEqual(expected);
  });
});

// ---------------------------------------------------------------------------
// Notifications card
// ---------------------------------------------------------------------------

describe("Notifications card", () => {
  it("shows a positive unread count", async () => {
    state.unread = 5;
    renderDashboard();
    await expectShell();
    await screen.findByText("5 unread", {}, { timeout: 5000 });
  });

  it("shows the true zero state", async () => {
    state.unread = 0;
    renderDashboard();
    await expectShell();
    await screen.findByText("No unread notifications.", {}, { timeout: 5000 });
  });

  it("does not display an error as zero", async () => {
    state.failNotifications = true;
    renderDashboard();
    await expectShell();
    const card = await findCardHeading("Notifications");
    const cardRoot = card.closest("div")!;
    await waitFor(() =>
      expect(within(cardRoot).getByText("Something went wrong.")).toBeTruthy(),
    );
    expect(within(cardRoot).queryByText("No unread notifications.")).toBeNull();
    expect(within(cardRoot).queryByText("0 unread")).toBeNull();
  });

  it("reuses the canonical unread-count query with its 30s polling interval and fires once", async () => {
    const client = renderDashboard();
    await expectShell();
    await screen.findByText("3 unread", {}, { timeout: 5000 });
    const unreadCalls = api.tenant.filter((c) =>
      (c.path.split("?")[0] ?? "").toString() === "/notifications/unread-count",
    );
    expect(unreadCalls).toHaveLength(1);
    const query = client
      .getQueryCache()
      .findAll()
      .find((q) => q.queryKey[0] === "notifications");
    expect(query).toBeDefined();
    const notifOpts = query!.options as unknown as {
      refetchInterval?: number;
    };
    expect(notifOpts.refetchInterval).toBe(30_000);
    expect(query!.queryKey).toEqual(notificationKeys.unreadCount({
      applicationUserId: "app-1",
      institutionMembershipId: MEMBER,
      institutionId: INST,
      canRead: true,
      scopeReady: true,
    }));
    const sessionQuery = client
      .getQueryCache()
      .findAll()
      .find((q) => q.queryKey[0] === "timetable");
    const sessionOpts = sessionQuery!.options as unknown as {
      refetchInterval?: number;
    };
    expect(sessionOpts.refetchInterval).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Quick Links — capability and feature → route matrix
// ---------------------------------------------------------------------------

describe("Quick Links — capability → route matrix", () => {
  const MATRIX: Array<{
    name: string;
    perms: string[];
    href: string;
  }> = [
    { name: "timetable.read → /timetable", perms: ["timetable.read"], href: "/timetable" },
    { name: "attendance.read → /attendance", perms: ["attendance.read"], href: "/attendance" },
    { name: "assignments.submit + read → /assignments", perms: ["assignments.submit", "assignments.read"], href: "/assignments" },
    { name: "assignments.manage → /assignments/manage", perms: ["assignments.manage"], href: "/assignments/manage" },
    { name: "assessments.take + read → /assessments", perms: ["assessments.take", "assessments.read"], href: "/assessments" },
    { name: "assessments.manage → /assessments/manage", perms: ["assessments.manage"], href: "/assessments/manage" },
    { name: "grades.read_own → /grades", perms: ["grades.read_own"], href: "/grades" },
    { name: "grades.read_authorized → /grades/manage", perms: ["grades.read_authorized"], href: "/grades/manage" },
    { name: "content.read → /content", perms: ["content.read"], href: "/content" },
    { name: "reports.read → /reports", perms: ["reports.read"], href: "/reports" },
    { name: "notifications.read → /notifications", perms: ["notifications.read"], href: "/notifications" },
    { name: "users.manage → /admin/users", perms: ["users.manage"], href: "/admin/users" },
    { name: "academics.read → /academic", perms: ["academics.read"], href: "/academic" },
    { name: "support.cases.create → /support", perms: ["support.cases.create"], href: "/support" },
    { name: "announcements.manage → management list", perms: ["announcements.manage"], href: "/academic/announcements/manage" },
  ];

  it.each(MATRIX)("$name maps to its target route", async ({ perms, href }) => {
    state.permissions = perms;
    renderDashboard();
    await expectShell();
    await waitForLink(href);
  });

  it.each(MATRIX)("missing $name capability does not show the link", async ({ perms, href }) => {
    state.permissions = [];
    renderDashboard();
    await expectShell();
    await waitFor(
      () => expect(screen.queryByRole("heading", { level: 1, name: "Dashboard" })).toBeTruthy(),
      { timeout: 5000 },
    );
    expect(linkPresent(href)).toBe(false);
    void perms;
  });

  it("overlapping learner + manager capabilities can show both links", async () => {
    state.permissions = [
      "assignments.read",
      "assignments.submit",
      "assignments.manage",
      "timetable.read",
      "notifications.read",
    ];
    renderDashboard();
    await expectShell();
    await waitForLink("/assignments");
    await waitForLink("/assignments/manage");
  });

  it("uses capabilities only — role names never grant links", async () => {
    state.roles = ["teacher", "admin", "student"];
    state.permissions = [];
    renderDashboard();
    await expectShell();
    await screen.findByText("No quick links available.", {}, { timeout: 5000 });
    expect(linkPresent("/timetable")).toBe(false);
    expect(linkPresent("/admin/users")).toBe(false);
    expect(linkPresent("/grade")).toBe(false);
  });

  it("no negative pseudo-role inference: positive capability wins regardless of role label", async () => {
    state.roles = ["student"];
    state.permissions = ["timetable.read"];
    renderDashboard();
    await expectShell();
    await waitForLink("/timetable");
  });

  it("hides feature-gated destinations when the institution has not enabled them", async () => {
    state.permissions = ["reports.read", "content.read", "announcements.read"];
    state.enabledFeatures = [];
    renderDashboard();
    await expectShell();
    await screen.findByRole("heading", { level: 1, name: "Dashboard" });
    expect(linkPresent("/reports")).toBe(false);
    expect(linkPresent("/content")).toBe(false);
    expect(linkPresent("/academic/announcements")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Partial failure isolation
// ---------------------------------------------------------------------------

describe("Partial failure isolation", () => {
  it("assignments failure shows its own error while other cards still render", async () => {
    state.failAssignments = true;
    renderDashboard();
    await expectShell();
    const card = await findCardHeading("My Assignments");
    const cardRoot = card.closest("div")!;
    await waitFor(() =>
      expect(within(cardRoot).getByText("Something went wrong.")).toBeTruthy(),
    );
    expect(screen.getByText(/09:00/)).toBeTruthy();
    expect(screen.getByText("3 unread")).toBeTruthy();
    expect(linkPresent("/timetable")).toBe(true);
    expect(
      screen.getByRole("heading", { level: 1, name: "Dashboard" }),
    ).toBeTruthy();
  });

  it("session failure shows its own error while assignments and notifications still render", async () => {
    state.failSessions = true;
    renderDashboard();
    await expectShell();
    const card = await screen.findByText("Today's Sessions", {}, { timeout: 5000 });
    const cardRoot = card.closest("div")!;
    await waitFor(
      () =>
        expect(within(cardRoot).getByText("Something went wrong.")).toBeTruthy(),
      { timeout: 3000 },
    );
    expect(screen.getByText("Assignment One")).toBeTruthy();
    expect(screen.getByText("3 unread")).toBeTruthy();
  });

  it("notification failure shows its own error while assignments and sessions still render", async () => {
    state.failNotifications = true;
    renderDashboard();
    await expectShell();
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
    const card = getCardHeading("Notifications");
    const cardRoot = card.closest("div")!;
    await waitFor(() =>
      expect(within(cardRoot).getByText("Something went wrong.")).toBeTruthy(),
    );
    expect(screen.getByText(/09:00/)).toBeTruthy();
    expect(within(cardRoot).queryByText("No unread notifications.")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Request budget / no auto-fetch
// ---------------------------------------------------------------------------

describe("Request budget and no-auto-fetch contract", () => {
  it("learner triggers exactly 3 domain requests: assignments, sessions, notifications", async () => {
    state.permissions = LEARNER_PERMS;
    renderDashboard();
    await expectShell();
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
    await screen.findByText("3 unread", {}, { timeout: 5000 });
    const domain = domainPaths();
    expect(domain).toEqual(
      expect.arrayContaining([
        "/me/assignments",
        "/scheduled-sessions",
        "/notifications/unread-count",
      ]),
    );
    const domainCount = domain.filter((p) =>
      ["/me/assignments", "/scheduled-sessions", "/notifications/unread-count"].includes(p),
    );
    expect(domainCount).toHaveLength(3);
  });

  it("staff/admin representative set triggers exactly 2 domain requests: sessions, notifications", async () => {
    state.permissions = [
      "timetable.read",
      "notifications.read",
      "academics.read",
      "users.manage",
    ];
    renderDashboard();
    await expectShell();
    await screen.findByText("3 unread", {}, { timeout: 5000 });
    expect(screen.queryByText("My Assignments")).toBeNull();
    const domainCount = domainPaths().filter((p) =>
      ["/me/assignments", "/scheduled-sessions", "/notifications/unread-count"].includes(p),
    );
    expect(domainCount).toHaveLength(2);
    expect(domainCount).not.toContain("/me/assignments");
  });

  it("does not auto-request assessments, grades, or reports", async () => {
    state.permissions = [
      ...LEARNER_PERMS,
      "assessments.read",
      "assessments.take",
      "grades.read_own",
      "reports.read",
      "content.read",
    ];
    renderDashboard();
    await expectShell();
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
    await screen.findByText("3 unread", {}, { timeout: 5000 });
    const paths = domainPaths();
    for (const banned of ["/assessments", "/grades", "/reports", "/academic"]) {
      expect(
        paths.some((p) => p.startsWith(banned)),
      ).toBe(false);
    }
  });

  it("quick links are navigation-only and trigger no data requests", async () => {
    state.permissions = [
      "timetable.read",
      "attendance.read",
      "assignments.read",
      "assignments.submit",
      "assignments.manage",
      "assessments.read",
      "assessments.take",
      "assessments.manage",
      "grades.read_own",
      "grades.read_authorized",
      "content.read",
      "reports.read",
      "notifications.read",
      "users.manage",
      "academics.read",
    ];
    renderDashboard();
    await expectShell();
    await screen.findByText("3 unread", {}, { timeout: 5000 });
    await waitForLink("/admin/users");
    await waitForLink("/academic");
    const domain = domainPaths();
    for (const target of ["/timetable", "/attendance", "/grades", "/reports", "/admin/users", "/academic"]) {
      const hits = domain.filter((p) => p === target || p.startsWith(target + "/"));
      expect(hits).toHaveLength(0);
    }
    expect(domain).not.toContain("/academic-years");
    expect(domain).not.toContain("/invitations");
  });
});

// ---------------------------------------------------------------------------
// Institution isolation
// ---------------------------------------------------------------------------

describe("Institution isolation", () => {
  it("identity-sensitive query keys change when the institution context changes", async () => {
    const client = renderDashboard();
    await expectShell();
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
    expect(await screen.findByText(/09:00/)).toBeTruthy();
    const keysA = client.getQueryCache().findAll().map((q) => q.queryKey);

    expect(
      keysA.some((k) =>
        k[0] === "assignments" && k[1] === "student-list" && k[4] === INST,
      ),
    ).toBe(true);
    expect(
      keysA.some((k) =>
        k[0] === "timetable" && k[1] === "list" && k[4] === INST,
      ),
    ).toBe(true);
    expect(
      keysA.some((k) =>
        k[0] === "notifications" &&
        k[1] === "unread-count" &&
        k[2] === "app-1" &&
        k[3] === MEMBER &&
        k[4] === INST,
      ),
    ).toBe(true);
  });

  it("institution B dashboard never reads institution A cached data under B keys", async () => {
    const instB = "44444444-4444-4444-4444-444444444444";
    const memberB = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

    const seededA = {
      scheduledSessions: [makeSession("a-seed", { subject: "A Seed Subject" })],
      limit: 5,
      offset: 0,
      hasMore: false,
    };

    const client = createQueryClient();
    client.setQueryData(["me"], { user: { ...state.applicationUser } });
    client.setQueryData(
      timetableKeys.list("app-1", MEMBER, INST, false, {
        date: state.today,
        limit: LIMIT_5,
      }),
      seededA,
    );

    config.institutions = [
      {
        id: instB,
        name: "Beta Institute",
        slug: "beta",
        membershipId: memberB,
        membershipStatus: "active",
        institutionStatus: "active",
        selectable: true,
      },
    ];
    state.sessions = [makeSession("b1", { subject: "Beta Session" })];

    renderDashboard(client);
    await expectShell();
    expect(await screen.findByText(/Beta Session/)).toBeTruthy();
    expect(screen.queryByText(/A Seed Subject/)).toBeNull();

    const bCall = api.tenant.find((c) =>
      (c.path.split("?")[0] ?? "").toString() === "/scheduled-sessions",
    );
    expect(bCall).toBeTruthy();
    expect(bCall!.institutionId).toBe(instB);

    const keysB = client.getQueryCache().findAll().map((q) => q.queryKey);
    const bSessionKey = keysB.find(
      (k) => k[0] === "timetable" && k[1] === "list" && k[4] === instB,
    );
    expect(bSessionKey).toBeDefined();
    expect(bSessionKey![3]).toBe(memberB);
    expect(bSessionKey![4]).toBe(instB);
    expect(bSessionKey![5]).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Localization
// ---------------------------------------------------------------------------

describe("Localization", () => {
  it("renders the English Dashboard with navigation translated", async () => {
    renderDashboard();
    await expectShell();
    await screen.findByRole("heading", { level: 1, name: "Dashboard" }, { timeout: 5000 });
    expect(screen.getByText("Welcome, Test Teacher")).toBeTruthy();
    await waitForLink("/timetable");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("renders the Arabic Dashboard (title, welcome, navigation) with RTL structure", async () => {
    state.applicationUser = {
      ...state.applicationUser,
      preferredLanguage: "ar",
    };
    resetI18n("ar");
    renderDashboard();
    await expectShell();
    await screen.findByRole("heading", { level: 1, name: "لوحة التحكم" }, { timeout: 5000 });
    expect(screen.getByText("مرحباً، Test Teacher")).toBeTruthy();
    await waitForLink("/timetable");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("translates card titles in Arabic", async () => {
    state.applicationUser = {
      ...state.applicationUser,
      preferredLanguage: "ar",
    };
    resetI18n("ar");
    renderDashboard();
    await expectShell();
    await screen.findByRole(
      "heading",
      { level: 3, name: "واجباتي" },
      { timeout: 5000 },
    );
    expect(screen.getByRole("heading", { level: 3, name: "جلسات اليوم" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "الإشعارات" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "روابط سريعة" })).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
// Responsive structure
// ---------------------------------------------------------------------------

describe("Responsive structure", () => {
  it("maintains the dashboard responsive grid and stack hooks", async () => {
    renderDashboard();
    await expectShell();
    await screen.findByRole("heading", { level: 1, name: "Dashboard" }, { timeout: 5000 });
    expect(document.querySelector(".dashboard-page")).not.toBeNull();
    expect(document.querySelector(".dashboard-grid")).not.toBeNull();
  });

  it("uses logical direction-safe classes in the shell (no directional pixel geometry asserts)", async () => {
    renderDashboard();
    await expectShell();
    expect(document.querySelector('[class*="inset-y-0"]')).not.toBeNull();
    expect(document.querySelector('[class*="start-0"]')).not.toBeNull();
    expect(document.querySelector('[class*="border-e"]')).not.toBeNull();
    const main = document.querySelector("main.app-main");
    expect(main?.classList.contains("md:ms-[17rem]")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Cache identity — aggregated namespace evidence
// ---------------------------------------------------------------------------

describe("Cache identity", () => {
  it("uses canonical namespaces only (assignments/timetable/notifications) and no Dashboard namespace", async () => {
    const client = renderDashboard();
    await expectShell();
    await screen.findByText("Assignment One", {}, { timeout: 5000 });
    await screen.findByText("3 unread", {}, { timeout: 5000 });
    const keys = client.getQueryCache().findAll().map((q) => q.queryKey);
    expect(keys.some((k) => k[0] === "assignments" && k[1] === "student-list")).toBe(true);
    expect(keys.some((k) => k[0] === "timetable" && k[1] === "list")).toBe(true);
    expect(keys.some((k) => k[0] === "notifications" && k[1] === "unread-count")).toBe(true);
    expect(keys.some((k) => k[0] === "dashboard")).toBe(false);
    expect(keys.some((k) => k[0] === "home")).toBe(false);
  });
});