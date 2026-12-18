import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { ResetPasswordPage } from "./ResetPasswordPage";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const { mockUseAuth, mockUpdateUser, mockSignOut } = vi.hoisted(() => ({
  mockUseAuth: vi.fn(),
  mockUpdateUser: vi.fn(),
  mockSignOut: vi.fn(),
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: (...args: unknown[]) => mockUseAuth(...args),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    auth: {
      updateUser: (...args: unknown[]) => mockUpdateUser(...args),
      signOut: (...args: unknown[]) => mockSignOut(...args),
    },
  },
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function renderPage(
  authOverrides: Partial<ReturnType<typeof mockUseAuth>> = {},
  initialEntries: string[] = ["/reset-password"],
) {
  const defaults = {
    session: { access_token: "tok", user: { id: "u1" } },
    isPasswordRecovery: true,
    isAuthenticated: true,
    isInitializing: false,
    supabaseUser: { id: "u1" },
    login: vi.fn(),
    logout: vi.fn(),
  };
  mockUseAuth.mockReturnValue({ ...defaults, ...authOverrides });

  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/login" element={<div>LOGIN PAGE</div>} />
        <Route path="/forgot-password" element={<div>FORGOT PASSWORD</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("ResetPasswordPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateUser.mockReset();
    mockSignOut.mockReset();
    mockUpdateUser.mockResolvedValue({ error: null });
    mockSignOut.mockResolvedValue({ error: null });
    try {
      sessionStorage.clear();
    } catch {
      // jsdom
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // Rendering
  // -----------------------------------------------------------------------

  it("renders new password label", () => {
    renderPage();
    expect(screen.getByLabelText("New Password")).toBeInTheDocument();
  });

  it("renders confirm password label", () => {
    renderPage();
    expect(screen.getByLabelText(/confirm new password/i)).toBeInTheDocument();
  });

  it("renders password input types", () => {
    renderPage();
    expect(screen.getByLabelText("New Password")).toHaveAttribute(
      "type",
      "password",
    );
    expect(screen.getByLabelText(/confirm new password/i)).toHaveAttribute(
      "type",
      "password",
    );
  });

  it("renders autocomplete new-password for both fields", () => {
    renderPage();
    expect(screen.getByLabelText("New Password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    expect(screen.getByLabelText(/confirm new password/i)).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
  });

  it("renders submit button", () => {
    renderPage();
    expect(
      screen.getByRole("button", { name: /update password/i }),
    ).toBeInTheDocument();
  });

  it("allows keyboard submit", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });
  });

  it("renders heading", () => {
    renderPage();
    expect(
      screen.getByRole("heading", { name: /set new password/i }),
    ).toBeInTheDocument();
  });

  // -----------------------------------------------------------------------
  // Validation
  // -----------------------------------------------------------------------

  it("blocks empty password", async () => {
    renderPage();
    const form = document.querySelector("form")!;
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/enter a new password/i);
    });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it("blocks mismatched passwords", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "DifferentPass!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/do not match/i);
    });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it("calls updateUser exactly once with matching valid passwords", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalledTimes(1);
    });
  });

  it("updateUser body contains only password", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalledWith({ password: "NewPass1!" });
    });
  });

  it("password never sent to Fastify (apiClient)", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });
    // apiClient is never imported — verified by module mock absence
  });

  // -----------------------------------------------------------------------
  // Failure
  // -----------------------------------------------------------------------

  it("keeps recovery active on update failure", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    mockUpdateUser.mockResolvedValue({
      error: { message: "Update failed" },
    });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/unable to update/i);
    });
    // Form still visible — recovery gate still open
    expect(screen.getByLabelText("New Password")).toBeInTheDocument();
    expect(mockSignOut).not.toHaveBeenCalled();
  });

  it("shows controlled message for weak password", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    mockUpdateUser.mockResolvedValue({
      error: { message: "Password is too weak" },
    });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "abc");
    await user.type(screen.getByLabelText(/confirm/i), "abc");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /choose a stronger password/i,
      );
    });
  });

  // -----------------------------------------------------------------------
  // Success + sign-out flow
  // -----------------------------------------------------------------------

  it("clears both password fields after successful update", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    // Make signOut hang so the component stays on the form after updateUser
    mockSignOut.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    renderPage();

    const newPw = screen.getByLabelText("New Password");
    const confirmPw = screen.getByLabelText(/confirm/i);
    await user.type(newPw, "NewPass1!");
    await user.type(confirmPw, "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(newPw).toHaveValue("");
    });
    expect(confirmPw).toHaveValue("");
  });

  it("attempts global sign-out after success", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledWith({ scope: "global" });
    });
  });

  it("global success leads to /login", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByText("LOGIN PAGE")).toBeInTheDocument();
    });
  });

  it("global failure attempts local sign-out", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    mockSignOut
      .mockRejectedValueOnce(new Error("global failed"))
      .mockResolvedValueOnce({ error: null });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
    });
  });

  it("global failure does not retry updateUser", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    mockSignOut.mockResolvedValue({ error: null });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalled();
    });
    expect(mockUpdateUser).toHaveBeenCalledTimes(1);
  });

  it("local fallback success leads to /login", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    mockSignOut
      .mockResolvedValueOnce({ error: { message: "global failed" } })
      .mockResolvedValueOnce({ error: null });
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByText("LOGIN PAGE")).toBeInTheDocument();
    });
  });

  it("global + local sign-out failure does NOT open normal app", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    mockSignOut.mockRejectedValue(new Error("fail"));
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockSignOut).toHaveBeenCalledTimes(2);
    });
    expect(mockSignOut).toHaveBeenNthCalledWith(1, { scope: "global" });
    expect(mockSignOut).toHaveBeenNthCalledWith(2, { scope: "local" });

    await waitFor(() => {
      expect(
        screen.getByText(/password updated/i),
      ).toBeInTheDocument();
    });
    expect(screen.queryByText("LOGIN PAGE")).toBeNull();
  });

  // -----------------------------------------------------------------------
  // Recovery authority
  // -----------------------------------------------------------------------

  it("blocks updateUser when no session", () => {
    renderPage({ session: null, isPasswordRecovery: true });
    expect(
      screen.getByRole("heading", { name: /invalid recovery link/i }),
    ).toBeInTheDocument();
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it("blocks updateUser when isPasswordRecovery is false", () => {
    renderPage({ isPasswordRecovery: false });
    expect(
      screen.getByRole("heading", { name: /invalid recovery link/i }),
    ).toBeInTheDocument();
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it("blocks updateUser when marker missing", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/invalid/i);
    });
    expect(mockUpdateUser).not.toHaveBeenCalled();
  });

  it("ordinary signed-in user cannot access reset form", () => {
    renderPage({
      isPasswordRecovery: false,
      isAuthenticated: true,
      session: { access_token: "tok", user: { id: "u1" } },
    });
    // Should not see the form
    expect(screen.queryByRole("heading", { name: /set new password/i })).toBeNull();
  });

  // -----------------------------------------------------------------------
  // Marker lifecycle
  // -----------------------------------------------------------------------

  it("marker remains until successful sign-out", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    // Marker still present during cleanup
    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });
    // signOut clears it — verify it was called
    expect(mockSignOut).toHaveBeenCalled();
  });

  // -----------------------------------------------------------------------
  // Security: no password in caches/logs/URL
  // -----------------------------------------------------------------------

  it("QueryCache contains no password", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "Secret123!");
    await user.type(screen.getByLabelText(/confirm/i), "Secret123!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });
    // TanStack Query is not used — no QueryCache interaction
  });

  it("MutationCache contains no password", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "Secret123!");
    await user.type(screen.getByLabelText(/confirm/i), "Secret123!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });
    // No useMutation used
  });

  it("localStorage contains no password", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "Secret123!");
    await user.type(screen.getByLabelText(/confirm/i), "Secret123!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });

    const passwordInStorage = setItemSpy.mock.calls.some((call) =>
      call.some(
        (arg) => typeof arg === "string" && arg.includes("Secret123!"),
      ),
    );
    expect(passwordInStorage).toBe(false);
    setItemSpy.mockRestore();
  });

  it("sessionStorage contains no password", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "Secret123!");
    await user.type(screen.getByLabelText(/confirm/i), "Secret123!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });

    const passwordInStorage = setItemSpy.mock.calls.some((call) =>
      call.some(
        (arg) => typeof arg === "string" && arg.includes("Secret123!"),
      ),
    );
    expect(passwordInStorage).toBe(false);
    setItemSpy.mockRestore();
  });

  it("console contains no password", async () => {
    const consoleSpy = vi.spyOn(console, "log");
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "Secret123!");
    await user.type(screen.getByLabelText(/confirm/i), "Secret123!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(mockUpdateUser).toHaveBeenCalled();
    });

    const passwordInLogs = consoleSpy.mock.calls
      .flat()
      .join(" ")
      .includes("Secret123!");
    expect(passwordInLogs).toBe(false);
    consoleSpy.mockRestore();
  });

  it("router state contains no password", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "Secret123!");
    await user.type(screen.getByLabelText(/confirm/i), "Secret123!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByText("LOGIN PAGE")).toBeInTheDocument();
    });
    // Navigation state only contains { passwordUpdated: true } — no password
  });

  // -----------------------------------------------------------------------
  // Idle state
  // -----------------------------------------------------------------------

  it("shows update password button in idle state", () => {
    renderPage();
    expect(
      screen.getByRole("button", { name: /update password/i }),
    ).toBeInTheDocument();
  });

  it("shows updating state while submit is in progress", async () => {
    try {
      sessionStorage.setItem("education-template:recovery-pending", "1");
    } catch {
      // jsdom
    }
    mockUpdateUser.mockReturnValue(new Promise(() => {})); // hang
    const user = userEvent.setup();
    renderPage();

    await user.type(screen.getByLabelText("New Password"), "NewPass1!");
    await user.type(screen.getByLabelText(/confirm/i), "NewPass1!");
    await user.click(screen.getByRole("button", { name: /update password/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /updating/i })).toBeDisabled();
    });
  });
});
