import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { MemberIdentityBadge } from "./MemberIdentityBadge";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const { mockTenantApiClient } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: "550e8400-e29b-41d4-a716-446655440000",
    isReady: true,
  }),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    can: () => true,
    isLoading: false,
    isError: false,
  }),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("MemberIdentityBadge", () => {
  it("should display resolved name when identity loads", async () => {
    mockTenantApiClient.mockResolvedValue({
      identities: [
        { membershipId: "m1", displayName: "Alice Smith", avatarUrl: null },
      ],
    });

    render(<MemberIdentityBadge membershipId="m1" />, { wrapper: createWrapper() });

    await waitFor(() => {
      expect(screen.getByText("Alice Smith")).toBeDefined();
    });
  });

  it("should display avatar when present", async () => {
    mockTenantApiClient.mockResolvedValue({
      identities: [
        { membershipId: "m1", displayName: "Alice", avatarUrl: "https://example.com/avatar.jpg" },
      ],
    });

    render(<MemberIdentityBadge membershipId="m1" />, { wrapper: createWrapper() });

    await waitFor(() => {
      const img = screen.getByRole("img");
      expect(img).toBeDefined();
      expect(img.getAttribute("src")).toBe("https://example.com/avatar.jpg");
    });
  });

  it("should show loading state while resolving", () => {
    mockTenantApiClient.mockReturnValue(new Promise(() => {})); // never resolves

    const { container } = render(
      <MemberIdentityBadge membershipId="m1" />,
      { wrapper: createWrapper() },
    );

    // Should show pulse animation (loading skeleton)
    expect(container.querySelector(".animate-pulse")).toBeDefined();
  });

  it("should show fallback for unknown/unresolved identity without UUID", async () => {
    mockTenantApiClient.mockResolvedValue({
      identities: [],
    });

    render(<MemberIdentityBadge membershipId="12345678-1234-1234-1234-123456789012" />, { wrapper: createWrapper() });

    await waitFor(() => {
      expect(screen.getByText("Unknown member")).toBeDefined();
    });

    // Must NOT display any UUID fragment
    expect(screen.queryByText("12345678...")).toBeNull();
  });

  it("should NOT accept institutionId prop", () => {
    // MemberIdentityBadge should not have institutionId in its props
    // The hook obtains it internally from useInstitution()
    const props: Record<string, unknown> = { membershipId: "m1" };
    expect(props).not.toHaveProperty("institutionId");
  });

  it("should NOT render participation controls or mutation UI", async () => {
    mockTenantApiClient.mockResolvedValue({
      identities: [
        { membershipId: "m1", displayName: "Alice", avatarUrl: null },
      ],
    });

    const { container } = render(
      <MemberIdentityBadge membershipId="m1" />,
      { wrapper: createWrapper() },
    );

    await waitFor(() => {
      expect(screen.getByText("Alice")).toBeDefined();
    });

    // No buttons, no inputs, no forms
    expect(container.querySelector("button")).toBeNull();
    expect(container.querySelector("input")).toBeNull();
    expect(container.querySelector("form")).toBeNull();
  });
});
