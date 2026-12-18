import { z } from "zod";
import { ConfigurationError } from "../config/env.js";

/**
 * Rate limit policy identifier.
 * Each policy corresponds to a named configuration with its own limits and key strategy.
 */
export type RateLimitPolicyName =
  | "GENERAL"
  | "AUTH_SENSITIVE"
  | "MUTATION"
  | "EXPENSIVE"
  | "REALTIME_CONNECT"
  | "STORAGE_OPERATION";

/**
 * Key strategy for rate limiting.
 * Determines what identifier is used to bucket requests.
 */
export type RateLimitKeyStrategy =
  | "ip"                    // Trusted client IP (pre-auth baseline)
  | "principal"             // Verified application user ID (authenticated)
  | "ip+principal";         // Layered: both IP and principal

/**
 * Rate limit policy configuration.
 */
export interface RateLimitPolicy {
  name: RateLimitPolicyName;
  max: number;
  windowMs: number;
  keyStrategy: RateLimitKeyStrategy;
  /** Optional: custom error message for this policy */
  message?: string;
  /** Optional: custom error code for this policy */
  code?: string;
}

/**
 * Complete rate limit configuration derived from environment and defaults.
 */
export interface RateLimitConfig {
  enabled: boolean;
  trustProxy: boolean;
  trustProxyHops?: number;
  policies: Map<RateLimitPolicyName, RateLimitPolicy>;
  /** Routes explicitly excluded from all rate limiting */
  excludedRoutes: string[];
}

/**
 * Default rate limit policies.
 * These provide reasonable baselines that work for local development
 * while still providing meaningful protection.
 */
const DEFAULT_POLICIES: RateLimitPolicy[] = [
  {
    name: "GENERAL",
    max: 300,
    windowMs: 60_000, // 1 minute
    keyStrategy: "ip",
    message: "Too many requests",
    code: "RATE_LIMITED",
  },
  {
    name: "AUTH_SENSITIVE",
    max: 20,
    windowMs: 60_000, // 1 minute
    keyStrategy: "ip",
    message: "Too many authentication attempts",
    code: "AUTH_RATE_LIMITED",
  },
  {
    name: "MUTATION",
    max: 60,
    windowMs: 60_000, // 1 minute
    keyStrategy: "principal",
    message: "Too many mutation requests",
    code: "MUTATION_RATE_LIMITED",
  },
  {
    name: "EXPENSIVE",
    max: 30,
    windowMs: 60_000, // 1 minute
    keyStrategy: "principal",
    message: "Too many expensive operation requests",
    code: "EXPENSIVE_RATE_LIMITED",
  },
  {
    name: "REALTIME_CONNECT",
    max: 10,
    windowMs: 60_000, // 1 minute
    keyStrategy: "principal",
    message: "Too many realtime connection attempts",
    code: "REALTIME_CONNECTION_LIMIT",
  },
  {
    name: "STORAGE_OPERATION",
    max: 30,
    windowMs: 60_000, // 1 minute
    keyStrategy: "principal",
    message: "Too many storage operation requests",
    code: "STORAGE_RATE_LIMITED",
  },
];

const MAX_TRUSTED_PROXY_HOPS = 16;

function positiveSafeIntegerEnv(key: string) {
  const message = `${key} must be a positive safe integer.`;
  return z
    .string()
    .trim()
    .regex(/^[0-9]+$/u, message)
    .transform(Number)
    .refine((value) => Number.isSafeInteger(value) && value > 0, message);
}

/**
 * Environment variable schema for rate limit configuration.
 */
const rateLimitEnvSchema = z.object({
  RATE_LIMIT_ENABLED: z
    .string()
    .optional()
    .transform((value) => value ?? "true")
    .refine(
      (value) => value === "true" || value === "false",
      "RATE_LIMIT_ENABLED must be either 'true' or 'false'.",
    )
    .transform((value) => value === "true"),
  RATE_LIMIT_TRUST_PROXY: z
    .string()
    .optional()
    .transform((value) => value ?? "false")
    .refine(
      (value) => value === "true" || value === "false",
      "RATE_LIMIT_TRUST_PROXY must be either 'true' or 'false'.",
    )
    .transform((value) => value === "true"),
  RATE_LIMIT_TRUST_PROXY_HOPS: positiveSafeIntegerEnv(
    "RATE_LIMIT_TRUST_PROXY_HOPS",
  )
    .refine(
      (value) => value <= MAX_TRUSTED_PROXY_HOPS,
      `RATE_LIMIT_TRUST_PROXY_HOPS must be between 1 and ${MAX_TRUSTED_PROXY_HOPS}.`,
    )
    .optional(),
  // Allow overriding individual policy limits via env
  RATE_LIMIT_GENERAL_MAX: positiveSafeIntegerEnv("RATE_LIMIT_GENERAL_MAX").optional(),
  RATE_LIMIT_GENERAL_WINDOW_MS: positiveSafeIntegerEnv(
    "RATE_LIMIT_GENERAL_WINDOW_MS",
  ).optional(),
  RATE_LIMIT_AUTH_MAX: positiveSafeIntegerEnv("RATE_LIMIT_AUTH_MAX").optional(),
  RATE_LIMIT_AUTH_WINDOW_MS: positiveSafeIntegerEnv(
    "RATE_LIMIT_AUTH_WINDOW_MS",
  ).optional(),
  RATE_LIMIT_MUTATION_MAX: positiveSafeIntegerEnv(
    "RATE_LIMIT_MUTATION_MAX",
  ).optional(),
  RATE_LIMIT_MUTATION_WINDOW_MS: positiveSafeIntegerEnv(
    "RATE_LIMIT_MUTATION_WINDOW_MS",
  ).optional(),
  RATE_LIMIT_EXPENSIVE_MAX: positiveSafeIntegerEnv(
    "RATE_LIMIT_EXPENSIVE_MAX",
  ).optional(),
  RATE_LIMIT_EXPENSIVE_WINDOW_MS: positiveSafeIntegerEnv(
    "RATE_LIMIT_EXPENSIVE_WINDOW_MS",
  ).optional(),
  RATE_LIMIT_REALTIME_MAX: positiveSafeIntegerEnv(
    "RATE_LIMIT_REALTIME_MAX",
  ).optional(),
  RATE_LIMIT_REALTIME_WINDOW_MS: positiveSafeIntegerEnv(
    "RATE_LIMIT_REALTIME_WINDOW_MS",
  ).optional(),
  RATE_LIMIT_STORAGE_MAX: positiveSafeIntegerEnv(
    "RATE_LIMIT_STORAGE_MAX",
  ).optional(),
  RATE_LIMIT_STORAGE_WINDOW_MS: positiveSafeIntegerEnv(
    "RATE_LIMIT_STORAGE_WINDOW_MS",
  ).optional(),
});

/**
 * Build the complete rate limit configuration from the environment.
 *
 * Every knob is fail-closed: RATE_LIMIT_ENABLED defaults to on, proxy trust
 * defaults to off, and the policy budgets below are the documented defaults
 * unless a RATE_LIMIT_*_MAX / RATE_LIMIT_*_WINDOW_MS override is present.
 */

export function buildRateLimitConfig(): RateLimitConfig {
  const env = process.env;
  let envConfig: z.output<typeof rateLimitEnvSchema>;
  try {
    envConfig = rateLimitEnvSchema.parse(env);
  } catch (error) {
    if (error instanceof z.ZodError) {
      const issue = error.issues[0];
      throw new ConfigurationError(
        issue?.message ?? "Rate-limit environment configuration is invalid.",
      );
    }
    throw error;
  }
  if (envConfig.RATE_LIMIT_ENABLED === false && env["NODE_ENV"]?.trim() === "production") {
    throw new ConfigurationError(
      "RATE_LIMIT_ENABLED must be true when NODE_ENV is production.",
    );
  }

  // Build policies with environment overrides
  const policies = new Map<RateLimitPolicyName, RateLimitPolicy>();

  for (const defaultPolicy of DEFAULT_POLICIES) {
    const policy = { ...defaultPolicy };

    // Apply environment overrides if present
    switch (defaultPolicy.name) {
      case "GENERAL":
        if (envConfig.RATE_LIMIT_GENERAL_MAX != null) {
          policy.max = envConfig.RATE_LIMIT_GENERAL_MAX;
        }
        if (envConfig.RATE_LIMIT_GENERAL_WINDOW_MS != null) {
          policy.windowMs = envConfig.RATE_LIMIT_GENERAL_WINDOW_MS;
        }
        break;
      case "AUTH_SENSITIVE":
        if (envConfig.RATE_LIMIT_AUTH_MAX != null) {
          policy.max = envConfig.RATE_LIMIT_AUTH_MAX;
        }
        if (envConfig.RATE_LIMIT_AUTH_WINDOW_MS != null) {
          policy.windowMs = envConfig.RATE_LIMIT_AUTH_WINDOW_MS;
        }
        break;
      case "MUTATION":
        if (envConfig.RATE_LIMIT_MUTATION_MAX != null) {
          policy.max = envConfig.RATE_LIMIT_MUTATION_MAX;
        }
        if (envConfig.RATE_LIMIT_MUTATION_WINDOW_MS != null) {
          policy.windowMs = envConfig.RATE_LIMIT_MUTATION_WINDOW_MS;
        }
        break;
      case "EXPENSIVE":
        if (envConfig.RATE_LIMIT_EXPENSIVE_MAX != null) {
          policy.max = envConfig.RATE_LIMIT_EXPENSIVE_MAX;
        }
        if (envConfig.RATE_LIMIT_EXPENSIVE_WINDOW_MS != null) {
          policy.windowMs = envConfig.RATE_LIMIT_EXPENSIVE_WINDOW_MS;
        }
        break;
      case "REALTIME_CONNECT":
        if (envConfig.RATE_LIMIT_REALTIME_MAX != null) {
          policy.max = envConfig.RATE_LIMIT_REALTIME_MAX;
        }
        if (envConfig.RATE_LIMIT_REALTIME_WINDOW_MS != null) {
          policy.windowMs = envConfig.RATE_LIMIT_REALTIME_WINDOW_MS;
        }
        break;
      case "STORAGE_OPERATION":
        if (envConfig.RATE_LIMIT_STORAGE_MAX != null) {
          policy.max = envConfig.RATE_LIMIT_STORAGE_MAX;
        }
        if (envConfig.RATE_LIMIT_STORAGE_WINDOW_MS != null) {
          policy.windowMs = envConfig.RATE_LIMIT_STORAGE_WINDOW_MS;
        }
        break;
    }

    policies.set(defaultPolicy.name, policy);
  }

  // Fail closed: proxy trust is opt-in via RATE_LIMIT_TRUST_PROXY and the
  // schema default is "false", so neither development nor production trusts a
  // forwarded client address unless it is explicitly configured to.
  const trustProxy = envConfig.RATE_LIMIT_TRUST_PROXY;

  const trustProxyHops = envConfig.RATE_LIMIT_TRUST_PROXY_HOPS ?? undefined;
  if (trustProxy && trustProxyHops === undefined) {
    throw new ConfigurationError(
      "RATE_LIMIT_TRUST_PROXY_HOPS must be set when RATE_LIMIT_TRUST_PROXY is true.",
    );
  }

  return {
    enabled: envConfig.RATE_LIMIT_ENABLED,
    trustProxy,
    trustProxyHops,
    policies,
    excludedRoutes: [
      "/api/v1/health",
      "/api/v1/health/ready",
      "/api/docs",
      "/api/docs/json",
      "/api/docs/",
    ],
  };
}

