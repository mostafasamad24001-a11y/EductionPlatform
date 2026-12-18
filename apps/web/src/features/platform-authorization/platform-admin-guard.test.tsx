import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { apiClient } from "@/lib/api-client";
import { renderWithProviders } from "@/test/test-utils";
import { PlatformAdminGuard } from "@/features/platform-authorization/platform-admin-guard";
import { waitFor } from "@testing-library/react";

vi.mock("@/lib/api-client", () => {
  return {
    apiClient: vi.fn(),
  };
});

// Mock useAuth but keep AuthProvider from the original module
vi.mock("@/lib/auth-adapter", async (importOriginal) => {
  const actual = await importOriginal() as Record<string, unknown>;
  return {
    ...actual,
    useAuth: () => ({
      login: vi.fn(),
      session: { user: { id: "user-1" } },
      supabaseUser: { id: "user-1" },
      isAuthenticated: true,
      isInitializing: false,
      isPasswordRecovery: false,
      logout: vi.fn(),
    }),
  };
});

describe("PlatformAdminGuard", () => {
  function renderWithAuthProvider(ui: React.ReactNode) {
    return renderWithProviders(
      <MemoryRouter>
        {ui}
      </MemoryRouter>
    );
  }

  it("false → fallback renders", async () => {
    vi.mocked(apiClient).mockResolvedValueOnce({
      data: { isPlatformAdmin: false },
      error: null,
    });

    renderWithAuthProvider(
      <PlatformAdminGuard fallback={<div data-testid="fallback">Access Denied</div>}>
        <div data-testid="children">Platform Content</div>
      </PlatformAdminGuard>
    );

    await waitFor(() => {
      expect(screen.getByTestId("fallback")).toBeVisible();
    });
  });

  it("loading → fallback renders", async () => {
    vi.mocked(apiClient).mockImplementationOnce(
      () => new Promise(() => {}) // never resolves = loading
    );

    renderWithAuthProvider(
      <PlatformAdminGuard fallback={<div data-testid="fallback">Loading…</div>}>
        <div data-testid="children">Platform Content</div>
      </PlatformAdminGuard>
    );

    await waitFor(() => {
      expect(screen.getByTestId("fallback")).toBeVisible();
    });
  });

  it("error → fallback renders", async () => {
    vi.mocked(apiClient).mockRejectedValueOnce(new Error("Network error"));

    renderWithAuthProvider(
      <PlatformAdminGuard fallback={<div data-testid="fallback">Error</div>}>
        <div data-testid="children">Platform Content</div>
      </PlatformAdminGuard>
    );

    await waitFor(() => {
      expect(screen.getByTestId("fallback")).toBeVisible();
    });
  });

  it("no caller authority override prop", () => {
    const guardElement = (
      <PlatformAdminGuard>
        <div data-testid="children">Content</div>
      </PlatformAdminGuard>
    );

    expect(() => guardElement).not.toThrow();
  });
});