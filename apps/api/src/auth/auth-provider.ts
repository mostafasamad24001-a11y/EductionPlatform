import {
  AUTH_ACCESS_TOKEN_TTL_SECONDS,
  AUTH_REFRESH_TOKEN_TTL_SECONDS,
} from "@education-template/shared";
import { createLocalToken } from "./local-strategy.js";
import {
  LocalRefreshStore,
  type RefreshSession,
} from "./refresh-store.js";
import { verifyLocalToken } from "./local-strategy.js";
import { verifySupabaseAccessToken } from "./jwt-verify.js";
import { AppError } from "../lib/errors/app-errors.js";
import type { AuthMode } from "../config/env.js";

/**
 * Canonical authentication provider abstraction.
 *
 * Fastify verifies identities and remains the application's authorization
 * boundary. The provider-specific subject is deliberately separate from the
 * application user ID; request authorization resolves that subject through
 * the canonical application-user mapping.
 */

/** Identity proof returned only after the provider credential is verified. */
export interface VerifiedAuthIdentity {
  provider: "local" | "supabase";
  subject: string;
  email: string;
}

/** Application identity used by the local session issuer. */
export interface AuthSessionIdentity {
  userId: string;
  email: string;
}

/** Access token issued for the identity (memory-only on the client). */
export interface IssuedAccessToken {
  accessToken: string;
  expiresIn: number;
}

/** Full session issued at login or after a successful rotation. */
export interface IssuedSession extends IssuedAccessToken {
  identity: AuthSessionIdentity;
  /** Raw rotating refresh token — cookie-bound by the route layer only. */
  refreshToken: string;
  /** Refresh cookie lifetime in seconds. */
  refreshExpiresIn: number;
}

export interface AuthProvider {
  readonly mode: AuthMode;
  verifyAccessToken(token: string): Promise<VerifiedAuthIdentity>;
  close(): void;
}

/** Session lifecycle is currently used only by the loopback local provider. */
export interface SessionAuthProvider extends AuthProvider {
  createSession(identity: AuthSessionIdentity): Promise<IssuedSession>;
  rotateSession(rawRefreshToken: string): Promise<IssuedSession>;
  revokeSession(rawRefreshToken: string | null | undefined): Promise<void>;
}

/**
 * Local development provider (AUTH_MODE=local).
 *
 * Access tokens are the existing time-limited local JWTs, deliberately kept
 * short-lived now that a rotating refresh cookie exists. Refresh tokens live
 * in the in-memory store owned by this provider instance.
 */
export class LocalAuthProvider implements SessionAuthProvider {
  readonly mode = "local" as const;
  private readonly refreshStore: LocalRefreshStore;

  constructor(ttlMs: number = AUTH_REFRESH_TOKEN_TTL_SECONDS * 1000) {
    this.refreshStore = new LocalRefreshStore(ttlMs);
  }

  async verifyAccessToken(token: string): Promise<VerifiedAuthIdentity> {
    const identity = await verifyLocalToken(token);
    return {
      provider: "local",
      subject: identity.userId,
      email: identity.email,
    };
  }

  async createSession(identity: AuthSessionIdentity): Promise<IssuedSession> {
    const accessToken = await this.issueAccessToken(identity);
    const { token, session } = this.refreshStore.issue(
      identity.userId,
      identity.email,
    );
    return this.toSession(identity, accessToken, token, session);
  }

  async rotateSession(rawRefreshToken: string): Promise<IssuedSession> {
    const { token, session } = this.refreshStore.rotate(rawRefreshToken);
    const identity: AuthSessionIdentity = {
      userId: session.userId,
      email: session.email,
    };
    const accessToken = await this.issueAccessToken(identity);
    return this.toSession(identity, accessToken, token, session);
  }

  async revokeSession(rawRefreshToken: string | null | undefined): Promise<void> {
    this.refreshStore.revoke(rawRefreshToken);
  }

  /** Release the in-memory refresh store when the app instance closes. */
  close(): void {
    this.refreshStore.clear();
  }

  /** Test/diagnostic view of the live refresh token count. */
  get liveRefreshTokens(): number {
    return this.refreshStore.size;
  }

  private async issueAccessToken(identity: AuthSessionIdentity): Promise<string> {
    return createLocalToken(
      identity.userId,
      identity.email,
      AUTH_ACCESS_TOKEN_TTL_SECONDS,
    );
  }

  private toSession(
    identity: AuthSessionIdentity,
    accessToken: string,
    refreshToken: string,
    _session: RefreshSession,
  ): IssuedSession {
    return {
      identity,
      accessToken,
      expiresIn: AUTH_ACCESS_TOKEN_TTL_SECONDS,
      refreshToken,
      refreshExpiresIn: AUTH_REFRESH_TOKEN_TTL_SECONDS,
    };
  }
}

/**
 * Hosted provider verifier. The browser SDK continues to own the existing
 * email/password and recovery UX; this server adapter verifies its access
 * tokens before the application-user mapping and RBAC checks run.
 *
 * No elevated Supabase credential is needed or accepted here.
 */
export class SupabaseAuthProvider implements AuthProvider {
  constructor(
    readonly mode: "supabase" | "none",
    private readonly projectUrl: string | undefined,
  ) {}

  async verifyAccessToken(token: string): Promise<VerifiedAuthIdentity> {
    const projectUrl = this.projectUrl?.trim();
    if (!projectUrl) {
      throw new AppError(
        "Authentication provider configuration is unavailable",
        "INTERNAL_ERROR",
        500,
      );
    }

    let parsed: URL;
    try {
      parsed = new URL(projectUrl);
    } catch {
      throw this.invalidConfiguration();
    }
    if (
      parsed.protocol !== "https:" ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      (parsed.pathname !== "" && parsed.pathname !== "/") ||
      parsed.search !== "" ||
      parsed.hash !== ""
    ) {
      throw this.invalidConfiguration();
    }

    const verified = await verifySupabaseAccessToken(token, parsed.origin);
    return {
      provider: "supabase",
      subject: verified.authUserId,
      email: verified.email,
    };
  }

  close(): void {
    // jose's shared remote JWKS cache is bounded and managed by the verifier.
  }

  private invalidConfiguration(): AppError {
    return new AppError(
      "Authentication provider configuration is invalid",
      "INTERNAL_ERROR",
      500,
    );
  }
}

/**
 * Explicit provider factory. Supabase is selected only by AUTH_MODE; the
 * presence of a Supabase URL never changes the configured provider.
 */
export function createAuthProvider(mode: "local"): LocalAuthProvider;
export function createAuthProvider(
  mode: "supabase" | "none",
  projectUrl?: string,
): SupabaseAuthProvider;
export function createAuthProvider(
  mode: AuthMode,
  projectUrl?: string,
): AuthProvider;
export function createAuthProvider(
  mode: AuthMode,
  projectUrl: string | undefined = process.env["SUPABASE_URL"],
): AuthProvider {
  if (mode === "local") {
    return new LocalAuthProvider();
  }
  return new SupabaseAuthProvider(mode, projectUrl);
}

declare module "fastify" {
  interface FastifyInstance {
    authProvider: AuthProvider;
  }
}
