import { MissingTokenError, InvalidTokenError } from "../lib/errors/app-errors.js";

/**
 * Extract Bearer token from the Authorization header.
 *
 * Accepted form: Authorization: Bearer <token>
 *
 * Throws specific auth errors for missing/malformed headers.
 * Never logs or exposes token contents.
 */
export function parseBearerToken(
  authorizationHeader: string | undefined,
): string {
  if (!authorizationHeader || authorizationHeader.trim() === "") {
    throw new MissingTokenError();
  }

  const trimmed = authorizationHeader.trim();

  const spaceIndex = trimmed.indexOf(" ");
  if (spaceIndex === -1) {
    throw new InvalidTokenError();
  }

  const scheme = trimmed.slice(0, spaceIndex);
  if (scheme !== "Bearer") {
    throw new InvalidTokenError();
  }

  const token = trimmed.slice(spaceIndex + 1).trim();
  if (token === "") {
    throw new InvalidTokenError();
  }

  return token;
}
