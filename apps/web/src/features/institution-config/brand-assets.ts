import { apiBaseUrl } from "@/lib/api-client";

/**
 * Resolve a provider-returned asset capability path to a loadable absolute
 * URL against the configured API origin. Accepts full provider URLs unchanged.
 */
export function resolveBrandAssetUrl(signedUrl: string): string {
  if (/^https?:\/\//.test(signedUrl)) {
    return signedUrl;
  }
  const apiOrigin = apiBaseUrl.replace(/\/api\/v1$/, "");
  return `${apiOrigin}${signedUrl.startsWith("/") ? signedUrl : `/${signedUrl}`}`;
}
