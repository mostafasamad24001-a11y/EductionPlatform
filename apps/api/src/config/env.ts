import { z } from "zod";
import {
  normalizeDatabaseIdentity,
  parseDatabaseConfig,
  TestDatabaseGuardError,
} from "@education-template/database";
import {
  validateStorageProviderConfig,
} from "@education-template/database";
import {
  NotificationProviderConfigurationError,
  resolveNotificationProviderMode,
} from "../modules/notification-delivery/provider-mode.js";
import {
  EmailProviderConfigurationError,
  resolveEmailProviderConfig,
} from "../modules/notification-delivery/email-provider-config.js";

/**
 * Central environment validation — RELEASE HARDENING V1, Phase 1.
 *
 * Contract:
 * - NODE_ENV selects the mode: production (strict fail-fast), test (neutral),
 *   development (current defaults preserved). Unset or blank -> development.
 * - Production additionally requires API_CORS_ORIGIN, Supabase storage
 *   credentials, and a remote DATABASE_URL with verified TLS.
 * - Error messages name the offending key only — never values, never
 *   connection strings, never secrets.
 * - The returned config never carries secret values.
 *
 * Called once at server startup (server.ts) and per buildApp() call.
 * server.ts first applies the optional repository-root `.env`
 * (config/local-env.ts: fill-in only, the process environment always wins),
 * then validates the resulting process environment here.
 */

export type AppConfigMode = "development" | "test" | "production";

export type AuthMode = "supabase" | "local" | "none";

export interface AuthConfig {
  mode: AuthMode;
}

export type LogLevel = "fatal" | "error" | "warn" | "info" | "debug" | "trace";

export interface AppConfig {
  mode: AppConfigMode;
  authMode: AuthMode;
  port: number;
  host: string;
  corsOrigin: string;
  logLevel: LogLevel;
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigurationError";
  }
}

const MODES = ["development", "test", "production"] as const;
const AUTH_MODES = ["supabase", "local", "none"] as const;
const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace"] as const;

const NODE_ENV_INVALID =
  "NODE_ENV environment variable must be one of: development, test, production.";
const CORS_ORIGIN_REQUIRED =
  "API_CORS_ORIGIN environment variable is required when NODE_ENV is production.";
const CORS_ORIGIN_INVALID =
  "API_CORS_ORIGIN must be an http(s) origin of the form scheme://host[:port], without path, query, credentials or wildcard.";
const CORS_ORIGIN_PRODUCTION_INVALID =
  "API_CORS_ORIGIN must be a public HTTPS origin when NODE_ENV is production.";
const PORT_INVALID =
  "API_PORT environment variable must be an integer between 1 and 65535.";
const HOST_INVALID =
  "API_HOST environment variable must be a non-empty string.";
const LOG_LEVEL_INVALID =
  "LOG_LEVEL environment variable must be one of: fatal, error, warn, info, debug, trace.";
const SUPABASE_URL_REQUIRED =
  "SUPABASE_URL environment variable is required when NODE_ENV is production.";
const SERVICE_ROLE_KEY_REQUIRED =
  "SUPABASE_SERVICE_ROLE_KEY environment variable is required when NODE_ENV is production.";
const DATABASE_URL_REQUIRED =
  "DATABASE_URL environment variable is required when NODE_ENV is production.";

function isHttpOrigin(value: string): boolean {
  if (value.includes("*")) {
    return false;
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.username === "" &&
    url.password === "" &&
    url.search === "" &&
    url.hash === "" &&
    (url.pathname === "" || url.pathname === "/")
  );
}

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
  return (
    normalized === "localhost" ||
    normalized.endsWith(".localhost") ||
    normalized === "::1" ||
    normalized === "0.0.0.0" ||
    /^127(?:\.\d{1,3}){3}$/.test(normalized)
  );
}

const modeSchema = z
  .string()
  .trim()
  .refine((value) => (MODES as readonly string[]).includes(value), NODE_ENV_INVALID);

const authModeSchema = z
  .string()
  .trim()
  .refine(
    (value) => (AUTH_MODES as readonly string[]).includes(value),
    "AUTH_MODE environment variable must be one of: supabase, local, none.",
  );

const LOCAL_AUTH_PRODUCTION =
  'AUTH_MODE environment variable must not be "local" when NODE_ENV is production.';
const LOCAL_AUTH_REQUIRES_DATABASE =
  "AUTH_MODE local requires DATABASE_URL to be present.";
const LOCAL_AUTH_REQUIRES_LOOPBACK =
  "AUTH_MODE local requires DATABASE_URL to point at a local loopback database.";

/**
 * Environment key holding the local development JWT signing secret.
 * The value itself is never copied into AppConfig, never logged and never
 * sent to a client; only its presence and length are validated here.
 */
export const LOCAL_JWT_SECRET_KEY = "AUTH_LOCAL_JWT_SECRET";

/** Minimum accepted length of the local signing secret. */
export const LOCAL_JWT_SECRET_MIN_LENGTH = 32;

function localSecretMessage(): string {
  return `${LOCAL_JWT_SECRET_KEY} must be set to at least ${LOCAL_JWT_SECRET_MIN_LENGTH} characters when AUTH_MODE is local.`;
}

/**
 * Auth mode is the single switch that separates the local development
 * identity provider from the hosted one. It is parsed by the same schema
 * used in resolveConfig so callers (requireIdentity, app.ts) never
 * re-implement the rule.
 */
export function resolveAuthMode(
  env: NodeJS.ProcessEnv = process.env,
): AuthMode {
  const raw = readPresent(env, "AUTH_MODE");
  if (raw === undefined) {
    return "supabase";
  }
  return parseOrThrow(authModeSchema, raw) as AuthMode;
}

/**
 * Local development auth contract.
 *
 * Fails closed (ConfigurationError, key names only, never values) when
 * AUTH_MODE=local and any of these does not hold:
 *   - DATABASE_URL is present,
 *   - DATABASE_URL resolves to a loopback target (hosted databases must never
 *     accept local development tokens),
 *   - AUTH_LOCAL_JWT_SECRET is present and long enough (no built-in default
 *     secret exists anywhere in this repository).
 */
function assertLocalAuthContract(env: NodeJS.ProcessEnv): void {
  const databaseUrl = readPresent(env, "DATABASE_URL");
  if (databaseUrl === undefined) {
    throw new ConfigurationError(LOCAL_AUTH_REQUIRES_DATABASE);
  }
  let loopback = false;
  try {
    loopback =
      normalizeDatabaseIdentity(databaseUrl, "DATABASE_URL").scope ===
      "loopback";
  } catch (error) {
    // An unparseable target cannot be proven local - fail closed.
    if (error instanceof TestDatabaseGuardError) {
      throw new ConfigurationError(LOCAL_AUTH_REQUIRES_LOOPBACK);
    }
    throw error;
  }
  if (!loopback) {
    throw new ConfigurationError(LOCAL_AUTH_REQUIRES_LOOPBACK);
  }

  const secret = readPresent(env, LOCAL_JWT_SECRET_KEY);
  if (secret === undefined || secret.length < LOCAL_JWT_SECRET_MIN_LENGTH) {
    throw new ConfigurationError(localSecretMessage());
  }
}

const corsOriginSchema = z
  .string()
  .trim()
  .min(1, CORS_ORIGIN_REQUIRED)
  .refine(isHttpOrigin, CORS_ORIGIN_INVALID)
  .transform((value) => new URL(value).origin);

const portSchema = z
  .string()
  .trim()
  .regex(/^[0-9]+$/, PORT_INVALID)
  .transform((value) => Number.parseInt(value, 10))
  .refine((value) => value >= 1 && value <= 65535, PORT_INVALID);

const hostSchema = z.string().trim().min(1, HOST_INVALID);

const logLevelSchema = z
  .string()
  .trim()
  .refine(
    (value) => (LOG_LEVELS as readonly string[]).includes(value),
    LOG_LEVEL_INVALID,
  );

function parseOrThrow<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  value: unknown,
): z.output<TSchema> {
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw new ConfigurationError(
      issue !== undefined ? issue.message : "Environment configuration is invalid.",
    );
  }
  return result.data;
}

function readPresent(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const raw = env[key];
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

function requireInProduction(
  mode: AppConfigMode,
  env: NodeJS.ProcessEnv,
  key: string,
  message: string,
): void {
  if (mode === "production" && readPresent(env, key) === undefined) {
    throw new ConfigurationError(message);
  }
}

export function resolveConfig(env: NodeJS.ProcessEnv): AppConfig {
  const rawMode = readPresent(env, "NODE_ENV");
  const mode: AppConfigMode =
    rawMode === undefined
      ? "development"
      : (parseOrThrow(modeSchema, rawMode) as AppConfigMode);

  try {
    resolveNotificationProviderMode(env, mode);
    resolveEmailProviderConfig(env, mode);
  } catch (error) {
    if (
      error instanceof NotificationProviderConfigurationError ||
      error instanceof EmailProviderConfigurationError
    ) {
      throw new ConfigurationError(error.message);
    }
    throw error;
  }

  const corsRaw = readPresent(env, "API_CORS_ORIGIN");
  let corsOrigin = "http://localhost:5173";
  if (corsRaw !== undefined) {
    corsOrigin = parseOrThrow(corsOriginSchema, corsRaw);
  } else if (mode === "production") {
    throw new ConfigurationError(CORS_ORIGIN_REQUIRED);
  }
  if (mode === "production") {
    const productionOrigin = new URL(corsOrigin);
    if (
      productionOrigin.protocol !== "https:" ||
      isLoopbackHostname(productionOrigin.hostname)
    ) {
      throw new ConfigurationError(CORS_ORIGIN_PRODUCTION_INVALID);
    }
  }

  requireInProduction(mode, env, "SUPABASE_URL", SUPABASE_URL_REQUIRED);
  requireInProduction(
    mode,
    env,
    "SUPABASE_SERVICE_ROLE_KEY",
    SERVICE_ROLE_KEY_REQUIRED,
  );
  requireInProduction(mode, env, "DATABASE_URL", DATABASE_URL_REQUIRED);

  const portRaw = readPresent(env, "API_PORT");
  const port = portRaw === undefined ? 3001 : parseOrThrow(portSchema, portRaw);

  const hostRaw = readPresent(env, "API_HOST");
  const host = hostRaw === undefined ? "0.0.0.0" : parseOrThrow(hostSchema, hostRaw);

  const levelRaw = readPresent(env, "LOG_LEVEL");
  const logLevel: LogLevel =
    levelRaw === undefined
      ? "info"
      : (parseOrThrow(logLevelSchema, levelRaw) as LogLevel);

  const authModeRaw = readPresent(env, "AUTH_MODE");
  const authMode: AuthMode =
    authModeRaw === undefined
      ? "supabase"
      : (parseOrThrow(authModeSchema, authModeRaw) as AuthMode);

  if (authMode === "local") {
    if (mode === "production") {
      throw new ConfigurationError(LOCAL_AUTH_PRODUCTION);
    }
    assertLocalAuthContract(env);
  }

  // Storage provider validation
  validateStorageProviderConfig(env, mode);

  // SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required in production
  // only if storage provider is supabase (or not explicitly local)
  const storageProvider = env["STORAGE_PROVIDER"]?.trim().toLowerCase() ?? (mode === "production" ? "supabase" : "local");
  if (mode === "production" && storageProvider === "supabase") {
    requireInProduction(mode, env, "SUPABASE_URL", SUPABASE_URL_REQUIRED);
    requireInProduction(mode, env, "SUPABASE_SERVICE_ROLE_KEY", SERVICE_ROLE_KEY_REQUIRED);
  }

  if (mode === "production") {
    requireInProduction(mode, env, "DATABASE_URL", DATABASE_URL_REQUIRED);
    try {
      // Validate the runtime-only URL and TLS policy before serving requests.
      // parseDatabaseConfig is not retained in AppConfig, so it cannot leak the
      // connection string to application consumers.
      parseDatabaseConfig(env);
    } catch (error) {
      throw new ConfigurationError(
        error instanceof Error ? error.message : "DATABASE_URL is invalid.",
      );
    }
  }

  return { mode, authMode, port, host, corsOrigin, logLevel };
}
