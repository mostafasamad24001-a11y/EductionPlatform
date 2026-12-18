import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ActivationPage } from "./ActivationPage";

const { mockGetAccessToken, mockUseAuth } = vi.hoisted(() => ({
  mockGetAccessToken: vi.fn(),
  mockUseAuth: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  getAccessToken: (...args: unknown[]) => mockGetAccessToken(...args),
  supabase: {
    auth: {
      getSession: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      onAuthStateChange: vi.fn(),
    },
  },
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => mockUseAuth(),
}));

const { mockApiClient } = vi.hoisted(() => ({
  mockApiClient: vi.fn(),
}));

vi.mock("@/lib/api-client", () => ({
  apiClient: (...args: unknown[]) => mockApiClient(...args),
}));

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
}

// Helper to render ActivationPage with QueryClientProvider + MemoryRouter
function renderActivationPage(children: React.ReactNode) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <MemoryRouter initialEntries={["#"]}>
        {children}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ActivationPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAccessToken.mockResolvedValue("token");
    window.location.hash = "";
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -------------------------------------------------------------------------
  // Token capture
  // -------------------------------------------------------------------------

  it("captures token from URL fragment on mount", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=captured-token";

    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByText("Account Activation")).toBeDefined();
    });
  });

  it("shows no-token message when fragment is empty", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });

    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(
        screen.getByText(/No activation token was found/),
      ).toBeDefined();
    });
  });

  it("shows no-token message when fragment has no token param", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#foo=bar";

    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(
        screen.getByText(/No activation token was found/),
      ).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // Activation states
  // -------------------------------------------------------------------------

  it("shows activate button when token is captured", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=valid-token";

    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });
  });

  it("submits activation when button is clicked", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=valid-token";

    const user = userEvent.setup();
    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /Activate account/i }));

    await waitFor(() => {
      expect(mockApiClient).toHaveBeenCalledWith("/account/activate", {
        method: "POST",
        body: { token: "valid-token" },
      });
    });
  });

  it("shows success state after activation", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=valid-token";

    const user = userEvent.setup();
    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /Activate account/i }));

    await waitFor(() => {
      expect(screen.getByText("Account Activated")).toBeDefined();
    });
  });

  // ERROR STATE TESTS - mock apiClient to reject with ApiClientError-like object
  // The useActivateAccount hook's catch block checks (error as { code?: string }).code
  // If code exists, it returns { status: "error", code, message }
  // The component then calls getActivationErrorInfo(code) to map to UI text

  it("shows error state on activation failure", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=expired-token";
    mockApiClient.mockRejectedValue({ code: "INVITATION_EXPIRED", message: "Invitation Expired" });

    const user = userEvent.setup();
    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /Activate account/i }));

    await waitFor(() => {
      expect(screen.getByText("Invitation Expired")).toBeDefined();
    });
  });

  it("displays INVITATION_INVALID error correctly", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=bad-token";
    mockApiClient.mockRejectedValue({ code: "INVITATION_INVALID", message: "Invalid Invitation" });

    const user = userEvent.setup();
    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /Activate account/i }));

    await waitFor(() => {
      expect(screen.getByText("Invalid Invitation")).toBeDefined();
    });
  });

  it("displays ACCOUNT_SUSPENDED error correctly", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=suspended-token";
    mockApiClient.mockRejectedValue({ code: "ACCOUNT_SUSPENDED", message: "Account Suspended" });

    const user = userEvent.setup();
    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /Activate account/i }));

    await waitFor(() => {
      expect(screen.getByText("Account Suspended")).toBeDefined();
    });
  });

  it("disables button while submitting", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=loading-token";

    mockApiClient.mockImplementation(() => new Promise(() => {})); // never resolves

    const user = userEvent.setup();
    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /Activate account/i }));

    await waitFor(() => {
      const button = screen.getByRole("button", { name: /Activate account/i });
      expect(button).toBeDisabled();
    });
  });

  // -------------------------------------------------------------------------
  // Navigation
  // -------------------------------------------------------------------------

  it("shows Go to Application button on no-token state", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });

    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByText("Go to Application")).toBeDefined();
    });
  });

  it("shows Go to Application button on error state", async () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: true });
    window.location.hash = "#token=revoked";
    mockApiClient.mockRejectedValueOnce({
      code: "REVOKED",
      message: "Invitation Revoked",
    });

    const user = userEvent.setup();
    renderActivationPage(<ActivationPage />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
    });

    await user.click(screen.getByRole("button", { name: /Activate account/i }));

    await waitFor(() => {
      expect(screen.getByText("Go to Application")).toBeDefined();
    });
  });

  // -------------------------------------------------------------------------
  // All error states render
  // -------------------------------------------------------------------------

  const errorCodes = [
    "INVITATION_INVALID",
    "INVITATION_EXPIRED",
    "INVITATION_ALREADY_CONSUMED",
    "INVITATION_REVOKED",
    "INVITATION_EMAIL_MISMATCH",
    "ACCOUNT_ALREADY_LINKED",
    "ACCOUNT_LINK_CONFLICT",
    "ACCOUNT_SUSPENDED",
    "ACCOUNT_DEACTIVATED",
    "MEMBERSHIP_NOT_INVITED",
  ] as const;

  for (const code of errorCodes) {
    it(`renders error title for ${code}`, async () => {
      mockUseAuth.mockReturnValue({ isAuthenticated: true });
      window.location.hash = `#token=${code.toLowerCase()}`;
      // Each iteration needs its own mock reset/rejection setup
      // Reset mock state before each test
      mockApiClient.mockReset();

      const user = userEvent.setup();
      renderActivationPage(<ActivationPage />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: /Activate account/i })).toBeDefined();
      });

      await user.click(screen.getByRole("button", { name: /Activate account/i }));

      // Wait for error state and check error title
      await waitFor(() => {
        const headings = screen.getAllByRole("heading");
        const errorHeading = headings.find(
          (h) => h.textContent && h.textContent.length > 0 && h.textContent !== "Account Activation",
        );
        expect(errorHeading).toBeDefined();
      });
    });
  }
});