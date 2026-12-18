import { Capacitor } from "@capacitor/core";

/**
 * API base URL resolution (PHASE 2 PROMPT 5).
 *
 * Split out of api-client.ts so session-refresh.ts can build the refresh
 * endpoint URL without importing the API client (which itself calls the
 * refresh helper). api-client.ts re-exports both symbols, keeping its
 * public surface unchanged.
 */

/**
 * Resolve the API base URL once, at module load.
 *
 * - An explicit VITE_API_BASE_URL value wins in every mode.
 * - Development keeps the localhost fallback (existing behavior).
 * - Production throws when the value is absent, naming VITE_API_BASE_URL —
 *   mirrors the validateEnvironment() pattern in ./supabase.ts. The throw
 *   happens at runtime boot of the built app, not during `vite build`.
 */
const localDevelopmentApiBaseUrl =
  import.meta.env.DEV ||
  import.meta.env["VITE_BUILD_TARGET"] === "development"
    ? "http://localhost:3001/api/v1"
    : undefined;

export function resolveApiBaseUrl(
  value: string | undefined,
  isDev: boolean,
  isNative = false,
  isProduction = !isDev,
): string {
  const trimmed = value?.trim();
  if (trimmed !== undefined && trimmed !== "") {
    if (isNative || isProduction) {
      let url: URL;
      try {
        url = new URL(trimmed);
      } catch {
        throw new Error(
          "VITE_API_BASE_URL must be an absolute HTTPS URL in production and native builds.",
        );
      }
      if (!isSecureAbsoluteUrl(url, isProduction)) {
        throw new Error(
          "VITE_API_BASE_URL must be an absolute HTTPS URL in production and native builds.",
        );
      }
    }
    return trimmed;
  }
  if (isNative) {
    throw new Error(
      "VITE_API_BASE_URL must be an absolute HTTPS URL in production and native builds.",
    );
  }
  if (isDev && localDevelopmentApiBaseUrl) {
    return localDevelopmentApiBaseUrl;
  }
  throw new Error(
    "VITE_API_BASE_URL is required. Set it in your .env file.",
  );
}

function isSecureAbsoluteUrl(url: URL, rejectLoopback: boolean): boolean {
  const hostname = url.hostname.toLowerCase();
  const bareHostname = hostname.replace(/^\[|\]$/g, "");
  const isLoopback =
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "0.0.0.0" ||
    /^127(?:\.\d{1,3}){3}$/.test(hostname) ||
    bareHostname === "::1";

  return (
    url.protocol === "https:" &&
    hostname !== "" &&
    (!rejectLoopback || !isLoopback) &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === ""
  );
}

/**
 * Most callers use a path relative to the configured API version. A fully
 * rooted `/api/...` path targets another version on the same API origin.
 */
export function resolveApiRequestUrl(path: string, baseUrl: string): string {
  if (path.startsWith("/api/")) {
    // Replit's same-origin proxy config uses a root-relative API base such as
    // "/api/v1". Preserve the rooted path instead of passing that base to
    // new URL(), which requires an absolute URL and breaks versioned routes.
    if (baseUrl.startsWith("/")) {
      return path;
    }
    return new URL(path, new URL(baseUrl).origin).toString();
  }
  return `${baseUrl}${path}`;
}

export const API_BASE_URL = resolveApiBaseUrl(
  import.meta.env["VITE_API_BASE_URL"],
  import.meta.env.DEV,
  Capacitor.isNativePlatform(),
  import.meta.env.PROD,
);

/** Read-only API origin, shared with the realtime transport. */
export { API_BASE_URL as apiBaseUrl };
