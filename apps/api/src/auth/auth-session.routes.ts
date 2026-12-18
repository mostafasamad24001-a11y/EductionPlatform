import type {
  FastifyInstance,
  FastifyPluginOptions,
  FastifyReply,
  FastifyRequest,
} from "fastify";
import {
  AUTH_CSRF_COOKIE_NAME,
  AUTH_REFRESH_COOKIE_NAME,
  AUTH_REFRESH_TOKEN_TTL_SECONDS,
} from "@education-template/shared";
import { errorSchemas } from "../openapi/error-schemas.js";
import { SessionExpiredError } from "./session-errors.js";
import { assertLoopback } from "./loopback.js";
import { assertCsrfToken } from "./csrf.js";
import {
  clearSessionCookies,
  isCapacitorOrigin,
  newCsrfToken,
  sessionCookiePolicy,
  setSessionCookies,
} from "./session-cookie.js";
import type { SessionAuthProvider, IssuedSession } from "./auth-provider.js";
import { AppError } from "../lib/errors/app-errors.js";

/**
 * Canonical session lifecycle routes (PHASE 2 PROMPT 5).
 *
 * POST /api/v1/auth/refresh — rotate the HttpOnly refresh cookie and return a
 *                             fresh memory-only access token.
 * POST /api/v1/auth/logout  — revoke the refresh family and clear cookies.
 *
 * Both are Fastify-owned (no hosted refresh in local mode), loopback-gated,
 * CSRF protected and rate limited under the AUTH_SENSITIVE policy. Registered
 * only when AUTH_MODE=local; the hosted provider owns its own lifecycle in
 * its own mode.
 */

type PreHandler = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

export interface AuthSessionRouteOptions extends FastifyPluginOptions {
  provider: SessionAuthProvider;
  /** Secure cookie attribute — true only in production over HTTPS. */
  secureCookies: boolean;
  /** AUTH_SENSITIVE rate-limit preHandler factory (no-op when disabled). */
  applyPolicy?: ((policyName: string) => PreHandler) | undefined;
}

const sessionDataSchema = {
  type: "object",
  required: ["accessToken", "expiresIn", "userId", "email", "source"],
  properties: {
    accessToken: { type: "string" },
    expiresIn: { type: "integer" },
    userId: { type: "string" },
    email: { type: "string" },
    source: { type: "string" },
    csrfToken: { type: "string" },
  },
} as const;

const sessionResponseSchema = {
  type: "object",
  required: ["success", "data"],
  properties: {
    success: { type: "boolean", enum: [true] },
    data: sessionDataSchema,
  },
} as const;

const logoutResponseSchema = {
  type: "object",
  required: ["success"],
  properties: { success: { type: "boolean", enum: [true] } },
} as const;

function sessionPayload(session: IssuedSession, source: string) {
  return {
    accessToken: session.accessToken,
    expiresIn: session.expiresIn,
    userId: session.identity.userId,
    email: session.identity.email,
    source,
  };
}

function buildPreHandlers(options: AuthSessionRouteOptions): PreHandler[] {
  const handlers: PreHandler[] = [assertLoopback, assertCsrfToken];
  if (options.applyPolicy) {
    handlers.push(options.applyPolicy("AUTH_SENSITIVE"));
  }
  return handlers;
}

export async function authSessionRoutes(
  app: FastifyInstance,
  options: AuthSessionRouteOptions,
): Promise<void> {
  const { provider, secureCookies } = options;
  const preHandler = buildPreHandlers(options);
  const csrfBootstrapPreHandler: PreHandler[] = [assertLoopback];
  if (options.applyPolicy) {
    csrfBootstrapPreHandler.push(options.applyPolicy("AUTH_SENSITIVE"));
  }

  // -------------------------------------------------------------------------
  // GET /api/v1/auth/csrf — native-only, read-only CSRF bootstrap
  // -------------------------------------------------------------------------
  app.get(
    "/api/v1/auth/csrf",
    {
      preHandler: csrfBootstrapPreHandler,
      schema: {
        tags: ["auth"],
        summary: "Bootstrap the CSRF header for the Capacitor cookie session",
        response: {
          200: {
            type: "object",
            required: ["success", "data"],
            properties: {
              success: { type: "boolean", enum: [true] },
              data: {
                type: "object",
                required: ["csrfToken"],
                properties: { csrfToken: { type: "string" } },
              },
            },
          },
          403: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      if (!isCapacitorOrigin(request.headers.origin)) {
        throw new AppError(
          "CSRF bootstrap is only available to the native app.",
          "AUTH_NATIVE_ORIGIN_REQUIRED",
          403,
        );
      }

      const cookiePolicy = sessionCookiePolicy(
        request.headers.origin,
        secureCookies,
      );
      const existingToken = request.cookies?.[AUTH_CSRF_COOKIE_NAME];
      const csrfToken = existingToken || newCsrfToken();
      if (!existingToken) {
        reply.setCookie(AUTH_CSRF_COOKIE_NAME, csrfToken, {
          path: "/",
          httpOnly: false,
          sameSite: cookiePolicy.sameSite,
          secure: cookiePolicy.secure,
          maxAge: AUTH_REFRESH_TOKEN_TTL_SECONDS,
        });
      }

      reply.header("cache-control", "private, no-store, max-age=0");
      return reply.status(200).send({
        success: true,
        data: { csrfToken },
      });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/auth/refresh
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/auth/refresh",
    {
      preHandler,
      schema: {
        tags: ["auth"],
        summary: "Rotate the refresh session and issue a new access token",
        description:
          "Consumes the HttpOnly refresh cookie (rotating, single use) and " +
          "returns a new memory-only access token together with a fresh " +
          "refresh cookie. Requires the X-CSRF-Token header to echo the " +
          "readable CSRF cookie.",
        security: [{ cookieAuth: [] }],
        response: {
          200: sessionResponseSchema,
          401: errorSchemas.ApiError,
          403: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const rawRefreshToken = request.cookies?.[AUTH_REFRESH_COOKIE_NAME];
      if (!rawRefreshToken) {
        throw new SessionExpiredError();
      }

      const session = await provider.rotateSession(rawRefreshToken);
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

      return reply
        .status(200)
        .send({
          success: true,
          data: {
            ...sessionPayload(session, provider.mode),
            ...(isCapacitorOrigin(request.headers.origin) ? { csrfToken } : {}),
          },
        });
    },
  );

  // -------------------------------------------------------------------------
  // POST /api/v1/auth/logout
  // -------------------------------------------------------------------------
  app.post(
    "/api/v1/auth/logout",
    {
      preHandler,
      schema: {
        tags: ["auth"],
        summary: "Revoke the refresh session and clear the session cookies",
        description:
          "Revokes the refresh token family so a stolen cookie can no longer " +
          "be rotated, then clears the refresh and CSRF cookies. Idempotent: " +
          "an absent refresh cookie still succeeds.",
        security: [{ cookieAuth: [] }],
        response: {
          200: logoutResponseSchema,
          403: errorSchemas.ApiError,
          429: errorSchemas.RateLimitedError,
        },
      },
    },
    async (request: FastifyRequest, reply: FastifyReply) => {
      const rawRefreshToken = request.cookies?.[AUTH_REFRESH_COOKIE_NAME];
      await provider.revokeSession(rawRefreshToken);

      clearSessionCookies(
        reply,
        sessionCookiePolicy(request.headers.origin, secureCookies),
      );

      return reply.status(200).send({ success: true });
    },
  );
}
