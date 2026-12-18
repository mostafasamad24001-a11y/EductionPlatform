import { jwtVerify, SignJWT, type JWTPayload } from "jose";
import {
  LOCAL_PERSONAS,
  LOCAL_PERSONA_EMAILS,
  findLocalPersona,
} from "@education-template/shared";
import {
  ConfigurationError,
  resolveAuthMode,
  LOCAL_JWT_SECRET_KEY,
  LOCAL_JWT_SECRET_MIN_LENGTH,
} from "../config/env.js";
import {
  AuthMissingTokenError,
  AuthInvalidTokenError,
  AuthTokenExpiredError,
  AuthLocalModeError,
} from "./local-errors.js";

/**
 * Local development authentication strategy (AUTH_MODE=local).
 *
 * Fail-closed rules enforced here:
 * - Tokens are only created or accepted while the resolved auth mode is
 *   "local". requireIdentity branches first, so a local token presented while
 *   AUTH_MODE is supabase/none is never verified by the hosted pipeline, and a
 *   local-mode call made outside local mode throws AuthLocalModeError.
 * - The signing secret comes exclusively from AUTH_LOCAL_JWT_SECRET. There is
 *   no built-in default: a missing or too-short secret is a configuration
 *   error, never a silently weak fallback.
 * - Personas are published in @education-template/shared so the API, the demo
 *   seed and the web login picker cannot drift apart.
 */

/** Environment key and minimum length of the local signing secret. */
export { LOCAL_JWT_SECRET_KEY, LOCAL_JWT_SECRET_MIN_LENGTH };

/** JWT verification parameters for local tokens. */
const LOCAL_JWT_ISSUER = "education-template-local";
const LOCAL_JWT_AUDIENCE = "education-template-local-dev";

/** Default token lifetime: 24 hours (time-limited, refreshable locally). */
const DEFAULT_TOKEN_TTL_SECONDS = 86_400;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getLocalJwtSecret(): string {
  const raw = process.env[LOCAL_JWT_SECRET_KEY];
  const secret = typeof raw === "string" ? raw.trim() : "";
  if (secret.length < LOCAL_JWT_SECRET_MIN_LENGTH) {
    throw new ConfigurationError(
      `${LOCAL_JWT_SECRET_KEY} must be set to at least ${LOCAL_JWT_SECRET_MIN_LENGTH} characters when AUTH_MODE is local.`,
    );
  }
  return secret;
}

function assertLocalAuthMode(): void {
  if (resolveAuthMode() !== "local") {
    throw new AuthLocalModeError();
  }
}

function isExpiredTokenError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  if (code === "ERR_JWT_EXPIRED") {
    return true;
  }
  return error instanceof Error && error.name === "JWTExpired";
}

/** Verified local development identity. */
export interface LocalVerifiedIdentity {
  /** Local subject: deterministic persona UUID (application_users.id). */
  userId: string;
  /** Persona email claim. */
  email: string;
  /** Authentication source discriminator. */
  source: "local";
}

/**
 * Verify a local development JWT.
 *
 * Verifies signature (HS256 with AUTH_LOCAL_JWT_SECRET), expiry, issuer,
 * audience, and that `sub` is a UUID.
 *
 * @throws {AuthMissingTokenError} token absent
 * @throws {AuthTokenExpiredError} token expired
 * @throws {AuthInvalidTokenError} signature or claims invalid
 * @throws {AuthLocalModeError} called outside AUTH_MODE=local
 */
export async function verifyLocalToken(
  token: string,
): Promise<LocalVerifiedIdentity> {
  assertLocalAuthMode();

  if (!token || token.trim() === "") {
    throw new AuthMissingTokenError();
  }

  const secret = new TextEncoder().encode(getLocalJwtSecret());
  let payload: JWTPayload;
  try {
    const result = await jwtVerify(token, secret, {
      issuer: LOCAL_JWT_ISSUER,
      audience: LOCAL_JWT_AUDIENCE,
    });
    payload = result.payload;
  } catch (error) {
    if (isExpiredTokenError(error)) {
      throw new AuthTokenExpiredError();
    }
    throw new AuthInvalidTokenError();
  }

  const sub = payload.sub;
  if (typeof sub !== "string" || !UUID_PATTERN.test(sub)) {
    throw new AuthInvalidTokenError();
  }

  const email = typeof payload.email === "string" ? payload.email : "";

  return { userId: sub, email, source: "local" };
}

/**
 * Create a local development JWT for a persona subject.
 *
 * @throws {AuthLocalModeError} called outside AUTH_MODE=local
 * @throws {ConfigurationError} secret missing or too short
 * @throws {AuthInvalidTokenError} subject is not a UUID
 */
export async function createLocalToken(
  userId: string,
  email: string,
  expiresIn: number = DEFAULT_TOKEN_TTL_SECONDS,
): Promise<string> {
  assertLocalAuthMode();

  if (!UUID_PATTERN.test(userId)) {
    throw new AuthInvalidTokenError();
  }

  const secret = new TextEncoder().encode(getLocalJwtSecret());

  return new SignJWT({ sub: userId, email })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(LOCAL_JWT_ISSUER)
    .setAudience(LOCAL_JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${expiresIn}s`)
    .sign(secret);
}

/** True only when AUTH_MODE resolves to "local". */
export function isLocalAuthMode(): boolean {
  return resolveAuthMode() === "local";
}

/** True when AUTH_MODE resolves to the hosted provider (the default). */
export function isSupabaseAuthMode(): boolean {
  return resolveAuthMode() === "supabase";
}

/** True when AUTH_MODE resolves to "none". */
export function isNoAuthMode(): boolean {
  return resolveAuthMode() === "none";
}

/**
 * Persona allowlist — derived from the shared persona list. Emails are
 * normalized to lowercase for comparison.
 */
export const LOCAL_PERSONA_ALLOWLIST: ReadonlySet<string> = new Set(
  LOCAL_PERSONA_EMAILS,
);

/**
 * Demo identities — email to deterministic user id, derived from the shared
 * persona list so the demo seed and local auth always agree.
 */
export const LOCAL_DEMO_IDENTITIES: ReadonlyMap<string, string> = new Map(
  LOCAL_PERSONAS.map((persona) => [persona.email, persona.userId]),
);

/** Demo identity for a known persona email, or null when not allowlisted. */
export function getDemoIdentity(
  email: string,
): { userId: string; email: string } | null {
  const persona = findLocalPersona(email);
  if (!persona) {
    return null;
  }
  return { userId: persona.userId, email: persona.email };
}
