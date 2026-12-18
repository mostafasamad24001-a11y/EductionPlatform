import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ForgotPasswordPage } from "./ForgotPasswordPage";

// ---------------------------------------------------------------------------
// Mock supabase
// ---------------------------------------------------------------------------

const { mockResetPasswordForEmail, mockApiClient } = vi.hoisted(() => ({
  mockResetPasswordForEmail: vi.fn(),
  mockApiClient: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      resetPasswordForEmail: (...args: unknown[]) =>
        mockResetPasswordForEmail(...args),
    },
  },
}));

vi.mock("@/lib/api-client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/api-client")>();
  return { ...actual, apiClient: mockApiClient };
});

describe("ForgotPasswordPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApiClient.mockReset();
    mockResetPasswordForEmail.mockResolvedValue({ error: null });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // Rendering
  // -----------------------------------------------------------------------

  it("renders email input", () => {
    render(<ForgotPasswordPage />);
    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
  });

  it("renders submit button", () => {
    render(<ForgotPasswordPage />);
    expect(
      screen.getByRole("button", { name: /send reset link/i }),
    ).toBeInTheDocument();
  });

  it("renders heading", () => {
    render(<ForgotPasswordPage />);
    expect(
      screen.getByRole("heading", { name: /reset password/i }),
    ).toBeInTheDocument();
  });

  it("renders back to sign in link", () => {
    render(<ForgotPasswordPage />);
    const links = screen.getAllByRole("link", { name: /back to sign in/i });
    expect(links.length).toBeGreaterThanOrEqual(1);
  });

  it("has autocomplete email on input", () => {
    render(<ForgotPasswordPage />);
    expect(screen.getByLabelText(/email/i)).toHaveAttribute(
      "autocomplete",
      "email",
    );
  });

  // -----------------------------------------------------------------------
  // Request flow
  // -----------------------------------------------------------------------

  it("calls resetPasswordForEmail with email and redirectTo", async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(mockResetPasswordForEmail).toHaveBeenCalledWith(
        "user@example.com",
        {
          redirectTo: new URL("/reset-password", window.location.origin).toString(),
        },
      );
    });
  });

  it("omits host-derived redirectTo for production password resets", async () => {
    const { resolvePasswordResetRedirect } = await import(
      "./password-reset-redirect"
    );

    expect(
      resolvePasswordResetRedirect(true, "https://attacker.example"),
    ).toBeUndefined();
  });

  it("shows generic success message after request", async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(screen.getByText(/check your email/i)).toBeTruthy();
      expect(
        screen.getByText(/if an account exists for that email/i),
      ).toBeTruthy();
    });
  });

  it("shows generic success for unknown email (no enumeration)", async () => {
    mockResetPasswordForEmail.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText(/email/i), "unknown@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(screen.getByText(/if an account exists for that email/i)).toBeTruthy();
    });
  });

  // -----------------------------------------------------------------------
  // Errors
  // -----------------------------------------------------------------------

  it("shows controlled error on provider failure", async () => {
    mockResetPasswordForEmail.mockResolvedValue({
      error: { message: "Rate limit exceeded" },
    });
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toContain(
        "Unable to send",
      );
    });
  });

  it("shows controlled error on network failure", async () => {
    mockResetPasswordForEmail.mockRejectedValue(new Error("Network error"));
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeTruthy();
    });
  });

  // -----------------------------------------------------------------------
  // Security
  // -----------------------------------------------------------------------

  it("does not call apiClient or tenantApiClient", async () => {
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(mockResetPasswordForEmail).toHaveBeenCalled();
    });
    expect(mockApiClient).not.toHaveBeenCalled();
  });

  it("disables form while submitting", async () => {
    mockResetPasswordForEmail.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<ForgotPasswordPage />);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.click(screen.getByRole("button", { name: /send reset link/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/email/i)).toBeDisabled();
      expect(
        screen.getByRole("button", { name: /sending/i }),
      ).toBeDisabled();
    });
  });
});
