import { Capacitor } from "@capacitor/core";
import {
  AUTH_CSRF_COOKIE_NAME,
  AUTH_CSRF_HEADER_NAME,
} from "@education-template/shared";
import { API_BASE_URL } from "./api-base";

/**
 * CSRF double-submit helper (PHASE 2 PROMPT 5).
 *
 * The server sets a readable `edu_csrf` cookie; every cookie-bearing auth
 * mutation must echo its value in the `x-csrf-token` header. Fastify
 * compares the two in constant time and rejects a mismatch with CSRF_INVALID.
 *
 * Zero imports beyond the shared contract — no cycles with the API client.
 */

let nativeCsrfToken: string | null = null;
let nativeCsrfBootstrapInFlight: Promise<string | null> | null = null;
let nativeCsrfGeneration = 0;

function isValidCsrfToken(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length >= 32 &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

/** Keep the native double-submit value in memory only. */
export function setNativeCsrfToken(value: string | null): void {
  nativeCsrfGeneration += 1;
  nativeCsrfToken = isValidCsrfToken(value) ? value : null;
  nativeCsrfBootstrapInFlight = null;
}

export function clearNativeCsrfToken(): void {
  setNativeCsrfToken(null);
}

/**
 * The CSRF cookie belongs to the API host and is not readable from the
 * Capacitor WebView origin. Bootstrap the same double-submit value from the
 * API, then keep it in memory; the refresh credential remains HttpOnly.
 */
export function bootstrapNativeCsrfToken(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) {
    return Promise.resolve(readCsrfToken());
  }
  if (nativeCsrfToken) return Promise.resolve(nativeCsrfToken);
  if (nativeCsrfBootstrapInFlight) return nativeCsrfBootstrapInFlight;

  const generationAtStart = nativeCsrfGeneration;
  const bootstrap = Promise.resolve().then(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/csrf`, {
        method: "GET",
        credentials: "include",
        cache: "no-store",
      });
      if (!response.ok) return null;
      const payload: unknown = await response.json();
      if (typeof payload !== "object" || payload === null) return null;
      const body = payload as {
        success?: boolean;
        data?: { csrfToken?: unknown };
      };
      const token = body.data?.csrfToken;
      if (
        body.success !== true ||
        !isValidCsrfToken(token) ||
        generationAtStart !== nativeCsrfGeneration
      ) {
        return null;
      }
      nativeCsrfToken = token;
      return token;
    } catch {
      return null;
    }
  }).finally(() => {
    if (nativeCsrfBootstrapInFlight === bootstrap) {
      nativeCsrfBootstrapInFlight = null;
    }
  });
  nativeCsrfBootstrapInFlight = bootstrap;
  return bootstrap;
}

/** Read the CSRF cookie value, or null when it is absent. */
export function readCsrfToken(): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${AUTH_CSRF_COOKIE_NAME}=`;
  for (const part of document.cookie.split("; ")) {
    if (part.startsWith(prefix)) {
      const value = part.slice(prefix.length);
      return value === "" ? null : decodeURIComponent(value);
    }
  }
  return null;
}

/** Header pair echoing the CSRF cookie, or an empty object without one. */
export function csrfHeaders(): Record<string, string> {
  const token = Capacitor.isNativePlatform()
    ? nativeCsrfToken
    : readCsrfToken();
  return token ? { [AUTH_CSRF_HEADER_NAME]: token } : {};
}
