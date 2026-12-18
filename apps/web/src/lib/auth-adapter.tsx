import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { subscribeAppLifecycle } from "./app-lifecycle";
import type { Session, User, AuthChangeEvent } from "@supabase/supabase-js";
import { AUTH_ACCESS_TOKEN_TTL_SECONDS } from "@education-template/shared";
import { ApiClientError, apiClient } from "./api-client";
import { isLocalAuthMode } from "./auth-mode";
import { loadSupabaseClient } from "./supabase-loader";
import {
  bootstrapNativeCsrfToken,
  clearNativeCsrfToken,
  setNativeCsrfToken,
} from "./csrf";
import {
  refreshCurrentSessionOnce,
  refreshSessionResultOnce,
} from "./session-refresh";
import {
  clearLocalSession,
  readLocalStoredUser,
  readLocalToken,
  writeLocalSession,
  type LocalStoredUser,
} from "./local-auth";

// Start fetching hosted auth alongside the initial app render. Local-auth
// builds never request this chunk.
const hostedSupabaseClientPromise = isLocalAuthMode
  ? null
  : loadSupabaseClient();

/**
 * Supabase session state.
 *
 * Separate from application bootstrap state (GET /api/v1/me via TanStack Query).
 * A Supabase session existing does NOT automatically mean application access is valid.
 */
interface AuthState {
  /** Current Supabase session — null if unauthenticated */
  session: Session | null;
  /** Current Supabase user — null if unauthenticated */
  supabaseUser: User | null;
  /** True while initial session restoration is in progress */
  isInitializing: boolean;
  /** True if a valid Supabase session exists */
  isAuthenticated: boolean;
  /**
   * True when a PASSWORD_RECOVERY event has been confirmed by the SDK
   * in the current page lifecycle. This is the SOLE entry into recovery mode.
   */
  isPasswordRecovery: boolean;
}

type LoginFailureReason = "invalidCredentials" | "rateLimit" | "network" | "server";

interface AuthContextValue extends AuthState {
  /** Sign in with email/password via Supabase Auth */
  login: (
    email: string,
    password: string,
  ) => Promise<{ error?: string; reason?: LoginFailureReason }>;
  /** Sign out current session (scope: local — does not affect other devices) */
  logout: () => Promise<void>;
}

function classifyLoginFailure(error: unknown): LoginFailureReason {
  const status =
    error instanceof ApiClientError
      ? error.status
      : error && typeof error === "object" && "status" in error &&
          typeof error.status === "number"
        ? error.status
        : undefined;
  const code =
    error && typeof error === "object" && "code" in error &&
    typeof error.code === "string"
      ? error.code.toLowerCase()
      : "";

  if (status === 429 || code.includes("rate_limit")) return "rateLimit";
  if (
    error instanceof TypeError ||
    (error instanceof Error &&
      (error.name === "NetworkError" ||
        error.name === "AuthRetryableFetchError"))
  ) {
    return "network";
  }
  if (status !== undefined && status >= 500) return "server";
  return "invalidCredentials";
}

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Recovery marker key in sessionStorage.
 * Used as a DENY signal only — never authorizes reset.
 */
const RECOVERY_MARKER_KEY = "education-template:recovery-pending";

// ---------------------------------------------------------------------------
// Local development auth helpers (VITE_AUTH_MODE=local)
// ---------------------------------------------------------------------------

/** Response shape of POST /api/v1/auth/local/login (data envelope). */
interface LocalLoginData {
  userId: string;
  email: string;
  token: string;
  source: string;
  expiresIn?: number;
  csrfToken?: string;
}

/** Response shape of GET /api/v1/auth/local/me (data envelope). */
interface LocalMeData {
  userId: string;
  email: string;
  source: string;
}

/** Local identity synthesized as a Supabase-shaped user (type stability). */
function localUser(stored: LocalStoredUser): User {
  const now = new Date().toISOString();
  return {
    id: stored.id,
    aud: "local",
    role: "authenticated",
    email: stored.email,
    email_confirmed_at: now,
    created_at: now,
    updated_at: now,
    app_metadata: {},
    user_metadata: {},
    identities: [],
    is_sso_user: false,
  } as User;
}

/** Local token synthesized as a Supabase-shaped session (type stability). */
function localSession(
  token: string,
  stored: LocalStoredUser,
  expiresIn: number = AUTH_ACCESS_TOKEN_TTL_SECONDS,
): Session {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresIn;
  return {
    access_token: token,
    // The rotating refresh token lives in an HttpOnly cookie — never here.
    refresh_token: "",
    expires_in: expiresIn,
    expires_at: expiresAt,
    token_type: "bearer",
    user: localUser(stored),
  } as Session;
}

function unauthenticatedState(): AuthState {
  return {
    session: null,
    supabaseUser: null,
    isInitializing: false,
    isAuthenticated: false,
    isPasswordRecovery: false,
  };
}

function authenticatedLocalState(
  token: string,
  stored: LocalStoredUser,
): AuthState {
  return {
    session: localSession(token, stored),
    supabaseUser: localUser(stored),
    isInitializing: false,
    isAuthenticated: true,
    isPasswordRecovery: false,
  };
}

/**
 * AuthProvider — lightweight React-facing auth layer.
 *
 * Responsibilities:
 * - obtain initial Supabase session
 * - subscribe to onAuthStateChange
 * - expose session, supabaseUser, isAuthenticated, isInitializing, isPasswordRecovery
 * - login(...)
 * - logout(...)
 *
 * Does NOT store copies of accessToken/refreshToken in React state.
 * Session object from Supabase is sufficient.
 *
 * onAuthStateChange events handled:
 * - PASSWORD_RECOVERY: set isPasswordRecovery = true (SOLE entry into recovery)
 * - SIGNED_IN: update session (preserves isPasswordRecovery)
 * - SIGNED_OUT: clear session + clear marker (isPasswordRecovery = false)
 * - TOKEN_REFRESHED: update session (preserves isPasswordRecovery)
 * - USER_UPDATED: update session (preserves isPasswordRecovery — no D-2 completion yet)
 */
export function AuthProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const queryClient = useQueryClient();
  const [state, setState] = useState<AuthState>({
    session: null,
    supabaseUser: null,
    isInitializing: true,
    isAuthenticated: false,
    isPasswordRecovery: false,
  });
  const stateRef = useRef(state);
  const resumeRefreshInFlight = useRef(false);
  const lastResumeRefreshAt = useRef(0);
  stateRef.current = state;

  const applyLocalRefreshSession = useCallback(
    (session: {
      accessToken: string;
      userId: string;
      email: string;
    }) => {
      const stored: LocalStoredUser = {
        id: session.userId,
        email: session.email,
      };
      const previousUserId = stateRef.current.supabaseUser?.id;
      if (previousUserId && previousUserId !== stored.id) {
        queryClient.clear();
      }
      writeLocalSession(session.accessToken, stored);
      const next = authenticatedLocalState(session.accessToken, stored);
      stateRef.current = next;
      setState(next);
    },
    [queryClient],
  );

  // Subscribe to onAuthStateChange once (hosted auth) / restore local session
  useEffect(() => {
    // --- Local development auth: no Supabase subscription. -----------------
    if (isLocalAuthMode) {
      let mounted = true;
      const token = readLocalToken();
      const stored = readLocalStoredUser();

      if (!token || !stored) {
        // No in-memory access token (first load / reload): restore from the
        // HttpOnly rotating refresh cookie via the canonical endpoint. Native
        // cold starts first bootstrap the same CSRF double-submit value.
        void refreshSessionResultOnce().then((result) => {
          if (!mounted) return;
          if (!result.ok) {
            setState(unauthenticatedState());
            return;
          }
          applyLocalRefreshSession(result.session);
        });
        return () => {
          mounted = false;
        };
      }

      apiClient<LocalMeData>("/auth/local/me")
        .then(() => {
          if (!mounted) return;
          // The client may have rotated the token during this very call.
          setState(authenticatedLocalState(readLocalToken() ?? token, stored));
        })
        .catch((error: unknown) => {
          if (!mounted) return;
          if (error instanceof ApiClientError && error.status === 401) {
            // The client already attempted a refresh; the session is dead.
            clearLocalSession();
            setState(unauthenticatedState());
            return;
          }
          // Network/5xx: keep the stored session; queries retry on their own.
          setState(authenticatedLocalState(token, stored));
        });

      return () => {
        mounted = false;
      };
    }

    let mounted = true;
    let lastSupabaseUserId: string | null = null;
    const updateIdentity = (session: Session | null) => {
      const nextUserId = session?.user.id ?? null;
      if (
        lastSupabaseUserId !== null &&
        lastSupabaseUserId !== nextUserId
      ) {
        queryClient.clear();
      }
      lastSupabaseUserId = nextUserId;
    };

    let unsubscribe: (() => void) | null = null;
    void (hostedSupabaseClientPromise ?? loadSupabaseClient())
      .then((supabase) => {
        if (!mounted) return;
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
          (event: AuthChangeEvent, session: Session | null) => {
            if (!mounted) return;
            updateIdentity(session);

            setState((prev) => {
              const isRecoveryEvent = event === "PASSWORD_RECOVERY";
              const isSignedOut = event === "SIGNED_OUT";

              // Set sessionStorage marker on PASSWORD_RECOVERY (DENY signal only)
              if (isRecoveryEvent) {
                try {
                  sessionStorage.setItem(RECOVERY_MARKER_KEY, "1");
                } catch {
                  // jsdom or storage unavailable — continue without marker
                }
              }

              // Clear marker on sign out
              if (isSignedOut) {
                try {
                  sessionStorage.removeItem(RECOVERY_MARKER_KEY);
                } catch {
                  // ignore
                }
              }

              // PASSWORD_RECOVERY enters recovery mode; sign-out exits it.
              const isPasswordRecovery = isRecoveryEvent
                ? true
                : isSignedOut
                  ? false
                  : prev.isPasswordRecovery;

              return {
                session,
                supabaseUser: session?.user ?? null,
                isInitializing: false,
                isAuthenticated: !!session,
                isPasswordRecovery,
              };
            });
          },
        );
        unsubscribe = () => subscription.unsubscribe();

        // Get initial session after subscribing to auth changes.
        return supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
          if (!mounted) return;
          updateIdentity(initialSession);

          setState({
            session: initialSession,
            supabaseUser: initialSession?.user ?? null,
            isInitializing: false,
            isAuthenticated: !!initialSession,
            isPasswordRecovery: false,
          });
        });
      })
      .catch(() => {
        if (mounted) setState(unauthenticatedState());
      });

    return () => {
      mounted = false;
      unsubscribe?.();
    };
  }, [applyLocalRefreshSession]);

  // Resume uses the canonical lifecycle signal and the existing auth
  // single-flight. A temporary network failure does not revoke a possibly
  // valid session; lifecycle is only a hint to recheck token freshness.
  useEffect(() => {
    let mounted = true;
    const refreshOnResume = () => {
      const current = stateRef.current;
      if (current.isInitializing) return;

      const expiresAt = current.session?.expires_at;
      if (
        current.isAuthenticated &&
        expiresAt &&
        expiresAt * 1000 - Date.now() > 60_000
      ) {
        return;
      }
      if (!isLocalAuthMode && !current.isAuthenticated) return;

      const now = Date.now();
      if (
        resumeRefreshInFlight.current ||
        now - lastResumeRefreshAt.current < 30_000
      ) {
        return;
      }

      lastResumeRefreshAt.current = now;
      resumeRefreshInFlight.current = true;
      const refresh = isLocalAuthMode
        ? refreshSessionResultOnce().then((result) => {
            if (!mounted) return;
            if (result.ok) {
              applyLocalRefreshSession(result.session);
            } else if (result.reason === "expired") {
              clearLocalSession();
              queryClient.clear();
              const next = unauthenticatedState();
              stateRef.current = next;
              setState(next);
            }
          })
        : refreshCurrentSessionOnce();
      void refresh.finally(() => {
        resumeRefreshInFlight.current = false;
      });
    };

    const unsubscribe = subscribeAppLifecycle((event) => {
      if (event.type === "resume") refreshOnResume();
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [applyLocalRefreshSession, queryClient]);

  // Clear TanStack Query server-state cache on sign-out.
  // SIGNED_OUT is the authoritative event — covers explicit logout,
  // session loss, and recovery sign-out. No duplicate clear in logout().
  useEffect(() => {
    if (!state.isAuthenticated && !state.isInitializing) {
      queryClient.clear();
    }
  }, [state.isAuthenticated, state.isInitializing, queryClient]);

  const login = useCallback(
    async (
      email: string,
      password: string,
    ): Promise<{ error?: string; reason?: LoginFailureReason }> => {
      // --- Local development auth: persona login via Fastify. ---------------
      if (isLocalAuthMode) {
        try {
          const data = await apiClient<LocalLoginData>(
            "/auth/local/login",
            { method: "POST", body: { email, password } },
          );
          if (Capacitor.isNativePlatform()) {
            setNativeCsrfToken(data.csrfToken ?? null);
            if (!(await bootstrapNativeCsrfToken())) {
              throw new Error("native_csrf_bootstrap_failed");
            }
          }
          const stored: LocalStoredUser = {
            id: data.userId,
            email: data.email,
          };
          writeLocalSession(data.token, stored);
          // Identity replacement without a sign-out event (direct login while
          // a different identity is already active): drop the outgoing
          // identity's cached server state BEFORE the new identity becomes
          // active, so the new session never observes it (Prompt 8).
          if (state.isAuthenticated) {
            queryClient.clear();
          }
          setState(authenticatedLocalState(data.token, stored));
          return {};
        } catch (error) {
          return {
            error: "login_failed",
            reason: classifyLoginFailure(error),
          };
        }
      }

      const supabase = await loadSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        return {
          error: "login_failed",
          reason: classifyLoginFailure(error),
        };
      }

      return {};
    },
    [state.isAuthenticated],
  );

  const logout = useCallback(async () => {
    // --- Local development auth: revoke the refresh family on the server. --
    if (isLocalAuthMode) {
      try {
        await apiClient("/auth/logout", { method: "POST" });
      } catch {
        // Best effort — the memory token is discarded regardless.
      } finally {
        clearNativeCsrfToken();
      }
      clearLocalSession();
      setState(unauthenticatedState());
      return;
    }

    const supabase = await loadSupabaseClient();
    await supabase.auth.signOut({ scope: "local" });
  }, []);

  const value: AuthContextValue = {
    ...state,
    login,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * useAuth — access current Supabase session state and auth actions.
 *
 * Must be used within an AuthProvider.
 */
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
