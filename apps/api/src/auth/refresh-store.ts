import { createHash, randomBytes } from "node:crypto";
import { SessionExpiredError } from "./session-errors.js";

/**
 * In-memory rotating refresh-token store (PHASE 2 PROMPT 5).
 *
 * Local development only — AUTH_MODE=local, no database migration, no Redis.
 * Guarantees:
 * - Only SHA-256 hashes are stored, never the raw token.
 * - Tokens rotate on every refresh: the presented token is consumed and a new
 *   one is issued inside the same family.
 * - Replay of a consumed token revokes the whole family and fails closed.
 * - Expired entries are swept opportunistically, so the store cannot grow
 *   without bound.
 *
 * The store is owned by the app instance (created per buildApp), never a
 * module-level singleton, so tests cannot leak state into each other.
 */

/** Refresh token lifetime: 7 days. */
export const DEFAULT_REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Identity + rotation family carried by a refresh token. */
export interface RefreshSession {
  userId: string;
  email: string;
  familyId: string;
}

/** A newly minted refresh token and the session it represents. */
export interface IssuedRefreshToken {
  token: string;
  session: RefreshSession;
}

interface ActiveEntry extends RefreshSession {
  expiresAt: number;
}

function hashToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

export class LocalRefreshStore {
  private readonly active = new Map<string, ActiveEntry>();
  private readonly consumed = new Map<
    string,
    { familyId: string; expiresAt: number }
  >();

  constructor(
    private readonly ttlMs: number = DEFAULT_REFRESH_TTL_MS,
    private readonly clock: () => number = Date.now,
  ) {}

  /** Mint a brand-new refresh token for a fresh session family. */
  issue(userId: string, email: string): IssuedRefreshToken {
    this.sweep();
    return this.mint({ userId, email, familyId: randomBytes(16).toString("hex") });
  }

  /**
   * Validate and rotate a presented refresh token.
   *
   * @throws {SessionExpiredError} missing, expired, unknown or replayed token
   */
  rotate(rawToken: string | null | undefined): IssuedRefreshToken {
    if (!rawToken) {
      throw new SessionExpiredError();
    }
    this.sweepConsumed();
    const key = hashToken(rawToken);

    const active = this.active.get(key);
    if (active) {
      if (active.expiresAt <= this.clock()) {
        this.active.delete(key);
        this.revokeFamily(active.familyId);
        throw new SessionExpiredError();
      }
      this.active.delete(key);
      this.consumed.set(key, {
        familyId: active.familyId,
        expiresAt: active.expiresAt,
      });
      return this.mint({
        userId: active.userId,
        email: active.email,
        familyId: active.familyId,
      });
    }

    const consumedRecord = this.consumed.get(key);
    if (consumedRecord) {
      // Replay: a token that was already rotated. Fail closed for the family.
      this.revokeFamily(consumedRecord.familyId);
      this.consumed.delete(key);
      throw new SessionExpiredError();
    }

    throw new SessionExpiredError();
  }

  /**
   * Revoke one refresh token (logout).
   *
   * Returns true when a live token was revoked; an absent token is not an
   * error because logout must stay idempotent.
   */
  revoke(rawToken: string | null | undefined): boolean {
    if (!rawToken) {
      return false;
    }
    const key = hashToken(rawToken);
    const record = this.active.get(key);
    if (!record) {
      return false;
    }
    this.active.delete(key);
    this.revokeFamily(record.familyId);
    return true;
  }

  /** Number of live (unexpired) refresh tokens. */
  get size(): number {
    this.sweep();
    return this.active.size;
  }

  /** Drop everything — used when the owning app instance closes. */
  clear(): void {
    this.active.clear();
    this.consumed.clear();
  }

  private mint(session: RefreshSession): IssuedRefreshToken {
    const token = randomBytes(32).toString("base64url");
    this.active.set(hashToken(token), {
      ...session,
      expiresAt: this.clock() + this.ttlMs,
    });
    return { token, session };
  }

  private revokeFamily(familyId: string): void {
    for (const [key, entry] of this.active) {
      if (entry.familyId === familyId) {
        this.active.delete(key);
      }
    }
  }

  private sweep(): void {
    const now = this.clock();
    for (const [key, entry] of this.active) {
      if (entry.expiresAt <= now) {
        this.active.delete(key);
      }
    }
    this.sweepConsumed();
  }

  private sweepConsumed(): void {
    const now = this.clock();
    for (const [key, entry] of this.consumed) {
      if (entry.expiresAt <= now) {
        this.consumed.delete(key);
      }
    }
  }
}
