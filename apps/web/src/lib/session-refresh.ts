import type { AuthSessionData } from "@education-template/shared";
import { Capacitor } from "@capacitor/core";
import { API_BASE_URL } from "./api-base";
import {
  bootstrapNativeCsrfToken,
  csrfHeaders,
  setNativeCsrfToken,
} from "./csrf";
import { writeLocalToken } from "./local-auth";
import { isLocalAuthMode } from "./auth-mode";
import { loadSupabaseClient } from "./supabase-loader";

/**
 * Single-flight session refresh (PHASE 2 PROMPT 5).
 *
 * POST /api/v1/auth/refresh is the ONLY way to obtain a new access token in
 * local mode: Fastify rotates the HttpOnly refresh cookie and rejects
 * replays with SESSION_EXPIRED. This helper talks to the endpoint with a
 * raw fetch (never through apiClient, which would recurse) and shares one
 * in-flight promise so N concurrent 401s produce exactly one rotation.
 *
 * Failure is not an exception: every path resolves to null so callers stay
 * simple and the auth adapter can settle into "unauthenticated".
 */

export type SessionRefreshResult =
  | { ok: true; session: AuthSessionData }
  | {
      ok: false;
      reason: "expired" | "offline" | "rate-limited" | "rejected";
    };

let inFlight: Promise<SessionRefreshResult> | null = null;
let hostedInFlight: Promise<boolean> | null = null;

async function performRefresh(): Promise<SessionRefreshResult> {
  try {
    const isNative = Capacitor.isNativePlatform();
    if (isNative && !(await bootstrapNativeCsrfToken())) {
      return { ok: false, reason: "offline" };
    }
    const csrf = csrfHeaders();
    // A refresh cannot succeed without the readable CSRF cookie because the
    // server requires its value in the double-submit header as well.
    if (Object.keys(csrf).length === 0) {
      return { ok: false, reason: "rejected" };
    }

    const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: csrf,
    });

    if (!response.ok) {
      if (response.status === 401) return { ok: false, reason: "expired" };
      if (response.status === 429) {
        return { ok: false, reason: "rate-limited" };
      }
      return { ok: false, reason: "offline" };
    }

    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null) {
      return { ok: false, reason: "rejected" };
    }
    const body = payload as { success?: boolean; data?: AuthSessionData };
    const data = body.data;
    if (
      body.success !== true ||
      !data ||
      typeof data.accessToken !== "string" ||
      data.accessToken === ""
    ) {
      return { ok: false, reason: "rejected" };
    }

    if (isNative) {
      setNativeCsrfToken(data.csrfToken ?? null);
      if (Object.keys(csrfHeaders()).length === 0) {
        return { ok: false, reason: "rejected" };
      }
    }

    writeLocalToken(data.accessToken);
    return { ok: true, session: data };
  } catch {
    // Network failure or a non-JSON body — treat as "no session".
    return { ok: false, reason: "offline" };
  }
}

/**
 * Refresh the session once per in-flight rotation, preserving whether a
 * session was definitively rejected or temporarily unreachable.
 *
 * @returns the refreshed session, or a safe failure category.
 */
export function refreshSessionResultOnce(): Promise<SessionRefreshResult> {
  if (!inFlight) {
    inFlight = performRefresh().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
}

/** Compatibility helper for callers that only need success or failure. */
export function refreshSessionOnce(): Promise<AuthSessionData | null> {
  return refreshSessionResultOnce().then((result) =>
    result.ok ? result.session : null,
  );
}

/**
 * Refresh through the already configured auth provider.
 *
 * Local development keeps Fastify's rotating HttpOnly-cookie session. Hosted
 * auth refreshes the existing in-memory Supabase session; it does not create a
 * second token store or persist credentials on the device.
 */
export function refreshCurrentSessionOnce(): Promise<boolean> {
  if (isLocalAuthMode) {
    return refreshSessionOnce().then((session) => session !== null);
  }

  if (!hostedInFlight) {
    hostedInFlight = loadSupabaseClient()
      .then((supabase) => supabase.auth.refreshSession())
      .then(({ data, error }) => !error && data.session !== null)
      .catch(() => false)
      .finally(() => {
        hostedInFlight = null;
      });
  }
  return hostedInFlight;
}
