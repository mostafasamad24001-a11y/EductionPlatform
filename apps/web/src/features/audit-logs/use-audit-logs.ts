import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  auditLogEntrySchema,
  auditLogListResponseSchema,
} from "@education-template/shared";
import type { AuditLogEntry, AuditLogListResponse } from "@education-template/shared";
import { tenantApiClient } from "@/lib/tenant-request";
import { useAuditLogGate } from "./audit-log-gate";
import {
  auditLogKeys,
  normalizeAuditLogFilters,
  type AuditLogFilters,
} from "./audit-log-keys";

const PAGE_SIZE = 50;

function buildListPath(filters: AuditLogFilters, cursor?: string): string {
  const params = new URLSearchParams();
  params.set("limit", String(PAGE_SIZE));
  const normalized = normalizeAuditLogFilters(filters);
  for (const [key, value] of Object.entries(normalized)) {
    params.set(key, value);
  }
  if (cursor) params.set("cursor", cursor);
  return `/audit-logs?${params.toString()}`;
}

export function useAuditLogs(filters: AuditLogFilters) {
  const gate = useAuditLogGate();

  return useInfiniteQuery({
    queryKey: auditLogKeys.list(gate, filters),
    enabled: gate.canRead,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam, signal }): Promise<AuditLogListResponse> => {
      const raw = await tenantApiClient<unknown>(
        buildListPath(filters, pageParam),
        gate.institutionId!,
        { signal },
      );
      const parsed = auditLogListResponseSchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error("Invalid audit log list payload");
      }
      return parsed.data;
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}

export function useAuditLogDetail(auditLogId: string | null) {
  const gate = useAuditLogGate();

  return useQuery({
    queryKey: auditLogKeys.detail(gate, auditLogId ?? ""),
    enabled: gate.canRead && Boolean(auditLogId),
    queryFn: async ({ signal }): Promise<AuditLogEntry> => {
      const raw = await tenantApiClient<unknown>(
        `/audit-logs/${encodeURIComponent(auditLogId!)}`,
        gate.institutionId!,
        { signal },
      );
      const parsed = auditLogEntrySchema.safeParse(raw);
      if (!parsed.success) {
        throw new Error("Invalid audit log detail payload");
      }
      return parsed.data;
    },
  });
}

export function flattenAuditLogEntries(
  data: { pages: AuditLogListResponse[] } | undefined,
): AuditLogEntry[] {
  return data?.pages.flatMap((page) => page.entries) ?? [];
}
