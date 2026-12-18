/**
 * Native resource-link contract.
 *
 * This accepts only the app's registered development URL scheme and routes
 * that exist in the React Router tree. It deliberately does not parse auth
 * callbacks, tenant/persona selectors, query strings, or external URLs.
 */
export const NATIVE_LINK_SCHEME = "com.educationtemplate.mobile:";
export const NATIVE_LINK_HOST = "open";
export const MAX_NATIVE_LINK_LENGTH = 2_048;

const ID = "[A-Za-z0-9_-]{1,128}";
const SUPPORTED_ROUTE_PATTERNS = [
  /^\/$/,
  /^\/assignments$/,
  new RegExp(`^/assignments/${ID}$`),
  /^\/assessments$/,
  new RegExp(`^/assessments/${ID}$`),
  new RegExp(`^/assessments/${ID}/history$`),
  new RegExp(`^/assessments/${ID}/attempt/${ID}$`),
  /^\/announcements$/,
  new RegExp(`^/announcements/${ID}$`),
  /^\/grades$/,
  new RegExp(`^/grades/${ID}$`),
  /^\/attendance$/,
  /^\/attendance\/report$/,
  /^\/timetable$/,
  /^\/calendar$/,
  /^\/content$/,
  new RegExp(`^/content/${ID}$`),
  /^\/notifications$/,
  /^\/support$/,
  new RegExp(`^/support/${ID}$`),
  /^\/academic$/,
  /^\/academic\/years$/,
  new RegExp(`^/academic/years/${ID}$`),
  /^\/academic\/programs$/,
  new RegExp(`^/academic/programs/${ID}$`),
  /^\/academic\/cohorts$/,
  new RegExp(`^/academic/cohorts/${ID}$`),
  /^\/academic\/subjects$/,
  new RegExp(`^/academic/subjects/${ID}$`),
  /^\/academic\/offerings$/,
  new RegExp(`^/academic/offerings/${ID}$`),
];

function hasControlCharacters(value: string): boolean {
  for (const character of value) {
    const code = character.charCodeAt(0);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

function normalizePath(pathname: string): string | null {
  if (
    pathname.length === 0 ||
    pathname.length > 1_024 ||
    !pathname.startsWith("/") ||
    pathname.startsWith("//") ||
    pathname.includes("\\") ||
    hasControlCharacters(pathname)
  ) {
    return null;
  }

  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  if (
    decoded.includes("\\") ||
    decoded.includes("//") ||
    hasControlCharacters(decoded) ||
    decoded.split("/").some((part) => part === "." || part === "..")
  ) {
    return null;
  }

  const normalized = decoded.length > 1
    ? decoded.replace(/\/+$/, "")
    : decoded;
  return SUPPORTED_ROUTE_PATTERNS.some((pattern) => pattern.test(normalized))
    ? normalized
    : null;
}

/**
 * Normalize a route used after sign-in. Only an internal, source-backed route
 * pathname is returned; query strings and fragments are never trusted.
 */
export function normalizeInternalReturnPath(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 1_024) return null;
  if (
    value.startsWith("//") ||
    value.startsWith("\\") ||
    /^[a-z][a-z\d+.-]*:/i.test(value)
  ) {
    return null;
  }

  const pathname = value.split(/[?#]/, 1)[0] ?? "";
  return normalizePath(pathname);
}

/**
 * Parse a resource deep link of the form:
 * com.educationtemplate.mobile://open/assignments/<id>
 */
export function parseNativeResourceLink(value: string): string | null {
  if (value.length === 0 || value.length > MAX_NATIVE_LINK_LENGTH) return null;
  const rawPath = value.match(/^[^:]+:\/\/[^/?#]+([^?#]*)/)?.[1] ?? "";
  let decodedRawPath: string;
  try {
    decodedRawPath = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (
    decodedRawPath.includes("\\") ||
    decodedRawPath.split("/").some((part) => part === "." || part === "..")
  ) {
    return null;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (
    url.protocol !== NATIVE_LINK_SCHEME ||
    url.hostname !== NATIVE_LINK_HOST ||
    url.username !== "" ||
    url.password !== "" ||
    url.port !== "" ||
    url.search !== "" ||
    url.hash !== ""
  ) {
    return null;
  }

  return normalizePath(url.pathname);
}
