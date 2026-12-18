import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { App } from "./App";

// ---------------------------------------------------------------------------
// Controlled mock state
// ---------------------------------------------------------------------------

const state = vi.hoisted(() => ({
  isAuthenticated: true,
  isPlatformAdmin: true,
  permissions: ["academics.read", "users.manage"] as string[],
  roles: ["teacher"] as string[],
  logout: vi.fn(),
}));

const PLATFORM_INSTITUTION = {
  id: "11111111-1111-1111-1111-111111111111",
  name: "Alpha Academy",
  slug: "alpha",
  status: "active",
  defaultLanguage: "en",
  timezone: "Africa/Cairo",
  createdAt: "2026-01-15T10:30:00.000Z",
  updatedAt: "2026-01-15T10:30:00.000Z",
};

const fixtures = vi.hoisted(() => ({
  platformUserDetail: {
    id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    email: "ada@test.example",
    displayName: "Ada Lovelace",
    status: "active",
    preferredLanguage: "en",
    membershipCount: 1,
    activeMembershipCount: 1,
    createdAt: "2026-01-15T10:30:00.000Z",
    updatedAt: "2026-02-01T09:00:00.000Z",
    memberships: [],
  },
}));

const config = vi.hoisted(() => ({
  institutions: [
    {
      id: "11111111-1111-1111-1111-111111111111",
      name: "Alpha Academy",
      slug: "alpha",
      membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      membershipStatus: "active",
      institutionStatus: "active",
      selectable: true,
    },
  ],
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

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({
    applicationUser: {
      id: "app-1",
      email: "user@test.example",
      displayName: "User",
      preferredLanguage: "en",
      status: "active",
    },
    isLoading: false,
    isBlocked: false,
    blockedState: null,
    refetch: vi.fn(),
  }),
}));

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    apiClient: async (path: string) => {
      if (path === "/me/institutions") {
        return { institutions: config.institutions };
      }
      if (path === "/me/platform-authorization") {
        return { isPlatformAdmin: state.isPlatformAdmin };
      }
      if (path.startsWith("/platform/administrators")) {
        return { items: [], total: 0, limit: 20, offset: 0, hasMore: false };
      }
      if (path.startsWith("/platform/institutions/")) {
        return { institution: PLATFORM_INSTITUTION };
      }
      if (path.startsWith("/platform/institutions")) {
        return { items: [], total: 0, limit: 20, offset: 0, hasMore: false };
      }
      if (path.startsWith("/platform/users/")) {
        return { user: fixtures.platformUserDetail };
      }
      if (path.startsWith("/platform/users")) {
        return { items: [], total: 0, limit: 20, offset: 0, hasMore: false };
      }
      throw new Error(`unexpected apiClient call: ${path}`);
    },
  };
});

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: async (path: string, institutionId: string) => {
    if (path === "/me/authorization") {
      return {
        institutionId,
        membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        roles: [...state.roles],
        permissions: [...state.permissions],
        enabledFeatures: ["announcements", "reports", "content"],
      };
    }
    if (path === "/invitations") return { invitations: [] };
    if (path === "/academic-years") {
      return {
        academicYears: [
          {
            id: "y1",
            institutionId,
            name: "2025/26",
            startDate: "2025-08-01",
            endDate: "2026-06-30",
            status: "active",
            createdAt: "2025-01-01T00:00:00Z",
            updatedAt: "2025-01-01T00:00:00Z",
          },
        ],
      };
    }
    throw new Error(`unexpected tenant call: ${path}`);
  },
}));

vi.mock("@/features/announcements", () => ({
  AnnouncementListPage: () => <div data-testid="announcement-list-page">AnnouncementListPage</div>,
  AnnouncementDetailPage: () => <div data-testid="announcement-detail-page">AnnouncementDetailPage</div>,
  AnnouncementManageListPage: () => <div data-testid="announcement-manage-list-page">AnnouncementManageListPage</div>,
  AnnouncementCreatePage: () => <div data-testid="announcement-create-page">AnnouncementCreatePage</div>,
  AnnouncementEditPage: () => <div data-testid="announcement-edit-page">AnnouncementEditPage</div>,
  AnnouncementManageDetailPage: () => <div data-testid="announcement-manage-detail-page">AnnouncementManageDetailPage</div>,
}));

vi.mock("@/features/audit-logs", () => ({
  AuditLogPage: () => <div data-testid="audit-log-page">AuditLogPage</div>,
}));

vi.mock("@/features/content", () => ({
  ContentStudentListPage: () => <h1>Learning materials test</h1>,
  ContentStudentDetailPage: () => <h1>Learning material test</h1>,
  ContentManageListPage: () => <h1>Manage materials test</h1>,
  ContentCreatePage: () => <h1>Create material test</h1>,
  ContentManageDetailPage: () => <h1>Manage material test</h1>,
}));

vi.mock("@/features/notifications", () => ({
  NotificationListPage: () => <h1>Notifications test</h1>,
}));

vi.mock("@/features/reports", () => ({
  ReportsPage: () => <h1>Reports test</h1>,
  StudentAttendanceReportPage: () => <h1>Own attendance report test</h1>,
}));

vi.mock("@/features/quick-services", () => ({
  QuickServicesPage: () => <h1>Quick services test</h1>,
}));

vi.mock("@/features/about", () => ({
  AboutPlatformPage: () => <h1>About Campus test</h1>,
}));

function renderApp(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function expectShell(): Promise<void> {
  await waitFor(
    () =>
      expect(
        screen.getAllByRole("button", { name: "Sign Out" }).length,
      ).toBeGreaterThan(0),
    { timeout: 4000 },
  );
  expect(document.querySelector("aside")).not.toBeNull();
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.isAuthenticated = true;
  state.isPlatformAdmin = true;
  state.permissions = ["academics.read", "users.manage"];
  state.roles = ["teacher"];
});

describe("Routing — one shared AppShell across authenticated routes", () => {
  it("serves reports at the top-level route", async () => {
    state.permissions = ["reports.read"];
    renderApp("/reports");
    expect(
      await screen.findByRole("heading", { name: "Reports test" }),
    ).toBeInTheDocument();
  });

  it("keeps the existing academic reports deep link working", async () => {
    state.permissions = ["academics.read", "reports.read"];
    renderApp("/academic/reports");
    expect(
      await screen.findByRole("heading", { name: "Reports test" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["/quick-services", "Quick services test"],
    ["/about", "About Campus test"],
  ])("serves utility route %s inside the shared shell", async (path, heading) => {
    renderApp(path);
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Sign Out" })).toHaveLength(1);
  });

  it("serves content with its own capability without requiring academics.read", async () => {
    state.permissions = ["content.read"];
    renderApp("/content?offering=example");
    expect(await screen.findByRole("heading", { name: "Learning materials test" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
  });

  it("serves content management and keeps its management permission gate", async () => {
    state.permissions = ["content.read", "content.manage"];
    const view = renderApp("/content/manage");
    expect(await screen.findByRole("heading", { name: "Manage materials test" })).toBeInTheDocument();
    view.unmount();
    state.permissions = ["content.read"];
    renderApp("/content/manage");
    expect(await screen.findByRole("heading", { name: /access denied/i })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Manage materials test" })).toBeNull();
  });

  it("serves notifications with its own capability without requiring academics.read", async () => {
    state.permissions = ["notifications.read"];
    renderApp("/notifications");
    expect(await screen.findByRole("heading", { name: "Notifications test" })).toBeInTheDocument();
  });

  it("Dashboard renders inside the AppShell", async () => {
    renderApp("/");
    await expectShell();
    // Dashboard is a lazy route chunk — wait for it after the shell appears.
    expect(
      await screen.findByRole(
        "heading",
        {
          level: 2,
          name: /welcome/i,
        },
        { timeout: 4000 },
      ),
    ).toBeTruthy();
  });

  it("Academic route renders inside the SAME AppShell", async () => {
    renderApp("/academic/years");
    await expectShell();
    await screen.findAllByText("2025/26", {}, { timeout: 4000 });
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("Admin Users renders inside the SAME AppShell", async () => {
    renderApp("/admin/users");
    await expectShell();
    await screen.findByText("User Provisioning", {}, { timeout: 4000 });
  });
});

describe("Routing — public flows stay OUTSIDE the AppShell", () => {
  beforeEach(() => {
    state.isAuthenticated = false;
  });

  it("login renders without the shell", () => {
    renderApp("/login");
    expect(screen.getByRole("heading", { name: /sign in/i })).toBeTruthy();
    expect(document.querySelector("aside")).toBeNull();
    expect(screen.queryByRole("button", { name: "Sign Out" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: /navigation menu/i }),
    ).toBeNull();
  });

  it("forgot-password renders without the shell", () => {
    renderApp("/forgot-password");
    expect(document.querySelector("aside")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /navigation menu/i }),
    ).toBeNull();
  });

  it("reset-password renders without the shell", () => {
    renderApp("/reset-password");
    expect(document.querySelector("aside")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /navigation menu/i }),
    ).toBeNull();
  });
});

describe("Authorization — academic route guard", () => {
  it("admin can access the academic subtree", async () => {
    renderApp("/academic/years");
    await screen.findAllByText("2025/26", {}, { timeout: 4000 });
  });

  it("teacher can access the academic subtree", async () => {
    state.permissions = ["academics.read"];
    renderApp("/academic/years");
    await screen.findAllByText("2025/26", {}, { timeout: 4000 });
  });

  it("student WITHOUT academics.read gets AccessDenied on direct URL", async () => {
    state.permissions = [];
    state.roles = [];
    renderApp("/academic/years");
    await expectShell();
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("unauthenticated user hitting an academic route lands on login", async () => {
    state.isAuthenticated = false;
    renderApp("/academic/years");
    await screen.findByRole(
      "heading",
      { name: /sign in/i },
      { timeout: 4000 },
    );
    expect(document.querySelector("aside")).toBeNull();
  });
});

describe("Navigation authorization — permission semantics only", () => {
  it("academic nav visible for teacher (has academics.read)", async () => {
    state.permissions = ["academics.read"];
    renderApp("/");
    await expectShell();
    await screen.findAllByRole(
      "link",
      { name: "Years" },
      { timeout: 4000 },
    );
  });

  it("academic nav hidden for student (no academics.read)", async () => {
    state.isPlatformAdmin = false;
    state.permissions = [];
    renderApp("/");
    await expectShell();
    await waitFor(
      () =>
        expect(screen.queryByRole("link", { name: "Years" })).toBeNull(),
      { timeout: 4000 },
    );
    expect(screen.queryByRole("link", { name: "Overview" })).toBeNull();
  });

  it("admin nav visible with users.manage", async () => {
    renderApp("/");
    await expectShell();
    await screen.findAllByRole(
      "link",
      { name: "Users" },
      { timeout: 4000 },
    );
  });

  it("admin nav hidden without users.manage", async () => {
    state.permissions = ["academics.read"];
    renderApp("/");
    await expectShell();
    await waitFor(
      () =>
        expect(screen.queryByRole("link", { name: "Users" })).toBeNull(),
      { timeout: 4000 },
    );
  });

  it("admin-only user gets Users nav but not Years", async () => {
    state.permissions = ["users.manage"];
    renderApp("/");
    await expectShell();
    await waitFor(
      () =>
        expect(screen.queryByRole("link", { name: "Years" })).toBeNull(),
      { timeout: 4000 },
    );
    expect(
      screen.getAllByRole("link", { name: "Users" }).length,
    ).toBeGreaterThan(0);
  });

  it("authorization uses permissions, never role names", async () => {
    state.permissions = ["academics.read"];
    state.roles = ["totally-unknown-role-name"];
    renderApp("/academic");
    await expectShell();
    await screen.findByRole(
      "heading",
      { name: /^academic$/i },
      { timeout: 4000 },
    );
  });
});

describe("Announcements routing", () => {
  beforeEach(() => {
    state.permissions = ["academics.read", "announcements.read", "announcements.manage"];
    state.roles = ["admin"];
  });

  it("1. /academic/announcements renders AnnouncementListPage", async () => {
    renderApp("/academic/announcements");
    await expectShell();
    await screen.findByTestId("announcement-list-page");
  });

  it("2. /academic/announcements/:id renders AnnouncementDetailPage", async () => {
    renderApp("/academic/announcements/a1");
    await expectShell();
    await screen.findByTestId("announcement-detail-page");
  });

  it("3. /academic/announcements/manage renders AnnouncementManageListPage", async () => {
    renderApp("/academic/announcements/manage");
    await expectShell();
    await screen.findByTestId("announcement-manage-list-page");
  });

  it("4. /academic/announcements/manage/new renders AnnouncementCreatePage", async () => {
    renderApp("/academic/announcements/manage/new");
    await expectShell();
    await screen.findByTestId("announcement-create-page");
  });

  it("5. /academic/announcements/manage/:id renders AnnouncementManageDetailPage", async () => {
    renderApp("/academic/announcements/manage/a1");
    await expectShell();
    await screen.findByTestId("announcement-manage-detail-page");
  });

  it("6. /academic/announcements/manage/:id/edit renders AnnouncementEditPage", async () => {
    renderApp("/academic/announcements/manage/a1/edit");
    await expectShell();
    await screen.findByTestId("announcement-edit-page");
  });

  it("7. announcements nav visible with announcements.manage, hidden without", async () => {
    const first = renderApp("/");
    await expectShell();
    await screen.findAllByRole("link", { name: "Announcements" });
    first.unmount();

    state.permissions = ["academics.read"];
    renderApp("/");
    await expectShell();
    await waitFor(
      () => expect(screen.queryByRole("link", { name: "Announcements" })).toBeNull(),
      { timeout: 4000 },
    );
  });
});

describe("Audit Log V1 routing and navigation — capability only", () => {
  beforeEach(() => {
    state.permissions = ["audit.read"];
    state.roles = ["custom-auditor"];
  });

  it("1. route registered: /admin/audit-logs renders AuditLogPage", async () => {
    renderApp("/admin/audit-logs");
    await expectShell();
    await screen.findByTestId("audit-log-page", {}, { timeout: 4000 });
  });

  it("2. nav shown with audit.read", async () => {
    renderApp("/");
    await expectShell();
    await screen.findAllByRole("link", { name: "Audit Logs" }, { timeout: 4000 });
  });

  it("3. nav hidden without audit.read", async () => {
    state.permissions = ["academics.read"];
    state.roles = ["teacher"];
    renderApp("/");
    await expectShell();
    await waitFor(
      () => expect(screen.queryByRole("link", { name: "Audit Logs" })).toBeNull(),
      { timeout: 4000 },
    );
  });

  it("4. custom capability access independent of role name", async () => {
    state.permissions = ["audit.read"];
    state.roles = ["not-a-system-role"];
    renderApp("/admin/audit-logs");
    await expectShell();
    await screen.findByTestId("audit-log-page", {}, { timeout: 4000 });
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
  });

  it("5. PermissionGuard denial without audit.read", async () => {
    state.permissions = ["users.manage"];
    state.roles = ["admin"];
    renderApp("/admin/audit-logs");
    await expectShell();
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByTestId("audit-log-page")).toBeNull();
  });
});

describe("Platform Admin V1 routing — global plane, NOT under /admin", () => {
  it("1. /platform renders the overview in the shell; non-admin gets AccessDenied", async () => {
    const first = renderApp("/platform");
    await expectShell();
    await screen.findByTestId("platform-admin-overview-page", {}, { timeout: 4000 });
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
    first.unmount();

    state.isPlatformAdmin = false;
    renderApp("/platform");
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByTestId("platform-admin-overview-page")).toBeNull();
  });

  it("2. /platform/administrators renders the administrators page", async () => {
    const first = renderApp("/platform/administrators");
    await expectShell();
    await screen.findByTestId("platform-administrators-page", {}, { timeout: 4000 });
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
    first.unmount();

    state.isPlatformAdmin = false;
    renderApp("/platform/administrators");
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByTestId("platform-administrators-page")).toBeNull();
  });

  it("3. /platform/institutions renders the institutions page", async () => {
    const first = renderApp("/platform/institutions");
    await expectShell();
    await screen.findByTestId("platform-institutions-page", {}, { timeout: 4000 });
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
    first.unmount();

    state.isPlatformAdmin = false;
    renderApp("/platform/institutions");
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByTestId("platform-institutions-page")).toBeNull();
  });

  it("4. /platform/institutions/:institutionId renders the detail page", async () => {
    const first = renderApp(
      "/platform/institutions/11111111-1111-1111-1111-111111111111",
    );
    await expectShell();
    await screen.findByTestId("platform-institution-detail-page", {}, { timeout: 4000 });
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
    first.unmount();

    state.isPlatformAdmin = false;
    renderApp(
      "/platform/institutions/11111111-1111-1111-1111-111111111111",
    );
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByTestId("platform-institution-detail-page")).toBeNull();
  });

  it("5. /platform/users renders the global user directory", async () => {
    const first = renderApp("/platform/users");
    await expectShell();
    await screen.findByTestId("platform-users-page", {}, { timeout: 4000 });
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
    first.unmount();

    state.isPlatformAdmin = false;
    renderApp("/platform/users");
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByTestId("platform-users-page")).toBeNull();
  });

  it("6. /platform/users/:applicationUserId renders the detail page", async () => {
    const first = renderApp(
      "/platform/users/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    );
    await expectShell();
    await screen.findByTestId("platform-user-detail-page", {}, { timeout: 4000 });
    expect(screen.queryByRole("heading", { name: /access denied/i })).toBeNull();
    first.unmount();

    state.isPlatformAdmin = false;
    renderApp("/platform/users/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(screen.queryByTestId("platform-user-detail-page")).toBeNull();
  });
});
