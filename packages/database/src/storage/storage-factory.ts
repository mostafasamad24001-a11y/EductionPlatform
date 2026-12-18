/**
 * Storage Provider Factory (Phase 1, Prompt 6).
 *
 * Selects and configures the appropriate StorageProvider based on
 * STORAGE_PROVIDER environment variable.
 */

import { type StorageProvider, type StorageProviderType, StorageError } from "./storage-provider.js";
import { createLocalStorageProvider } from "./local-storage-provider.js";
import { createSupabaseStorageProvider } from "./supabase-storage-provider.js";

/** Valid storage provider types. */
export const STORAGE_PROVIDERS: readonly StorageProviderType[] = ["local", "supabase"] as const;

/**
 * Resolve the storage provider type from environment.
 * Defaults to "local" for development, "supabase" for production (if not set).
 * Production mode requires explicit configuration.
 */
export function resolveStorageProviderType(
  env: NodeJS.ProcessEnv = process.env,
  appMode: "development" | "test" | "production" = "development",
): StorageProviderType {
  const raw = env["STORAGE_PROVIDER"];
  if (raw !== undefined) {
    const trimmed = raw.trim().toLowerCase();
    if (!STORAGE_PROVIDERS.includes(trimmed as StorageProviderType)) {
      throw new Error(
        `STORAGE_PROVIDER must be one of: ${STORAGE_PROVIDERS.join(", ")} (received: ${raw})`,
      );
    }
    return trimmed as StorageProviderType;
  }
  // Default: local for dev/test, supabase for production
  return appMode === "production" ? "supabase" : "local";
}

/**
 * Create the configured StorageProvider instance.
 * Validates provider-specific requirements.
 */
export function createStorageProvider(
  env: NodeJS.ProcessEnv = process.env,
  appMode: "development" | "test" | "production" = "development",
): StorageProvider {
  const providerType = resolveStorageProviderType(env, appMode);

  // Production must never silently or explicitly fall back to filesystem storage.
  if (appMode === "production" && providerType === "local") {
    throw new Error("STORAGE_PROVIDER=local is not allowed in production mode; configure private Supabase Storage.");
  }

  switch (providerType) {
    case "local":
      return createLocalStorageProvider(env);
    case "supabase":
      return createSupabaseStorageProvider(env);
    default:
      throw StorageError.storageUnavailable(`Unknown storage provider: ${providerType}`);
  }
}

/**
 * Configuration schema for storage provider env vars.
 * Used by the main config validation.
 */
export interface StorageProviderConfig {
  readonly STORAGE_PROVIDER?: "local" | "supabase";
  readonly STORAGE_LOCAL_ROOT?: string;
  readonly STORAGE_LOCAL_SIGNING_SECRET?: string;
  readonly SUPABASE_URL?: string;
  readonly SUPABASE_SERVICE_ROLE_KEY?: string;
  readonly SUPABASE_STORAGE_BUCKET?: string;
}

/**
 * Validate storage provider configuration.
 * Called from the main config resolution.
 */
export function validateStorageProviderConfig(
  env: NodeJS.ProcessEnv,
  appMode: "development" | "test" | "production",
): void {
  const providerType = resolveStorageProviderType(env, appMode);

  if (appMode === "production" && providerType !== "supabase") {
    throw new Error("Production requires STORAGE_PROVIDER=supabase.");
  }

  if (providerType === "supabase") {
    // In production, these are required by the main config
    // In development/test, they're only required if provider is explicitly supabase
    if (env["SUPABASE_URL"] === undefined || env["SUPABASE_URL"]?.trim() === "") {
      throw new Error("SUPABASE_URL is required when STORAGE_PROVIDER=supabase");
    }
    if (env["SUPABASE_SERVICE_ROLE_KEY"] === undefined || env["SUPABASE_SERVICE_ROLE_KEY"]?.trim() === "") {
      throw new Error("SUPABASE_SERVICE_ROLE_KEY is required when STORAGE_PROVIDER=supabase");
    }
    const rawUrl = env["SUPABASE_URL"]!;
    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      throw new Error("SUPABASE_URL must be a valid project URL");
    }
    if (
      url.username !== "" ||
      url.password !== "" ||
      url.search !== "" ||
      url.hash !== "" ||
      (url.pathname !== "" && url.pathname !== "/") ||
      (appMode === "production" && url.protocol !== "https:")
    ) {
      throw new Error("SUPABASE_URL must be a secure project origin in production");
    }
    const bucket = env["SUPABASE_STORAGE_BUCKET"] ?? "content";
    if (!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(bucket)) {
      throw new Error("SUPABASE_STORAGE_BUCKET must be a valid bucket name");
    }
  }

  if (providerType === "local") {
    // Local provider auto-generates signing secret if not provided
    // But we can validate the root path is sensible
    const root = env["STORAGE_LOCAL_ROOT"];
    if (root !== undefined && root.trim() === "") {
      throw new Error("STORAGE_LOCAL_ROOT cannot be empty if set");
    }
  }
}