import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, waitFor, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { App } from "./App";
import { persistSelectedInstitution } from "@/lib/institution-storage";
import { registerNativeLeaveGuard } from "@/lib/native-navigation-state";

// ---------------------------------------------------------------------------
// Controlled mock state
// ---------------------------------------------------------------------------

const state = vi.hoisted(() => ({
  isAuthenticated: true,
  userId: "user-1",
  isPlatformAdmin: true,
  permissions: ["academics.read", "users.manage"] as string[],
  enabledFeatures: [] as string[],
  permissionsByInstitution: {} as Record<string, string[]>,
  logout: vi.fn(),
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

const api = vi.hoisted(() => ({
  tenant: [] as Array<{ path: string; institutionId: string }>,
}));

vi.mock("@/lib/auth-adapter", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({
    session: null,
    supabaseUser: { id: state.userId },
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
      email: "teacher@test.example",
      displayName: "Teacher",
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
      throw new Error(`unexpected apiClient call: ${path}`);
    },
  };
});

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: async (path: string, institutionId: string) => {
    api.tenant.push({ path, institutionId });
    if (path === "/me/authorization") {
      const permissions =
        state.permissionsByInstitution[institutionId] ?? state.permissions;
      return {
        institutionId,
        membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        roles: [],
        permissions: [...permissions],
        enabledFeatures: [...state.enabledFeatures],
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
    if (path === `/academic-years/y1`) {
      return {
        id: "y1",
        institutionId,
        name: "2025/26",
        startDate: "2025-08-01",
        endDate: "2026-06-30",
        status: "active",
        createdAt: "2025-01-01T00:00:00Z",
        updatedAt: "2025-01-01T00:00:00Z",
      };
    }
    throw new Error(`unexpected tenant call: ${path}`);
  },
}));

function renderAppAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return {
    queryClient,
    ...render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <App />
          <RouteProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    ),
  };
}

function RouteProbe(): React.JSX.Element {
  const location = useLocation();
  return <output data-testid="route-probe">{location.pathname}</output>;
}

async function openDrawer(user: ReturnType<typeof userEvent.setup>) {
  const hamburger = await screen.findByRole("button", {
    name: /open navigation menu/i,
  });
  await user.click(hamburger);
  return await screen.findByRole("dialog", { name: /navigation menu/i });
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.isAuthenticated = true;
  state.userId = "user-1";
  state.isPlatformAdmin = false;
  state.permissions = ["academics.read", "users.manage"];
  state.enabledFeatures = [];
  state.permissionsByInstitution = {};
  state.logout = vi.fn();
  config.institutions = [
    {
      id: "11111111-1111-1111-1111-111111111111",
      name: "Alpha Academy",
      slug: "alpha",
      membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
      membershipStatus: "active",
      institutionStatus: "active",
      selectable: true,
    },
  ];
  api.tenant = [];
});

describe("AppShell â€” global utilities on every authenticated route", () => {
  const routes = ["/", "/academic", "/admin/users"];

  it.each(routes)(
    "InstitutionSelector is visible on %p inside the shell",
    async (route) => {
      renderAppAt(route);
      await waitFor(() =>
        expect(screen.getAllByText("Alpha Academy").length).toBeGreaterThan(0),
      );
      expect(document.querySelector("aside")).not.toBeNull();
    },
  );

  it.each(routes)("Sign Out is visible on %p inside the shell", async (route) => {
    renderAppAt(route);
    await screen.findAllByRole("button", { name: "Sign Out" });
    expect(screen.getAllByRole("button", { name: "Sign Out" }).length).toBe(1);
  });

  it("Sign Out invokes the existing useAuth().logout() mechanism", async () => {
    const user = userEvent.setup();
    renderAppAt("/");
    const signOut = await screen.findByRole("button", { name: "Sign Out" });
    await user.click(signOut);
    expect(state.logout).toHaveBeenCalledTimes(1);
  });

  it("exposes the notifications destination only when authorized", async () => {
    state.permissions = ["notifications.read"];
    renderAppAt("/");
    await waitFor(() => {
      expect(
        screen.getAllByRole("link", { name: "Notifications" }).some(
          (link) => link.getAttribute("href") === "/notifications",
        ),
      ).toBe(true);
    });
  });
});

describe("AppShell â€” mobile drawer behavior", () => {
  it("shows only permission-derived destinations in the mobile tab bar", async () => {
    renderAppAt("/");
    const tabs = await screen.findByTestId("mobile-bottom-navigation");
    expect(within(tabs).getByRole("link", { name: "Dashboard" }).getAttribute("href")).toBe("/");
    expect(within(tabs).queryByRole("link", { name: "Timetable" })).toBeNull();
    expect(within(tabs).queryByRole("link", { name: "Assignments" })).toBeNull();
    expect(within(tabs).getByRole("button", { name: /open full navigation menu/i })).toBeTruthy();
  });

  it("reserves the measured mobile navigation height and clears it on unmount", async () => {
    const originalResizeObserver = globalThis.ResizeObserver;
    let measuredHeight = 76;
    let notifyResize: (() => void) | undefined;

    class MockResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        notifyResize = () =>
          callback([], this as unknown as ResizeObserver);
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    }

    vi.stubGlobal("ResizeObserver", MockResizeObserver);
    const originalGetBoundingClientRect =
      HTMLElement.prototype.getBoundingClientRect;
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains("app-mobile-tabs")) {
          return {
            x: 0,
            y: 0,
            width: 320,
            height: measuredHeight,
            top: 0,
            right: 320,
            bottom: measuredHeight,
            left: 0,
            toJSON: () => ({}),
          } as DOMRect;
        }
        return originalGetBoundingClientRect.call(this);
      });

    try {
      const { unmount } = renderAppAt("/");
      const main = await screen.findByRole("main");
      expect(main.style.getPropertyValue("--app-mobile-tabs-reserved-height")).toBe("76px");

      measuredHeight = 112;
      act(() => notifyResize?.());
      expect(main.style.getPropertyValue("--app-mobile-tabs-reserved-height")).toBe("112px");

      unmount();
      expect(main.style.getPropertyValue("--app-mobile-tabs-reserved-height")).toBe("");
    } finally {
      rectSpy.mockRestore();
      if (originalResizeObserver) {
        vi.stubGlobal("ResizeObserver", originalResizeObserver);
      } else {
        vi.unstubAllGlobals();
      }
    }
  });

  it("opens the existing navigation drawer from the More tab", async () => {
    const user = userEvent.setup();
    renderAppAt("/");
    await user.click(
      await screen.findByRole("button", { name: /open full navigation menu/i }),
    );
    const drawer = await screen.findByRole("dialog", { name: /navigation menu/i });
    expect(within(drawer).getByRole("link", { name: "Dashboard" })).toBeTruthy();
  });

  it("drawer opens and contains navigation, InstitutionSelector and Sign Out", async () => {
    const user = userEvent.setup();
    renderAppAt("/");

    const drawer = await openDrawer(user);

    // Navigation present
    expect(within(drawer).getByRole("link", { name: "Dashboard" })).toBeTruthy();
    // InstitutionSelector present inside drawer
    expect(within(drawer).getByText("Institution")).toBeTruthy();
    // Sign Out present inside drawer
    expect(
      within(drawer).getByRole("button", { name: "Sign Out" }),
    ).toBeTruthy();

    // Accessible wiring
    const hamburger = document.querySelector(
      'button[aria-controls="mobile-nav"]',
    ) as HTMLButtonElement | null;
    expect(hamburger).not.toBeNull();
    expect(hamburger?.getAttribute("aria-expanded")).toBe("true");
    expect(hamburger?.getAttribute("aria-controls")).toBe("mobile-nav");
    expect(drawer.id).toBe("mobile-nav");
  });

  it("provides a skip link to the single, focusable main landmark", async () => {
    renderAppAt("/");
    const skipLink = await screen.findByRole("link", {
      name: "Skip to main content",
    });
    expect(skipLink).toHaveAttribute("href", "#main-content");
    const main = document.getElementById("main-content");
    expect(main?.tagName).toBe("MAIN");
    expect(main).toHaveAttribute("tabindex", "-1");
    expect(document.querySelectorAll("main")).toHaveLength(1);
  });

  it("isolates the background and traps keyboard focus inside the drawer", async () => {
    const user = userEvent.setup();
    renderAppAt("/");
    const drawer = await openDrawer(user);
    const closeButton = within(drawer).getByRole("button", { name: "Close" });
    const last = within(drawer).getByRole("button", { name: "Sign Out" });
    const shellContent = document.querySelector(
      ".app-shell-content",
    ) as HTMLElement;

    expect(document.activeElement).toBe(closeButton);
    expect(shellContent.inert).toBe(true);
    expect(shellContent).toHaveAttribute("aria-hidden", "true");

    fireEvent.keyDown(closeButton, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);
    fireEvent.keyDown(last, { key: "Tab" });
    expect(document.activeElement).toBe(closeButton);
  });

  it("moves focus to main after a pushed route change", async () => {
    const user = userEvent.setup();
    state.permissions = ["users.manage"];
    renderAppAt("/");
    const sidebar = await waitFor(() => {
      const element = document.querySelector(".app-sidebar");
      expect(element).not.toBeNull();
      return element as HTMLElement;
    });
    await user.click(
      await within(sidebar).findByRole("link", { name: "Users" }),
    );

    await waitFor(() =>
      expect(document.activeElement).toBe(
        document.getElementById("main-content"),
      ),
    );
  });

  it("anchors desktop sidebar and mobile drawer to logical inline-start", async () => {
    const user = userEvent.setup();
    renderAppAt("/");

    const sidebar = await waitFor(() => {
      const element = document.querySelector(".app-sidebar");
      expect(element).not.toBeNull();
      return element as HTMLElement;
    });
    expect(sidebar.classList.contains("start-0")).toBe(true);
    expect(sidebar.classList.contains("border-e")).toBe(true);

    const drawer = await openDrawer(user);
    expect(drawer.classList.contains("start-0")).toBe(true);
  });

  it("Escape closes the drawer", async () => {
    const user = userEvent.setup();
    renderAppAt("/");
    await openDrawer(user);

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).toBeNull(),
    );
  });

  it("backdrop click closes the drawer", async () => {
    const user = userEvent.setup();
    renderAppAt("/");
    await openDrawer(user);

    fireEvent.click(screen.getByTestId("drawer-backdrop"));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).toBeNull(),
    );
  });

  it("closing the drawer returns focus to the hamburger", async () => {
    const user = userEvent.setup();
    renderAppAt("/");
    const drawer = await openDrawer(user);

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /open navigation menu/i }),
    );
    void drawer;
  });

  it("hamburger exposes aria-expanded=false while closed", async () => {
    renderAppAt("/");
    const hamburger = await screen.findByRole("button", {
      name: /open navigation menu/i,
    });
    expect(hamburger.getAttribute("aria-expanded")).toBe("false");
    expect(hamburger.getAttribute("aria-controls")).toBe("mobile-nav");
  });
});

describe("AppShell â€” institution switching preserves shell and re-keys queries", () => {
  it("switching institution keeps the shell mounted and issues requests for the new tenant", async () => {
    config.institutions.push({
      id: "22222222-2222-2222-2222-222222222222",
      name: "Beta Institute",
      slug: "beta",
      membershipId: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",
      membershipStatus: "active",
      institutionStatus: "active",
      selectable: true,
    });
    state.permissionsByInstitution = {
      "11111111-1111-1111-1111-111111111111": [
        "academics.read",
        "users.manage",
      ],
      "22222222-2222-2222-2222-222222222222": ["academics.read"],
    };
    persistSelectedInstitution("user-1", "11111111-1111-1111-1111-111111111111");

    const user = userEvent.setup();
    renderAppAt("/academic/years");

    // First tenant loads
    await waitFor(
      () =>
        expect(
          api.tenant.some(
            (c) =>
              c.path === "/academic-years" && c.institutionId === "11111111-1111-1111-1111-111111111111",
          ),
        ).toBe(true),
      { timeout: 4000 },
    );
    await screen.findAllByText("2025/26");
    const sidebar = document.querySelector("aside");
    expect(sidebar).not.toBeNull();
    expect(
      within(sidebar as HTMLElement).getByRole("link", { name: "Users" }),
    ).toBeTruthy();

    // Switch institution via the selector
    const select = screen.getByLabelText(/select institution/i);
    state.permissions = ["academics.read"];
    await user.selectOptions(select, "22222222-2222-2222-2222-222222222222");

    // Shell persists â€” sidebar + Sign Out still present
    expect(document.querySelector("aside")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: "Sign Out" }).length).toBe(1);

    // New tenant academic request fired under new key dimension.
    // Authorization re-resolves for the new tenant first (fail-closed),
    // so allow generous time for the academic query to fire again.
    await waitFor(
      () =>
        expect(
          api.tenant.some(
            (c) =>
              c.path === "/academic-years" && c.institutionId === "22222222-2222-2222-2222-222222222222",
          ),
        ).toBe(true),
      { timeout: 4000 },
    );
    await screen.findAllByText("2025/26");
    await waitFor(() => {
      const currentSidebar = document.querySelector("aside");
      expect(currentSidebar).not.toBeNull();
      expect(
        within(currentSidebar as HTMLElement).queryByRole("link", {
          name: "Users",
        }),
      ).toBeNull();
    });
  });
});

describe("AppShell - tenant and global navigation context", () => {
  it("keeps an active assessment attempt in place when shell navigation is declined", async () => {
    state.permissions = ["assessments.read", "academics.read"];
    const path = "/assessments/assessment-1/attempt/attempt-1";
    renderAppAt(path);
    const brandLink = await screen.findByRole("link", { name: "Alpha Academy" });
    const leaveCheck = vi.fn(async () => false);
    const unregister = registerNativeLeaveGuard(
      Symbol("active-attempt-test"),
      leaveCheck,
    );

    fireEvent.click(brandLink);
    await waitFor(() => expect(leaveCheck).toHaveBeenCalledOnce());
    expect(screen.getByTestId("route-probe")).toHaveTextContent(path);
    unregister();
  });

  it("uses the same leave guard for destinations in the mobile drawer", async () => {
    state.permissions = ["assessments.read", "academics.read"];
    const path = "/assessments/assessment-1/attempt/attempt-1";
    renderAppAt(path);
    const user = userEvent.setup();
    const drawer = await openDrawer(user);
    const yearsLink = within(drawer).getByRole("link", { name: "Years" });
    const leaveCheck = vi.fn(() => false);
    const unregister = registerNativeLeaveGuard(
      Symbol("active-attempt-mobile-drawer"),
      leaveCheck,
    );

    await user.click(yearsLink);

    expect(leaveCheck).toHaveBeenCalledOnce();
    expect(screen.getByTestId("route-probe")).toHaveTextContent(path);
    unregister();
  });

  it("drops a delayed shell navigation after the account changes", async () => {
    state.permissions = ["assessments.read", "academics.read"];
    const path = "/assessments/assessment-1/attempt/attempt-1";
    const view = renderAppAt(path);
    const brandLink = await screen.findByRole("link", { name: "Alpha Academy" });
    let resolveLeave!: (allowed: boolean) => void;
    const leaveCheck = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveLeave = resolve;
        }),
    );
    const unregister = registerNativeLeaveGuard(
      Symbol("delayed-shell-identity-change"),
      leaveCheck,
    );

    fireEvent.click(brandLink);
    await waitFor(() => expect(leaveCheck).toHaveBeenCalledOnce());

    state.userId = "user-2";
    view.rerender(
      <QueryClientProvider client={view.queryClient}>
        <MemoryRouter initialEntries={[path]}>
          <App />
          <RouteProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await act(async () => {
      resolveLeave(true);
    });

    expect(screen.getByTestId("route-probe")).toHaveTextContent(path);
    unregister();
  });

  it("removes a tenant destination after the server authorization is revoked", async () => {
    state.permissions = ["academics.read", "users.manage"];
    const { queryClient } = renderAppAt("/");

    await screen.findAllByRole("link", { name: "Users" });
    const initialSidebar = document.querySelector("aside");
    expect(initialSidebar).not.toBeNull();
    await within(initialSidebar as HTMLElement).findByRole("link", {
      name: "Users",
    });
    state.permissions = ["academics.read"];
    await act(async () => {
      await queryClient.invalidateQueries({ queryKey: ["authorization"] });
    });

    await waitFor(() => {
      const currentSidebar = document.querySelector("aside");
      expect(currentSidebar).not.toBeNull();
      expect(
        within(currentSidebar as HTMLElement).queryByRole("link", {
          name: "Users",
        }),
      ).toBeNull();
    });
  });

  it("shows only the global plane for a platform administrator without a tenant", async () => {
    state.isPlatformAdmin = true;
    state.permissions = [];
    config.institutions = [];
    renderAppAt("/platform");

    await screen.findByRole("link", { name: "Institutions" });
    const sidebar = document.querySelector("aside");
    expect(sidebar).not.toBeNull();
    expect(
      await within(sidebar as HTMLElement).findByRole("link", {
        name: "Institutions",
      }),
    ).toHaveAttribute("href", "/platform/institutions");
    expect(
      within(sidebar as HTMLElement).queryByRole("link", { name: "Dashboard" }),
    ).toBeNull();
    expect(
      within(sidebar as HTMLElement).queryByRole("link", { name: "Academic" }),
    ).toBeNull();
  });

  it("updates the browser title from the localized active page heading", async () => {
    renderAppAt("/");
    const heading = await screen.findByRole("heading", { level: 1 });
    await waitFor(() => {
      expect(document.title).toContain(heading.textContent?.trim() ?? "");
      expect(document.title).toContain("Campus Education Platform");
    });
  });
});

describe("AppShell - Platform Admin navigation visibility", () => {
  it("1. Platform group label renders for a platform administrator", async () => {
    state.isPlatformAdmin = true;
    renderAppAt("/");
    expect(
      await screen.findByText("Platform", {}, { timeout: 4000 }),
    ).toBeTruthy();
  });

  it("2. Platform Administrators link renders with the frozen route", async () => {
    state.isPlatformAdmin = true;
    renderAppAt("/");
    const link = await screen.findByRole(
      "link",
      { name: "Platform Administrators" },
      { timeout: 4000 },
    );
    expect(link).toHaveAttribute("href", "/platform/administrators");
  });

  it("3. Institutions link renders with the frozen route", async () => {
    state.isPlatformAdmin = true;
    renderAppAt("/");
    const link = await screen.findByRole(
      "link",
      { name: "Institutions" },
      { timeout: 4000 },
    );
    expect(link).toHaveAttribute("href", "/platform/institutions");
  });

  it("4. visibility comes from platform authorization, never users.manage", async () => {
    state.isPlatformAdmin = true;
    // Tenant RBAC without users.manage: the Admin group must stay hidden
    // while the Platform group is still revealed by platform authorization.
    state.permissions = ["academics.read"];
    const first = renderAppAt("/");
    await first.findByRole(
      "link",
      { name: "Platform Administrators" },
      { timeout: 4000 },
    );
    expect(screen.getByText("Platform")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Users" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Audit Logs" })).toBeNull();
    first.unmount();

    // Fail closed: a tenant admin WITH users.manage who is not a platform
    // administrator still gets no Platform group.
    state.isPlatformAdmin = false;
    state.permissions = ["academics.read", "users.manage"];
    renderAppAt("/");
    await waitFor(
      () =>
        expect(
          screen.queryByRole("link", { name: "Platform Administrators" }),
        ).toBeNull(),
      { timeout: 4000 },
    );
    expect(screen.queryByText("Platform")).toBeNull();
    expect(
      (
        await screen.findAllByRole(
          "link",
          { name: "Users" },
          { timeout: 4000 },
        )
      ).length,
    ).toBeGreaterThan(0);
  });

  it("5. Platform Users link renders with the frozen directory route", async () => {
    state.isPlatformAdmin = true;
    renderAppAt("/");
    const link = await screen.findByRole(
      "link",
      { name: "Platform Users" },
      { timeout: 4000 },
    );
    expect(link).toHaveAttribute("href", "/platform/users");
    // The tenant Users entry keeps its own name and route — the platform
    // directory link must not be mistaken for it.
    expect(screen.queryByRole("link", { name: "Platform Users" })).toBeTruthy();
  });
});
