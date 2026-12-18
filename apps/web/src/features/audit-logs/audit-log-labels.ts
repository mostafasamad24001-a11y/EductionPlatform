import { auditLogActionSchema, auditLogResourceTypeSchema } from "@education-template/shared";
import type { AuditLogAction, AuditLogResourceType } from "@education-template/shared";
import type { TFunction } from "i18next";

type AuditLogT = TFunction<"audit-log">;

export function auditActionLabel(t: AuditLogT, action: AuditLogAction | string): string {
  const label = t(`actions.${action}`, { defaultValue: "" });
  return label || action;
}

export function auditEntityLabel(
  t: AuditLogT,
  entity: AuditLogResourceType | string,
): string {
  const label = t(`entities.${entity}`, { defaultValue: "" });
  return label || entity;
}

export const AUDIT_LOG_ACTIONS: readonly AuditLogAction[] = auditLogActionSchema.options;

export const AUDIT_LOG_RESOURCE_TYPES: readonly AuditLogResourceType[] =
  auditLogResourceTypeSchema.options;
