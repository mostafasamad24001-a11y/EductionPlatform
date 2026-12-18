import { supportEmailSchema } from "@education-template/shared";

export const MAX_EXTERNAL_LINK_LENGTH = 2_048;

export type ClassifiedExternalLink =
  | { kind: "https"; href: string }
  | { kind: "mailto"; href: string }
  | { kind: "internal"; to: string };

function containsControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}

function hasInvalidEncodedContent(url: URL): boolean {
  try {
    const decoded = decodeURIComponent(
      `${url.pathname}${url.search}${url.hash}`,
    );
    return (
      containsControlCharacter(decoded) ||
      decoded.includes("\\") ||
      decoded.split("/").some((part) => part === "." || part === "..")
    );
  } catch {
    return true;
  }
}

/**
 * Accept only source-backed outgoing links. Absolute same-origin routes return
 * a path for React Router; HTTPS opens externally; mailto is limited to one
 * validated address. All other schemes and malformed inputs are rejected.
 */
export function classifyExternalLink(
  value: unknown,
  appOrigin: string,
): ClassifiedExternalLink | null {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > MAX_EXTERNAL_LINK_LENGTH ||
    value.trim() !== value ||
    containsControlCharacter(value) ||
    value.includes("\\")
  ) {
    return null;
  }

  if (/^mailto:/i.test(value)) {
    const address = value.slice(value.indexOf(":") + 1);
    if (
      !address ||
      address.includes("?") ||
      address.includes("#") ||
      address.includes(",") ||
      !supportEmailSchema.safeParse(address).success
    ) {
      return null;
    }
    return { kind: "mailto", href: `mailto:${address}` };
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }

  if (url.username !== "" || url.password !== "" || hasInvalidEncodedContent(url)) {
    return null;
  }

  let normalizedAppOrigin: string;
  try {
    normalizedAppOrigin = new URL(appOrigin).origin;
  } catch {
    return null;
  }

  if (url.origin === normalizedAppOrigin) {
    const path = url.pathname;
    if (
      path.startsWith("//") ||
      path.includes("\\") ||
      path.startsWith("/api/") ||
      path.startsWith("/assets/") ||
      path.startsWith("/auth/")
    ) {
      return null;
    }
    // Query/fragment values are intentionally excluded from content-supplied
    // internal navigation so a link cannot smuggle callback or authority data.
    return { kind: "internal", to: path };
  }

  if (url.protocol !== "https:" || url.port !== "") return null;
  return { kind: "https", href: url.href };
}
