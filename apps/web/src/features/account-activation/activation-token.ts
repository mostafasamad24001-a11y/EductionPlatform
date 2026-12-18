/**
 * Activation token parser.
 *
 * Extracts the raw invitation token from the URL fragment (#token=...).
 *
 * Expected format: #token=<base64url-token>
 * Fragment is captured BEFORE any page mount to prevent leakage.
 *
 * Security properties:
 * - Token is extracted and returned; NOT stored in any persistent state
 * - Caller is responsible for immediate cleanup
 * - No logging, no storage, no serialization
 */

export interface TokenParseResult {
  readonly valid: true;
  readonly token: string;
}

export interface TokenParseError {
  readonly valid: false;
  readonly reason: "missing" | "empty" | "malformed";
}

export type TokenParseOutput = TokenParseResult | TokenParseError;

/**
 * Parse the activation token from a URL hash fragment.
 *
 * @param hash - window.location.hash (e.g., "#token=abc123")
 * @returns Parsed token or error describing why parsing failed
 */
export function parseActivationToken(hash: string): TokenParseOutput {
  if (!hash || hash.length === 0) {
    return { valid: false, reason: "missing" };
  }

  // Remove leading # if present
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;

  if (fragment.length === 0) {
    return { valid: false, reason: "missing" };
  }

  // Parse key=value pairs
  const params = new URLSearchParams(fragment);
  const token = params.get("token");

  if (token === null) {
    return { valid: false, reason: "malformed" };
  }

  if (token.length === 0) {
    return { valid: false, reason: "empty" };
  }

  return { valid: true, token };
}
