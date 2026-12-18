/**
 * Canonical HTTP security-header configuration shared by API, web dev/preview,
 * and the provider-neutral production header manifest.
 *
 * The functions below produce a deterministic set of response headers.
 * No secrets, no environment-specific hosts: origins are passed in explicitly.
 */

export const API_CONTENT_SECURITY_POLICY =
  "default-src 'none'; frame-ancestors 'none'; base-uri 'self'";

function productionConnectOrigin(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match = /^https:\/\/([^/?#\\]+)(?:\/[^?#\\]*)?$/i.exec(value.trim());
  if (!match) return undefined;

  const authority = match[1];
  if (!authority || authority.includes("@")) return undefined;

  let host: string | undefined;
  let portText: string | undefined;
  const ipv6 = /^(\[[0-9a-f:.]+\])(?::([0-9]+))?$/i.exec(authority);
  if (ipv6) {
    host = ipv6[1];
    portText = ipv6[2];
  } else {
    const hostMatch = /^([a-z0-9.-]+)(?::([0-9]+))?$/i.exec(authority);
    if (!hostMatch) return undefined;
    host = hostMatch[1];
    portText = hostMatch[2];
    const labels = host?.replace(/\.$/, "").split(".") ?? [];
    if (
      !host ||
      host.length > 253 ||
      labels.some(
        (label) =>
          label.length === 0 ||
          label.length > 63 ||
          !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label),
      )
    ) {
      return undefined;
    }
  }

  if (!host) return undefined;
  if (portText !== undefined) {
    const port = Number(portText);
    if (!Number.isInteger(port) || port < 1 || port > 65_535) return undefined;
    if (port === 443) return `https://${host.toLowerCase()}`;
    return `https://${host.toLowerCase()}:${port}`;
  }
  return `https://${host.toLowerCase()}`;
}

export function buildWebProductionContentSecurityPolicy(
  apiBaseUrl?: string,
  supabaseUrl?: string,
): string {
  const connectSources = new Set(["'self'"]);
  for (const value of [apiBaseUrl, supabaseUrl]) {
    const origin = productionConnectOrigin(value);
    if (origin) connectSources.add(origin);
  }

  return [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  // The app renders no embedded documents; declare it instead of inheriting
  // default-src, so a future <iframe>/<embed> is an explicit policy decision.
  "frame-src 'none'",
  "form-action 'self'",
  // 'self' covers /locale-boot.js and the module bundle. No 'unsafe-inline':
  // index.html must stay free of inline <script> bodies.
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  // Downloads/attachments are read back as blob: object URLs; without an
  // explicit media-src they would silently inherit default-src and break.
  "media-src 'self' data: blob:",
  "font-src 'self'",
  `connect-src ${[...connectSources].join(" ")}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  ].join("; ");
}

export const WEB_PRODUCTION_CONTENT_SECURITY_POLICY =
  buildWebProductionContentSecurityPolicy();

export function buildWebDevelopmentContentSecurityPolicy(apiOrigin: string): string {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "form-action 'self'",
    // Dev keeps 'unsafe-inline' for the Vite client, which injects inline
    // scripts. Note the CSP3 rule: presence of a hash/nonce would disable it,
    // so production relies on 'self' + the external /locale-boot.js instead.
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline'",
    // In development the private logo is served by the local API origin
    // (signed dev-storage capability URLs), which is cross-origin from the
    // Vite dev server — include it explicitly, never a wildcard.
    `img-src 'self' data: blob: ${apiOrigin}`,
    "media-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self' ${apiOrigin} ws://localhost:5173`,
    "worker-src 'self'",
    "manifest-src 'self'",
  ].join("; ");
}

const API_BASE_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Resource-Policy": "same-site",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
} as const;

export function buildApiSecurityHeaders(): Record<string, string> {
  return {
    ...API_BASE_HEADERS,
    "Content-Security-Policy": API_CONTENT_SECURITY_POLICY,
  };
}

export function buildWebSecurityHeaders(
  csp: string,
  hsts: boolean,
): Record<string, string> {
  const headers: Record<string, string> = {
    ...API_BASE_HEADERS,
    "Content-Security-Policy": csp,
  };
  if (hsts) {
    headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  }
  return headers;
}
