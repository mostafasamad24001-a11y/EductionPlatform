import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { RecoveryGuard } from "./RecoveryGuard";

// ---------------------------------------------------------------------------
// Mock useAuth
// ---------------------------------------------------------------------------

const { mockUseAuth, mockLogout } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockLogout: vi.fn(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: (...args: unknown[]) => mockUseAuth(...args),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderGuard(
  overrides: Partial<ReturnType<typeof mockUseAuth>> = {},
) {
  const defaults = {
    isAuthenticated: false,
    isInitializing: false,
    isPasswordRecovery: false,
    session: null,
    supabaseUser: null,
    login: vi.fn(),
    logout: mockLogout,
  };
  mockUseAuth.mockReturnValue({ ...defaults, ...overrides });

  return render(
    <MemoryRouter initialEntries={["/reset-password"]}>
      <Routes>
        <Route
          path="/reset-password"
          element={
            <RecoveryGuard>
              <div>RECOVERY CHILDREN</div>
            </RecoveryGuard>
          }
        />
        <Route path="/" element={<div>HOME</div>} />
        <Route
          path="/forgot-password"
          element={<div>FORGOT PASSWORD</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("RecoveryGuard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLogout.mockResolvedValue(undefined);
    try {
      sessionStorage.clear();
    } catch {
      // jsdom may not have sessionStorage
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // INITIALIZING
  // -----------------------------------------------------------------------

  it("shows spinner during initialization", () => {
    renderGuard({ isInitializing: true });
    expect(screen.getByText(/verifying recovery link/i)).toBeTruthy();
  });

  // -----------------------------------------------------------------------
  // ACTIVE_RECOVERY
  // -----------------------------------------------------------------------

  it("renders children when isPasswordRecovery is true", () => {
    renderGuard({ isPasswordRecovery: true });
    expect(screen.getByText("RECOVERY CHILDREN")).toBeTruthy();
  });

  it("does not redirect when isPasswordRecovery is true", () => {
    renderGuard({ isPasswordRecovery: true });
    expect(screen.queryByText("HOME")).toBeNull();
    expect(screen.queryByText("FORGOT PASSWORD")).toBeNull();
  });

  it("does NOT mount normal app dependencies during active recovery", () => {
    // Prove children render without InstitutionProvider, useMeBootstrap, etc.
    // RecoveryGuard renders children directly — no AuthGuard wrapper, no
    // AuthenticatedApp, no InstitutionProvider above it.
    renderGuard({ isPasswordRecovery: true, isAuthenticated: true });
    expect(screen.getByText("RECOVERY CHILDREN")).toBeTruthy();
    expect(screen.queryByText("HOME")).toBeNull();
    expect(screen.queryByText("FORGOT PASSWORD")).toBeNull();
  });

  // -----------------------------------------------------------------------
  // STALE_RECOVERY
  // -----------------------------------------------------------------------

  it("redirects to /forgot-password when stale recovery detected", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom may not have sessionStorage
    }
    renderGuard({ isAuthenticated: true, isPasswordRecovery: false });

    await waitFor(() => {
      expect(screen.getByText("FORGOT PASSWORD")).toBeTruthy();
    });
  });

  it("calls logout during stale recovery cleanup", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom may not have sessionStorage
    }
    renderGuard({ isAuthenticated: true, isPasswordRecovery: false });

    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalled();
    });
  });

  it("clears sessionStorage marker during stale recovery cleanup", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom may not have sessionStorage
    }
    renderGuard({ isAuthenticated: true, isPasswordRecovery: false });

    await waitFor(() => {
      expect(sessionStorage.getItem("education-template:recovery-pending")).toBeNull();
    });
  });

  // -----------------------------------------------------------------------
  // ORDINARY_SESSION
  // -----------------------------------------------------------------------

  it("redirects to / when ordinary session with no recovery", () => {
    renderGuard({ isAuthenticated: true, isPasswordRecovery: false });
    expect(screen.getByText("HOME")).toBeTruthy();
  });

  it("does not sign out on ordinary session redirect", () => {
    renderGuard({
      isAuthenticated: true,
      isPasswordRecovery: false,
    });
    expect(mockLogout).not.toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // INVALID_RECOVERY
  // -----------------------------------------------------------------------

  it("redirects to /forgot-password when no session and no recovery", () => {
    renderGuard({ isAuthenticated: false, isPasswordRecovery: false });
    expect(screen.getByText("FORGOT PASSWORD")).toBeTruthy();
  });

  // -----------------------------------------------------------------------
  // Children pass-through
  // -----------------------------------------------------------------------

  it("renders children content when active recovery", () => {
    renderGuard({ isPasswordRecovery: true, isAuthenticated: true });
    expect(screen.getByText("RECOVERY CHILDREN")).toBeTruthy();
  });
});
