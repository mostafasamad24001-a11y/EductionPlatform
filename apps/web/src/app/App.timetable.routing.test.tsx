import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { App } from "./App";

const state = vi.hoisted(() => ({
  isAuthenticated: true,
  permissions: ["academics.read", "users.manage", "timetable.read"] as string[],
  roles: ["teacher"] as string[],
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
  const actual = await importOriginal<typeof import("@/lib/api-client")>();
  return {
    ...actual,
    apiClient: async (path: string) => {
      if (path === "/me/institutions") {
        return { institutions: config.institutions };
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
      };
    }
    if (path === "/invitations") return { invitations: [] };
    if (path.startsWith("/scheduled-sessions")) {
      return {
        scheduledSessions: [],
        limit: 200,
        offset: 0,
        hasMore: false,
      };
    }
    throw new Error(`unexpected tenant call: ${path}`);
  },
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
  state.permissions = ["academics.read", "users.manage", "timetable.read"];
  state.roles = ["teacher"];
});

describe("Routing — /timetable lives OUTSIDE the academics.read subtree", () => {
  it("renders the Timetable page inside the shared AppShell", async () => {
    renderApp("/timetable");
    await expectShell();
    await screen.findByRole(
      "heading",
      { level: 1, name: /timetable/i },
      { timeout: 4000 },
    );
    expect(
      screen.getByRole("heading", { level: 1, name: /timetable/i }),
    ).toBeTruthy();
  });

  it("nav 'Timetable' is visible when timetable.read is granted", async () => {
    renderApp("/");
    await expectShell();
    await screen.findAllByRole(
      "link",
      { name: "Timetable" },
      { timeout: 4000 },
    );
  });

  it("nav 'Timetable' hidden and direct URL AccessDenied without timetable.read", async () => {
    state.permissions = ["academics.read"];
    const { unmount } = renderApp("/");
    await expectShell();
    await waitFor(
      () => expect(screen.queryByRole("link", { name: "Timetable" })).toBeNull(),
      { timeout: 4000 },
    );
    unmount();

    renderApp("/timetable");
    await expectShell();
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
    expect(
      screen.queryByRole("heading", { level: 1, name: /timetable/i }),
    ).toBeNull();
  });

  it("timetable.read alone does NOT grant the academic subtree, and vice versa", async () => {
    state.permissions = ["timetable.read"];
    renderApp("/academic/years");
    await expectShell();
    await screen.findByRole(
      "heading",
      { name: /access denied/i },
      { timeout: 4000 },
    );
  });

  it("unauthenticated user hitting /timetable lands on login", async () => {
    state.isAuthenticated = false;
    state.permissions = ["timetable.read"];
    renderApp("/timetable");
    await screen.findByRole(
      "heading",
      { name: /sign in/i },
      { timeout: 4000 },
    );
    expect(document.querySelector("aside")).toBeNull();
  });
});
