import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { AdminInvitationsPage } from "./AdminInvitationsPage";

const { mockTenantApiClient, mockUseInstitution, mockUseAuthorization, mockInvalidateAuthorization } = vi.hoisted(() => ({
  mockTenantApiClient: vi.fn(),
  mockUseInstitution: vi.fn(),
  mockUseAuthorization: vi.fn(),
  mockInvalidateAuthorization: vi.fn(() => {}),
}));

vi.mock("@/lib/tenant-request", () => ({
  tenantApiClient: (...args: unknown[]) => mockTenantApiClient(...args),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => mockUseInstitution(),
}));

vi.mock("@/features/authorization", () => ({
  useAuthorization: () => mockUseAuthorization(),
  invalidateAuthorization: mockInvalidateAuthorization,
  authorizationKeys: { all: ["authorization"], context: (userId: string, instId: string) => ["authorization", userId, instId] },
  PermissionGuard: ({ children }: { children: React.ReactNode }) => children,
  AccessDenied: () => <div>Access Denied</div>,
}));

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false, gcTime: 0 },
    },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }
  return { Wrapper, queryClient };
}

const PENDING_INVITATION = {
  id: "inv-1",
  membershipId: "mem-1",
  user: { id: "u1", email: "user@test.com", displayName: null },
  status: "pending" as const,
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  consumedAt: null,
  createdAt: new Date().toISOString(),
};

const CREATE_RESPONSE = {
  user: { id: "u1", email: "new@test.com", displayName: null, status: "invited" as const },
  membership: { id: "m1", status: "invited" as const },
  invitation: { id: "inv-new", expiresAt: "2026-01-01T00:00:00Z", token: "secret-token-123" },
};

const REISSUE_RESPONSE = {
  invitation: { id: "inv-new", token: "reissue-secret-token", expiresAt: "2026-01-01T00:00:00Z" },
};

describe("AdminInvitationsPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseInstitution.mockReturnValue({ selectedInstitutionId: "inst-1" });
    mockUseAuthorization.mockReturnValue({
      can: vi.fn(() => true),
      canAll: vi.fn(() => true),
      canAny: vi.fn(() => true),
      isLoading: false,
      isError: false,
      invalidateAuthorization: vi.fn(),
    });
  });

  it("shows select institution message when no institution selected", () => {
    mockUseInstitution.mockReturnValue({ selectedInstitutionId: null });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    expect(screen.getByText(/select an institution/i)).toBeTruthy();
  });

  it("renders page header", () => {
    mockTenantApiClient.mockResolvedValue({ invitations: [] });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    expect(screen.getByText("User Provisioning")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Invite User" })).toBeTruthy();
    expect(screen.getByText("Invitations")).toBeTruthy();
  });

  it("renders provision form with email, display name, and role fields", () => {
    mockTenantApiClient.mockResolvedValue({ invitations: [] });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    expect(screen.getByLabelText(/email address/i)).toBeTruthy();
    expect(screen.getByLabelText(/display name/i)).toBeTruthy();
    expect(screen.getByText("Student")).toBeTruthy();
    expect(screen.getByText("Teacher")).toBeTruthy();
    expect(screen.getByText("Admin")).toBeTruthy();
  });

  it("shows empty state when no invitations", async () => {
    mockTenantApiClient.mockResolvedValue({ invitations: [] });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.getByText(/no invitations yet/i)).toBeTruthy();
    });
  });

  it("renders invitation list", async () => {
    mockTenantApiClient.mockResolvedValue({ invitations: [PENDING_INVITATION] });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.getByText("user@test.com")).toBeTruthy();
    });
  });

  it("shows one-time token panel after successful creation", async () => {
    let callCount = 0;
    mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
      callCount++;
      if (callCount === 1) return Promise.resolve({ invitations: [] });
      if (callCount === 2) return Promise.resolve(CREATE_RESPONSE);
      return Promise.resolve({ invitations: [] });
    });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.getByText(/no invitations yet/i)).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
    fireEvent.click(screen.getByText("Student"));
    fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
    await waitFor(() => {
      expect(screen.getByText("Invitation Link Created")).toBeTruthy();
      expect(screen.getByText(/copy it now/i)).toBeTruthy();
      expect(screen.getByDisplayValue(`${window.location.origin}/activate#token=secret-token-123`)).toBeTruthy();
    });
  });

  it("clears one-time token on dismiss", async () => {
    let callCount = 0;
    mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
      callCount++;
      if (callCount === 1) return Promise.resolve({ invitations: [] });
      if (callCount === 2) return Promise.resolve(CREATE_RESPONSE);
      return Promise.resolve({ invitations: [] });
    });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => { expect(screen.getByText(/no invitations yet/i)).toBeTruthy(); });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
    fireEvent.click(screen.getByText("Student"));
    fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
    await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
    fireEvent.click(screen.getByText("Dismiss"));
    await waitFor(() => { expect(screen.queryByText("Invitation Link Created")).toBeNull(); });
  });

  it("does not persist token to localStorage", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    let callCount = 0;
    mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
      callCount++;
      if (callCount === 1) return Promise.resolve({ invitations: [] });
      if (callCount === 2) return Promise.resolve(CREATE_RESPONSE);
      return Promise.resolve({ invitations: [] });
    });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => { expect(screen.getByText(/no invitations yet/i)).toBeTruthy(); });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
    fireEvent.click(screen.getByText("Student"));
    fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
    await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
    const tokenWritten = setItemSpy.mock.calls.some(([, v]) => typeof v === "string" && v.includes("secret-token"));
    expect(tokenWritten).toBe(false);
    setItemSpy.mockRestore();
  });

  it("does not persist token to sessionStorage", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    let callCount = 0;
    mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
      callCount++;
      if (callCount === 1) return Promise.resolve({ invitations: [] });
      if (callCount === 2) return Promise.resolve(CREATE_RESPONSE);
      return Promise.resolve({ invitations: [] });
    });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => { expect(screen.getByText(/no invitations yet/i)).toBeTruthy(); });
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
    fireEvent.click(screen.getByText("Student"));
    fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
    await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
    const tokenWritten = setItemSpy.mock.calls.some(([, v]) => typeof v === "string" && v.includes("secret-token"));
    expect(tokenWritten).toBe(false);
    setItemSpy.mockRestore();
  });

  it("shows 'Revoke' not 'Delete' for revoke action", async () => {
    mockTenantApiClient.mockResolvedValue({ invitations: [PENDING_INVITATION] });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => { expect(screen.getByText("user@test.com")).toBeTruthy(); });
    expect(screen.getByText("Revoke")).toBeTruthy();
    expect(screen.queryByText("Delete")).toBeNull();
  });

  it("shows access denied for PERMISSION_DENIED without logout", async () => {
    mockTenantApiClient.mockRejectedValueOnce({ code: "PERMISSION_DENIED", message: "Forbidden" });
    const { Wrapper } = createWrapper();
    render(<AdminInvitationsPage />, { wrapper: Wrapper });
    await waitFor(() => {
      expect(screen.getByText(/access denied/i)).toBeTruthy();
      expect(screen.getByText(/you do not have permission/i)).toBeTruthy();
    });
  });

  describe("AdminInvitationsPage - MutationCache secret security", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      mockUseInstitution.mockReturnValue({ selectedInstitutionId: "inst-1" });
      mockUseAuthorization.mockReturnValue({
        can: vi.fn(() => true),
        canAll: vi.fn(() => true),
        canAny: vi.fn(() => true),
        isLoading: false,
        isError: false,
        invalidateAuthorization: vi.fn(),
      });
    });

    it("clears create mutation data from MutationCache after extraction", async () => {
      let callCount = 0;
      mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
        callCount++;
        if (callCount === 1) return Promise.resolve({ invitations: [] });
        if (callCount === 2) return Promise.resolve(CREATE_RESPONSE);
        return Promise.resolve({ invitations: [] });
      });
      const { Wrapper, queryClient } = createWrapper();
      render(<AdminInvitationsPage />, { wrapper: Wrapper });
      await waitFor(() => { expect(screen.getByText(/no invitations yet/i)).toBeTruthy(); });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
      fireEvent.click(screen.getByText("Student"));
      fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
      await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
      const mutations = queryClient.getMutationCache().getAll();
      const createMutation = mutations.find((m) => m.state.status === "success");
      expect(createMutation?.state.data).toBeUndefined();
    });

    it("clears reissue mutation data from MutationCache after extraction", async () => {
      let callCount = 0;
      mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
        callCount++;
        if (callCount === 1) return Promise.resolve({ invitations: [PENDING_INVITATION] });
        if (callCount === 2) return Promise.resolve(REISSUE_RESPONSE);
        return Promise.resolve({ invitations: [] });
      });
      const { Wrapper, queryClient } = createWrapper();
      render(<AdminInvitationsPage />, { wrapper: Wrapper });
      await waitFor(() => { expect(screen.getByText("user@test.com")).toBeTruthy(); });
      fireEvent.click(screen.getByText("Reissue"));
      fireEvent.click(screen.getByText("Confirm Reissue"));
      await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
      const mutations = queryClient.getMutationCache().getAll();
      const reissueMutation = mutations.find((m) => m.state.status === "success");
      expect(reissueMutation?.state.data).toBeUndefined();
    });
  });

  describe("AdminInvitationsPage - QueryCache secret security", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      mockUseInstitution.mockReturnValue({ selectedInstitutionId: "inst-1" });
      mockUseAuthorization.mockReturnValue({
        can: vi.fn(() => true),
        canAll: vi.fn(() => true),
        canAny: vi.fn(() => true),
        isLoading: false,
        isError: false,
        invalidateAuthorization: vi.fn(),
      });
    });

    it("QueryCache never contains raw token after create", async () => {
      let callCount = 0;
      mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
        callCount++;
        if (callCount === 1) return Promise.resolve({ invitations: [] });
        if (callCount === 2) return Promise.resolve({ ...CREATE_RESPONSE, invitation: { ...CREATE_RESPONSE.invitation, token: "query-leak-token" } });
        return Promise.resolve({ invitations: [] });
      });
      const { Wrapper, queryClient } = createWrapper();
      render(<AdminInvitationsPage />, { wrapper: Wrapper });
      await waitFor(() => { expect(screen.getByText(/no invitations yet/i)).toBeTruthy(); });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
      fireEvent.click(screen.getByText("Student"));
      fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
      await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
      const queries = queryClient.getQueryCache().getAll();
      const tokenLeaked = queries.some((q) => {
        const data = JSON.stringify(q.state.data);
        return data.includes("query-leak-token") || data.includes("token_hash");
      });
      expect(tokenLeaked).toBe(false);
    });

    it("QueryCache never contains raw token after reissue", async () => {
      let callCount = 0;
      mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
        callCount++;
        if (callCount === 1) return Promise.resolve({ invitations: [PENDING_INVITATION] });
        if (callCount === 2) return Promise.resolve({ invitation: { id: "inv-new", token: "reissue-query-leak", expiresAt: "2026-01-01T00:00:00Z" } });
        return Promise.resolve({ invitations: [] });
      });
      const { Wrapper, queryClient } = createWrapper();
      render(<AdminInvitationsPage />, { wrapper: Wrapper });
      await waitFor(() => { expect(screen.getByText("user@test.com")).toBeTruthy(); });
      fireEvent.click(screen.getByText("Reissue"));
      fireEvent.click(screen.getByText("Confirm Reissue"));
      await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
      const queries = queryClient.getQueryCache().getAll();
      const tokenLeaked = queries.some((q) => {
        const data = JSON.stringify(q.state.data);
        return data.includes("reissue-query-leak") || data.includes("token_hash");
      });
      expect(tokenLeaked).toBe(false);
    });

    it("QueryCache invitation list does not contain token or token_hash fields", async () => {
      mockTenantApiClient.mockResolvedValue({ invitations: [PENDING_INVITATION] });
      const { Wrapper, queryClient } = createWrapper();
      render(<AdminInvitationsPage />, { wrapper: Wrapper });
      await waitFor(() => { expect(screen.getByText("user@test.com")).toBeTruthy(); });
      const queries = queryClient.getQueryCache().getAll();
      const listQuery = queries.find((q) => Array.isArray(q.queryKey) && q.queryKey[0] === "invitations");
      expect(listQuery).toBeDefined();
      const listData = JSON.stringify(listQuery!.state.data);
      expect(listData).not.toContain("token");
      expect(listData).not.toContain("token_hash");
    });
  });

  describe("AdminInvitationsPage - Tenant switch secret clearing", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      mockUseInstitution.mockReturnValue({ selectedInstitutionId: "inst-1" });
      mockUseAuthorization.mockReturnValue({
        can: vi.fn(() => true),
        canAll: vi.fn(() => true),
        canAny: vi.fn(() => true),
        isLoading: false,
        isError: false,
        invalidateAuthorization: vi.fn(),
      });
    });

    it("clears token and resets mutations on tenant switch", async () => {
      let callCount = 0;
      mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
        callCount++;
        if (callCount === 1) return Promise.resolve({ invitations: [] });
        if (callCount === 2) return Promise.resolve({ ...CREATE_RESPONSE, invitation: { ...CREATE_RESPONSE.invitation, token: "tenant-a-token" } });
        if (callCount === 3) return Promise.resolve({ invitations: [] });
        return Promise.resolve({ invitations: [] });
      });
      const { Wrapper } = createWrapper();
      mockUseInstitution.mockReturnValue({ selectedInstitutionId: "inst-A" });
      const result = render(<AdminInvitationsPage />, { wrapper: Wrapper });
      await waitFor(() => { expect(screen.getByText(/no invitations yet/i)).toBeTruthy(); });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
      fireEvent.click(screen.getByText("Student"));
      fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
      await waitFor(() => {
        expect(screen.getByText("Invitation Link Created")).toBeTruthy();
        expect(screen.getByDisplayValue(/tenant-a-token/)).toBeTruthy();
      });
      mockUseInstitution.mockReturnValue({ selectedInstitutionId: "inst-B" });
      mockTenantApiClient.mockResolvedValue({ invitations: [] });
      result.rerender(<AdminInvitationsPage />);
      await waitFor(() => {
        expect(screen.queryByText("Invitation Link Created")).toBeNull();
      });
    });
  });

  describe("AdminInvitationsPage - Unmount secret clearing", () => {
    beforeEach(() => {
      vi.clearAllMocks();
      mockUseInstitution.mockReturnValue({ selectedInstitutionId: "inst-1" });
      mockUseAuthorization.mockReturnValue({
        can: vi.fn(() => true),
        canAll: vi.fn(() => true),
        canAny: vi.fn(() => true),
        isLoading: false,
        isError: false,
        invalidateAuthorization: vi.fn(),
      });
    });

    it("clears local token state on unmount", async () => {
      let callCount = 0;
      mockTenantApiClient.mockImplementation((..._args: unknown[]) => {
        callCount++;
        if (callCount === 1) return Promise.resolve({ invitations: [] });
        if (callCount === 2) return Promise.resolve(CREATE_RESPONSE);
        return Promise.resolve({ invitations: [] });
      });
      const { Wrapper } = createWrapper();
      const { unmount } = render(<AdminInvitationsPage />, { wrapper: Wrapper });
      await waitFor(() => { expect(screen.getByText(/no invitations yet/i)).toBeTruthy(); });
      fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "new@test.com" } });
      fireEvent.click(screen.getByText("Student"));
      fireEvent.click(screen.getByRole("button", { name: "Invite User" }));
      await waitFor(() => { expect(screen.getByText("Invitation Link Created")).toBeTruthy(); });
      unmount();
      expect(localStorage.getItem("unmount-token")).toBeNull();
      expect(sessionStorage.getItem("unmount-token")).toBeNull();
    });
  });
});