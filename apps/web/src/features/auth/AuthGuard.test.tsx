import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { AuthGuard, PublicGuard } from "./AuthGuard";

// ---------------------------------------------------------------------------
// Mock useAuth
// ---------------------------------------------------------------------------

const { mockUseAuth } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => mockUseAuth(),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderAuthGuard(initialEntries: string[] = ["/"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route
          path="/"
          element={
            <AuthGuard>
              <div>Protected Content</div>
            </AuthGuard>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

function renderPublicGuard(initialEntries: string[] = ["/login"]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicGuard>
              <div>Login Form</div>
            </PublicGuard>
          }
        />
        <Route path="/announcements/:id" element={<div>Announcement Detail</div>} />
        <Route path="/" element={<div>Home</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("AuthGuard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows loading state while initializing", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      isInitializing: true,
      session: null,
      supabaseUser: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    renderAuthGuard();

    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    expect(screen.queryByText("Protected Content")).not.toBeInTheDocument();
  });

  it("redirects to /login when unauthenticated", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      isInitializing: false,
      session: null,
      supabaseUser: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    renderAuthGuard();

    expect(screen.getByText("Login Page")).toBeInTheDocument();
    expect(screen.queryByText("Protected Content")).not.toBeInTheDocument();
  });

  it("renders children when authenticated", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      isInitializing: false,
      session: { access_token: "token" },
      supabaseUser: { id: "user-1" },
      login: vi.fn(),
      logout: vi.fn(),
    });

    renderAuthGuard();

    expect(screen.getByText("Protected Content")).toBeInTheDocument();
  });
});

describe("PublicGuard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows loading state while initializing", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      isInitializing: true,
      session: null,
      supabaseUser: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    renderPublicGuard();

    expect(screen.getByText(/loading/i)).toBeInTheDocument();
    expect(screen.queryByText("Login Form")).not.toBeInTheDocument();
  });

  it("renders children when unauthenticated", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: false,
      isInitializing: false,
      session: null,
      supabaseUser: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    renderPublicGuard();

    expect(screen.getByText("Login Form")).toBeInTheDocument();
  });

  it("returns to a safe requested route after authentication", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      isInitializing: false,
      session: { access_token: "token" },
      supabaseUser: { id: "user-1" },
      login: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/login",
            state: { from: { pathname: "/announcements/notice-1" } },
          },
        ]}
      >
        <Routes>
          <Route
            path="/login"
            element={
              <PublicGuard>
                <div>Login Form</div>
              </PublicGuard>
            }
          />
          <Route path="/announcements/:id" element={<div>Announcement Detail</div>} />
          <Route path="/" element={<div>Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText("Login Form")).not.toBeInTheDocument();
    expect(screen.getByText("Announcement Detail")).toBeInTheDocument();
  });

  it("preserves the native deep-link fallback marker through authentication", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      isInitializing: false,
      session: { access_token: "token" },
      supabaseUser: { id: "user-1" },
      login: vi.fn(),
      logout: vi.fn(),
    });

    function Destination(): React.JSX.Element {
      const location = useLocation();
      return (
        <output data-testid="destination">
          {location.pathname}|
          {String(
            (location.state as { nativeDeepLinkFallback?: boolean } | null)
              ?.nativeDeepLinkFallback ?? false,
          )}
        </output>
      );
    }

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/login",
            state: {
              from: { pathname: "/announcements/notice-1" },
              nativeDeepLinkFallback: true,
            },
          },
        ]}
      >
        <Routes>
          <Route
            path="/login"
            element={
              <PublicGuard>
                <div>Login Form</div>
              </PublicGuard>
            }
          />
          <Route path="/announcements/:id" element={<Destination />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("destination")).toHaveTextContent(
      "/announcements/notice-1|true",
    );
  });

  it("falls back to home instead of following an external return URL", () => {
    mockUseAuth.mockReturnValue({
      isAuthenticated: true,
      isInitializing: false,
      session: { access_token: "token" },
      supabaseUser: { id: "user-1" },
      login: vi.fn(),
      logout: vi.fn(),
    });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/login",
            state: { from: { pathname: "https://evil.example" } },
          },
        ]}
      >
        <Routes>
          <Route
            path="/login"
            element={
              <PublicGuard>
                <div>Login Form</div>
              </PublicGuard>
            }
          />
          <Route path="/" element={<div>Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.queryByText("Login Form")).not.toBeInTheDocument();
    expect(screen.getByText("Home")).toBeInTheDocument();
  });
});
