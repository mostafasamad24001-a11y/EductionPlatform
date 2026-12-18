import type { AuditLogAction, AuditLogResourceType } from "@education-template/shared";
import type { AuditLogGate } from "./audit-log-gate";

export interface AuditLogFilters {
  actorMembershipId: string;
  action: AuditLogAction | "";
  resourceType: AuditLogResourceType | "";
  from: string;
  to: string;
}

export const emptyAuditLogFilters: AuditLogFilters = {
  actorMembershipId: "",
  action: "",
  resourceType: "",
  from: "",
  to: "",
};

export function normalizeAuditLogFilters(filters: AuditLogFilters): Record<string, string> {
  const normalized: Record<string, string> = {};
  if (filters.actorMembershipId.trim()) {
    normalized.actorMembershipId = filters.actorMembershipId.trim();
  }
  if (filters.action) normalized.action = filters.action;
  if (filters.resourceType) normalized.resourceType = filters.resourceType;
  if (filters.from) normalized.from = filters.from;
  if (filters.to) normalized.to = filters.to;
  return normalized;
}

function scope(gate: AuditLogGate) {
  return [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId] as const;
}

export const auditLogKeys = {
  all: ["audit-logs"] as const,
  lists: (gate: AuditLogGate) => [...auditLogKeys.all, "list", ...scope(gate)] as const,
  list: (gate: AuditLogGate, filters: AuditLogFilters) =>
    [...auditLogKeys.lists(gate), normalizeAuditLogFilters(filters)] as const,
  details: (gate: AuditLogGate) => [...auditLogKeys.all, "detail", ...scope(gate)] as const,
  detail: (gate: AuditLogGate, auditLogId: string) =>
    [...auditLogKeys.details(gate), auditLogId] as const,
};
