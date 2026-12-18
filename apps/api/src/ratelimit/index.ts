import { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import fastifyRateLimit from "@fastify/rate-limit";
import { RateLimitedError } from "../lib/errors/app-errors.js";
import { buildRateLimitConfig, type RateLimitPolicyName } from "./config.js";

/**
 * Route-specific windows are process-local. Bound their memory use and reject
 * new buckets when saturated rather than evicting active security state.
 */
export const MAX_RATE_LIMIT_KEYS = 5_000;

function removeExpiredBuckets(
  store: Map<string, { count: number; resetTime: number }>,
  now: number,
): void {
  for (const [key, entry] of store) {
    if (now > entry.resetTime) store.delete(key);
  }
}

/**
 * Rate limit key generator function type.
 * Receives the request and returns the key to use for rate limiting.
 */
export type RateLimitKeyGenerator = (request: FastifyRequest) => string;

/**
 * Returns a preHandler that charges one unit against `policyName`'s budget.
 *
 * Exposed on the instance as `app.applyRateLimitPolicy` so route modules can
 * opt a route into a named policy without every module having to thread the
 * factory through its registration options. Must be appended AFTER the auth
 * preHandlers when the policy is principal-keyed, so the identity is resolved
 * before the bucket is chosen.
 */
export type ApplyRateLimitPolicy = (
  policyName: string,
) => (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

declare module "fastify" {
  interface FastifyInstance {
    applyRateLimitPolicy: ApplyRateLimitPolicy;
  }
}

/**
 * Register the rate limit plugin with the Fastify application.
 * This sets up the global rate limiter and provides helpers for route-specific policies.
 */
export async function registerRateLimit(
  app: FastifyInstance,
): Promise<{
  config: ReturnType<typeof import("./config.js").buildRateLimitConfig>;
  applyPolicy: ApplyRateLimitPolicy;
}> {
  const config = buildRateLimitConfig();

  if (!config.enabled) {
    // Return no-op functions when disabled
    const noop: ApplyRateLimitPolicy = () => async () => {};
    app.decorate("applyRateLimitPolicy", noop);
    return {
      config: { ...config, policies: new Map(config.policies) },
      applyPolicy: noop,
    };
  }

  // Register the rate limit plugin globally with the GENERAL policy as baseline
  const generalPolicy = config.policies.get("GENERAL");
  if (!generalPolicy) {
    throw new Error("GENERAL rate limit policy not found");
  }

  await app.register(fastifyRateLimit, {
    global: true,
    max: generalPolicy.max,
    timeWindow: generalPolicy.windowMs,
    // @fastify/rate-limit's local store is a bounded LRU. Pin the cache size
    // rather than relying on its package default.
    cache: MAX_RATE_LIMIT_KEYS,
    keyGenerator: (request: FastifyRequest) => request.ip,
    errorResponseBuilder: (_request: FastifyRequest, context: unknown) => {
      // Thrown straight into the Fastify error handler, so returning an
      // AppError is what makes the global limiter emit the canonical envelope
      // (429 + code + message + error.retryAfter + requestId) instead of an
      // opaque object that would fall through to 500 INTERNAL_ERROR.
      const ttlMs = (context as { ttl?: unknown } | undefined)?.ttl;
      const retryAfterSeconds =
        typeof ttlMs === "number" && Number.isFinite(ttlMs)
          ? Math.max(1, Math.ceil(ttlMs / 1000))
          : undefined;
      return new RateLimitedError(
        "Too many requests",
        "RATE_LIMITED",
        retryAfterSeconds,
      );
    },
    addHeaders: {
      "x-ratelimit-limit": true,
      "x-ratelimit-remaining": true,
      "x-ratelimit-reset": true,
      "retry-after": true,
    },
    allowList: () => false,
    hook: "onRequest",
  });

  // Helper to apply a specific policy to a route
  const applyPolicy = (policyName: string) => {
    const policy = config.policies.get(policyName as RateLimitPolicyName);
    if (!policy) {
      throw new Error(`Rate limit policy not found: ${policyName}`);
    }

    return async (request: FastifyRequest, reply: FastifyReply) => {
      // Skip if route is excluded
      const url = request.url?.split("?")[0] ?? "";
      if (config.excludedRoutes.some((excluded) => url.startsWith(excluded))) {
        return;
      }

      const key = policy.keyStrategy === "ip"
        ? request.ip
        : policy.keyStrategy === "principal"
          ? request.auth?.user?.applicationUserId ?? request.ip
          : `${request.ip}:${request.auth?.user?.applicationUserId ?? "anonymous"}`;

      // Simple in-memory store for route-specific limits
      if (!globalThis.__rateLimitStore) {
        globalThis.__rateLimitStore = new Map<
          string,
          { count: number; resetTime: number }
        >();
      }

      const store = globalThis.__rateLimitStore;
      const storeKey = `${policy.name}:${key}`;
      const now = Date.now();

      const entry = store.get(storeKey);

      if (!entry || now > entry.resetTime) {
        if (store.size >= MAX_RATE_LIMIT_KEYS) {
          removeExpiredBuckets(store, now);
        }
        if (store.size >= MAX_RATE_LIMIT_KEYS) {
          // Do not evict an active principal's bucket: capacity pressure must
          // not turn into a rate-limit bypass. Fail closed with a short retry.
          reply.header("retry-after", "1");
          throw new RateLimitedError(
            policy.message ?? "Too many requests",
            policy.code ?? "RATE_LIMITED",
            1,
          );
        }
        store.set(storeKey, { count: 1, resetTime: now + policy.windowMs });
        return;
      }

      entry.count++;
      if (entry.count > policy.max) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((entry.resetTime - now) / 1000),
        );
        reply.header("retry-after", String(retryAfterSeconds));
        throw new RateLimitedError(
          policy.message ?? "Too many requests",
          policy.code ?? "RATE_LIMITED",
          retryAfterSeconds,
        );
      }
    };
  };

  // Clean up expired entries periodically
  if (!globalThis.__rateLimitCleanupInterval) {
    globalThis.__rateLimitCleanupInterval = setInterval(() => {
      if (!globalThis.__rateLimitStore) return;
      const now = Date.now();
      removeExpiredBuckets(globalThis.__rateLimitStore, now);
    }, 60_000);
  }

  // Graceful shutdown cleanup
  app.addHook("onClose", async () => {
    if (globalThis.__rateLimitCleanupInterval) {
      clearInterval(globalThis.__rateLimitCleanupInterval);
      globalThis.__rateLimitCleanupInterval = undefined;
    }
    globalThis.__rateLimitStore = undefined;
  });

  app.decorate("applyRateLimitPolicy", applyPolicy);

  return { config, applyPolicy };
}

// Extend globalThis for rate limit store
declare global {
  var __rateLimitStore: Map<string, { count: number; resetTime: number }> | undefined;
  var __rateLimitCleanupInterval: NodeJS.Timeout | undefined;
}

export type { RateLimitPolicyName };