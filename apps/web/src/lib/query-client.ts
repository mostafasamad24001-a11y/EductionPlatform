import { QueryClient } from "@tanstack/react-query";
import { MUTATION_RETRY, shouldRetryQuery } from "./query-retry";
import { shouldRefetchOnAppFocus } from "./app-lifecycle";

/**
 * Freshness policy classes (PHASE 2 PROMPT 8).
 *
 * One global default (STANDARD) plus named classes features can spread into
 * their hook options when their data class genuinely differs. This is not an
 * endpoint-per-config system — only classes with real freshness differences
 * exist.
 */
export const QUERY_POLICIES = {
  /** Relatively static reference/catalog data (rooms, session types, …). */
  staticReference: { staleTime: 5 * 60_000 },
  /** Default server state: lists and details that change day-to-day. */
  standard: { staleTime: 30_000 },
  /** Rapidly changing operational data; short freshness, often invalidated. */
  frequentlyChanging: { staleTime: 5_000 },
  /** Kept fresh by realtime invalidation (fallback only). */
  realtimeAssisted: { staleTime: 30_000 },
  /** Identity/authorization state: security-conscious, revalidated on focus. */
  sessionCritical: {
    staleTime: 30_000,
    refetchOnWindowFocus: shouldRefetchOnAppFocus,
  },
} as const;

/**
 * Application-wide TanStack Query client (single runtime instance — see
 * `main.tsx`; tests deliberately construct their own).
 *
 * Defaults:
 * - staleTime 30s (QUERY_POLICIES.standard) — revisit without instant refetch
 * - retry: shouldRetryQuery — bounded, 4xx/429/abort never retried, 5xx/network
 *   retried once with TanStack's exponential backoff
 * - refetchOnWindowFocus: normal web behavior; on native, only after a long
 *   background interval (short returns still reconcile route-critical state)
 * - refetchIntervalInBackground: false — polling pauses while the app is hidden
 * - mutations retry: 0 — non-idempotent writes are never auto-replayed
 *
 * Query cache is memory-only: no persistence to localStorage/IndexedDB/Cache
 * Storage for private server state (Prompt 8 security rule).
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: QUERY_POLICIES.standard.staleTime,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: shouldRefetchOnAppFocus,
      refetchIntervalInBackground: false,
    },
    mutations: {
      retry: MUTATION_RETRY,
    },
  },
});
