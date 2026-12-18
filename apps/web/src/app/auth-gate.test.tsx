import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { App } from "./App";

/**
 * Auth gate × lazy routes: protected content must not render (and its chunk
 * must not even be requested) while auth is still initializing, and the
 * authenticated shell must stay mounted while the route chunk loads.
 */

const state = vi.hoisted(() => ({
  isInitializing: true,
  isAuthenticated: false,
  dashboardLoads: 0,
  releaseDashboard: undefined as undefined | (() => void),
}));

vi.mock("@/features/dashboard", async () => {
  state.dashboardLoads += 1;
  await new Promise<void>((resolve) => {
    state.releaseDashboard = resolve;
  });
  return {
    DashboardPage: () => <div data-testid="dashboard-page">DashboardPage</div>,
  };
});

vi.mock("@/lib/auth-adapter", () => ({
  AuthProvider: ({ children }: { children: ReactNode }) => <>{children}</>,
  useAuth: () => ({
    session: null,
    supabaseUser: state.isAuthenticated ? { id: "user-1" } : null,
    isInitializing: state.isInitializing,
    isAuthenticated: state.isAuthenticated,
    isPasswordRecovery: false,
    login: vi.fn(),
    logout: vi.fn(),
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
        return {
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
        };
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
    if (path === "/me/authorization") {
      return {
        institutionId,
        membershipId: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
        roles: ["teacher"],
        permissions: ["academics.read"],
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

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  state.isInitializing = true;
  state.isAuthenticated = false;
});

describe("Auth gate × lazy route loading", () => {
  it("does not request the protected route chunk while auth is initializing", async () => {
    renderApp("/");

    await waitFor(() =>
      expect(screen.getByText("Loading…")).toBeTruthy(),
    );
    expect(screen.queryByTestId("dashboard-page")).toBeNull();
    expect(document.querySelector("aside")).toBeNull();
    expect(state.dashboardLoads).toBe(0);
  });

  it("redirects unauthenticated visitors to login without touching the chunk", async () => {
    state.isInitializing = false;

    renderApp("/");

    await waitFor(() =>
      expect(screen.getByRole("heading", { name: /sign in/i })).toBeTruthy(),
    );
    expect(screen.queryByTestId("dashboard-page")).toBeNull();
    expect(state.dashboardLoads).toBe(0);
  });

  it("keeps the shell mounted while the authenticated route chunk loads", async () => {
    state.isInitializing = false;
    state.isAuthenticated = true;

    renderApp("/");

    // Shell appears first; the route chunk is still held.
    await waitFor(() => expect(document.querySelector("aside")).not.toBeNull(), {
      timeout: 4000,
    });
    expect(screen.queryByTestId("dashboard-page")).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("route-loading")).toBeTruthy(),
    );
    expect(state.dashboardLoads).toBe(1);

    // Release the chunk → route content renders inside the SAME shell.
    state.releaseDashboard?.();
    expect(
      await screen.findByTestId("dashboard-page", {}, { timeout: 4000 }),
    ).toBeTruthy();
    expect(document.querySelector("aside")).not.toBeNull();
  });
});
