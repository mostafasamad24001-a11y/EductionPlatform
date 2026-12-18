import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { AuthProvider, useAuth } from "./auth-adapter";
import { ApiClientError } from "./api-client";
import { appLifecycleStore } from "./app-lifecycle";

// ---------------------------------------------------------------------------
// Mock Supabase client (NOT the auth-adapter module)
// ---------------------------------------------------------------------------

let authStateChangeCallback: ((event: string, session: unknown) => void) | null = null;

const {
  mockGetSession,
  mockSignInWithPassword,
  mockSignOut,
  mockUnsubscribe,
  mockRefreshSupabaseSession,
} = vi.hoisted(
  () => ({
    mockGetSession: vi.fn(),
    mockSignInWithPassword: vi.fn(),
    mockSignOut: vi.fn(),
    mockUnsubscribe: vi.fn(),
    mockRefreshSupabaseSession: vi.fn(),
  }),
);

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: {
      getSession: mockGetSession,
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      refreshSession: mockRefreshSupabaseSession,
      onAuthStateChange: vi.fn((cb: (event: string, session: unknown) => void) => {
        authStateChangeCallback = cb;
        return { data: { subscription: { unsubscribe: mockUnsubscribe } } };
      }),
    },
  })),
}));

// ---------------------------------------------------------------------------
// Mock apiClient (local dev auth calls go through the Fastify API client)
// ---------------------------------------------------------------------------

const { mockApiClient } = vi.hoisted(() => ({ mockApiClient: vi.fn() }));

vi.mock("./api-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api-client")>();
  return { ...actual, apiClient: mockApiClient };
});

// ---------------------------------------------------------------------------
// Mock the cookie restore path (single-flight refresh helper)
// ---------------------------------------------------------------------------

const { mockRefreshSession } = vi.hoisted(() => ({
  mockRefreshSession: vi.fn(),
}));

const { mockRefreshCurrentSession } = vi.hoisted(() => ({
  mockRefreshCurrentSession: vi.fn(),
}));

vi.mock("./session-refresh", () => ({
  refreshSessionOnce: (...args: unknown[]) => mockRefreshSession(...args),
  refreshSessionResultOnce: (...args: unknown[]) =>
    mockRefreshSession(...args).then(
      (session: {
        accessToken: string;
        userId: string;
        email: string;
      } | null) =>
        session
          ? { ok: true, session }
          : { ok: false, reason: "expired" },
    ),
  refreshCurrentSessionOnce: (...args: unknown[]) =>
    mockRefreshCurrentSession(...args),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockSession(overrides?: Record<string, unknown>) {
  return {
    access_token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    user: { id: "user-1", email: "test@example.com" },
    ...overrides,
  };
}

function AuthProviderWrapper({ children }: { children: ReactNode }) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}

describe("AuthProvider + useAuth", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authStateChangeCallback = null;
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSignInWithPassword.mockResolvedValue({ data: {}, error: null });
    mockSignOut.mockResolvedValue({ error: null });
    mockRefreshSupabaseSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });
    mockRefreshCurrentSession.mockResolvedValue(true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  // -----------------------------------------------------------------------
  // Initial session restoration
  // -----------------------------------------------------------------------

  it("starts in initializing state", () => {
    mockGetSession.mockReturnValue(new Promise(() => {})); // never resolves

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    expect(result.current.isInitializing).toBe(true);
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.session).toBeNull();
  });

  it("restores existing session on mount", async () => {
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.session).toEqual(session);
    expect(result.current.supabaseUser).toEqual(session.user);
  });

  it("refreshes a near-expiry hosted session when a native app resumes", async () => {
    vi.spyOn(Capacitor, "isNativePlatform").mockReturnValue(true);
    const staleSession = createMockSession({
      expires_at: Math.floor(Date.now() / 1000) - 5,
    });
    mockGetSession.mockResolvedValue({
      data: { session: staleSession },
      error: null,
    });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await act(async () => {
      appLifecycleStore.transition(false, "native");
      appLifecycleStore.transition(true, "native");
      await Promise.resolve();
    });

    expect(mockRefreshCurrentSession).toHaveBeenCalledTimes(1);
  });

  it("sets unauthenticated when no session", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.session).toBeNull();
  });

  // -----------------------------------------------------------------------
  // onAuthStateChange events
  // -----------------------------------------------------------------------

  it("handles SIGNED_IN event", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    const session = createMockSession();
    act(() => {
      authStateChangeCallback!("SIGNED_IN", session);
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.session).toEqual(session);
  });

  it("handles SIGNED_OUT event", async () => {
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    act(() => {
      authStateChangeCallback!("SIGNED_OUT", null);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.session).toBeNull();
  });

  it("handles TOKEN_REFRESHED event", async () => {
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    const refreshedSession = createMockSession({
      access_token: "refreshed-token",
    });
    act(() => {
      authStateChangeCallback!("TOKEN_REFRESHED", refreshedSession);
    });

    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.session).toEqual(refreshedSession);
  });

  // -----------------------------------------------------------------------
  // PASSWORD_RECOVERY event
  // -----------------------------------------------------------------------

  it("sets isPasswordRecovery true on PASSWORD_RECOVERY event", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    const session = createMockSession();
    act(() => {
      authStateChangeCallback!("PASSWORD_RECOVERY", session);
    });

    expect(result.current.isPasswordRecovery).toBe(true);
    expect(result.current.isAuthenticated).toBe(true);
    expect(result.current.session).toEqual(session);
  });

  it("preserves isPasswordRecovery on subsequent SIGNED_IN", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    act(() => {
      authStateChangeCallback!("PASSWORD_RECOVERY", createMockSession());
    });
    expect(result.current.isPasswordRecovery).toBe(true);

    act(() => {
      authStateChangeCallback!("SIGNED_IN", createMockSession());
    });
    expect(result.current.isPasswordRecovery).toBe(true);
  });

  it("preserves isPasswordRecovery on TOKEN_REFRESHED", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    act(() => {
      authStateChangeCallback!("PASSWORD_RECOVERY", createMockSession());
    });
    expect(result.current.isPasswordRecovery).toBe(true);

    act(() => {
      authStateChangeCallback!(
        "TOKEN_REFRESHED",
        createMockSession({ access_token: "new-token" }),
      );
    });
    expect(result.current.isPasswordRecovery).toBe(true);
  });

  it("preserves isPasswordRecovery on USER_UPDATED", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    act(() => {
      authStateChangeCallback!("PASSWORD_RECOVERY", createMockSession());
    });
    expect(result.current.isPasswordRecovery).toBe(true);

    act(() => {
      authStateChangeCallback!("USER_UPDATED", createMockSession());
    });
    expect(result.current.isPasswordRecovery).toBe(true);
  });

  it("clears isPasswordRecovery on SIGNED_OUT", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    act(() => {
      authStateChangeCallback!("PASSWORD_RECOVERY", createMockSession());
    });
    expect(result.current.isPasswordRecovery).toBe(true);

    act(() => {
      authStateChangeCallback!("SIGNED_OUT", null);
    });
    expect(result.current.isPasswordRecovery).toBe(false);
    expect(result.current.isAuthenticated).toBe(false);
  });

  it("starts with isPasswordRecovery false", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    expect(result.current.isPasswordRecovery).toBe(false);
  });

  // -----------------------------------------------------------------------
  // Login
  // -----------------------------------------------------------------------

  it("login calls signInWithPassword", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    let loginResult: { error?: string } | undefined;
    await act(async () => {
      loginResult = await result.current.login("user@test.com", "password123");
    });

    expect(mockSignInWithPassword).toHaveBeenCalledWith({
      email: "user@test.com",
      password: "password123",
    });
    expect(loginResult?.error).toBeUndefined();
  });

  it("login returns generic error on failure", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSignInWithPassword.mockResolvedValue({
      data: {},
      error: { message: "Invalid login credentials" },
    });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    let loginResult: { error?: string } | undefined;
    await act(async () => {
      loginResult = await result.current.login("user@test.com", "wrong");
    });

    expect(loginResult).toEqual({
      error: "login_failed",
      reason: "invalidCredentials",
    });
  });

  it("classifies rate-limited sign-in without exposing provider error details", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockSignInWithPassword.mockResolvedValue({
      data: {},
      error: {
        status: 429,
        code: "over_request_rate_limit",
        message: "provider internals must not be returned",
      },
    });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    let loginResult:
      | Awaited<ReturnType<typeof result.current.login>>
      | undefined;
    await act(async () => {
      loginResult = await result.current.login("user@test.com", "password123");
    });

    expect(loginResult).toEqual({
      error: "login_failed",
      reason: "rateLimit",
    });
    expect(JSON.stringify(loginResult)).not.toContain("provider internals");
  });

  // -----------------------------------------------------------------------
  // Logout
  // -----------------------------------------------------------------------

  it("logout calls signOut with scope: local", async () => {
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await act(async () => {
      await result.current.logout();
    });

    expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
  });

  // -----------------------------------------------------------------------
  // Listener cleanup
  // -----------------------------------------------------------------------

  it("unsubscribes from auth state change on unmount", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const { unmount } = renderHook(() => useAuth(), {
      wrapper: AuthProviderWrapper,
    });

    await waitFor(() => {
      expect(authStateChangeCallback).not.toBeNull();
    });

    unmount();

    expect(mockUnsubscribe).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// SIGNED_OUT QueryClient cache clearing — real cache-state assertions
// ---------------------------------------------------------------------------

describe("SIGNED_OUT QueryClient cache clearing", () => {
  let queryClient: QueryClient;

  function CacheTestWrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    );
  }

  const AUTHORIZATION_KEY = [
    "authorization",
    "user-1",
    "550e8400-e29b-41d4-a716-446655440000",
  ];
  const OTHER_KEY = ["me"];

  const AUTHORIZATION_DATA = {
    institutionId: "550e8400-e29b-41d4-a716-446655440000",
    membershipId: "660e8400-e29b-41d4-a716-446655440001",
    roles: ["student"],
    permissions: ["users.read", "content.read"],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity } },
    });
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    // The supabase mock's onAuthStateChange was already called during AuthProvider mount.
    // We use the module-level authStateChangeCallback since it captures ALL calls.
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("SIGNED_OUT clears both authorization and other authenticated cache entries", async () => {
    // Start authenticated — the state transition from authenticated→unauthenticated
    // is what triggers the queryClient.clear() effect
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: CacheTestWrapper,
    });

    // Wait for authenticated init
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    // Populate cache with authorization data and another key
    queryClient.setQueryData(AUTHORIZATION_KEY, AUTHORIZATION_DATA);
    queryClient.setQueryData(OTHER_KEY, { user: { id: "user-1" } });

    // Verify both entries exist
    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toEqual(AUTHORIZATION_DATA);
    expect(queryClient.getQueryData(OTHER_KEY)).toEqual({ user: { id: "user-1" } });

    // Emit SIGNED_OUT event — triggers state change authenticated→unauthenticated
    act(() => {
      authStateChangeCallback!("SIGNED_OUT", null);
    });

    // Wait for the useEffect cache-clear to settle
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(false);
    });

    // Both cache entries must be cleared by queryClient.clear()
    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toBeUndefined();
    expect(queryClient.getQueryData(OTHER_KEY)).toBeUndefined();
    expect(result.current.isPasswordRecovery).toBe(false);
  });

  it("does NOT clear cache during isInitializing state", async () => {
    // Mock getSession to never resolve — keeps isInitializing = true
    mockGetSession.mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useAuth(), {
      wrapper: CacheTestWrapper,
    });

    // Confirm still initializing
    expect(result.current.isInitializing).toBe(true);

    // Populate cache while initializing
    queryClient.setQueryData(AUTHORIZATION_KEY, AUTHORIZATION_DATA);

    // Wait a tick — cache should NOT be cleared during initialization
    await new Promise((r) => setTimeout(r, 100));

    // Still initializing
    expect(result.current.isInitializing).toBe(true);
    // Cache preserved — queryClient.clear() not called
    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toEqual(AUTHORIZATION_DATA);
  });

  it("authenticated initialization preserves cache", async () => {
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: CacheTestWrapper,
    });

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(true);

    // Populate cache after authenticated init
    queryClient.setQueryData(AUTHORIZATION_KEY, AUTHORIZATION_DATA);

    // Wait a tick — cache should remain (authenticated → effect condition is false)
    await new Promise((r) => setTimeout(r, 100));

    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toEqual(AUTHORIZATION_DATA);
    expect(result.current.isAuthenticated).toBe(true);
  });

  it("TOKEN_REFRESHED preserves the authenticated cache (rotation is not a sign-out)", async () => {
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: CacheTestWrapper,
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    queryClient.setQueryData(AUTHORIZATION_KEY, AUTHORIZATION_DATA);
    queryClient.setQueryData(OTHER_KEY, { user: { id: "user-1" } });

    const refreshedSession = createMockSession({
      access_token: "rotated-access-token",
    });
    act(() => {
      authStateChangeCallback!("TOKEN_REFRESHED", refreshedSession);
    });

    await waitFor(() => {
      expect(result.current.session?.access_token).toBe("rotated-access-token");
    });

    // Single-flight token rotation must never wipe identity-sensitive state.
    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toEqual(AUTHORIZATION_DATA);
    expect(queryClient.getQueryData(OTHER_KEY)).toEqual({ user: { id: "user-1" } });
    expect(result.current.isAuthenticated).toBe(true);
  });

  it("clears identity-scoped cache when the hosted user changes directly", async () => {
    const userASession = createMockSession();
    mockGetSession.mockResolvedValue({
      data: { session: userASession },
      error: null,
    });

    const { result } = renderHook(() => useAuth(), {
      wrapper: CacheTestWrapper,
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    queryClient.setQueryData(AUTHORIZATION_KEY, AUTHORIZATION_DATA);
    queryClient.setQueryData(OTHER_KEY, { user: { id: "user-1" } });

    const userBSession = createMockSession({
      user: { id: "user-2", email: "other@example.com" },
    });
    act(() => {
      authStateChangeCallback!("SIGNED_IN", userBSession);
    });

    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toBeUndefined();
    expect(queryClient.getQueryData(OTHER_KEY)).toBeUndefined();
    expect(result.current.supabaseUser?.id).toBe("user-2");
  });

  it("logout() triggers signOut and SIGNED_OUT clears cache via effect", async () => {
    const session = createMockSession();
    mockGetSession.mockResolvedValue({ data: { session }, error: null });

    const { result } = renderHook(() => useAuth(), {
      wrapper: CacheTestWrapper,
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    // Populate cache
    queryClient.setQueryData(AUTHORIZATION_KEY, AUTHORIZATION_DATA);
    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toEqual(AUTHORIZATION_DATA);

    // logout() calls signOut — mock signOut doesn't auto-trigger SIGNED_OUT,
    // so we emit it manually through the actual auth subscription mechanism
    await act(async () => {
      await result.current.logout();
    });

    expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });

    // Emit SIGNED_OUT through the real auth subscription mechanism
    act(() => {
      authStateChangeCallback!("SIGNED_OUT", null);
    });

    // Wait for effect to settle
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(false);
    });

    // Cache is cleared by the useEffect, not by logout() directly
    expect(queryClient.getQueryData(AUTHORIZATION_KEY)).toBeUndefined();
    expect(result.current.isPasswordRecovery).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Local development auth (VITE_AUTH_MODE=local)
// ---------------------------------------------------------------------------

describe("local development auth (VITE_AUTH_MODE=local)", () => {
  const ADMIN_ID = "10000000-0000-4000-8000-000000000001";
  const ADMIN_EMAIL = "admin@education-template.local";

  let queryClient: QueryClient;
  /**
   * Re-imported after vi.resetModules() so seeding and assertions hit the
   * SAME module instance the freshly imported auth adapter reads from —
   * the local session store is in-memory, not localStorage.
   */
  let localAuth: typeof import("./local-auth");
  let authAdapter: typeof import("./auth-adapter");

  /**
   * Synchronous: the adapter module is imported in beforeEach so rendering
   * never crosses an await boundary before React mounts. That keeps the
   * first promise-driven state update inside act().
   */
  function renderLocalAuth() {
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>
        <authAdapter.AuthProvider>{children}</authAdapter.AuthProvider>
      </QueryClientProvider>
    );
    return renderHook(() => authAdapter.useAuth(), { wrapper });
  }

  function seedLocalSession(token = "stored-local-jwt"): void {
    localAuth.writeLocalSession(token, { id: ADMIN_ID, email: ADMIN_EMAIL });
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();
    vi.stubEnv("VITE_AUTH_MODE", "local");
    window.localStorage.clear();
    localAuth = await import("./local-auth");
    localAuth.clearLocalSession();
    authAdapter = await import("./auth-adapter");
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockApiClient.mockResolvedValue(undefined);
    mockRefreshSession.mockResolvedValue(null);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    window.localStorage.clear();
  });

  it("starts unauthenticated when neither memory nor cookie holds a session", async () => {
    const { result } = renderLocalAuth();

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.session).toBeNull();
    expect(mockApiClient).not.toHaveBeenCalled();
    expect(mockGetSession).not.toHaveBeenCalled();
    // The cookie restore path is always attempted when memory is empty.
    expect(mockRefreshSession).toHaveBeenCalledTimes(1);
  });

  it("restores the session from the HttpOnly refresh cookie after a reload", async () => {
    mockRefreshSession.mockResolvedValue({
      accessToken: "cookie-refreshed-jwt",
      expiresIn: 900,
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      source: "local",
    });

    const { result } = renderLocalAuth();

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(result.current.session?.access_token).toBe("cookie-refreshed-jwt");
    expect(result.current.supabaseUser?.id).toBe(ADMIN_ID);
    expect(localAuth.readLocalToken()).toBe("cookie-refreshed-jwt");
    // The refresh cookie never substitutes for an identity validation call.
    expect(mockApiClient).not.toHaveBeenCalled();
  });

  it("stays unauthenticated when the refresh cookie is dead", async () => {
    mockRefreshSession.mockResolvedValue(null);

    const { result } = renderLocalAuth();

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(localAuth.readLocalToken()).toBeNull();
  });

  it("restores a stored local session after validating it", async () => {
    seedLocalSession("stored-local-jwt");
    mockApiClient.mockResolvedValue({
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      source: "local",
    });

    const { result } = renderLocalAuth();

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(result.current.session?.access_token).toBe("stored-local-jwt");
    expect(result.current.supabaseUser?.id).toBe(ADMIN_ID);
    expect(result.current.isPasswordRecovery).toBe(false);
    expect(mockApiClient).toHaveBeenCalledWith("/auth/local/me");
    // Memory already held a token — no cookie round-trip needed.
    expect(mockRefreshSession).not.toHaveBeenCalled();
  });

  it("clears a rejected stored token (401 fails closed)", async () => {
    seedLocalSession("stale-local-jwt");
    mockApiClient.mockRejectedValue(
      new ApiClientError(401, {
        code: "AUTH_INVALID_TOKEN",
        message: "Invalid authentication token",
      }),
    );

    const { result } = renderLocalAuth();

    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(localAuth.readLocalToken()).toBeNull();
  });

  it("keeps the stored session when validation hits a network error", async () => {
    seedLocalSession("stored-local-jwt");
    mockApiClient.mockRejectedValue(new TypeError("network down"));

    const { result } = renderLocalAuth();

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    expect(localAuth.readLocalToken()).toBe("stored-local-jwt");
  });

  it("login posts to /auth/local/login and stores the issued token", async () => {
    mockApiClient.mockResolvedValue({
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      token: "fresh-local-jwt",
      source: "local",
    });

    const { result } = renderLocalAuth();
    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    let loginResult: { error?: string } | undefined;
    await act(async () => {
      loginResult = await result.current.login(ADMIN_EMAIL, "local-dev");
    });

    expect(mockApiClient).toHaveBeenCalledWith("/auth/local/login", {
      method: "POST",
      body: { email: ADMIN_EMAIL, password: "local-dev" },
    });
    expect(loginResult?.error).toBeUndefined();
    expect(result.current.isAuthenticated).toBe(true);
    expect(localAuth.readLocalToken()).toBe("fresh-local-jwt");
  });

  it("login while already authenticated clears the outgoing identity's cache", async () => {
    // Session restore as user A…
    seedLocalSession("outgoing-local-jwt");
    mockApiClient.mockResolvedValueOnce({
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      source: "local",
    });
    // …then a direct persona login as user B (no sign-out event in between).
    mockApiClient.mockResolvedValueOnce({
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      token: "replacement-local-jwt",
      source: "local",
    });

    const { result } = renderLocalAuth();
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    // Outgoing identity's cached server state.
    queryClient.setQueryData(["authorization", "user-1", "inst-a"], {
      permissions: ["users.read"],
    });
    queryClient.setQueryData(["me"], { user: { id: ADMIN_ID } });
    expect(
      queryClient.getQueryData(["authorization", "user-1", "inst-a"]),
    ).toBeDefined();

    await act(async () => {
      await result.current.login(ADMIN_EMAIL, "local-dev");
    });

    // New identity is active…
    expect(result.current.isAuthenticated).toBe(true);
    expect(localAuth.readLocalToken()).toBe("replacement-local-jwt");
    // …and the outgoing identity's cache was removed before it became active.
    expect(
      queryClient.getQueryData(["authorization", "user-1", "inst-a"]),
    ).toBeUndefined();
    expect(queryClient.getQueryData(["me"])).toBeUndefined();
  });

  it("login surfaces the API error and stays unauthenticated", async () => {
    mockApiClient.mockRejectedValue(
      new ApiClientError(403, {
        code: "AUTH_PERSONA_NOT_ALLOWED",
        message: "Email not in the local persona allowlist.",
      }),
    );

    const { result } = renderLocalAuth();
    await waitFor(() => {
      expect(result.current.isInitializing).toBe(false);
    });

    let loginResult: { error?: string } | undefined;
    await act(async () => {
      loginResult = await result.current.login("stranger@example.com", "x");
    });

    expect(loginResult?.error).toBe(
      "login_failed",
    );
    expect(result.current.isAuthenticated).toBe(false);
    expect(localAuth.readLocalToken()).toBeNull();
  });

  it("logout posts to /auth/logout, revokes the session and clears memory", async () => {
    seedLocalSession("stored-local-jwt");
    mockApiClient.mockResolvedValue({
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      source: "local",
    });

    const { result } = renderLocalAuth();
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    await act(async () => {
      await result.current.logout();
    });

    expect(mockApiClient).toHaveBeenCalledWith(
      "/auth/logout",
      expect.objectContaining({ method: "POST" }),
    );
    expect(result.current.isAuthenticated).toBe(false);
    expect(result.current.session).toBeNull();
    expect(localAuth.readLocalToken()).toBeNull();
    expect(localAuth.readLocalStoredUser()).toBeNull();
  });

  it("logout clears the query cache through the unauthenticated transition", async () => {
    seedLocalSession("stored-local-jwt");
    mockApiClient.mockResolvedValue({
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      source: "local",
    });

    const { result } = renderLocalAuth();
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    queryClient.setQueryData(["me"], { user: { id: ADMIN_ID } });
    expect(queryClient.getQueryData(["me"])).toBeDefined();

    await act(async () => {
      await result.current.logout();
    });

    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(false);
    });

    expect(queryClient.getQueryData(["me"])).toBeUndefined();
  });

  it("logout succeeds even when the API call fails (memory is discarded anyway)", async () => {
    seedLocalSession("stored-local-jwt");
    mockApiClient.mockResolvedValue({
      userId: ADMIN_ID,
      email: ADMIN_EMAIL,
      source: "local",
    });

    const { result } = renderLocalAuth();
    await waitFor(() => {
      expect(result.current.isAuthenticated).toBe(true);
    });

    mockApiClient.mockRejectedValue(new TypeError("network down"));

    await act(async () => {
      await result.current.logout();
    });

    expect(result.current.isAuthenticated).toBe(false);
    expect(localAuth.readLocalToken()).toBeNull();
  });
});
