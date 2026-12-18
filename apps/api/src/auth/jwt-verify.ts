import {
  createRemoteJWKSet,
  createLocalJWKSet,
  exportJWK,
  jwtVerify,
  type JWTPayload,
  type JWTVerifyGetKey,
  errors as joseErrors,
} from "jose";
import { InvalidTokenError, TokenExpiredError } from "../lib/errors/app-errors.js";

/**
 * Verified Supabase identity — the minimal verified claims
 * needed by the application authentication pipeline.
 */
export interface VerifiedSupabaseIdentity {
  /** Supabase auth.users.id — the JWT sub claim. */
  authUserId: string;
  /** User email — display/logging only. Not used for identity decisions. */
  email: string;
}

/**
 * Supabase JWT issuer format:
 * https://<project-ref>.supabase.co/auth/v1
 */
function buildIssuer(supabaseUrl: string): string {
  const base = supabaseUrl.replace(/\/+$/, "");
  return `${base}/auth/v1`;
}

/**
 * Build the JWKS URL from Supabase project URL.
 * Format: https://<project-ref>.supabase.co/auth/v1/.well-known/jwks.json
 */
function buildJwksUrl(supabaseUrl: string): string {
  const base = supabaseUrl.replace(/\/+$/, "");
  return `${base}/auth/v1/.well-known/jwks.json`;
}

/**
 * Expected audience for Supabase authenticated user access tokens.
 * Supabase Auth sets aud = "authenticated" on all normal user access tokens.
 */
const EXPECTED_AUDIENCE = "authenticated";

/**
 * Cached remote JWKS set.
 * jose's createRemoteJWKSet handles caching and key rotation internally.
 */
let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let cachedJwksUrl = "";

function getRemoteJwks(supabaseUrl: string): JWTVerifyGetKey {
  const url = buildJwksUrl(supabaseUrl);
  if (cachedJwks && cachedJwksUrl === url) {
    return cachedJwks;
  }
  cachedJwks = createRemoteJWKSet(new URL(url));
  cachedJwksUrl = url;
  return cachedJwks;
}

/**
 * Verify a Supabase access token JWT.
 *
 * Cryptographically verifies:
 * - signature (via JWKS)
 * - expiration (exp)
 * - issuer (iss)
 * - audience (aud) — must be "authenticated"
 * - subject (sub) format — must be UUID
 *
 * Does NOT decode-only. Does NOT trust any claims without verification.
 *
 * @param token - The JWT to verify.
 * @param supabaseUrl - The Supabase project URL.
 * @param overrideJwks - Optional override JWKS for testing. Bypasses remote fetch.
 */
export async function verifySupabaseAccessToken(
  token: string,
  supabaseUrl: string,
  overrideJwks?: JWTVerifyGetKey,
): Promise<VerifiedSupabaseIdentity> {
  const issuer = buildIssuer(supabaseUrl);
  const jwks = overrideJwks ?? _testOverrideJwks ?? getRemoteJwks(supabaseUrl);

  let payload: JWTPayload;
  try {
    const result = await jwtVerify(token, jwks, {
      issuer,
      audience: EXPECTED_AUDIENCE,
      // Supabase's asymmetric signing keys are limited to the documented
      // RSA/ECDSA families. Never inherit algorithms from an untrusted token
      // header or accept legacy symmetric keys via an unrelated secret.
      algorithms: ["ES256", "RS256"],
    });
    payload = result.payload;
  } catch (error: unknown) {
    if (error instanceof joseErrors.JWTExpired) {
      throw new TokenExpiredError();
    }
    throw new InvalidTokenError();
  }

  const sub = payload.sub;
  if (!sub || typeof sub !== "string") {
    throw new InvalidTokenError();
  }

  // Validate sub is a UUID
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(sub)) {
    throw new InvalidTokenError();
  }

  const email =
    typeof payload.email === "string" ? payload.email : "";

  return {
    authUserId: sub,
    email,
  };
}

/**
 * Create a local JWKS from a public key for testing.
 * Exported to keep test key construction in one place.
 */
export async function createTestJwks(
  publicKey: Parameters<typeof exportJWK>[0],
  kid: string,
): Promise<JWTVerifyGetKey> {
  const jwk = await exportJWK(publicKey);
  jwk.kid = kid;
  jwk.alg = "ES256";
  jwk.use = "sig";
  return createLocalJWKSet({ keys: [jwk] });
}

// ---------------------------------------------------------------------------
// Test support: module-level JWKS override
// ---------------------------------------------------------------------------

let _testOverrideJwks: JWTVerifyGetKey | null = null;

/**
 * Install a module-level JWKS override for integration testing.
 * When set, ALL calls to verifySupabaseAccessToken use this JWKS instead of
 * fetching from the remote Supabase JWKS endpoint.
 *
 * Call `clearTestJwksOverride()` in afterEach to clean up.
 *
 * For unit tests that need per-call control, pass overrideJwks directly.
 */
export function setTestJwksOverride(jwks: JWTVerifyGetKey): void {
  _testOverrideJwks = jwks;
}

/**
 * Clear the module-level JWKS override.
 */
export function clearTestJwksOverride(): void {
  _testOverrideJwks = null;
}
