import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isLocalAuthMode } from "./auth-mode";
import { resolveSupabasePublicConfig } from "./supabase-public-config";

export { isLocalAuthMode } from "./auth-mode";

/**
 * True when the web app runs against the local development identity provider
 * (VITE_AUTH_MODE=local). The hosted Supabase environment keys are then
 * intentionally absent, and this module must NOT throw at load time.
 */
/**
 * Validated frontend environment.
 *
 * Scattered import.meta.env access is forbidden.
 * All required public environment variables are validated once at startup.
 * This boundary prevents undefined env values from reaching Supabase client creation.
 *
 * Local development auth (VITE_AUTH_MODE=local) skips this validation: the
 * Supabase keys are forbidden in the local .env contract.
 */
function validateEnvironment(): {
  supabaseUrl: string;
  supabaseAnonKey: string;
} {
  return resolveSupabasePublicConfig(
    import.meta.env["VITE_SUPABASE_URL"],
    import.meta.env["VITE_SUPABASE_ANON_KEY"],
    import.meta.env.PROD,
  );
}

const localDevelopmentSupabaseConfig =
  import.meta.env.DEV ||
  import.meta.env["VITE_BUILD_TARGET"] === "development"
    ? // Local mode: no Supabase project exists. The client below is inert —
      // every local auth flow goes through the Fastify local auth routes and
      // this module only needs a non-null client for type stability.
      {
        supabaseUrl: "http://localhost:54321",
        supabaseAnonKey: "local-mode-unused",
      }
    : undefined;

const env =
  isLocalAuthMode && localDevelopmentSupabaseConfig
    ? localDevelopmentSupabaseConfig
    : validateEnvironment();

/**
 * Memory-only auth storage (PHASE 2 PROMPT 9).
 *
 * Replaces window.localStorage so no canonical application auth token is ever
 * durably persisted: no localStorage token, no sessionStorage token, no
 * IndexedDB session and no Supabase persisted auth session. The session lives
 * for the lifetime of the page and is discarded with it; a reload restores
 * identity through the canonical Fastify refresh boundary (HttpOnly rotating
 * refresh cookie -> POST /api/v1/auth/refresh).
 */
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.get(key) ?? null;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
  };
}

/**
 * One Supabase browser client instance.
 *
 * Used ONLY for Supabase Auth (signIn, signOut, session, onAuthStateChange).
 * Business/application data continues through Fastify API (apiClient).
 *
 * Configuration:
 * - persistSession: false — no durable auth session; identity is memory-only
 * - storage: module memory — window.localStorage is never touched by auth
 * - autoRefreshToken: true — Supabase refreshes expired tokens while the tab lives
 * - detectSessionInUrl: true — compatible with redirect-based recovery flows
 *
 * Security: canonical application auth tokens are never written to any web
 * storage origin (localStorage / sessionStorage / IndexedDB), so an XSS read
 * cannot recover a persisted credential. Session restore across reloads is the
 * Fastify refresh boundary's responsibility, not the browser SDK's.
 */
export const supabase: SupabaseClient = createClient(
  env.supabaseUrl,
  env.supabaseAnonKey,
  {
    auth: {
      persistSession: false,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: createMemoryStorage(),
    },
  },
);
