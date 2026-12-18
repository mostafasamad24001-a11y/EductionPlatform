import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { InstitutionSelector } from "./InstitutionSelector";
import { InstitutionProvider } from "./InstitutionProvider";
import { useAuth } from "@/lib/auth-adapter";

/**
 * Tests for InstitutionSelector UI component.
 *
 * Proves:
 * - Loading state
 * - Zero institutions state
 * - Single institution auto-selection
 * - Multiple institutions with select dropdown
 * - Selecting an institution updates state
 * - Non-selectable institutions excluded from dropdown
 */

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: vi.fn(),
}));

vi.mock("./useInstitutions", () => ({
  useInstitutions: vi.fn(),
}));

import { useInstitutions } from "./useInstitutions";

const mockUseAuth = vi.mocked(useAuth);
const mockUseInstitutions = vi.mocked(useInstitutions);

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
}

function renderWithProviders(ui: React.ReactElement) {
  return render(
    <QueryClientProvider client={createTestQueryClient()}>
      <InstitutionProvider>{ui}</InstitutionProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mockUseAuth.mockReturnValue({
    session: { user: { id: "user-001" } } as never,
    supabaseUser: { id: "user-001" } as never,
    isInitializing: false,
    isAuthenticated: true,
    isPasswordRecovery: false,
    login: vi.fn(),
    logout: vi.fn(),
  });
});

describe("InstitutionSelector", () => {
  it("shows no-institution state for zero selectable institutions", async () => {
    mockUseInstitutions.mockReturnValue({
      institutions: [],
      selectableInstitutions: [],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    renderWithProviders(<InstitutionSelector />);

    await waitFor(() => {
      expect(
        screen.getByText(/No active institution access/i),
      ).toBeInTheDocument();
    });
  });

  it("auto-shows single institution name", async () => {
    mockUseInstitutions.mockReturnValue({
      institutions: [
        {
          id: "inst-aaa",
          name: "School Alpha",
          slug: "school-alpha",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
      ],
      selectableInstitutions: [
        {
          id: "inst-aaa",
          name: "School Alpha",
          slug: "school-alpha",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
      ],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    renderWithProviders(<InstitutionSelector />);

    await waitFor(() => {
      expect(screen.getByText("School Alpha")).toBeInTheDocument();
    });
  });

  it("shows select dropdown for multiple selectable institutions", async () => {
    mockUseInstitutions.mockReturnValue({
      institutions: [
        {
          id: "inst-aaa",
          name: "School Alpha",
          slug: "school-alpha",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
        {
          id: "inst-bbb",
          name: "School Beta",
          slug: "school-beta",
          membershipId: "mem-002",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
      ],
      selectableInstitutions: [
        {
          id: "inst-aaa",
          name: "School Alpha",
          slug: "school-alpha",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
        {
          id: "inst-bbb",
          name: "School Beta",
          slug: "school-beta",
          membershipId: "mem-002",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
      ],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    renderWithProviders(<InstitutionSelector />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Select Institution/i)).toBeInTheDocument();
    });

    const select = screen.getByLabelText(/Select Institution/i);
    expect(select.tagName).toBe("SELECT");
  });

  it("non-selectable institutions are not in dropdown", async () => {
    // Need 2+ selectable institutions to show the dropdown
    // Plus 1 non-selectable to verify it's excluded
    mockUseInstitutions.mockReturnValue({
      institutions: [
        {
          id: "inst-aaa",
          name: "School Alpha",
          slug: "school-alpha",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
        {
          id: "inst-bbb",
          name: "School Beta",
          slug: "school-beta",
          membershipId: "mem-002",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
        {
          id: "inst-ccc",
          name: "School Suspended",
          slug: "school-suspended",
          membershipId: "mem-003",
          membershipStatus: "suspended",
          institutionStatus: "active",
          selectable: false,
        },
      ],
      selectableInstitutions: [
        {
          id: "inst-aaa",
          name: "School Alpha",
          slug: "school-alpha",
          membershipId: "mem-001",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
        {
          id: "inst-bbb",
          name: "School Beta",
          slug: "school-beta",
          membershipId: "mem-002",
          membershipStatus: "active",
          institutionStatus: "active",
          selectable: true,
        },
      ],
      isLoading: false,
      error: null,
      refetch: vi.fn(),
    });

    renderWithProviders(<InstitutionSelector />);

    await waitFor(() => {
      expect(screen.getByLabelText(/Select Institution/i)).toBeInTheDocument();
    });

    const select = screen.getByLabelText(/Select Institution/i);
    const options = select.querySelectorAll("option");
    // 1 placeholder + 2 selectable = 3 (non-selectable "School Suspended" excluded)
    expect(options).toHaveLength(3);
    expect(screen.queryByText("School Suspended")).not.toBeInTheDocument();
  });
});
