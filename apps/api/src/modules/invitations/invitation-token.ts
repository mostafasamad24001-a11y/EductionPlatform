import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Invitation token utilities.
 *
 * Token generation: crypto.randomBytes(32) → base64url encoding (256 bits entropy)
 * Token storage: SHA-256(rawToken) stored in DB, raw token never persisted
 * Token comparison: hash-based, no timing side-channel (fixed-length hash output)
 */

/**
 * Generate a new invitation capability token.
 *
 * Returns the raw token (base64url-encoded, 256 bits entropy).
 * The caller is responsible for:
 * - Returning it exactly once in the API response
 * - Never storing it in the database
 * - Never logging it
 *
 * @returns Raw invitation token string
 */
export function generateInvitationToken(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * Hash a raw invitation token for storage.
 *
 * Returns the SHA-256 hex digest of the raw token.
 * The raw token must NEVER be stored — only this hash.
 *
 * @param rawToken - The raw invitation token
 * @returns SHA-256 hex hash for database storage
 */
export function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

/**
 * Compute the expected hash for a submitted token and compare with stored hash.
 *
 * Uses constant-time comparison via timingSafeEqual to prevent timing attacks.
 *
 * @param submittedToken - The raw token submitted by the user
 * @param storedHash - The SHA-256 hash stored in the database
 * @returns true if the token matches the stored hash
 */
export function verifyInvitationToken(
  submittedToken: string,
  storedHash: string,
): boolean {
  const computedHash = hashInvitationToken(submittedToken);
  // Reject malformed stored values before decoding so timingSafeEqual always
  // receives two fixed-length SHA-256 digests.
  if (!/^[0-9a-f]{64}$/i.test(storedHash)) {
    return false;
  }
  return timingSafeEqual(
    Buffer.from(computedHash, "hex"),
    Buffer.from(storedHash, "hex"),
  );
}

/**
 * Default invitation expiry: 7 days from creation.
 */
const INVITATION_EXPIRY_DAYS = 7;

/**
 * Issue a fresh invitation token bundle: raw token (returned once),
 * storage hash, and expiry timestamp.
 *
 * Shared by invitation provisioning and reissue so both paths apply
 * the same expiry policy.
 */
export function issueInvitationToken(): {
  rawToken: string;
  tokenHash: string;
  expiresAt: Date;
} {
  const rawToken = generateInvitationToken();
  const tokenHash = hashInvitationToken(rawToken);
  const expiresAt = new Date(
    Date.now() + INVITATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000,
  );
  return { rawToken, tokenHash, expiresAt };
}
