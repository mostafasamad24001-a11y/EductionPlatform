import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { tenantApiClient } from "@/lib/tenant-request";
import type { ApiClientError } from "@/lib/api-client";
import { useAcademicReadGate } from "../academics/academic-gate";
import { participationKeys } from "./participation-keys";

export interface MemberIdentity {
  membershipId: string;
  displayName: string | null;
  avatarUrl: string | null;
}

interface ResolveIdentitiesResponse {
  identities: MemberIdentity[];
}

const MAX_IDS_PER_CHUNK = 100;

function chunkIds(ids: string[], max: number): string[][] {
  if (ids.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += max) {
    chunks.push(ids.slice(i, i + max));
  }
  return chunks;
}

/**
 * Batch resolve membership IDs to minimal user profiles.
 * Handles chunking for >100 IDs using TanStack useQueries.
 *
 * - Deduplicates IDs automatically
 * - Chunks into groups of max 100
 * - Issues one request per chunk via useQueries
 * - Merges results into one Map
 * - Caches results with staleTime: 5 minutes
 * - Tenant-scoped: reads institutionId from useAcademicReadGate
 * - Fail-closed: requires academics.read permission
 */
export function useParticipationIdentityMap(membershipIds: string[]): {
  identities: Map<string, MemberIdentity>;
  isLoading: boolean;
  error: ApiClientError | null;
} {
  const { institutionId, enabled } = useAcademicReadGate();

  // Deduplicate and sort for consistent chunking
  const uniqueIds = useMemo(() => {
    const unique = [...new Set(membershipIds)].filter(Boolean);
    return unique.sort();
  }, [membershipIds]);

  // Split into chunks of max 100
  const chunks = useMemo(() => chunkIds(uniqueIds, MAX_IDS_PER_CHUNK), [uniqueIds]);

  // Use useQueries with one query per chunk
  const queries = useQueries({
    queries: chunks.map((chunk) => ({
      queryKey: enabled && institutionId
        ? participationKeys.identities(institutionId, chunk)
        : participationKeys.all,
      queryFn: ({ signal }) =>
        tenantApiClient<ResolveIdentitiesResponse>(
          "/memberships/resolve",
          institutionId!,
          { method: "POST", body: { membershipIds: chunk }, signal },
        ),
      enabled: enabled && chunk.length > 0,
      staleTime: 5 * 60_000,
      retry: false,
    })),
  });

  // Merge all chunk results into one Map
  const identities = useMemo(() => {
    const map = new Map<string, MemberIdentity>();
    for (const q of queries) {
      if (q.data?.identities) {
        for (const identity of q.data.identities) {
          map.set(identity.membershipId, identity);
        }
      }
    }
    return map;
  }, [queries]);

  const isLoading = queries.some((q) => q.isLoading);
  const error = queries.find((q) => q.error)?.error as ApiClientError | undefined ?? null;

  return { identities, isLoading, error };
}
