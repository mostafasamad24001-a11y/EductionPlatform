import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import i18n from "i18next";
import { ApiClientError } from "@/lib/api-client";
import { CreateInstitutionDialog } from "./CreateInstitutionDialog";

// ---------------------------------------------------------------------------
// Module mocks
// ---------------------------------------------------------------------------

const { mockApiClient } = vi.hoisted(() => ({ mockApiClient: vi.fn() }));

vi.mock("@/lib/api-client", () => ({
  apiClient: mockApiClient,
  ApiClientError: class ApiClientError extends Error {
    code: string;
    status: number;
    constructor(status: number, body: { code: string; message: string }) {
      super(body.message);
      this.name = "ApiClientError";
      this.code = body.code;
      this.status = status;
    }
  },
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    isAuthenticated: true,
    supabaseUser: { id: "user-1" },
    isInitializing: false,
    isPasswordRecovery: false,
  }),
}));

vi.mock("@/features/auth/useMeBootstrap", () => ({
  useMeBootstrap: () => ({
    applicationUser: {
      id: "ffffffff-ffff-ffff-ffff-ffffffffffff",
      email: "caller@test.example",
      displayName: "Caller",
      preferredLanguage: "en",
      status: "active",
    },
    isLoading: false,
    isBlocked: false,
    blockedState: null,
    refetch: vi.fn(),
  }),
}));

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const INST_ID = "11111111-1111-1111-1111-111111111111";

const CREATED_INSTITUTION = {
  id: INST_ID,
  name: "Test Academy",
  slug: "test-academy",
  status: "active",
  defaultLanguage: "ar",
  timezone: "Africa/Cairo",
  createdAt: "2026-01-15T10:30:00.000Z",
  updatedAt: "2026-01-15T10:30:00.000Z",
  configReady: true,
};

function renderDialog(ui: ReactNode): ReturnType<typeof render> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 1–6: CreateInstitutionDialog
// ═══════════════════════════════════════════════════════════════════════════
describe("CreateInstitutionDialog", () => {
  it("1. focuses the name field when the dialog opens", () => {
    renderDialog(<CreateInstitutionDialog onClose={vi.fn()} />);

    expect(screen.getByRole("textbox", { name: "Name" })).toHaveFocus();
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-modal", "true");
  });

  it("2. invalid name blocks submit without calling the service", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(<CreateInstitutionDialog onClose={onClose} />);

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Ab");
    await user.type(
      screen.getByRole("textbox", { name: "Slug" }),
      "test-academy",
    );
    await user.click(screen.getByRole("button", { name: "Create institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Name must be at least 3 characters.",
    );
    expect(mockApiClient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("3. invalid slug blocks submit without calling the service", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(<CreateInstitutionDialog onClose={onClose} />);

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Test Academy");
    await user.type(screen.getByRole("textbox", { name: "Slug" }), "bad slug");
    await user.click(screen.getByRole("button", { name: "Create institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Slug must be 3–63 lowercase letters, numbers, or single hyphens.",
    );
    expect(mockApiClient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("4. Escape closes the dialog without submitting", () => {
    const onClose = vi.fn();
    renderDialog(<CreateInstitutionDialog onClose={onClose} />);

    fireEvent.keyDown(document, { key: "Escape" });

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockApiClient).not.toHaveBeenCalled();
  });

  it("5. valid submit posts the entered values, fires onCreated, and closes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onCreated = vi.fn();
    mockApiClient.mockResolvedValue({ institution: CREATED_INSTITUTION });
    renderDialog(
      <CreateInstitutionDialog onClose={onClose} onCreated={onCreated} />,
    );

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Test Academy");
    await user.type(screen.getByRole("textbox", { name: "Slug" }), "TEST-Academy");
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Default language" }),
      "ar",
    );
    await user.clear(screen.getByRole("textbox", { name: "Timezone" }));
    await user.type(
      screen.getByRole("textbox", { name: "Timezone" }),
      "Africa/Cairo",
    );
    await user.click(screen.getByRole("button", { name: "Create institution" }));

    await waitFor(() => {
      expect(onCreated).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(mockApiClient).toHaveBeenCalledWith("/platform/institutions", {
      method: "POST",
      body: {
        name: "Test Academy",
        slug: "test-academy",
        defaultLanguage: "ar",
        timezone: "Africa/Cairo",
      },
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("6. INSTITUTION_SLUG_CONFLICT surfaces the localized message and keeps the dialog open", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    mockApiClient.mockRejectedValue(
      new ApiClientError(409, {
        code: "INSTITUTION_SLUG_CONFLICT",
        message: "duplicate slug",
      }),
    );
    renderDialog(<CreateInstitutionDialog onClose={onClose} />);

    await user.type(screen.getByRole("textbox", { name: "Name" }), "Test Academy");
    await user.type(
      screen.getByRole("textbox", { name: "Slug" }),
      "test-academy",
    );
    await user.click(screen.getByRole("button", { name: "Create institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "An institution with that slug already exists.",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
