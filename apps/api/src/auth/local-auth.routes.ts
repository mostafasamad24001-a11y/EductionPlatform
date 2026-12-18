import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { findLocalPersona } from "@education-template/shared";
import { parseBearerToken } from "./bearer-parse.js";
import {
  verifyLocalToken,
  type LocalVerifiedIdentity,
} from "./local-strategy.js";
import { AuthPersonaNotAllowedError } from "./local-errors.js";
import { assertLoopback } from "./loopback.js";
import {
  isCapacitorOrigin,
  newCsrfToken,
  sessionCookiePolicy,
  setSessionCookies,
} from "./session-cookie.js";
import type { SessionAuthProvider } from "./auth-provider.js";
import { MissingTokenError } from "../lib/errors/app-errors.js";

declare module "fastify" {
  interface FastifyRequest {
    localIdentity?: LocalVerifiedIdentity | null;
  }
}

/** Registration options — the application factory passes its resolved config. */
export interface LocalAuthRouteOptions {
  /**
   * Must be "local". Registration refuses anything else, so a caller that
   * forgets the gate in app.ts still cannot expose persona login.
   */
  authMode?: string | undefined;
  /** Session provider that turns a persona into access + refresh tokens. */
  provider: SessionAuthProvider;
  /** Secure cookie attribute — true only in production over HTTPS. */
  secureCookies: boolean;
  /** AUTH_SENSITIVE rate-limit preHandler factory (no-op when disabled). */
  applyPolicy?:
    | ((policyName: string) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>)
    | undefined;
}

/**
 * Local development authentication routes (PHASE 2 PROMPT 5).
 *
 * Registered only when the application factory resolved AUTH_MODE=local.
 *
 * Security contract:
 * - Fail closed: not registered unless the resolved auth mode is "local".
 * - Loopback only: every route rejects non-loopback callers (403).
 * - Allowlist: only published demo personas can authenticate; there is no
 *   account creation and no credential store.
 * - Passwords are not checked: any non-empty password is accepted for a
 *   published persona. This is a local development affordance, which is why
 *   the routes are unreachable outside loopback and outside production.
 * - Login issues the canonical session: a short-lived access token in the
 *   response body (memory-only on the client) plus the rotating HttpOnly
 *   refresh cookie and the readable CSRF cookie.
 * - Refresh and logout live on the canonical /api/v1/auth/* routes.
 * - Error envelopes come from the central handler; no bespoke serialization.
 */
export async function localAuthRoutes(
  app: FastifyInstance,
  options: LocalAuthRouteOptions,
): Promise<void> {
  if (options.authMode !== "local") {
    return;
  }

  const { provider, secureCookies } = options;

  const preHandler = options.applyPolicy
    ? [assertLoopback, options.applyPolicy("AUTH_SENSITIVE")]
    : [assertLoopback];

  /** Parse + verify the local bearer token and attach it to the request. */
  async function authenticateLocal(
    request: FastifyRequest,
    reply: FastifyReply,
  ): Promise<void> {
    await assertLoopback(request, reply);
    const token = parseBearerToken(request.headers.authorization);
    request.localIdentity = await verifyLocalToken(token);
  }

  // -------------------------------------------------------------------------
  // POST /api/v1/auth/local/login
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/auth/local/login",
    {
      preHandler,
      schema: {
        tags: ["auth"],
        summary: "Sign in with an allowlisted local development persona",
        description:
          "Local development only. Returns the short-lived access token in " +
          "the response body and sets the HttpOnly rotating refresh cookie " +
          "plus the readable CSRF cookie.",
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", minLength: 1 },
          },
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const { email } = request.body as { email: string; password: string };

      const persona = findLocalPersona(email);
      if (!persona) {
        throw new AuthPersonaNotAllowedError(email);
      }

      const session = await provider.createSession({
        userId: persona.userId,
        email: persona.email,
      });
      const csrfToken = newCsrfToken();
      const cookiePolicy = sessionCookiePolicy(
        request.headers.origin,
        secureCookies,
      );

      setSessionCookies(reply, {
        refreshToken: session.refreshToken,
        csrfToken,
        ...cookiePolicy,
        maxAgeSeconds: session.refreshExpiresIn,
      });

      return reply.status(200).send({
        success: true,
        data: {
          userId: persona.userId,
          email: persona.email,
          displayName: persona.displayName,
          role: persona.role,
          token: session.accessToken,
          expiresIn: session.expiresIn,
          source: "local",
          ...(isCapacitorOrigin(request.headers.origin) ? { csrfToken } : {}),
        },
      });
    },
  );

  // -------------------------------------------------------------------------
  // GET /api/v1/auth/local/me
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/auth/local/me",
    {
      preHandler: [authenticateLocal],
      schema: {
        tags: ["auth"],
        summary: "Return the verified local identity for the bearer token",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const identity = request.localIdentity;
      if (!identity) {
        throw new MissingTokenError();
      }

      return reply.status(200).send({
        success: true,
        data: {
          id: identity.userId,
          userId: identity.userId,
          email: identity.email,
          source: identity.source,
        },
      });
    },
  );
}
