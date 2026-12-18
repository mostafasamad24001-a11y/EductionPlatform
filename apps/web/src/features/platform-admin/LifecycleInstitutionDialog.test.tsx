import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import i18n from "i18next";
import type { PlatformInstitutionItem } from "@education-template/shared";
import { ApiClientError } from "@/lib/api-client";
import { LifecycleInstitutionDialog } from "./LifecycleInstitutionDialog";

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

const INSTITUTION: PlatformInstitutionItem = {
  id: INST_ID,
  name: "Alpha Academy",
  slug: "alpha",
  status: "active",
  defaultLanguage: "en",
  timezone: "UTC",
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

function dialogProps(onClose: () => void, onCompleted?: () => void) {
  return { institution: INSTITUTION, onClose, onCompleted };
}

beforeEach(async () => {
  vi.clearAllMocks();
  await act(async () => {
    await i18n.changeLanguage("en");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 1–9: LifecycleInstitutionDialog
// ═══════════════════════════════════════════════════════════════════════════
describe("LifecycleInstitutionDialog", () => {
  it("1. empty reason blocks submit without calling the service", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(<LifecycleInstitutionDialog {...dialogProps(onClose)} action="suspend" />);

    await user.click(screen.getByRole("button", { name: "Suspend institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A reason is required.",
    );
    expect(mockApiClient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("2. whitespace-only reason blocks submit without calling the service", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(<LifecycleInstitutionDialog {...dialogProps(onClose)} action="suspend" />);

    await user.type(screen.getByRole("textbox", { name: "Reason" }), "   ");
    await user.click(screen.getByRole("button", { name: "Suspend institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "A reason is required.",
    );
    expect(mockApiClient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("3. reason longer than 500 characters blocks submit without calling the service", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    renderDialog(<LifecycleInstitutionDialog {...dialogProps(onClose)} action="suspend" />);

    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), {
      target: { value: "x".repeat(501) },
    });
    await user.click(screen.getByRole("button", { name: "Suspend institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Reason must be at most 500 characters.",
    );
    expect(mockApiClient).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("4. archive warning renders only for the archive action", () => {
    const archive = renderDialog(
      <LifecycleInstitutionDialog {...dialogProps(vi.fn())} action="archive" />,
    );
    expect(screen.getByTestId("lifecycle-archive-warning")).toHaveTextContent(
      "This action is terminal. An archived institution cannot be reactivated.",
    );
    archive.unmount();

    const suspend = renderDialog(
      <LifecycleInstitutionDialog {...dialogProps(vi.fn())} action="suspend" />,
    );
    expect(screen.queryByTestId("lifecycle-archive-warning")).toBeNull();
    suspend.unmount();

    const reactivate = renderDialog(
      <LifecycleInstitutionDialog {...dialogProps(vi.fn())} action="reactivate" />,
    );
    expect(screen.queryByTestId("lifecycle-archive-warning")).toBeNull();
    reactivate.unmount();
  });

  it("5. suspend submits the trimmed reason to the suspend action and completes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onCompleted = vi.fn();
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    renderDialog(
      <LifecycleInstitutionDialog
        {...dialogProps(onClose, onCompleted)}
        action="suspend"
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Reason" }),
      "   Suspended for nonpayment   ",
    );
    await user.click(screen.getByRole("button", { name: "Suspend institution" }));

    await waitFor(() => {
      expect(onCompleted).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(mockApiClient).toHaveBeenCalledWith(
      `/platform/institutions/${INST_ID}/suspend`,
      { method: "POST", body: { reason: "Suspended for nonpayment" } },
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("6. reactivate submits the trimmed reason to the reactivate action and completes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onCompleted = vi.fn();
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    renderDialog(
      <LifecycleInstitutionDialog
        {...dialogProps(onClose, onCompleted)}
        action="reactivate"
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Reason" }),
      "Membership dues settled ",
    );
    await user.click(
      screen.getByRole("button", { name: "Reactivate institution" }),
    );

    await waitFor(() => {
      expect(onCompleted).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(mockApiClient).toHaveBeenCalledWith(
      `/platform/institutions/${INST_ID}/reactivate`,
      { method: "POST", body: { reason: "Membership dues settled" } },
    );
  });

  it("7. archive submits the trimmed reason to the archive action and completes", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onCompleted = vi.fn();
    mockApiClient.mockResolvedValue({ institution: INSTITUTION });
    renderDialog(
      <LifecycleInstitutionDialog
        {...dialogProps(onClose, onCompleted)}
        action="archive"
      />,
    );

    await user.type(
      screen.getByRole("textbox", { name: "Reason" }),
      " Closing permanently ",
    );
    await user.click(screen.getByRole("button", { name: "Archive institution" }));

    await waitFor(() => {
      expect(onCompleted).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(mockApiClient).toHaveBeenCalledWith(
      `/platform/institutions/${INST_ID}/archive`,
      { method: "POST", body: { reason: "Closing permanently" } },
    );
  });

  it("8. INVALID_INSTITUTION_TRANSITION surfaces the localized message and keeps the dialog open", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    mockApiClient.mockRejectedValue(
      new ApiClientError(409, {
        code: "INVALID_INSTITUTION_TRANSITION",
        message: "invalid transition",
      }),
    );
    renderDialog(<LifecycleInstitutionDialog {...dialogProps(onClose)} action="suspend" />);

    await user.type(
      screen.getByRole("textbox", { name: "Reason" }),
      "Attempting an illegal transition",
    );
    await user.click(screen.getByRole("button", { name: "Suspend institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That status change is not allowed from the current status.",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("9. INSTITUTION_NOT_FOUND surfaces the localized message and keeps the dialog open", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    mockApiClient.mockRejectedValue(
      new ApiClientError(404, {
        code: "INSTITUTION_NOT_FOUND",
        message: "not found",
      }),
    );
    renderDialog(<LifecycleInstitutionDialog {...dialogProps(onClose)} action="archive" />);

    await user.type(screen.getByRole("textbox", { name: "Reason" }), "Archiving");
    await user.click(screen.getByRole("button", { name: "Archive institution" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That institution was not found.",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
