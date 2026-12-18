import { describe, it, expect } from "vitest";
import { queryClient, QUERY_POLICIES } from "./query-client";
import { shouldRetryQuery, MUTATION_RETRY } from "./query-retry";
import { shouldRefetchOnAppFocus } from "./app-lifecycle";

describe("QueryClient defaults — Prompt 8 policy", () => {
  it("applies STANDARD stale time, bounded retry, and focus refetch", () => {
    const queries = queryClient.getDefaultOptions().queries;
    expect(queries?.staleTime).toBe(QUERY_POLICIES.standard.staleTime);
    expect(queries?.staleTime).toBe(30_000);
    expect(queries?.retry).toBe(shouldRetryQuery);
    expect(queries?.refetchOnWindowFocus).toBe(shouldRefetchOnAppFocus);
    expect(queries?.refetchIntervalInBackground).toBe(false);
  });

  it("defaults mutations to zero retries (non-idempotent writes)", () => {
    expect(queryClient.getDefaultOptions().mutations?.retry).toBe(MUTATION_RETRY);
    expect(MUTATION_RETRY).toBe(0);
  });

  it("exposes the named freshness policy classes", () => {
    expect(QUERY_POLICIES.staticReference.staleTime).toBe(5 * 60_000);
    expect(QUERY_POLICIES.standard.staleTime).toBe(30_000);
    expect(QUERY_POLICIES.frequentlyChanging.staleTime).toBe(5_000);
    expect(QUERY_POLICIES.realtimeAssisted.staleTime).toBe(30_000);
    expect(QUERY_POLICIES.sessionCritical.staleTime).toBe(30_000);
    expect(QUERY_POLICIES.sessionCritical.refetchOnWindowFocus).toBe(
      shouldRefetchOnAppFocus,
    );
  });

  it("keeps a single runtime instance (module singleton, not per-request)", async () => {
    const again = await import("./query-client");
    expect(again.queryClient).toBe(queryClient);
  });
});
