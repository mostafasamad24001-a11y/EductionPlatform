import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { resolveSupabasePublicConfig } from "./supabase-public-config";

// ---------------------------------------------------------------------------
// Mock Supabase client
// ---------------------------------------------------------------------------

const { mockGetSession, mockSignInWithPassword, mockSignOut, mockOnAuthStateChange } =
  vi.hoisted(() => ({
    mockGetSession: vi.fn(),
    mockSignInWithPassword: vi.fn(),
    mockSignOut: vi.fn(),
    mockOnAuthStateChange: vi.fn(),
  }));

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    auth: {
      getSession: mockGetSession,
      signInWithPassword: mockSignInWithPassword,
      signOut: mockSignOut,
      onAuthStateChange: mockOnAuthStateChange,
    },
  })),
}));

describe("Supabase client", () => {
  it("requires a valid HTTPS project origin in production", () => {
    expect(() =>
      resolveSupabasePublicConfig(
        "https://project.supabase.co",
        "public-anon-key",
        true,
      ),
    ).not.toThrow();

    for (const value of [
      "http://project.supabase.co",
      "/auth",
      "https://localhost",
      "https://127.0.0.1",
      "https://user:password@project.supabase.co",
      "https://project.supabase.co/path",
      "https://project.supabase.co?redirect=elsewhere",
    ]) {
      expect(() =>
        resolveSupabasePublicConfig(value, "public-anon-key", true),
      ).toThrow("VITE_SUPABASE_URL");
    }
  });

  it("retains local HTTP Supabase URLs in development", () => {
    expect(
      resolveSupabasePublicConfig(
        "http://127.0.0.1:54321",
        "local-anon-key",
        false,
      ).supabaseUrl,
    ).toBe("http://127.0.0.1:54321");
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    mockOnAuthStateChange.mockReturnValue({
      data: { subscription: { unsubscribe: vi.fn() } },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("creates client with correct configuration", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const { supabase } = await import("./supabase");

    expect(supabase).toBeDefined();
    expect(createClient).toHaveBeenCalledWith(
      "https://test.supabase.co",
      "test-anon-key",
      expect.objectContaining({
        auth: expect.objectContaining({
          persistSession: false,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        }),
      }),
    );
  });

  it("never writes a Supabase session to a durable web storage origin", async () => {
    vi.resetModules();
    const { createClient } = await import("@supabase/supabase-js");
    await import("./supabase");

    const options = vi.mocked(createClient).mock.calls[0]?.[2] as {
      auth?: { persistSession?: boolean; storage?: Storage };
    };

    expect(options.auth?.persistSession).toBe(false);

    const storage = options.auth?.storage;
    expect(storage).toBeDefined();
    storage?.setItem("education-template:auth", "durable-token");
    expect(window.localStorage.getItem("education-template:auth")).toBeNull();
    expect(window.sessionStorage.getItem("education-template:auth")).toBeNull();
    expect(storage?.getItem("education-template:auth")).toBe("durable-token");
    storage?.removeItem("education-template:auth");
    expect(storage?.getItem("education-template:auth")).toBeNull();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it("getAccessToken returns access token when session exists", async () => {
    mockGetSession.mockResolvedValue({
      data: {
        session: {
          access_token: "test-access-token-abc123",
          user: { id: "user-1" },
        },
      },
      error: null,
    });

    const { getAccessToken } = await import("./auth-token");
    const token = await getAccessToken();

    expect(token).toBe("test-access-token-abc123");
  });

  it("getAccessToken returns null when no session", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: null },
      error: null,
    });

    const { getAccessToken } = await import("./auth-token");
    const token = await getAccessToken();

    expect(token).toBeNull();
  });

  it("isLocalAuthMode stays false in hosted test mode", async () => {
    const { isLocalAuthMode } = await import("./supabase");

    expect(isLocalAuthMode).toBe(false);
  });

  it("getAccessToken calls getSession (request-time freshness)", async () => {
    const { getAccessToken } = await import("./auth-token");

    await getAccessToken();
    await getAccessToken();

    expect(mockGetSession).toHaveBeenCalledTimes(2);
  });
});

// ---------------------------------------------------------------------------
// Local development auth mode (VITE_AUTH_MODE=local)
// ---------------------------------------------------------------------------

describe("local auth mode (VITE_AUTH_MODE=local)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });
    vi.resetModules();
    vi.stubEnv("VITE_AUTH_MODE", "local");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    window.localStorage.clear();
  });

  it("loads without throwing even when the Supabase env keys are absent", async () => {
    vi.stubEnv("VITE_SUPABASE_URL", "");
    vi.stubEnv("VITE_SUPABASE_ANON_KEY", "");

    const module = await import("./supabase");
    const { createClient } = await import("@supabase/supabase-js");

    expect(module.isLocalAuthMode).toBe(true);
    expect(module.supabase).toBeDefined();
    expect(createClient).toHaveBeenCalledWith(
      "http://localhost:54321",
      "local-mode-unused",
      expect.any(Object),
    );
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it("getAccessToken returns the in-memory local token without a Supabase session", async () => {
    const { writeLocalToken } = await import("./local-auth");
    writeLocalToken("local-dev-jwt");

    const { getAccessToken } = await import("./auth-token");
    const token = await getAccessToken();

    expect(token).toBe("local-dev-jwt");
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it("keeps the local token out of localStorage (memory only)", async () => {
    const { writeLocalToken } = await import("./local-auth");
    writeLocalToken("local-dev-jwt");

    expect(window.localStorage.length).toBe(0);

    const { getAccessToken } = await import("./auth-token");
    await getAccessToken();

    expect(window.localStorage.length).toBe(0);
  });

  it("getAccessToken returns null when no local token is stored", async () => {
    const { getAccessToken } = await import("./auth-token");
    const token = await getAccessToken();

    expect(token).toBeNull();
    expect(mockGetSession).not.toHaveBeenCalled();
  });
});
