import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { LOCAL_PERSONAS } from "@education-template/shared";
import { LoginPage } from "./LoginPage";

// ---------------------------------------------------------------------------
// Mock useAuth
// ---------------------------------------------------------------------------

const { mockLogin } = vi.hoisted(() => ({
  mockLogin: vi.fn(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    login: mockLogin,
    session: null,
    supabaseUser: null,
    isAuthenticated: false,
    isInitializing: false,
    logout: vi.fn(),
  }),
}));

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLogin.mockResolvedValue({});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // Rendering
  // -----------------------------------------------------------------------

  it("renders email and password fields", () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.getByLabelText(/email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/password/i)).toBeInTheDocument();
  });

  it("renders submit button", () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.getByRole("button", { name: /sign in/i })).toBeInTheDocument();
  });

  it("renders heading", () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.getByRole("heading", { name: /sign in/i })).toBeInTheDocument();
  });

  it("renders a crisp live Campus wordmark beside the supplied emblem", () => {
    const { container } = render(<MemoryRouter><LoginPage /></MemoryRouter>);
    const story = container.querySelector(".auth-story");

    expect(story?.querySelector(".auth-story-wordmark")).toHaveTextContent("Campus");
    expect(story?.querySelector(".auth-story-caption")).toHaveTextContent("Education Platform");
    expect(story?.querySelector(".auth-story-emblem img")).toHaveAttribute(
      "src",
      "/brand/campus-mark-light.png",
    );
    expect(story?.querySelector(".campus-brand-wordmark")).toBeNull();
  });

  it("renders forgot password link", () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    expect(screen.getByRole("link", { name: /forgot password/i })).toHaveAttribute(
      "href",
      "/forgot-password",
    );
  });

  // -----------------------------------------------------------------------
  // Login flow
  // -----------------------------------------------------------------------

  it("calls login with email and password on submit", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith("user@example.com", "secret123");
    });
  });

  it("shows error message on login failure", async () => {
    mockLogin.mockResolvedValue({ error: "Invalid email or password" });
    const user = userEvent.setup();
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The email or password is incorrect.",
      );
    });
  });

  it("shows safe rate-limit guidance for sign-in throttling", async () => {
    mockLogin.mockResolvedValue({
      error: "login_failed",
      reason: "rateLimit",
    });
    const user = userEvent.setup();
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "wrong");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Too many sign-in attempts. Wait a moment, then try again.",
      );
    });
  });

  it("shows generic error on unexpected failure", async () => {
    mockLogin.mockRejectedValue(new Error("Network error"));
    const user = userEvent.setup();
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "pass");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("An unexpected error occurred");
    });
  });

  it("disables form while submitting", async () => {
    // Make login hang to test disabled state
    mockLogin.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "pass");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /signing in/i })).toBeDisabled();
      expect(screen.getByLabelText(/email/i)).toBeDisabled();
      expect(screen.getByLabelText(/password/i)).toBeDisabled();
    });
  });

  it("allows keyboard submit", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "pass{Enter}");

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalled();
    });
  });

  // -----------------------------------------------------------------------
  // Security
  // -----------------------------------------------------------------------

  it("does not log password or token", async () => {
    const consoleSpy = vi.spyOn(console, "log");
    mockLogin.mockResolvedValue({});
    const user = userEvent.setup();
    render(<MemoryRouter><LoginPage /></MemoryRouter>);

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "secret123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalled();
    });

    // Ensure no password/token in console logs
    const logCalls = consoleSpy.mock.calls.flat().join(" ");
    expect(logCalls).not.toContain("secret123");
    expect(logCalls).not.toContain("token");

    consoleSpy.mockRestore();
  });

  // -----------------------------------------------------------------------
  // Password updated success message
  // -----------------------------------------------------------------------

  it("shows success message when passwordUpdated is true", () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: "/login", state: { passwordUpdated: true } }]}>
        <LoginPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Your password has been updated. Sign in with your new password.",
    );
  });

  it("does not show success message when passwordUpdated is absent", () => {
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("success message contains no sensitive information", () => {
    render(
      <MemoryRouter initialEntries={[{ pathname: "/login", state: { passwordUpdated: true } }]}>
        <LoginPage />
      </MemoryRouter>,
    );
    const message = screen.getByRole("status").textContent ?? "";
    expect(message).not.toContain("password:");
    expect(message).not.toContain("token");
    expect(message).not.toContain("session");
  });

  it("normal login still functions with success message present", async () => {
    mockLogin.mockResolvedValue({});
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[{ pathname: "/login", state: { passwordUpdated: true } }]}>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/email/i), "user@example.com");
    await user.type(screen.getByLabelText(/password/i), "newpass123");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith("user@example.com", "newpass123");
    });
  });
});

// ---------------------------------------------------------------------------
// Local development auth mode (VITE_AUTH_MODE=local) — persona picker
// ---------------------------------------------------------------------------

describe("LoginPage (local auth mode)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLogin.mockResolvedValue({});
    vi.resetModules();
    vi.stubEnv("VITE_AUTH_MODE", "local");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  async function renderLocalLoginPage() {
    const { LoginPage: LocalLoginPage } = await import("./LoginPage");
    return render(
      <MemoryRouter>
        <LocalLoginPage />
      </MemoryRouter>,
    );
  }

  function firstPersona() {
    const persona = LOCAL_PERSONAS[0];
    if (!persona) {
      throw new Error("expected at least one shared persona");
    }
    return persona;
  }

  it("renders every shared persona and no password field", async () => {
    await renderLocalLoginPage();

    for (const persona of LOCAL_PERSONAS) {
      expect(screen.getByText(persona.email)).toBeInTheDocument();
      expect(screen.getByText(persona.displayName)).toBeInTheDocument();
    }
    expect(screen.queryByLabelText(/password/i)).toBeNull();
    expect(screen.queryByLabelText(/email/i)).toBeNull();
  });

  it("hides the hosted forgot-password link", async () => {
    await renderLocalLoginPage();

    expect(screen.queryByRole("link")).toBeNull();
  });

  it("signs in a persona with the shared dev password", async () => {
    const user = userEvent.setup();
    await renderLocalLoginPage();

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(firstPersona().email),
      }),
    );

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith(
        firstPersona().email,
        "local-dev",
      );
    });
  });

  it("shows a safe localized message when a persona login is rejected", async () => {
    mockLogin.mockResolvedValue({ error: "Persona not allowed" });
    const user = userEvent.setup();
    await renderLocalLoginPage();

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(firstPersona().email),
      }),
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "The email or password is incorrect.",
      );
    });
  });

  it("disables all persona buttons while submitting", async () => {
    mockLogin.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    await renderLocalLoginPage();

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(firstPersona().email),
      }),
    );

    await waitFor(() => {
      const personaButtons = LOCAL_PERSONAS.map((persona) =>
        screen.getByRole("button", { name: new RegExp(persona.email) }),
      );
      for (const button of personaButtons) {
        expect(button).toBeDisabled();
      }
    });
  });

  it("never logs the persona password or a token", async () => {
    const consoleSpy = vi.spyOn(console, "log");
    const user = userEvent.setup();
    await renderLocalLoginPage();

    await user.click(
      screen.getByRole("button", {
        name: new RegExp(firstPersona().email),
      }),
    );

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalled();
    });

    const logCalls = consoleSpy.mock.calls.flat().join(" ");
    expect(logCalls).not.toContain("local-dev");
    expect(logCalls).not.toContain("token");

    consoleSpy.mockRestore();
  });
});
